-- Tie order-driven stock reservations to the order that owns them.
ALTER TABLE stock_reservations
  ADD COLUMN IF NOT EXISTS order_id UUID REFERENCES orders(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_stock_reservations_active_order
  ON stock_reservations(order_id, product_id, warehouse_id)
  WHERE status = 'active';
