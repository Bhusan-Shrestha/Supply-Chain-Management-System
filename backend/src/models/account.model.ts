import { randomBytes } from 'node:crypto';
import { pool } from '../db/postgres.js';
import { hashPassword } from '../utils/crypto.js';

/**
 * Closes an account by removing the person's details, not the row: order history, claims and
 * reviews point at it, and the other side of those trades still needs them.
 * When the last person of an organization leaves, the organization is closed too.
 */
export async function closeAccount(userId: string, orgId: string | null): Promise<void> {
  const unusable = await hashPassword(randomBytes(32).toString('base64url'));
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (orgId) {
      // Locking the organization stops two last members leaving at once and both being "not last".
      await client.query('SELECT 1 FROM organizations WHERE id = $1 FOR UPDATE', [orgId]);
      const others = await client.query('SELECT 1 FROM users WHERE organization_id = $1 AND id <> $2 AND active LIMIT 1', [orgId, userId]);
      if (!others.rowCount) {
        const open = await client.query(
          `SELECT 1 FROM orders WHERE (seller_organization_id = $1 OR buyer_organization_id = $1)
             AND status IN ('Pending', 'Approved', 'Processing', 'Shipped') LIMIT 1`,
          [orgId],
        );
        if (open.rowCount) {
          throw Object.assign(new Error('Finish or cancel your open orders first. You are the last person in your organization.'), {
            statusCode: 409, isOperational: true, code: 'open_orders',
          });
        }
        // Unverified hides it from the marketplace; the new PAN/VAT value frees the real one for a fresh registration.
        await client.query(`UPDATE organizations SET verified = false, pan_vat = 'closed-' || id, updated_at = NOW() WHERE id = $1`, [orgId]);
        await client.query('UPDATE products SET active = false, updated_at = NOW() WHERE organization_id = $1', [orgId]);
        await client.query('DELETE FROM carts WHERE organization_id = $1', [orgId]);
      }
    }
    await client.query(
      `UPDATE users SET name = 'Deleted user', email = 'deleted-' || id || '@deleted.invalid', phone = NULL,
         password_hash = $2, active = false, permissions = '[]', verification_token_hash = NULL,
         reset_token_hash = NULL, updated_at = NOW()
       WHERE id = $1`,
      [userId, unusable],
    );
    await client.query(`UPDATE order_status_history SET actor_name = 'Deleted user' WHERE actor_id = $1`, [userId]);
    await client.query(`UPDATE reviews SET reviewer_name = 'Deleted user' WHERE reviewer_id = $1`, [userId]);
    await client.query(`UPDATE review_replies SET reviewer_name = 'Deleted user' WHERE reviewer_id = $1`, [userId]);
    await client.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
