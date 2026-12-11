-- Remove warehouse-related tables and columns
-- This migration removes all warehouse functionality from the system

-- Drop indexes related to warehouses first
DROP INDEX IF EXISTS idx_stock_reservations_warehouse;
DROP INDEX IF EXISTS idx_shipments_source_warehouse;
DROP INDEX IF EXISTS idx_stock_transfers_org_created;
DROP INDEX IF EXISTS idx_near_expiry_alerts_org;
DROP INDEX IF EXISTS idx_near_expiry_alerts_resolved;
DROP INDEX IF EXISTS idx_near_expiry_alerts_expiry;

-- Drop foreign key constraints that reference warehouses (only if tables exist)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'stock_movements') THEN
        ALTER TABLE stock_movements DROP CONSTRAINT IF EXISTS stock_movements_warehouse_id_fkey;
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'stock_balances') THEN
        ALTER TABLE stock_balances DROP CONSTRAINT IF EXISTS stock_balances_warehouse_id_fkey;
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'stock_reservations') THEN
        ALTER TABLE stock_reservations DROP CONSTRAINT IF EXISTS stock_reservations_warehouse_id_fkey;
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'stock_transfers') THEN
        ALTER TABLE stock_transfers DROP CONSTRAINT IF EXISTS stock_transfers_outbound_movement_id_fkey;
        ALTER TABLE stock_transfers DROP CONSTRAINT IF EXISTS stock_transfers_inbound_movement_id_fkey;
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'shipments') THEN
        ALTER TABLE shipments DROP CONSTRAINT IF EXISTS shipments_source_warehouse_id_fkey;
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'production_runs') THEN
        ALTER TABLE production_runs DROP CONSTRAINT IF EXISTS production_runs_warehouse_id_fkey;
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'near_expiry_alerts') THEN
        ALTER TABLE near_expiry_alerts DROP CONSTRAINT IF EXISTS near_expiry_alerts_warehouse_id_fkey;
    END IF;
END $$;

-- Drop the warehouses table
DROP TABLE IF EXISTS warehouses CASCADE;

-- Drop stock_transfers table (it references stock_movements which reference warehouses)
DROP TABLE IF EXISTS stock_transfers CASCADE;

-- Remove warehouse_id column from stock_movements
ALTER TABLE stock_movements DROP COLUMN IF EXISTS warehouse_id;

-- Remove warehouse_id column from stock_balances
-- First drop the primary key that includes warehouse_id
ALTER TABLE stock_balances DROP CONSTRAINT IF EXISTS stock_balances_pkey;
ALTER TABLE stock_balances DROP COLUMN IF EXISTS warehouse_id;
-- Add new primary key on product_id only
ALTER TABLE stock_balances ADD PRIMARY KEY (product_id);

-- Remove warehouse_id column from stock_reservations
ALTER TABLE stock_reservations DROP COLUMN IF EXISTS warehouse_id;

-- Remove source_warehouse_id column from shipments
ALTER TABLE shipments DROP COLUMN IF EXISTS source_warehouse_id;

-- Remove warehouse_id column from production_runs
ALTER TABLE production_runs DROP COLUMN IF EXISTS warehouse_id;

-- Remove warehouse_id column from near_expiry_alerts
ALTER TABLE near_expiry_alerts DROP COLUMN IF EXISTS warehouse_id;

-- Update the unique index on stock_reservations to not include warehouse_id
DROP INDEX IF EXISTS idx_stock_reservations_active_order;
CREATE INDEX IF NOT EXISTS idx_stock_reservations_active_order
  ON stock_reservations(order_id, product_id)
  WHERE status = 'active';