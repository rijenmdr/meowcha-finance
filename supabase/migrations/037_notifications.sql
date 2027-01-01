-- In-app notifications and Web Push subscriptions for the single admin.
-- Notifications are always recorded; push delivery is filtered by preferences.

create table if not exists notifications (
  id text primary key default gen_random_uuid()::text,
  kind text not null
    constraint notifications_kind_check check (kind in (
      'customer_created', 'order_created', 'order_status', 'pathao_delivery', 'pathao_booking_failed'
    )),
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  origin_device_id text,
  push_dispatched_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_newest_idx on notifications (created_at desc, id desc);
create index if not exists notifications_unread_idx on notifications (created_at desc) where read_at is null;
create index if not exists notifications_pending_push_idx on notifications (created_at) where push_dispatched_at is null;
alter table notifications enable row level security;

create table if not exists push_subscriptions (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  label text not null default 'Device',
  device_id text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
alter table push_subscriptions enable row level security;

create table if not exists notification_preferences (
  id text primary key default 'admin' check (id = 'admin'),
  push_enabled boolean not null default true,
  customer_created boolean not null default true,
  order_created boolean not null default true,
  order_status boolean not null default true,
  pathao_delivery boolean not null default true,
  pathao_booking_failed boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into notification_preferences (id) values ('admin') on conflict (id) do nothing;
alter table notification_preferences enable row level security;

-- The browser tab's device cookie, sent by the server as x-origin-device-id on
-- writes. PostgREST exposes the request headers through this GUC.
create or replace function current_origin_device_id() returns text
language sql stable security invoker
set search_path = public
as $$
  select nullif(left(btrim(h.value), 100), '')
  from jsonb_each_text(
    case
      when nullif(current_setting('request.headers', true), '') is null then '{}'::jsonb
      else current_setting('request.headers', true)::jsonb
    end
  ) as h(key, value)
  where lower(h.key) = 'x-origin-device-id'
  limit 1
$$;

create or replace function notifications_suppressed() returns boolean
language sql stable security invoker
set search_path = public
as $$
  select coalesce(current_setting('app.suppress_notifications', true), '') = 'on'
$$;

create or replace function notify_customer_created() returns trigger
language plpgsql security invoker
set search_path = public
as $$
begin
  if notifications_suppressed() then
    return new;
  end if;
  insert into notifications (kind, payload, origin_device_id)
  values (
    'customer_created',
    jsonb_build_object('customer_id', new.id, 'customer_name', new.name),
    current_origin_device_id()
  );
  return new;
end;
$$;

drop trigger if exists customers_notify_created on customers;
create trigger customers_notify_created
after insert on customers
for each row execute function notify_customer_created();

create or replace function notify_order_created() returns trigger
language plpgsql security invoker
set search_path = public
as $$
declare
  v_customer_name text;
begin
  if notifications_suppressed() then
    return new;
  end if;
  select c.name into v_customer_name from customers c where c.id = new.customer_id;
  insert into notifications (kind, payload, origin_device_id)
  values (
    'order_created',
    jsonb_build_object(
      'order_id', new.id,
      'order_number', new.order_number,
      'customer_id', new.customer_id,
      'customer_name', coalesce(v_customer_name, ''),
      'total_price', new.total_price
    ),
    current_origin_device_id()
  );
  return new;
end;
$$;

drop trigger if exists orders_notify_created on orders;
create trigger orders_notify_created
after insert on orders
for each row execute function notify_order_created();

create or replace function notify_order_updated() returns trigger
language plpgsql security invoker
set search_path = public
as $$
declare
  v_booking_created boolean;
  v_delivery_status text;
begin
  if notifications_suppressed() then
    return new;
  end if;

  if new.pathao_status = 'failed' and old.pathao_status is distinct from 'failed' then
    insert into notifications (kind, payload, origin_device_id)
    values (
      'pathao_booking_failed',
      jsonb_build_object(
        'order_id', new.id,
        'order_number', new.order_number,
        'reason', coalesce(nullif(btrim(coalesce(new.pathao_error, '')), ''), 'Booking failed')
      ),
      current_origin_device_id()
    );
    return new;
  end if;

  v_booking_created :=
    (new.pathao_consignment_id is distinct from old.pathao_consignment_id and new.pathao_consignment_id is not null)
    or (new.pathao_status = 'created' and old.pathao_status is distinct from 'created');

  if (new.pathao_delivery_status is distinct from old.pathao_delivery_status and new.pathao_delivery_status is not null)
    or v_booking_created then
    v_delivery_status := coalesce(new.pathao_delivery_status, 'created');
    insert into notifications (kind, payload, origin_device_id)
    values (
      'pathao_delivery',
      jsonb_build_object(
        'order_id', new.id,
        'order_number', new.order_number,
        'delivery_status', v_delivery_status,
        'order_status', new.order_status,
        'collected_amount', new.pathao_collected_amount
      ),
      current_origin_device_id()
    );
    return new;
  end if;

  if new.order_status is distinct from old.order_status then
    insert into notifications (kind, payload, origin_device_id)
    values (
      'order_status',
      jsonb_build_object(
        'order_id', new.id,
        'order_number', new.order_number,
        'status', new.order_status
      ),
      current_origin_device_id()
    );
  end if;

  return new;
end;
$$;

drop trigger if exists orders_notify_updated on orders;
create trigger orders_notify_updated
after update on orders
for each row execute function notify_order_updated();

-- Writes an order and replaces its items in one transaction, so a failed item
-- insert can't leave an order whose sub_total doesn't match its lines. Returns
-- the order number, which the DB assigns on first save. p_payment, when given,
-- is the whole advance, split over the order and its open linked requests by
-- split_order_advance; null leaves the advances as they are.
-- amount_paid isn't written here: the trigger above keeps it equal to the
-- order's payments. Items of a request (requested_date set) never touch stock,
-- and lines kept by id keep their own tracking. A linked request mirrors its
-- order (everything but its items), and p_request {id, items}, when given, is
-- the shortfall the editor split off, saved as a request linked to this order.
-- Update-then-insert rather than `on conflict`, which would evaluate the
-- order_number default (and burn a sequence value) on every edit.
drop function if exists save_order(jsonb, jsonb, jsonb);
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
  v_suppress text := coalesce(current_setting('app.suppress_notifications', true), '');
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
    perform set_config('app.suppress_notifications', 'on', true);
    perform save_order(
      jsonb_build_object('id', p_request->>'id', 'order_status', 'requested', 'parent_order_id', v_id),
      p_request->'items'
    );
    perform set_config('app.suppress_notifications', v_suppress, true);
  end if;

  -- After the new request is saved, so it can take a share.
  if p_payment is not null then
    perform split_order_advance(v_id, p_payment);
  end if;

  return v_order_number;
end;
$$;

-- Cancels an order. Stock-tracked items go back on the shelf and are marked
-- untracked, so deleting the order later doesn't restore them a second time.
-- Its open linked requests are cancelled with it.
create or replace function cancel_order(p_id text) returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_status text;
  v_suppress text := coalesce(current_setting('app.suppress_notifications', true), '');
begin
  select o.order_status into v_status from orders o where o.id = p_id for update;
  if not found then
    raise exception 'Order % not found', p_id;
  end if;
  if v_status not in ('requested', 'processing', 'ready_for_delivery', 'out_for_delivery') then
    raise exception 'This order can no longer be cancelled';
  end if;

  -- They hold no stock, so only their status changes. Any advance share stays as income.
  perform set_config('app.suppress_notifications', 'on', true);
  update orders set order_status = 'cancelled' where parent_order_id = p_id and order_status = 'requested';
  perform set_config('app.suppress_notifications', v_suppress, true);

  update product_variants v set quantity = quantity + x.quantity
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

-- Applies one Pathao webhook event: attaches a missing consignment, records the
-- latest delivery lifecycle (monotonic by event time), progresses the order
-- status without regressing, stores invoice/paid info, and books COD as one
-- idempotent income payment capped at the remaining balance.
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
  v_suppress text := coalesce(current_setting('app.suppress_notifications', true), '');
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
    perform set_config('app.suppress_notifications', 'on', true);
    update orders set order_status = 'cancelled' where parent_order_id = v_order.id and order_status = 'requested';
    perform set_config('app.suppress_notifications', v_suppress, true);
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

-- Newest notifications for the app's bell/poll and its unread count.
create or replace function notification_feed(p_limit integer default 20) returns jsonb
language sql stable security invoker
set search_path = public
as $$
  select jsonb_build_object(
    'unread_count', (select count(*)::integer from notifications where read_at is null),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', n.id,
        'kind', n.kind,
        'payload', n.payload,
        'read_at', n.read_at,
        'origin_device_id', n.origin_device_id,
        'created_at', n.created_at
      ) order by n.created_at desc, n.id desc)
      from (
        select id, kind, payload, read_at, origin_device_id, created_at
        from notifications
        order by created_at desc, id desc
        limit greatest(1, least(coalesce(p_limit, 20), 100))
      ) n
    ), '[]'::jsonb)
  )
