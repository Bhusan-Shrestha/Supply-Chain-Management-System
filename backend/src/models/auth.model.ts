// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { randomUUID } from 'node:crypto';
import { camelizeKeys } from '../utils/camel.js';
import { sha256 } from '../utils/crypto.js';
import type { DbUser, DbSession } from '../types/db.types.js';
import { permissionsForOrgType } from '../utils/permissions.js';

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
         SET failed_attempts = CASE WHEN locked_until < NOW() THEN 1 ELSE failed_attempts + 1 END,
             locked_until = CASE WHEN failed_attempts + 1 >= 5 AND (locked_until IS NULL OR locked_until >= NOW()) THEN NOW() + interval '15 minutes' ELSE NULL END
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




  /** The email's owner proved themselves: whoever set the password before loses it. */
  async claimUnverified(userId: string, passwordHash: string): Promise<void> {
    await pool.query(
      `UPDATE users SET verified = true, password_hash = $1, verification_token_hash = NULL,
         reset_token_hash = NULL, reset_token_expires_at = NULL WHERE id = $2`,
      [passwordHash, userId],
    );
    await this.revokeAllSessions(userId);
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

  /**
   * Swap the stored refresh-token hash only if it still equals `oldHash`. Returns false when
   * someone else already rotated it. The previous hash is kept for a short grace window.
   */
  async rotateRefreshToken(sessionId: string, oldHash: string, newToken: string): Promise<boolean> {
    const result = await pool.query(
      `UPDATE sessions
          SET previous_refresh_token_hash = refresh_token_hash,
              rotated_at = NOW(),
              refresh_token_hash = $3
        WHERE id = $1 AND refresh_token_hash = $2 AND revoked = false`,
      [sessionId, oldHash, sha256(newToken)],
    );
    return (result.rowCount ?? 0) > 0;
  },

  /** True when this hash was the session's previous token and was rotated within the last 10 seconds. */
  async wasRecentlyRotated(sessionId: string, hash: string): Promise<boolean> {
    const result = await pool.query(
      `SELECT 1 FROM sessions
        WHERE id = $1 AND previous_refresh_token_hash = $2 AND rotated_at > NOW() - interval '10 seconds'`,
      [sessionId, hash],
    );
    return (result.rowCount ?? 0) > 0;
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
    const result = await pool.query(
      `SELECT u.permissions, o.type AS organization_type
       FROM users u LEFT JOIN organizations o ON o.id = u.organization_id WHERE u.id = $1`,
      [userId],
    );
    const row = result.rows[0];
    return permissionsForOrgType(row?.organization_type, row?.permissions ?? []);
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

  /** Store the emailed code: it lasts one hour and replaces any earlier one. The guess count carries
   * over for an hour, so asking for new codes never buys more guesses. */
  async setVerificationToken(userId: string, tokenHash: string): Promise<void> {
    await pool.query(
      `UPDATE users SET verification_token_hash = $1, verification_expires_at = NOW() + interval '1 hour',
         verification_attempts = CASE WHEN verification_window_at > NOW() - interval '1 hour' THEN verification_attempts ELSE 0 END,
         verification_window_at = CASE WHEN verification_window_at > NOW() - interval '1 hour' THEN verification_window_at ELSE NOW() END
       WHERE id = $2`,
      [tokenHash, userId],
    );
  },

  /** Counts one guess and returns the stored hash, or null once the code has expired or the hour's 10 are used. */
  async takeVerificationAttempt(userId: string): Promise<string | null> {
    const result = await pool.query<{ verification_token_hash: string }>(
      `UPDATE users SET verification_attempts = verification_attempts + 1
       WHERE id = $1 AND verification_expires_at > NOW() AND verification_attempts < 10
         AND verification_token_hash IS NOT NULL
       RETURNING verification_token_hash`,
      [userId],
    );
    return result.rows[0]?.verification_token_hash ?? null;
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