// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { createHash } from 'node:crypto';
import type { Request, Response } from 'express';
import { pool } from '../db/postgres.js';
import { authModel } from '../models/auth.model.js';
import { signEmailVerificationToken, signPasswordResetToken, verifyEmailVerificationToken, verifyPasswordResetToken } from '../utils/jwt.js';
import { hashPassword } from '../utils/crypto.js';
import { sendVerifyEmail, sendPasswordReset } from '../utils/mail.js';
import { z } from 'zod';

// In-memory reset-request rate limiter: 3 requests per hour per email.
// Key = email (lowercased), value = array of request timestamps (ms).
export const resetRequestTimestamps = new Map<string, number[]>();
const RESET_REQUEST_LIMIT = 3;
const RESET_REQUEST_WINDOW_MS = 60 * 60 * 1000; // 1 hour

function checkResetRequestRateLimit(email: string): void {
  const now = Date.now();
  const key = email.toLowerCase();
  const timestamps = resetRequestTimestamps.get(key) ?? [];
  // Keep only timestamps within the window
  const recent = timestamps.filter((t) => now - t < RESET_REQUEST_WINDOW_MS);
  if (recent.length >= RESET_REQUEST_LIMIT) {
    throw Object.assign(new Error('Too many password reset requests. Please try again later.'), {
      statusCode: 429, isOperational: true, code: 'reset_request_rate_limited',
    });
  }
  recent.push(now);
  resetRequestTimestamps.set(key, recent);
}

export const passwordController = {
  /** Request email verification. Sends a verification link via Mailpit. */
  async requestVerifyEmail(req: Request, res: Response) {
    const { email } = z.object({ email: z.string().email() }).parse(req.body);
    const user = await authModel.findByEmail(email);
    if (!user) {
      // Don't reveal whether email exists
      return res.json({ message: 'If the account exists, a verification link has been sent.' });
    }
    if (user.verified) {
      return res.json({ message: 'Email already verified.' });
    }
    const token = await signEmailVerificationToken(user.id, user.email);
    const tokenHash = createHash('sha256').update(token).digest('hex');
    await authModel.setVerificationToken(user.id, tokenHash);
    // Email is best-effort: do not fail verification if SMTP is unavailable
    try {
      await sendVerifyEmail(user.email, token, user.name);
    } catch {
      // Email delivery failure should not block verification
    }
    res.json({ message: 'Verification link sent.' });
  },

  /** Verify email with token. */
  async verifyEmail(req: Request, res: Response) {
    const { token } = z.object({ token: z.string() }).parse(req.body);
    let payload: any;
    try {
      payload = verifyEmailVerificationToken(token);
    } catch {
      throw Object.assign(new Error('Invalid or expired verification token'), { statusCode: 400, isOperational: true });
    }
    if (payload.payload.type !== 'email_verification') {
      throw Object.assign(new Error('Invalid token type'), { statusCode: 400, isOperational: true });
    }
    const user = await authModel.findById(payload.payload.sub);
    if (!user) throw Object.assign(new Error('User not found'), { statusCode: 404, isOperational: true });
    const tokenHash = createHash('sha256').update(token).digest('hex');
    if (user.verificationTokenHash !== tokenHash) {
      throw Object.assign(new Error('Invalid verification token'), { statusCode: 400, isOperational: true });
    }
    await authModel.clearVerificationToken(user.id);
    res.json({ message: 'Email verified successfully.' });
  },

  /** Request password reset. Sends a reset link via Mailpit. */
  async forgotPassword(req: Request, res: Response) {
    const { email } = z.object({ email: z.string().email() }).parse(req.body);

    // Rate limit: max 3 reset requests per hour per email
    checkResetRequestRateLimit(email);

    const user = await authModel.findByEmail(email);
    if (!user) {
      return res.json({ message: 'If the account exists, a reset link has been sent.' });
    }
    if (!user.verified) {
      return res.json({ message: 'Please verify your email first.' });
    }
    const token = await signPasswordResetToken(user.id, user.email);
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await authModel.setResetToken(user.id, tokenHash, expiresAt);
    // Email is best-effort: do not fail password reset if SMTP is unavailable
    try {
      await sendPasswordReset(user.email, token, user.name);
    } catch {
      // Email delivery failure should not block password reset
    }
    res.json({ message: 'Password reset link sent.' });
  },

  /** Reset password with token. */
  async resetPassword(req: Request, res: Response) {
    const { token, password } = z.object({
      token: z.string(),
      password: z.string().min(10).max(128),
    }).parse(req.body);
    let payload: any;
    try {
      payload = verifyPasswordResetToken(token);
    } catch {
      throw Object.assign(new Error('Invalid or expired reset token'), { statusCode: 400, isOperational: true });
    }
    if (payload.payload.type !== 'password_reset') {
      throw Object.assign(new Error('Invalid token type'), { statusCode: 400, isOperational: true });
    }
    const user = await authModel.findById(payload.payload.sub);
    if (!user) throw Object.assign(new Error('User not found'), { statusCode: 404, isOperational: true });
    if (!user.resetTokenHash || !user.resetTokenExpiresAt) {
      throw Object.assign(new Error('No active reset token'), { statusCode: 400, isOperational: true });
    }
    if (new Date(user.resetTokenExpiresAt) < new Date()) {
      throw Object.assign(new Error('Reset token expired'), { statusCode: 400, isOperational: true });
    }
    const tokenHash = createHash('sha256').update(token).digest('hex');
    if (user.resetTokenHash !== tokenHash) {
      throw Object.assign(new Error('Invalid reset token'), { statusCode: 400, isOperational: true });
    }
    const passwordHash = await hashPassword(password);
    await pool.query(`UPDATE users SET password_hash = $1, reset_token_hash = NULL, reset_token_expires_at = NULL, failed_attempts = 0, locked_until = NULL WHERE id = $2`, [passwordHash, user.id]);
    // Revoke all sessions on password reset
    await authModel.revokeAllSessions(user.id);
    res.json({ message: 'Password reset successfully. Please sign in again.' });
  },
};

