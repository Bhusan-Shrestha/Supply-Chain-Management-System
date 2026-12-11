-- There is no platform approval step any more. Organizations are verified when they register
-- (the admin still has to verify their email), so existing pending ones are verified now.
UPDATE organizations SET verified = true WHERE verified = false;

-- The platform-admin demo user from an earlier build is not part of the product.
DELETE FROM users WHERE email = 'admin@scms.test' AND organization_id IS NULL;
