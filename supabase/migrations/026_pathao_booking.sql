-- Pathao courier booking: provider kinds, recipient and booking columns on
-- orders, product weights, and the stored API tokens.

alter table delivery_providers add column if not exists kind text not null default 'manual';
alter table delivery_providers drop constraint if exists delivery_providers_kind_check;
alter table delivery_providers add constraint delivery_providers_kind_check check (kind in ('manual', 'pathao'));
create unique index if not exists delivery_providers_one_pathao on delivery_providers (kind) where kind = 'pathao';

update delivery_providers set kind = 'pathao'
where id = (select id from delivery_providers where lower(btrim(name)) = 'pathao' order by id limit 1)
  and not exists (select 1 from delivery_providers where kind = 'pathao');
insert into delivery_providers (name, kind)
select 'Pathao', 'pathao' where not exists (select 1 from delivery_providers where kind = 'pathao');

create table if not exists pathao_tokens (
  id text primary key default 'pathao' check (id = 'pathao'),
  seed_hash text not null,
  refresh_token_encrypted text not null,
  access_token_encrypted text,
  access_expires_at timestamptz,
  refresh_expires_at timestamptz,
  refresh_lock_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table pathao_tokens enable row level security;

alter table products add column if not exists weight_kg numeric not null default 0.5;
alter table products drop constraint if exists products_weight_kg_check;
alter table products add constraint products_weight_kg_check check (weight_kg between 0.5 and 10 and mod(weight_kg * 2, 1) = 0);

alter table orders add column if not exists recipient_name text;
alter table orders add column if not exists recipient_phone text;
alter table orders add column if not exists recipient_city_id integer;
alter table orders add column if not exists recipient_city_name text;
alter table orders add column if not exists recipient_zone_id integer;
alter table orders add column if not exists recipient_zone_name text;
alter table orders add column if not exists pathao_status text;
alter table orders add column if not exists pathao_error text;
alter table orders add column if not exists pathao_consignment_id text;
alter table orders add column if not exists pathao_delivery_fee numeric;
alter table orders add column if not exists pathao_attempted_at timestamptz;
alter table orders add column if not exists pathao_booked_at timestamptz;
alter table orders drop constraint if exists orders_pathao_status_check;
alter table orders add constraint orders_pathao_status_check check (pathao_status in ('pending', 'created', 'failed'));

-- Marks an order as being booked, in one statement so two requests can't both
-- send it. An unanswered ('pending') booking is only reclaimed by a retry.
create or replace function claim_pathao_booking(p_id text, p_retry boolean, p_unconfirmed_seconds integer) returns boolean
language plpgsql
security invoker
set search_path = public
as $$
begin
  update orders set pathao_status = 'pending', pathao_error = null, pathao_attempted_at = now()
  where id = p_id and order_status = 'ready_for_delivery' and pathao_consignment_id is null
    and (
      pathao_status is null or pathao_status = 'failed'
      or (p_retry and pathao_status = 'pending' and pathao_attempted_at < now() - make_interval(secs => p_unconfirmed_seconds))
    );
  return found;
end;
$$;

-- Lets one request at a time spend the single-use refresh token.
create or replace function claim_pathao_refresh(p_refresh_token text, p_lock_seconds integer) returns boolean
language plpgsql
security invoker
set search_path = public
as $$
begin
  update pathao_tokens set refresh_lock_until = now() + make_interval(secs => p_lock_seconds)
  where id = 'pathao' and refresh_token_encrypted = p_refresh_token
    and (refresh_lock_until is null or refresh_lock_until < now());
  return found;
end;
$$;

revoke execute on function claim_pathao_booking(text, boolean, integer) from public, anon, authenticated;
revoke execute on function claim_pathao_refresh(text, integer) from public, anon, authenticated;
grant execute on function claim_pathao_booking(text, boolean, integer) to service_role;
grant execute on function claim_pathao_refresh(text, integer) to service_role;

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
      'recipient_zone_name', v_parent.recipient_zone_name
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
    recipient_zone_name = p_order->>'recipient_zone_name'
  where id = v_id;

  -- Requests are made to order: their items never touch stock, even after conversion.
  if v_requested_date is not null then
    v_tracked := false;
  end if;

  delete from order_items where order_id = v_id;
  insert into order_items (id, order_id, variant_id, item_name, item_details, quantity, sub_total, stock_tracked, from_request_number, requested_date)
  select
    x->>'id', v_id, nullif(x->>'variant_id', ''), x->>'item_name', coalesce(x->>'item_details', ''),
    (x->>'quantity')::integer, (x->>'sub_total')::numeric,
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
    recipient_zone_name = o.recipient_zone_name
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

create or replace function save_product(p_product jsonb, p_variants jsonb) returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id text := p_product->>'id';
begin
  insert into products (id, name, category_id, option_names, weight_kg)
  values (
    v_id,
    p_product->>'name',
    p_product->>'category_id',
    array(select jsonb_array_elements_text(p_product->'option_names')),
    coalesce((p_product->>'weight_kg')::numeric, 0.5)
  )
  on conflict (id) do update set
    name = excluded.name,
    category_id = excluded.category_id,
    option_names = excluded.option_names,
    weight_kg = excluded.weight_kg;

  delete from product_variants
  where product_id = v_id
    and id not in (select x->>'id' from jsonb_array_elements(p_variants) x);

  insert into product_variants (id, product_id, options, quantity, price)
  select x->>'id', v_id, x->'options', (x->>'quantity')::integer, (x->>'price')::numeric
  from jsonb_array_elements(p_variants) x
  on conflict (id) do update set
    options = excluded.options,
    quantity = excluded.quantity,
    price = excluded.price
  where product_variants.product_id = v_id;
end;
$$;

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
