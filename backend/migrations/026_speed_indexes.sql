-- Indexes for the queries the screens run all day (who is the seller/buyer, newest first).
CREATE INDEX IF NOT EXISTS idx_orders_seller_created ON orders (seller_organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_buyer_created ON orders (buyer_organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_created_by ON orders (created_by);
CREATE INDEX IF NOT EXISTS idx_stock_movements_org_created ON stock_movements (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_movements_batch ON stock_movements (batch_id) WHERE batch_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_batches_product ON batches (product_id);
CREATE INDEX IF NOT EXISTS idx_batches_org_expiry ON batches (organization_id, expiry_date);
CREATE INDEX IF NOT EXISTS idx_claims_order ON claims (order_id);
CREATE INDEX IF NOT EXISTS idx_returns_order ON returns (order_id);
CREATE INDEX IF NOT EXISTS idx_reviews_product ON reviews (product_id);

-- Redundant or never-useful indexes cost every write.
DROP INDEX IF EXISTS idx_users_email;            -- the unique index on email already covers it
DROP INDEX IF EXISTS idx_orders_discrepancy_reported;
DROP INDEX IF EXISTS idx_order_lines_discrepancy;
DROP INDEX IF EXISTS idx_order_lines_shipped_received;
ANALYZE;
