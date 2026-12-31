-- Add 0.2 kg as the default product weight (or 0.5 to 10 kg in half-kilo steps).

alter table products alter column weight_kg set default 0.2;
alter table products drop constraint if exists products_weight_kg_check;
alter table products add constraint products_weight_kg_check check (weight_kg = 0.2 or (weight_kg between 0.5 and 10 and mod(weight_kg * 2, 1) = 0));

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
    coalesce((p_product->>'weight_kg')::numeric, 0.2)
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
