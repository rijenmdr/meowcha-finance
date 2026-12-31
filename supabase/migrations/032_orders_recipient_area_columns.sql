-- Repair: migration 028's save_order was superseded by 030, but if 028's
-- column additions were never applied, save_order fails at runtime with
-- `column "recipient_area_id" of relation "orders" does not exist`.

alter table orders add column if not exists recipient_area_id integer;
alter table orders add column if not exists recipient_area_name text;
