-- Let a Pathao cancellation apply to the dashboard order: allow cancelling an
-- out_for_delivery order, and have apply_pathao_webhook cancel the order,
-- restore tracked stock and cancel open linked requests.

create or replace function guard_order_status() returns trigger
language plpgsql
as $$
declare
  v_waiting text;
begin
  -- A cancelled order is read-only. amount_paid (its payments) and the
  -- provider/method links (on delete set null) may still change.
  if old.order_status = 'cancelled' and (
    new.order_status, new.customer_id, new.order_date, new.sub_total, new.delivery_charge,
    new.delivery_location, new.note, new.requested_date
  ) is distinct from (
    old.order_status, old.customer_id, old.order_date, old.sub_total, old.delivery_charge,
    old.delivery_location, old.note, old.requested_date
  ) then
    raise exception 'Order % is cancelled and can no longer be changed', old.order_number;
  end if;
  if new.parent_order_id is distinct from old.parent_order_id then
    raise exception 'Request % can''t be linked to a different order', old.order_number;
  end if;
  if new.order_status is distinct from old.order_status then
    if new.order_status = 'requested' then
      raise exception 'Order % can''t go back to requested', old.order_number;
    end if;
    if old.order_status = 'requested' and new.order_status not in ('processing', 'cancelled') then
      raise exception 'Request % can only be converted to processing or cancelled', old.order_number;
    end if;
    if old.order_status = 'requested' and new.order_status = 'processing' and old.parent_order_id is not null then
      raise exception 'Request % is linked to an order. Merge it into that order instead', old.order_number;
    end if;
    if new.order_status = 'cancelled' and old.order_status not in ('requested', 'processing', 'ready_for_delivery', 'out_for_delivery') then
      raise exception 'Order % can no longer be cancelled', old.order_number;
    end if;
    if new.order_status <> 'cancelled' then
      select string_agg(c.order_number, ', ' order by c.order_number) into v_waiting
      from orders c
      where c.parent_order_id = old.id and c.order_status = 'requested';
      if v_waiting is not null then
        raise exception 'Order % is waiting on request %. Merge or delete it first', old.order_number, v_waiting;
      end if;
    end if;
  end if;
  return new;
end;
$$;

create or replace function cancel_order(p_id text) returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_status text;
begin
  select o.order_status into v_status from orders o where o.id = p_id for update;
  if not found then
    raise exception 'Order % not found', p_id;
  end if;
  if v_status not in ('requested', 'processing', 'ready_for_delivery', 'out_for_delivery') then
    raise exception 'This order can no longer be cancelled';
  end if;

  -- They hold no stock, so only their status changes. Any advance share stays as income.
  update orders set order_status = 'cancelled' where parent_order_id = p_id and order_status = 'requested';

  update product_variants v set quantity = v.quantity + x.quantity
  from (
    select oi.variant_id, sum(oi.quantity) as quantity
    from order_items oi
    where oi.order_id = p_id and oi.stock_tracked
    group by oi.variant_id
  ) x
  where v.id = x.variant_id;
  update order_items set stock_tracked = false where order_id = p_id and stock_tracked;

  update orders set order_status = 'cancelled' where id = p_id;
end;
$$;

create or replace function apply_pathao_webhook(p_payload jsonb) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_consignment text := nullif(btrim(coalesce(p_payload->>'consignment_id', '')), '');
  v_order_number text := nullif(btrim(coalesce(p_payload->>'order_number', '')), '');
  v_delivery_status text := nullif(btrim(coalesce(p_payload->>'delivery_status', '')), '');
  v_app_status text := nullif(btrim(coalesce(p_payload->>'app_status', '')), '');
  v_event_at timestamptz := coalesce(nullif(p_payload->>'event_at', '')::timestamptz, now());
  v_payment_date date := coalesce(nullif(p_payload->>'payment_date', '')::date, (now() at time zone 'Asia/Kathmandu')::date);
  v_delivery_fee numeric := nullif(p_payload->>'delivery_fee', '')::numeric;
  v_collected numeric := nullif(p_payload->>'collected_amount', '')::numeric;
  v_invoice_id text := nullif(btrim(coalesce(p_payload->>'invoice_id', '')), '');
  v_paid boolean := coalesce((p_payload->>'paid')::boolean, false);
  v_collect_cod boolean := coalesce((p_payload->>'collect_cod')::boolean, false);
  v_order orders%rowtype;
  v_fresh boolean;
  v_apply_app_status boolean := false;
  v_cod_id text;
  v_other_paid numeric;
  v_remaining numeric;
  v_cod_amount numeric := 0;
  v_category_id text;
  v_channel_id text;
