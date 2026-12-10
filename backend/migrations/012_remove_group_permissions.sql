-- The groups feature was removed, so its permissions must not linger on user rows.
-- Without this cleanup the login response still contains group.view / group.manage,
-- which the shared session schema rejects as an unknown permission.
UPDATE users
SET permissions = COALESCE(
  (
    SELECT jsonb_agg(permission)
    FROM jsonb_array_elements_text(permissions) AS permission
    WHERE permission NOT IN ('group.view', 'group.manage')
  ),
  '[]'::jsonb
)
WHERE permissions ?| ARRAY['group.view', 'group.manage'];
