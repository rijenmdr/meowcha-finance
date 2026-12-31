-- Faster customer, product and parent-order picker searches. The pickers use
-- leading-wildcard ILIKE, which a normal btree index can't serve, so add trigram
-- indexes for the searched columns. Also tighten the search functions so the
-- search term is trimmed once and parent-order advances use indexed lookups.

create extension if not exists pg_trgm;

create index if not exists customers_name_trgm_idx on customers using gin (name gin_trgm_ops);
create index if not exists customers_company_trgm_idx on customers using gin (company gin_trgm_ops);
create index if not exists customers_phone_trgm_idx on customers using gin (phone gin_trgm_ops);
create index if not exists products_name_trgm_idx on products using gin (name gin_trgm_ops);
create index if not exists product_variants_options_trgm_idx
  on product_variants using gin ((jsonb_path_query_array(options, '$.*')::text) gin_trgm_ops);
create index if not exists orders_order_number_trgm_idx on orders using gin (order_number gin_trgm_ops);
create index if not exists orders_processing_order_date_idx
  on orders (order_date desc, order_number desc) where order_status = 'processing';

-- The request editor's parent-order picker: processing orders matching the
-- search (number or customer), one page at a time.
create or replace function search_parent_orders(p_search text, p_limit integer, p_offset integer) returns jsonb
language sql stable security invoker
set search_path = public
as $$
  with q as (
    select nullif(trim(p_search), '') as term
  ),
  f as (
    select
      o.id, o.order_number, o.order_date, o.customer_id, cu.name as customer_name,
      o.delivery_charge, o.delivery_location, o.delivery_provider_id, o.payment_method_id, o.note,
      -- The whole advance: the order's own plus its open linked requests' shares.
      nullif(
        coalesce((
          select sum(t.amount)
          from transactions t
          where t.order_id = o.id and t.is_advance
        ), 0)
        + coalesce((
          select sum(t.amount)
          from orders c
          join transactions t on t.order_id = c.id and t.is_advance
          where c.parent_order_id = o.id and c.order_status = 'requested'
        ), 0),
        0
      ) as advance_amount
    from orders o
    join customers cu on cu.id = o.customer_id
    cross join q
    where o.order_status = 'processing'
      and (
        q.term is null
        or o.order_number ilike '%' || q.term || '%'
        or cu.name ilike '%' || q.term || '%'
      )
  )
  select jsonb_build_object(
    'total', (select count(*) from f),
    'rows', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.order_date desc, r.order_number desc)
      from (select * from f order by f.order_date desc, f.order_number desc limit p_limit offset p_offset) r
    ), '[]'::jsonb)
  )
$$;

-- Server-side search for the customer and product-variant pickers, one page at
-- a time. Callers ask for one row more than a page to learn whether there is a next page.
create or replace function search_customers(p_search text, p_limit integer, p_offset integer) returns jsonb
language sql stable security invoker
set search_path = public
as $$
  with q as (
    select nullif(trim(p_search), '') as term
  )
  select coalesce(jsonb_agg(to_jsonb(r) order by r.name, r.id), '[]'::jsonb)
  from (
    select c.id, c.name, c.company
    from customers c
    cross join q
    where q.term is null
      or c.name ilike '%' || q.term || '%'
      or c.company ilike '%' || q.term || '%'
      or c.phone ilike '%' || q.term || '%'
    order by c.name, c.id
    limit p_limit offset p_offset
  ) r
$$;

-- Variants matching the search by product name or option value. p_exclude_ids
-- leaves out variants already on the order. p_out_of_stock_only is for requests.
create or replace function search_variants(
  p_search text, p_out_of_stock_only boolean, p_exclude_ids text[], p_limit integer, p_offset integer
) returns jsonb
language sql stable security invoker
set search_path = public
as $$
  with q as (
    select nullif(trim(p_search), '') as term
  )
  select coalesce(jsonb_agg(to_jsonb(r) order by r.name, r.id), '[]'::jsonb)
  from (
    select v.id, p.name, p.option_names, v.options, v.price, v.quantity
    from product_variants v
    join products p on p.id = v.product_id
    cross join q
    where (not p_out_of_stock_only or v.quantity = 0)
      and not (v.id = any(coalesce(p_exclude_ids, '{}')))
      and (
        q.term is null
        or p.name ilike '%' || q.term || '%'
        or jsonb_path_query_array(v.options, '$.*')::text ilike '%' || q.term || '%'
      )
    order by p.name, v.id
    limit p_limit offset p_offset
  ) r
$$;

revoke execute on function search_parent_orders(text, integer, integer) from public, anon, authenticated;
revoke execute on function search_customers(text, integer, integer) from public, anon, authenticated;
revoke execute on function search_variants(text, boolean, text[], integer, integer) from public, anon, authenticated;
grant execute on function search_parent_orders(text, integer, integer) to service_role;
grant execute on function search_customers(text, integer, integer) to service_role;
grant execute on function search_variants(text, boolean, text[], integer, integer) to service_role;