begin
  if v_consignment is not null then
    select o.* into v_order
    from orders o
    where o.pathao_consignment_id = v_consignment
    order by o.id
    limit 1;
  end if;
  if not found and v_order_number is not null then
    select o.* into v_order
    from orders o
    join delivery_providers dp on dp.id = o.delivery_provider_id
    where o.order_number = v_order_number
      and o.pathao_consignment_id is null
      and dp.kind = 'pathao'
    limit 1;
  end if;
  if not found then
    return jsonb_build_object('status', 'ignored');
  end if;

  -- Older events that arrive late never overwrite a newer status.
  v_fresh := v_order.pathao_status_updated_at is null or v_event_at >= v_order.pathao_status_updated_at;

  if v_fresh and v_app_status in ('out_for_delivery', 'delivered', 'cancelled')
    and (
      (v_app_status = 'out_for_delivery' and v_order.order_status in ('processing', 'ready_for_delivery'))
      or (v_app_status = 'delivered' and v_order.order_status in ('processing', 'ready_for_delivery', 'out_for_delivery'))
      or (v_app_status = 'cancelled' and v_order.order_status in ('processing', 'ready_for_delivery', 'out_for_delivery'))
    )
    and (
      v_app_status = 'cancelled'
      or not exists (
        select 1
        from orders c
        where c.parent_order_id = v_order.id and c.order_status = 'requested'
      )
    ) then
    v_apply_app_status := true;
  end if;

  update orders o set
    pathao_consignment_id = coalesce(o.pathao_consignment_id, v_consignment),
    pathao_status = case
      when o.pathao_consignment_id is null and v_consignment is not null then 'created'
      else o.pathao_status
    end,
    pathao_error = case
      when o.pathao_consignment_id is null and v_consignment is not null then null
      else o.pathao_error
    end,
    pathao_booked_at = case
      when o.pathao_consignment_id is null and v_consignment is not null then coalesce(o.pathao_booked_at, v_event_at)
      else o.pathao_booked_at
    end,
    pathao_delivery_status = case
      when v_fresh and v_delivery_status is not null then v_delivery_status
      else o.pathao_delivery_status
    end,
    pathao_status_updated_at = case
      when v_fresh and v_delivery_status is not null then v_event_at
      else o.pathao_status_updated_at
    end,
    pathao_delivery_fee = case
      when v_fresh and v_delivery_fee is not null then v_delivery_fee
      else o.pathao_delivery_fee
    end,
    pathao_collected_amount = case
      when v_fresh and v_collected is not null then v_collected
      else o.pathao_collected_amount
    end,
    pathao_invoice_id = coalesce(v_invoice_id, o.pathao_invoice_id),
    pathao_paid_at = case
      when v_paid then coalesce(o.pathao_paid_at, v_event_at)
      else o.pathao_paid_at
    end,
    order_status = case
      when v_apply_app_status then v_app_status
      else o.order_status
    end
  where o.id = v_order.id;

  -- A Pathao cancellation puts back stock once, like cancel_order, and cancels
  -- any open linked requests.
  if v_apply_app_status and v_app_status = 'cancelled' then
    update orders set order_status = 'cancelled' where parent_order_id = v_order.id and order_status = 'requested';
    update product_variants v set quantity = v.quantity + x.quantity
    from (
      select oi.variant_id, sum(oi.quantity) as quantity
      from order_items oi
      where oi.order_id = v_order.id and oi.stock_tracked
      group by oi.variant_id
    ) x
    where v.id = x.variant_id;
    update order_items set stock_tracked = false where order_id = v_order.id and stock_tracked;
  end if;

  -- COD is collected on delivery. One deterministic income payment per order,
  -- capped at what the order still owes; order.paid is only settlement info.
  if v_collect_cod and v_collected is not null and v_collected > 0
    and v_order.order_status <> 'cancelled'
    and not (v_apply_app_status and v_app_status = 'cancelled') then
    v_cod_id := 'pathao-cod-' || v_order.id;
    select coalesce(sum(t.amount), 0) into v_other_paid
    from transactions t
    where t.order_id = v_order.id and t.id <> v_cod_id;
    v_remaining := greatest(v_order.total_price - v_other_paid, 0);
    v_cod_amount := least(v_collected, v_remaining);

    if v_cod_amount > 0 then
      select c.id into v_category_id
      from categories c
      where c.type = 'income'
      order by (c.name = 'Order Sales') desc, c.name
      limit 1;
      if v_category_id is null then
        raise exception 'No income category exists for Pathao collections';
      end if;

      select c.id into v_channel_id
      from channels c
      where c.type = 'income' and lower(btrim(c.name)) = 'pathao'
      order by c.id
      limit 1;

      insert into transactions (id, date, type, category_id, description, amount, channel_id, customer_id, order_id)
      values (
        v_cod_id, v_payment_date, 'income', v_category_id,
        'Pathao COD for ' || v_order.order_number,
        v_cod_amount, v_channel_id, v_order.customer_id, v_order.id
      )
      on conflict (id) do update set
        date = excluded.date,
        category_id = excluded.category_id,
        description = excluded.description,
        amount = excluded.amount,
        channel_id = excluded.channel_id,
        customer_id = excluded.customer_id,
        order_id = excluded.order_id;
    end if;
  end if;

  return jsonb_build_object(
    'status', 'updated',
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'delivery_status', case when v_fresh and v_delivery_status is not null then v_delivery_status else v_order.pathao_delivery_status end,
    'order_status', case when v_apply_app_status then v_app_status else v_order.order_status end,
    'cod_amount', v_cod_amount
  );
end;
$$;

revoke execute on function apply_pathao_webhook(jsonb) from public, anon, authenticated;
grant execute on function apply_pathao_webhook(jsonb) to service_role;
