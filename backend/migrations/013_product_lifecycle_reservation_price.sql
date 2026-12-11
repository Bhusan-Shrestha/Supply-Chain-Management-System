-- Product lifecycle details
-- item_type drives whether an expiry date is required: food items must expire,
-- steel and other non-food items do not.
ALTER TABLE products
  ADD COLUMN IF NOT EXISTS item_type VARCHAR(20) NOT NULL DEFAULT 'other',
  ADD COLUMN IF NOT EXISTS manufacturing_date DATE,
  ADD COLUMN IF NOT EXISTS expiry_date DATE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'products_item_type_check'
  ) THEN
    ALTER TABLE products
      ADD CONSTRAINT products_item_type_check
      CHECK (item_type IN ('food', 'steel', 'other'));
  END IF;
END $$;

-- Keep the unit price used when stock was reserved, so the reservation total
-- does not change when the catalog price later changes.
ALTER TABLE stock_reservations
  ADD COLUMN IF NOT EXISTS unit_price VARCHAR(20) NOT NULL DEFAULT '0.00';

-- The first history row of an order has no previous status. The order controller
-- already writes NULL there, so the column must allow it.
ALTER TABLE order_status_history
  ALTER COLUMN from_status DROP NOT NULL;
