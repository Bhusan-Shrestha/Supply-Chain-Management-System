-- Claims filed against an order can record who filed them and an optional amount.
-- The claims table originally only stored order, organization, reason and status.
ALTER TABLE claims
  ADD COLUMN IF NOT EXISTS claimant_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS amount VARCHAR(20);

-- Reason recorded when a delivered shipment is returned to the sender.
ALTER TABLE shipments
  ADD COLUMN IF NOT EXISTS return_reason TEXT;
