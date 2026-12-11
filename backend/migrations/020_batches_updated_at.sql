-- Add updated_at column to batches table for stock movement tracking
ALTER TABLE batches
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW();