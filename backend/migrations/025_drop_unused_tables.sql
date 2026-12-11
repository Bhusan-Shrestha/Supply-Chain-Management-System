-- Features that were removed from the app. Nothing reads or writes these tables any more.
DROP TABLE IF EXISTS approval_requests CASCADE;
DROP TABLE IF EXISTS approval_rules CASCADE;
DROP TABLE IF EXISTS credit_notes CASCADE;
DROP TABLE IF EXISTS discounts CASCADE;
DROP TABLE IF EXISTS dashboards CASCADE;
DROP TABLE IF EXISTS near_expiry_alerts CASCADE;
DROP TABLE IF EXISTS unit_conversions CASCADE;
ALTER TABLE returns DROP COLUMN IF EXISTS credit_note_issued;
