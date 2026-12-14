-- Every change since 001 in one file. The API applies it by itself when it starts; it is also
-- safe to paste into the database's SQL editor, and safe to run more than once.

-- The address an order is delivered to, copied onto the order when it is placed.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_address jsonb;

-- Emailed verification codes last one hour, with ten guesses an hour for each account.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS verification_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS verification_window_at timestamptz,
  ADD COLUMN IF NOT EXISTS verification_attempts integer NOT NULL DEFAULT 0;
