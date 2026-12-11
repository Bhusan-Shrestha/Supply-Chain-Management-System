-- Item types live in the database. A type decides whether an expiry date is required.
-- organization_id NULL = shared preset, otherwise a custom type owned by one organization.
CREATE TABLE IF NOT EXISTS item_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
  name VARCHAR(40) NOT NULL,
  requires_expiry BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_item_types_scope_name
  ON item_types (COALESCE(organization_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));

INSERT INTO item_types (name, requires_expiry) VALUES
  ('Food', true), ('Beverage', true), ('Medicine', true), ('Cosmetic', true),
  ('Material', false), ('Chemical', false), ('Electronics', false), ('Clothing', false),
  ('Packaging', false), ('Machinery', false), ('Other', false)
ON CONFLICT DO NOTHING;

-- Existing products: normalise old lowercase names to the preset names and register custom ones.
UPDATE products p SET item_type = t.name
FROM item_types t
WHERE t.organization_id IS NULL AND lower(t.name) = lower(p.item_type) AND p.item_type <> t.name;

INSERT INTO item_types (organization_id, name, requires_expiry)
SELECT DISTINCT p.organization_id, p.item_type, false
FROM products p
WHERE NOT EXISTS (
  SELECT 1 FROM item_types t
  WHERE lower(t.name) = lower(p.item_type) AND (t.organization_id IS NULL OR t.organization_id = p.organization_id)
)
ON CONFLICT DO NOTHING;

-- Manufacture date is always required.
UPDATE products SET manufacturing_date = created_at::date WHERE manufacturing_date IS NULL;
ALTER TABLE products ALTER COLUMN manufacturing_date SET NOT NULL;

-- Order numbers come from a sequence, so two orders in the same millisecond cannot collide.
CREATE SEQUENCE IF NOT EXISTS order_number_seq START 1000;

-- One shipment per order (a returned shipment is kept as history, so the rule covers live ones only).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM shipments WHERE status <> 'returned' GROUP BY order_id HAVING COUNT(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS idx_shipments_one_live_per_order
      ON shipments (order_id) WHERE status <> 'returned';
  END IF;
END $$;

-- Exports keep the generated file.
ALTER TABLE exports ADD COLUMN IF NOT EXISTS file_name TEXT;
ALTER TABLE exports ADD COLUMN IF NOT EXISTS object_name TEXT;
ALTER TABLE exports ADD COLUMN IF NOT EXISTS error TEXT;

-- Outbox pipeline was removed (nothing consumed it).
DROP TABLE IF EXISTS outbox;

-- Refresh-token rotation: keep the previous hash for a short grace window.
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS previous_refresh_token_hash TEXT;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS rotated_at TIMESTAMP WITH TIME ZONE;

-- Categories: remember who created one, so only its owner can edit or delete it.
ALTER TABLE categories ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE;
