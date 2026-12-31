-- Pathao webhook updates: delivery lifecycle, invoice/paid details and COD
-- collections on orders, applied atomically by apply_pathao_webhook.

alter table orders add column if not exists pathao_delivery_status text;
alter table orders add column if not exists pathao_status_updated_at timestamptz;
alter table orders add column if not exists pathao_invoice_id text;
alter table orders add column if not exists pathao_paid_at timestamptz;
alter table orders add column if not exists pathao_collected_amount numeric;
alter table orders drop constraint if exists orders_pathao_collected_amount_check;
alter table orders add constraint orders_pathao_collected_amount_check
  check (pathao_collected_amount is null or pathao_collected_amount >= 0);

create index if not exists orders_pathao_consignment_id_idx
  on orders (pathao_consignment_id) where pathao_consignment_id is not null;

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

  if v_fresh and v_app_status in ('out_for_delivery', 'delivered')
    and (
      (v_app_status = 'out_for_delivery' and v_order.order_status in ('processing', 'ready_for_delivery'))
      or (v_app_status = 'delivered' and v_order.order_status in ('processing', 'ready_for_delivery', 'out_for_delivery'))
    )
    and not exists (
      select 1
      from orders c
      where c.parent_order_id = v_order.id and c.order_status = 'requested'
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

  -- COD is collected on delivery. One deterministic income payment per order,
  -- capped at what the order still owes; order.paid is only settlement info.
  if v_collect_cod and v_collected is not null and v_collected > 0 and v_order.order_status <> 'cancelled' then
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

create or replace function list_orders(
  p_tab text,
  p_start date, p_end date,
  p_search text,
  p_order_status text,
  p_payment_status text,
  p_sort text, p_desc boolean, p_limit integer, p_offset integer
) returns jsonb
language sql stable security invoker
set search_path = public
as $$
  with f as (
    select
      o.id, o.order_number, o.customer_id, o.order_date, o.order_status, o.sub_total,
      o.delivery_charge, o.delivery_location, o.delivery_provider_id, o.payment_method_id,
      o.total_price, o.amount_paid, o.payment_status, o.requested_date, o.note,
      o.parent_order_id, po.order_number as parent_order_number,
      o.pathao_status, o.pathao_error, o.pathao_consignment_id, o.pathao_attempted_at,
      o.pathao_delivery_status, o.pathao_status_updated_at, o.pathao_invoice_id,
      o.pathao_paid_at, o.pathao_collected_amount,
      cu.name as customer_name, dp.name as delivery_provider_name, dp.kind as delivery_provider_kind,
      pm.name as payment_method_name
    from orders o
    join customers cu on cu.id = o.customer_id
    left join orders po on po.id = o.parent_order_id
    left join delivery_providers dp on dp.id = o.delivery_provider_id
    left join payment_methods pm on pm.id = o.payment_method_id
    where (
        case when p_tab = 'requests'
          then o.order_status = 'requested'
          else o.order_status <> 'requested' and o.order_date between p_start and p_end
        end
      )
      and (p_order_status is null or o.order_status::text = p_order_status)
      and (p_payment_status is null or o.payment_status::text = p_payment_status)
      and (
        nullif(trim(p_search), '') is null
        or o.order_number ilike '%' || trim(p_search) || '%'
        or coalesce(po.order_number, '') ilike '%' || trim(p_search) || '%'
        or cu.name ilike '%' || trim(p_search) || '%'
        or coalesce(cu.phone, '') ilike '%' || trim(p_search) || '%'
        or replace(o.order_status::text, '_', ' ') ilike '%' || replace(trim(p_search), '_', ' ') || '%'
        or exists (
          select 1
          from order_items oi
          where oi.order_id = o.id
            and (oi.item_name ilike '%' || trim(p_search) || '%' or oi.item_details ilike '%' || trim(p_search) || '%')
        )
      )
  ),
  ranked as (
    select f.*, row_number() over (order by
      case when p_sort = 'customer' and not p_desc then f.customer_name end asc,
      case when p_sort = 'customer' and p_desc then f.customer_name end desc,
      case when not p_desc then case p_sort when 'totalPrice' then f.total_price when 'amountPaid' then f.amount_paid end end asc,
      case when p_desc then case p_sort when 'totalPrice' then f.total_price when 'amountPaid' then f.amount_paid end end desc,
      case when p_sort = 'status' and not p_desc
        then array_position(array['requested', 'processing', 'ready_for_delivery', 'out_for_delivery', 'delivered', 'cancelled'], f.order_status) end asc,
      case when p_sort = 'status' and p_desc
        then array_position(array['requested', 'processing', 'ready_for_delivery', 'out_for_delivery', 'delivered', 'cancelled'], f.order_status) end desc,
      case when p_sort = 'requestedDate' and not p_desc then f.requested_date end asc,
      case when p_sort = 'requestedDate' and p_desc then f.requested_date end desc,
      case when p_sort = 'orderDate' and not p_desc then f.order_date end asc,
      case when p_sort = 'orderDate' and not p_desc then f.order_number end asc,
      case when p_tab = 'requests' then f.requested_date end desc,
      f.order_date desc, f.order_number desc
    ) as rn
    from f
  ),
  page as (
    select * from ranked r where r.rn > p_offset and r.rn <= p_offset + p_limit
  )
  select jsonb_build_object(
    'total', (select count(*) from f),
    -- Orders tab: cancelled orders are listed but left out of the totals.
    'order_count', (select count(*) from f where f.order_status <> 'cancelled'),
    'revenue', coalesce((select sum(f.total_price) from f where f.order_status <> 'cancelled'), 0),
    'balance_due', coalesce((select sum(f.total_price - f.amount_paid) from f where f.order_status <> 'cancelled'), 0),
    'open_count', (select count(*) from f where f.order_status not in ('delivered', 'cancelled')),
    -- Requests tab.
    'pending_count', (select count(*) from f where f.order_status = 'requested'),
    'request_value', coalesce((select sum(f.total_price) from f where f.order_status = 'requested'), 0),
    'advance_total', coalesce((select sum(f.amount_paid) from f where f.order_status = 'requested'), 0),
    'rows', coalesce((
      select jsonb_agg((to_jsonb(p) - 'rn') || jsonb_build_object(
        'items', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', oi.id, 'variant_id', oi.variant_id, 'quantity', oi.quantity, 'sub_total', oi.sub_total,
            'from_request_number', oi.from_request_number,
            'item_name', oi.item_name, 'item_details', oi.item_details
          ) order by oi.item_name, oi.from_request_number nulls first, oi.id)
          from order_items oi
          where oi.order_id = p.id
        ), '[]'::jsonb),
        'pending_request_numbers', coalesce((
          select jsonb_agg(c.order_number order by c.order_number)
          from orders c
          where c.parent_order_id = p.id and c.order_status = 'requested'
        ), '[]'::jsonb),
        'tracked_units', coalesce((select sum(oi.quantity) from order_items oi where oi.order_id = p.id and oi.stock_tracked), 0),
        'payment_count', (select count(*) from transactions t where t.order_id = p.id),
        'advance_amount', (select t.amount from transactions t where t.order_id = p.id and t.is_advance),
        'last_payment', (
          select jsonb_build_object('category_id', t.category_id, 'channel_id', t.channel_id)
          from transactions t
          where t.order_id = p.id
          order by t.date desc, t.id desc
          limit 1
        )
      ) order by p.rn)
      from page p
    ), '[]'::jsonb)
  )
$$;
