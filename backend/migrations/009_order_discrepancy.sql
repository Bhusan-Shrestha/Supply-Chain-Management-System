-- Add discrepancy tracking to order lines per scms-trade-rules.md line 93
ALTER TABLE order_lines
  ADD COLUMN IF NOT EXISTS discrepancy_quantity INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discrepancy_reason TEXT;

-- Add discrepancy flag to orders
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS discrepancy_reported BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS discrepancy_note TEXT;

CREATE INDEX IF NOT EXISTS idx_order_lines_discrepancy ON order_lines(discrepancy_quantity);
CREATE INDEX IF NOT EXISTS idx_orders_discrepancy_reported ON orders(discrepancy_reported);
