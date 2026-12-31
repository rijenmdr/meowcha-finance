-- Add a unit weight for custom order items, so Pathao uses it instead of the
-- fallback default. Existing custom lines start at the 0.2 kg default.

alter table order_items add column if not exists weight_kg numeric;
update order_items set weight_kg = 0.2 where variant_id is null and weight_kg is null;

alter table order_items drop constraint if exists order_items_weight_kg_check;
alter table order_items add constraint order_items_weight_kg_check
  check (weight_kg is null or weight_kg = 0.2 or (weight_kg between 0.5 and 10 and mod(weight_kg * 2, 1) = 0));
alter table order_items drop constraint if exists order_items_catalog_weight_check;
alter table order_items add constraint order_items_catalog_weight_check
  check (variant_id is null or weight_kg is null);
create or replace function save_order(p_order jsonb, p_items jsonb, p_payment jsonb default null, p_request jsonb default null) returns text
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id text := p_order->>'id';
  v_sub_total numeric := (select coalesce(sum((x->>'sub_total')::numeric), 0) from jsonb_array_elements(p_items) x);
  -- Read before the items are replaced, leaving out lines merged from a request:
  -- an order that predates stock tracking stays untracked.
  v_tracked boolean := coalesce((
    select bool_and(stock_tracked) from order_items where order_id = p_order->>'id' and from_request_number is null and variant_id is not null
  ), true);
  -- Lines kept by id keep their own tracking and origin.
  v_old jsonb := coalesce((
    select jsonb_object_agg(oi.id, jsonb_build_object(
      'stock_tracked', oi.stock_tracked, 'variant_id', oi.variant_id,
      'from_request_number', oi.from_request_number, 'requested_date', oi.requested_date
    ))
    from order_items oi
    where oi.order_id = p_order->>'id'
  ), '{}'::jsonb);
  v_status text;
  v_parent_id text;
  v_parent orders%rowtype;
  v_requested_date date;
  v_order_number text;
