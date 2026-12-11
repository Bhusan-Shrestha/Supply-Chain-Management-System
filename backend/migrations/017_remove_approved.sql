-- Remove approved column from users table
-- Users are considered "approved" once they verify their email (verified = true)
-- The "approved" concept is merged into "verified" - users must verify email to login

ALTER TABLE users DROP COLUMN IF EXISTS approved;

-- Update organizations table to use status 'verified' instead of 'approved'
-- Organizations are verified when their admin user verifies email
ALTER TABLE organizations DROP COLUMN IF EXISTS status;

-- Add verified column to organizations
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS verified BOOLEAN NOT NULL DEFAULT false;