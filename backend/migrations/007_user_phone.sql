-- SCMS PostgreSQL Migration: Add phone column to users
-- Run with: psql -U postgres -d scms -f migrations/007_user_phone.sql

ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(30);

CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);
