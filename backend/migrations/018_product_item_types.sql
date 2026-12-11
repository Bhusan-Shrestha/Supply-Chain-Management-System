-- Rename the "steel" item type to the broader "material" type and allow
-- organizations to add their own item types (free text).
--
-- The first version of item_type used a CHECK constraint with a closed list.
-- A check cannot support custom categories, so it is dropped here.
-- Old rows are migrated before the constraint is removed, so no data is lost.

UPDATE products
SET item_type = 'material', updated_at = NOW()
WHERE item_type = 'steel';

ALTER TABLE products
  DROP CONSTRAINT IF EXISTS products_item_type_check;

ALTER TABLE products
  ALTER COLUMN item_type TYPE VARCHAR(40);

ALTER TABLE products
  ALTER COLUMN item_type SET DEFAULT 'material';
