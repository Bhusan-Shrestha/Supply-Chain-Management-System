CREATE TABLE IF NOT EXISTS stock_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  outbound_movement_id UUID NOT NULL UNIQUE REFERENCES stock_movements(id) ON DELETE CASCADE,
  inbound_movement_id UUID NOT NULL UNIQUE REFERENCES stock_movements(id) ON DELETE CASCADE,
  reference VARCHAR(100) NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stock_transfers_org_created
  ON stock_transfers(organization_id, created_at DESC);
