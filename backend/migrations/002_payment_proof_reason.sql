ALTER TABLE payment_proofs
  ADD COLUMN IF NOT EXISTS verify_reason VARCHAR(200);
