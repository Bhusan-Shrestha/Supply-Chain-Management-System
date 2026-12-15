#!/bin/sh
# Set one new password for the three demo accounts, unlock them and sign them out everywhere.
# Needed because seeding never changes the password of an account that already exists.
#   sh scripts/set-demo-password.sh [env-file with DATABASE_URL, default backend/.env.render]
set -eu
ENV_FILE="$(realpath "${1:-$(dirname "$0")/../backend/.env.render}")"
cd "$(dirname "$0")/.."

export DATABASE_URL="$(grep '^DATABASE_URL=' "$ENV_FILE" | cut -d= -f2-)"
[ -n "$DATABASE_URL" ] || { echo "No DATABASE_URL in $ENV_FILE"; exit 1; }

trap 'stty echo 2>/dev/null || true' EXIT
stty -echo 2>/dev/null || true
printf 'New demo password, 10 to 128 characters: '; read -r NEW_PASSWORD; echo
printf 'Type it again: '; read -r AGAIN; echo
stty echo 2>/dev/null || true
[ "$NEW_PASSWORD" = "$AGAIN" ] || { echo 'The two do not match, so nothing was changed.'; exit 1; }
if [ "${#NEW_PASSWORD}" -lt 10 ] || [ "${#NEW_PASSWORD}" -gt 128 ] || [ "$NEW_PASSWORD" = 'Demo-Pass-123!' ]; then
  echo 'Use 10 to 128 characters, and not the default from the repository.'
  exit 1
fi
export NEW_PASSWORD

# Same allowance as setup-live-demo.sh, for far-away databases.
export NODE_OPTIONS='--network-family-autoselection-attempt-timeout=5000'

docker build -q -f backend/Dockerfile -t scms-demo-setup . >/dev/null
docker run --rm --network host -e NODE_OPTIONS -e DATABASE_URL -e NEW_PASSWORD -e NODE_ENV=development -e LOG_LEVEL=warn \
  scms-demo-setup node --input-type=module -e '
    const { pool } = await import("/app/backend/dist/db/postgres.js");
    const { hashPassword } = await import("/app/backend/dist/utils/crypto.js");
    const { rows } = await pool.query(
      `WITH changed AS (
         UPDATE users SET password_hash = $1, failed_attempts = 0, locked_until = NULL, updated_at = NOW()
          WHERE email = ANY($2) RETURNING id, email
       ), signed_out AS (
         UPDATE sessions SET revoked = true WHERE user_id IN (SELECT id FROM changed) AND revoked = false
       )
       SELECT email FROM changed ORDER BY email`,
      [await hashPassword(process.env.NEW_PASSWORD), ["manufacturer@scms.test", "wholesaler@scms.test", "retailer@scms.test"]],
    );
    await pool.end();
    console.log(rows.length ? "Password changed for: " + rows.map((r) => r.email).join(", ") : "No demo accounts in this database.");
  '
