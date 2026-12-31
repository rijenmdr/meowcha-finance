-- Customers page: joined date, server-side search and pagination. The page
-- no longer loads every customer and computes totals in the browser.

alter table customers add column if not exists created_at timestamptz not null default now();

-- One page of customers with their in-range and lifetime income, filtered by
-- name, company, email or phone. Counts and income totals cover every customer
-- so the stat cards stay stable while searching.
create or replace function list_customers(
  p_start date, p_end date, p_search text,
  p_sort text, p_desc boolean, p_limit integer, p_offset integer
) returns jsonb
language sql stable security invoker
set search_path = public
as $$
  with s as (
    select
      r.customer_id,
      sum(r.report_amount) filter (where r.date between p_start and p_end) as in_range,
      sum(r.report_amount) as lifetime,
      count(*) as payment_count,
      max(r.date) as last_date
    from report_transactions r
    where r.type = 'income' and r.customer_id is not null
    group by r.customer_id
  ),
  all_rows as (
    select
      c.id, c.name, c.company, c.email, c.phone, c.notes,
      to_char(c.created_at at time zone 'Asia/Kathmandu', 'YYYY-MM-DD') as joined_date,
      coalesce(s.in_range, 0) as in_range,
      coalesce(s.lifetime, 0) as lifetime,
      coalesce(s.payment_count, 0) as payment_count,
      s.last_date,
      (select count(*) from orders o where o.customer_id = c.id) as order_count
    from customers c
    left join s on s.customer_id = c.id
  ),
  f as (
    select *
    from all_rows
    where nullif(trim(p_search), '') is null
      or name ilike '%' || trim(p_search) || '%'
      or company ilike '%' || trim(p_search) || '%'
      or email ilike '%' || trim(p_search) || '%'
      or phone ilike '%' || trim(p_search) || '%'
  ),
  ranked as (
    select f.*, row_number() over (order by
      case when p_sort = 'name' and not p_desc then f.name end asc,
      case when p_sort = 'name' and p_desc then f.name end desc,
      case when p_sort = 'contact' and not p_desc then f.email end asc nulls last,
      case when p_sort = 'contact' and not p_desc then f.phone end asc nulls last,
      case when p_sort = 'contact' and p_desc then f.email end desc nulls last,
      case when p_sort = 'contact' and p_desc then f.phone end desc nulls last,
      case when p_sort = 'joinedDate' and not p_desc then f.joined_date end asc,
      case when p_sort = 'joinedDate' and p_desc then f.joined_date end desc,
      case when p_sort = 'lastDate' and not p_desc then f.last_date end asc nulls last,
      case when p_sort = 'lastDate' and p_desc then f.last_date end desc nulls last,
      case when p_sort = 'inRangeIncome' and not p_desc then f.in_range end asc,
      case when p_sort = 'inRangeIncome' and p_desc then f.in_range end desc,
      case when p_sort = 'lifetimeIncome' and not p_desc then f.lifetime end asc,
      case when p_sort = 'lifetimeIncome' and p_desc then f.lifetime end desc,
      f.name asc, f.id asc
    ) as rn
    from f
  )
  select jsonb_build_object(
    'total', (select count(*) from f),
    'customer_count', (select count(*) from all_rows),
    'income', coalesce((select sum(r.report_amount) from report_transactions r
      where r.type = 'income' and r.date between p_start and p_end), 0),
    'linked_income', coalesce((select sum(a.in_range) from all_rows a where a.in_range > 0), 0),
    'top_customer', (
      select a.name from all_rows a
      where a.in_range > 0
      order by a.in_range desc, a.name asc
      limit 1
    ),
    'rows', coalesce((
      select jsonb_agg(to_jsonb(r) - 'rn' order by r.rn)
      from ranked r
      where r.rn > p_offset and r.rn <= p_offset + p_limit
    ), '[]'::jsonb)
  )
$$;

revoke execute on function list_customers(date, date, text, text, boolean, integer, integer) from public, anon, authenticated;
grant execute on function list_customers(date, date, text, text, boolean, integer, integer) to service_role;