begin
  select o.order_status, o.parent_order_id into v_status, v_parent_id from orders o where o.id = v_id;
  if v_status = 'cancelled' then
    raise exception 'A cancelled order can''t be edited';
  end if;
  if p_order->>'order_status' = 'cancelled' then
    raise exception 'Cancel an order with cancel_order';
  end if;

  -- A request is linked only when it's created. Everything but its items comes
  -- from the order, and its advance share is set when the order is saved.
  if v_status is null then
    v_parent_id := nullif(p_order->>'parent_order_id', '');
  end if;
  if v_parent_id is not null then
    select * into v_parent from orders o where o.id = v_parent_id;
    if not found or v_parent.order_status <> 'processing' then
      raise exception 'A request can only be linked to an order that is processing';
    end if;
    if p_order->>'order_status' <> 'requested' then
      raise exception 'Merge a linked request into its order instead of converting it';
    end if;
    p_order := p_order || jsonb_build_object(
      'customer_id', v_parent.customer_id,
      'order_date', v_parent.order_date,
      'requested_date', v_parent.order_date,
      'delivery_charge', 0,
      'delivery_location', v_parent.delivery_location,
      'delivery_provider_id', v_parent.delivery_provider_id,
      'payment_method_id', v_parent.payment_method_id,
      'note', v_parent.note,
      'recipient_name', v_parent.recipient_name,
      'recipient_phone', v_parent.recipient_phone,
      'recipient_city_id', v_parent.recipient_city_id,
      'recipient_city_name', v_parent.recipient_city_name,
      'recipient_zone_id', v_parent.recipient_zone_id,
      'recipient_zone_name', v_parent.recipient_zone_name,
      'recipient_area_id', v_parent.recipient_area_id,
      'recipient_area_name', v_parent.recipient_area_name
    );
    p_payment := null;
  end if;

  -- Shrink the advance first if the new total no longer covers it, so the
  -- amount_paid check holds; split_order_advance moves the rest to the requests.
  if p_payment is not null then
    update transactions t
    set amount = least(t.amount, greatest(v_sub_total + (p_order->>'delivery_charge')::numeric - (o.amount_paid - t.amount), 0))
    from orders o
    where o.id = v_id and t.order_id = v_id and t.is_advance;
  end if;

  -- requested_date is never overwritten once set.
  update orders set
    customer_id = p_order->>'customer_id',
    order_date = (p_order->>'order_date')::date,
    order_status = p_order->>'order_status',
    sub_total = v_sub_total,
    delivery_charge = (p_order->>'delivery_charge')::numeric,
    delivery_location = p_order->>'delivery_location',
    delivery_provider_id = p_order->>'delivery_provider_id',
    payment_method_id = p_order->>'payment_method_id',
    note = p_order->>'note'
  where id = v_id
  returning order_number, requested_date into v_order_number, v_requested_date;

  if found then
    -- Payments follow the order's customer.
    update transactions set customer_id = p_order->>'customer_id' where order_id = v_id;
  else
    insert into orders (id, customer_id, order_date, order_status, sub_total, delivery_charge, delivery_location, delivery_provider_id, payment_method_id, note, requested_date, parent_order_id)
    values (
      v_id,
      p_order->>'customer_id',
      (p_order->>'order_date')::date,
      p_order->>'order_status',
      v_sub_total,
      (p_order->>'delivery_charge')::numeric,
      p_order->>'delivery_location',
      p_order->>'delivery_provider_id',
      p_order->>'payment_method_id',
      p_order->>'note',
      case when p_order->>'order_status' = 'requested'
        then coalesce((p_order->>'requested_date')::date, (p_order->>'order_date')::date) end,
      v_parent_id
    )
    returning order_number, requested_date into v_order_number, v_requested_date;
  end if;

  update orders set
    recipient_name = p_order->>'recipient_name',
    recipient_phone = p_order->>'recipient_phone',
    recipient_city_id = (p_order->>'recipient_city_id')::integer,
    recipient_city_name = p_order->>'recipient_city_name',
    recipient_zone_id = (p_order->>'recipient_zone_id')::integer,
    recipient_zone_name = p_order->>'recipient_zone_name',
    recipient_area_id = (p_order->>'recipient_area_id')::integer,
    recipient_area_name = p_order->>'recipient_area_name'
  where id = v_id;

  -- Requests are made to order: their items never touch stock, even after conversion.
  if v_requested_date is not null then
    v_tracked := false;
  end if;

  delete from order_items where order_id = v_id;
  insert into order_items (id, order_id, variant_id, item_name, item_details, quantity, sub_total, weight_kg, stock_tracked, from_request_number, requested_date)
  select
    x->>'id', v_id, nullif(x->>'variant_id', ''), x->>'item_name', coalesce(x->>'item_details', ''),
    (x->>'quantity')::integer, (x->>'sub_total')::numeric,
    case when nullif(x->>'variant_id', '') is null then (x->>'weight_kg')::numeric end,
    case
      when nullif(x->>'variant_id', '') is null then false
      when v_old->(x->>'id')->>'variant_id' is null then v_tracked
      else coalesce((v_old->(x->>'id')->>'stock_tracked')::boolean, v_tracked)
    end,
    v_old->(x->>'id')->>'from_request_number',
    (v_old->(x->>'id')->>'requested_date')::date
  from jsonb_array_elements(p_items) x;

  -- Open linked requests mirror their order, and their payments follow its customer.
  update orders c set
    customer_id = o.customer_id,
    delivery_location = o.delivery_location,
    delivery_provider_id = o.delivery_provider_id,
    payment_method_id = o.payment_method_id,
    note = o.note,
    recipient_name = o.recipient_name,
    recipient_phone = o.recipient_phone,
    recipient_city_id = o.recipient_city_id,
    recipient_city_name = o.recipient_city_name,
    recipient_zone_id = o.recipient_zone_id,
    recipient_zone_name = o.recipient_zone_name,
    recipient_area_id = o.recipient_area_id,
    recipient_area_name = o.recipient_area_name
  from orders o
  where o.id = v_id and c.parent_order_id = v_id and c.order_status = 'requested';
  update transactions t set customer_id = c.customer_id
  from orders c
  where t.order_id = c.id and c.parent_order_id = v_id and c.order_status = 'requested';

  if p_request is not null and jsonb_array_length(coalesce(p_request->'items', '[]'::jsonb)) > 0 then
    perform save_order(
      jsonb_build_object('id', p_request->>'id', 'order_status', 'requested', 'parent_order_id', v_id),
      p_request->'items'
    );
  end if;

  -- After the new request is saved, so it can take a share.
  if p_payment is not null then
    perform split_order_advance(v_id, p_payment);
  end if;

  return v_order_number;
end;
$$;


