-- Backfill the administrator's phone number from the organization profile.
-- Registration always collects a phone, but older rows were created before the
-- value was copied into users.phone. Only empty values are filled, so a phone
-- the user has already saved is never overwritten.

UPDATE users u
SET phone = o.mobile,
    updated_at = NOW()
FROM organizations o
WHERE u.organization_id = o.id
  AND u.phone IS NULL
  AND o.mobile IS NOT NULL
  AND btrim(o.mobile) <> '';
