-- Add shipped_quantity and received_quantity to order_lines for tracking partial receipts
ALTER TABLE order_lines
  ADD COLUMN IF NOT EXISTS shipped_quantity INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS received_quantity INTEGER NOT NULL DEFAULT 0;

-- Add tracking/delivery fields to shipments per scms-trade-rules.md line 91
ALTER TABLE shipments
  ADD COLUMN IF NOT EXISTS source_warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS delivery_address TEXT,
  ADD COLUMN IF NOT EXISTS expected_date TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS shipment_note TEXT;

-- Add in_transit shipment status
ALTER TABLE shipments
  DROP CONSTRAINT IF EXISTS shipments_status_check;
ALTER TABLE shipments
  ADD CONSTRAINT shipments_status_check
  CHECK (status IN ('pending', 'assigned', 'dispatched', 'in_transit', 'delivered', 'returned'));

CREATE INDEX IF NOT EXISTS idx_order_lines_shipped_received ON order_lines(shipped_quantity, received_quantity);
CREATE INDEX IF NOT EXISTS idx_shipments_source_warehouse ON shipments(source_warehouse_id);
