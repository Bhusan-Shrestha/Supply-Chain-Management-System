-- The organization update endpoint sets updated_at, but the table never had
-- that column. Add it so profile edits save instead of failing with 42703.
ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW();