$$;

-- One page of the notifications history, optionally only unread rows.
create or replace function list_notifications(p_unread boolean, p_limit integer, p_offset integer) returns jsonb
language sql stable security invoker
set search_path = public
as $$
  select jsonb_build_object(
    'total', (
      select count(*)::integer from notifications
      where not coalesce(p_unread, false) or read_at is null
    ),
    'unread_count', (select count(*)::integer from notifications where read_at is null),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', n.id,
        'kind', n.kind,
        'payload', n.payload,
        'read_at', n.read_at,
        'origin_device_id', n.origin_device_id,
        'created_at', n.created_at
      ) order by n.created_at desc, n.id desc)
      from (
        select id, kind, payload, read_at, origin_device_id, created_at
        from notifications
        where not coalesce(p_unread, false) or read_at is null
        order by created_at desc, id desc
        limit greatest(1, least(coalesce(p_limit, 20), 100))
        offset greatest(0, coalesce(p_offset, 0))
      ) n
    ), '[]'::jsonb)
  )
$$;

-- Atomically claims pending notifications for the push dispatcher so
-- concurrent requests never send the same row twice.
create or replace function claim_pending_notifications(p_limit integer default 50) returns jsonb
language sql volatile security invoker
set search_path = public
as $$
  with pending as (
    select id
    from notifications
    where push_dispatched_at is null
    order by created_at, id
    limit greatest(1, least(coalesce(p_limit, 50), 100))
    for update skip locked
  ), claimed as (
    update notifications n
    set push_dispatched_at = now()
    from pending p
    where n.id = p.id
    returning n.id, n.kind, n.payload, n.origin_device_id, n.created_at
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'kind', c.kind,
    'payload', c.payload,
    'origin_device_id', c.origin_device_id,
    'created_at', c.created_at
  ) order by c.created_at, c.id), '[]'::jsonb)
  from claimed c
$$;

revoke execute on function current_origin_device_id() from public, anon, authenticated;
revoke execute on function notifications_suppressed() from public, anon, authenticated;
revoke execute on function notify_customer_created() from public, anon, authenticated;
revoke execute on function notify_order_created() from public, anon, authenticated;
revoke execute on function notify_order_updated() from public, anon, authenticated;
revoke execute on function notification_feed(integer) from public, anon, authenticated;
revoke execute on function list_notifications(boolean, integer, integer) from public, anon, authenticated;
revoke execute on function claim_pending_notifications(integer) from public, anon, authenticated;
grant execute on function current_origin_device_id() to service_role;
grant execute on function notifications_suppressed() to service_role;
grant execute on function notify_customer_created() to service_role;
grant execute on function notify_order_created() to service_role;
grant execute on function notify_order_updated() to service_role;
grant execute on function notification_feed(integer) to service_role;
grant execute on function list_notifications(boolean, integer, integer) to service_role;
grant execute on function claim_pending_notifications(integer) to service_role;
