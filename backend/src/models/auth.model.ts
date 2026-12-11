// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { randomUUID } from 'node:crypto';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';
import { sha256 } from '../utils/crypto.js';
import type { DbUser, DbSession } from '../types/db.types.js';

export const authModel = {
  /** Find a user by email with their organization. */
  async findByEmail(email: string): Promise<DbUser | null> {
    const result = await pool.query(
      `SELECT u.id, u.name, u.email, u.phone, u.password_hash, u.kind, u.organization_id, u.active,
               u.verified, u.locked, u.locked_until, u.failed_attempts,
               u.verification_token_hash, u.reset_token_hash, u.reset_token_expires_at,
               u.permissions, o.name AS organization_name, o.type AS organization_type
         FROM users u
          LEFT JOIN organizations o ON u.organization_id = o.id
         WHERE u.email = $1`,
      [email.toLowerCase()],
    );
    return result.rows.length ? (camelizeKeys(result.rows[0]) as DbUser) : null;
  },

  /** Find a user by id. */
  async findById(userId: string): Promise<DbUser | null> {
    const result = await pool.query(
      `SELECT u.id, u.name, u.email, u.phone, u.kind, u.organization_id, u.active,
               u.verified, u.locked, u.locked_until, u.failed_attempts,
               u.verification_token_hash, u.reset_token_hash, u.reset_token_expires_at,
               u.permissions, u.created_at, u.updated_at,
               o.name AS organization_name, o.type AS organization_type
          FROM users u
           LEFT JOIN organizations o ON u.organization_id = o.id
         WHERE u.id = $1`,
      [userId],
    );
    return result.rows.length ? (camelizeKeys(result.rows[0]) as DbUser) : null;
  },

  /**
   * Read only the password hash of one user.
   *
   * This is deliberately separate from `findById`: the profile queries never load the
   * hash, so a careless `res.json(user)` can never ship it to a browser. Only the
   * change-password route needs it.
   */
  async getPasswordHash(userId: string): Promise<string | null> {
    const result = await pool.query<{ password_hash: string }>(
      'SELECT password_hash FROM users WHERE id = $1',
      [userId],
    );
    return result.rows[0]?.password_hash ?? null;
  },

  /** Record a failed login attempt and lock after 5 failures. */
  async recordFailedAttempt(userId: string): Promise<void> {
    await pool.query(
      `UPDATE users
         SET failed_attempts = failed_attempts + 1,
             locked_until = CASE WHEN failed_attempts + 1 >= 5
               THEN NOW() + interval '15 minutes' ELSE NULL END
         WHERE id = $1`,
      [userId],
    );
  },

  /** Reset failed attempts and unlock. */
  async resetFailedAttempts(userId: string): Promise<void> {
    await pool.query(
      `UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = $1`,
      [userId],
    );
  },

  /** Lock a user account. */
  async lockUser(userId: string, lockedUntil: Date | null = null): Promise<void> {
    await pool.query(
      `UPDATE users SET locked = true, locked_until = $1 WHERE id = $2`,
      [lockedUntil ?? null, userId],
    );
  },

  /** Unlock a user account. */
  async unlockUser(userId: string): Promise<void> {
    await pool.query(`UPDATE users SET locked = false, locked_until = NULL WHERE id = $1`, [userId]);
  },

  /** Deactivate/reactivate a user. */
  async setUserActive(userId: string, active: boolean): Promise<void> {
    await pool.query(
      `WITH changed_user AS (
         UPDATE users SET active = $1 WHERE id = $2 RETURNING id
       )
       UPDATE sessions SET revoked = true
       WHERE $1 = false AND user_id IN (SELECT id FROM changed_user) AND revoked = false`,
      [active, userId],
    );
  },

  /** Create a session. */
  async createSession(userId: string, rememberMe: boolean): Promise<string> {
    const result = await pool.query(
      `INSERT INTO sessions (id, user_id, refresh_token_hash, expires_at, remember_me)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [randomUUID(), userId, '',  // placeholder, updated with actual token hash after signing
        new Date(Date.now() + (rememberMe ? 7 : 1) * 24 * 60 * 60 * 1000), rememberMe],
    );
    return result.rows[0].id;
  },

  /** Update a session's refresh token hash (called after signing a new refresh token). */
  async updateSessionRefreshToken(sessionId: string, refreshToken: string): Promise<void> {
    const tokenHash = sha256(refreshToken);
    await pool.query(
      `UPDATE sessions SET refresh_token_hash = $1 WHERE id = $2`,
      [tokenHash, sessionId],
    );
  },

  /** Revoke all sessions for a user (refresh token family revocation on reuse detection). */
  async revokeAllSessions(userId: string): Promise<void> {
    await pool.query(`UPDATE sessions SET revoked = true WHERE user_id = $1 AND revoked = false`, [userId]);
  },

  /** Revoke the session matching this refresh token. */
  async revokeSessionByRefreshToken(refreshToken: string): Promise<void> {
    await pool.query(
      `UPDATE sessions SET revoked = true WHERE refresh_token_hash = $1 AND revoked = false`,
      [sha256(refreshToken)],
    );
  },

  /** Find an active session by id and user. */
  async findSession(sessionId: string, userId: string): Promise<DbSession | null> {
    const result = await pool.query(
      `SELECT * FROM sessions
       WHERE id = $1 AND user_id = $2 AND revoked = false AND expires_at > NOW()`,
      [sessionId, userId],
    );
    return result.rows.length ? (camelizeKeys(result.rows[0]) as DbSession) : null;
  },

  /** Get user permissions. */
  async getPermissions(userId: string): Promise<string[]> {
    const result = await pool.query(`SELECT permissions FROM users WHERE id = $1`, [userId]);
    return result.rows[0]?.permissions ?? [];
  },

  /** Set user permissions. */
  async setPermissions(userId: string, permissions: string[]): Promise<void> {
    await pool.query(
      `UPDATE users SET permissions = $1, updated_at = NOW() WHERE id = $2`,
      [JSON.stringify(permissions), userId],
    );
  },

  /** Create an organization user. */
  async createOrgUser(id: string, orgId: string, name: string, email: string, passwordHash: string, permissions: string[], kind: 'manufacturer' | 'wholesaler' | 'retailer', verified = false, phone: string | null = null): Promise<void> {
    await pool.query(
      `INSERT INTO users (id, name, email, phone, password_hash, kind, organization_id, permissions, verified, active, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true, NOW(), NOW())`,
      [id, name, email.toLowerCase(), phone, passwordHash, kind, orgId, JSON.stringify(permissions), verified],
    );
  },

  async emailTaken(email: string): Promise<boolean> {
    const result = await pool.query(`SELECT id FROM users WHERE email = $1`, [email.toLowerCase()]);
    return result.rows.length > 0;
  },

  /** Set email verification token hash. */
  async setVerificationToken(userId: string, tokenHash: string): Promise<void> {
    await pool.query(
      `UPDATE users SET verification_token_hash = $1 WHERE id = $2`,
      [tokenHash, userId],
    );
  },

  /** Clear email verification token after successful verification. */
  async clearVerificationToken(userId: string): Promise<void> {
    await pool.query(
      `UPDATE users SET verification_token_hash = NULL, verified = true WHERE id = $1`,
      [userId],
    );
  },

  /** Set password reset token hash and expiry. */
  async setResetToken(userId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    await pool.query(
      `UPDATE users SET reset_token_hash = $1, reset_token_expires_at = $2 WHERE id = $3`,
      [tokenHash, expiresAt, userId],
    );
  },

  /** Clear password reset token after successful reset. */
  async clearResetToken(userId: string): Promise<void> {
    await pool.query(
      `UPDATE users SET reset_token_hash = NULL, reset_token_expires_at = NULL WHERE id = $1`,
      [userId],
    );
  },

  /** List users in an organization. */
  async listUsers(orgId: string | null, _userKind: string): Promise<{ items: DbUser[] }> {
    let queryStr = `
      SELECT u.id, u.name, u.email, u.phone, u.kind, u.organization_id, u.verified,
             u.locked, u.active, u.created_at, u.updated_at, u.permissions,
             o.type AS organization_type
      FROM users u
      LEFT JOIN organizations o ON u.organization_id = o.id
      WHERE 1=1
    `;
    const params: unknown[] = [];
    if (orgId) {
      queryStr += ` AND u.organization_id = $${params.length + 1}`;
      params.push(orgId);
    }
    queryStr += ` ORDER BY u.created_at DESC`;
    const result = await pool.query(queryStr, params);
    const rows = camelizeRows(result.rows) as DbUser[];
    return { items: rows };
  },

  /** Update a user's name, email, phone, kind, organization. */
  async updateUser(userId: string, updates: { name?: string; email?: string; phone?: string; kind?: string; organizationId: string }): Promise<void> {
    const fields: string[] = [];
    const params: unknown[] = [];
    let i = 1;
    if (updates.name !== undefined) { fields.push(`name = $${i++}`); params.push(updates.name); }
    if (updates.email !== undefined) { fields.push(`email = $${i++}`); params.push(updates.email.toLowerCase()); }
    if (updates.phone !== undefined) { fields.push(`phone = $${i++}`); params.push(updates.phone); }
    if (updates.kind !== undefined) { fields.push(`kind = $${i++}`); params.push(updates.kind); }
    fields.push(`organization_id = $${i++}`); params.push(updates.organizationId);
    fields.push(`updated_at = NOW()`);
    params.push(userId);
    await pool.query(`UPDATE users SET ${fields.join(', ')} WHERE id = $${i}`, params);
  },
};