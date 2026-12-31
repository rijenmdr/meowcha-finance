-- Backfill existing products from the old 0.5 kg default to 0.2 kg.

update products set weight_kg = 0.2 where weight_kg <> 0.2;
