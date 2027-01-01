-- Product image gallery: flat folders, compressed WebP images stored in a private
-- Supabase Storage bucket, and the ordered many-to-many link to products.

create table if not exists gallery_folders (
  id text primary key default gen_random_uuid()::text,
  name text not null
    constraint gallery_folders_name_check check (
      char_length(name) between 1 and 60
      and name = btrim(name)
      and name not in ('.', '..')
      and position('/' in name) = 0
      and position(chr(92) in name) = 0
      and name !~ '[[:cntrl:]]'
    ),
  created_at timestamptz not null default now()
);
create unique index if not exists gallery_folders_name_key on gallery_folders (lower(name));
alter table gallery_folders enable row level security;

create table if not exists gallery_images (
  id text primary key default gen_random_uuid()::text,
  folder_id text not null references gallery_folders(id) on delete cascade,
  storage_key text not null unique,
  mime_type text not null,
  width integer not null check (width between 1 and 1600),
  height integer not null check (height between 1 and 1600),
  byte_size integer not null check (byte_size > 0),
  created_at timestamptz not null default now()
);
create index if not exists gallery_images_folder_id_idx on gallery_images (folder_id, created_at);
alter table gallery_images enable row level security;

create table if not exists product_images (
  product_id text not null references products(id) on delete cascade,
  image_id text not null references gallery_images(id) on delete restrict,
  position integer not null check (position between 1 and 5),
  primary key (product_id, image_id),
  unique (product_id, position)
);
create index if not exists product_images_image_id_idx on product_images (image_id);
alter table product_images enable row level security;

-- The storage key mirrors the folder name, so renaming a folder rewrites its
-- images' keys in the same transaction as the folder update.
create or replace function sync_gallery_folder_storage_keys() returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  update gallery_images
  set storage_key = new.name || '/' || id || '.webp'
  where folder_id = new.id;
  return new;
end;
$$;

drop trigger if exists gallery_folders_sync_storage_keys on gallery_folders;
create trigger gallery_folders_sync_storage_keys
after update of name on gallery_folders
for each row
when (old.name is distinct from new.name)
execute function sync_gallery_folder_storage_keys();

-- Replaces variants and product_images in the same transaction.
drop function if exists save_product(jsonb, jsonb);
create or replace function save_product(p_product jsonb, p_variants jsonb, p_image_ids text[]) returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id text := p_product->>'id';
  v_images text[] := coalesce(p_image_ids, '{}');
begin
  if cardinality(v_images) > 5 then
    raise exception 'A product can have at most 5 images';
  end if;
  if cardinality(v_images) <> (select count(distinct x) from unnest(v_images) x) then
    raise exception 'A product cannot repeat an image';
  end if;
  if exists (select 1 from unnest(v_images) x where x is null) then
    raise exception 'Image ids cannot be null';
  end if;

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

  delete from product_images where product_id = v_id;
  insert into product_images (product_id, image_id, position)
  select v_id, image_id, position::integer
  from unnest(v_images) with ordinality as ordered(image_id, position);
end;
$$;

revoke execute on function save_product(jsonb, jsonb, text[]) from public, anon, authenticated;
grant execute on function save_product(jsonb, jsonb, text[]) to service_role;

-- Products list gains the cover image id (position 1) for the thumbnail column.
create or replace function product_summary(p_category_id text default null) returns jsonb
language sql stable security invoker
set search_path = public
as $$
  with fp as (
    select p.* from products p where p_category_id is null or p.category_id = p_category_id
  ), fv as (
    select v.* from product_variants v join fp on fp.id = v.product_id
  )
  select jsonb_build_object(
    'units', coalesce((select sum(fv.quantity) from fv), 0),
    'stock_value', coalesce((select sum(fv.quantity * fv.price) from fv), 0),
    'out_of_stock', (select count(*) from fv where fv.quantity = 0),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'category_id', p.category_id,
        'category_name', c.name,
        'option_names', to_jsonb(p.option_names),
        'variants', coalesce((
          select jsonb_agg(jsonb_build_object('id', v.id, 'options', v.options, 'quantity', v.quantity, 'price', v.price))
          from product_variants v where v.product_id = p.id
        ), '[]'::jsonb),
        'units', coalesce((select sum(v.quantity) from product_variants v where v.product_id = p.id), 0),
        'stock_value', coalesce((select sum(v.quantity * v.price) from product_variants v where v.product_id = p.id), 0),
        'order_count', (
          select count(distinct oi.order_id)
          from order_items oi
          join product_variants v on v.id = oi.variant_id
          where v.product_id = p.id
        ),
        'cover_image_id', (
          select pi.image_id
          from product_images pi
          where pi.product_id = p.id and pi.position = 1
        )
      ) order by p.name)
      from fp p
      join product_categories c on c.id = p.category_id
    ), '[]'::jsonb)
  )
$$;

-- Folder cards: count and first image (earliest uploaded).
create or replace function gallery_folder_summary() returns jsonb
language sql stable security invoker
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', f.id,
    'name', f.name,
    'image_count', (select count(*) from gallery_images i where i.folder_id = f.id),
    'cover_image_id', (
      select i.id
      from gallery_images i
      where i.folder_id = f.id
      order by i.created_at, i.id
      limit 1
    )
  ) order by lower(f.name)), '[]'::jsonb)
  from gallery_folders f
$$;

-- What deleting a folder would remove, and which products would block it.
create or replace function gallery_folder_delete_info(p_folder_id text) returns jsonb
language sql stable security invoker
set search_path = public
as $$
  select jsonb_build_object(
    'image_count', (select count(*) from gallery_images i where i.folder_id = p_folder_id),
    'products', coalesce((
      select jsonb_agg(distinct p.name order by p.name)
      from product_images pi
      join gallery_images i on i.id = pi.image_id
      join products p on p.id = pi.product_id
      where i.folder_id = p_folder_id
    ), '[]'::jsonb)
  )
$$;

-- The products an image is attached to; non-empty means it can't be deleted.
create or replace function gallery_image_products(p_image_id text) returns jsonb
language sql stable security invoker
set search_path = public
as $$
  select coalesce((
    select jsonb_agg(distinct p.name order by p.name)
    from product_images pi
    join products p on p.id = pi.product_id
    where pi.image_id = p_image_id
  ), '[]'::jsonb)
$$;

revoke execute on function product_summary(text) from public, anon, authenticated;
revoke execute on function gallery_folder_summary() from public, anon, authenticated;
revoke execute on function gallery_folder_delete_info(text) from public, anon, authenticated;
revoke execute on function gallery_image_products(text) from public, anon, authenticated;
grant execute on function product_summary(text) to service_role;
grant execute on function gallery_folder_summary() to service_role;
grant execute on function gallery_folder_delete_info(text) to service_role;
grant execute on function gallery_image_products(text) to service_role;
