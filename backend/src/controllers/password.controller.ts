// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { pool } from '../db/postgres.js';
import { authModel } from '../models/auth.model.js';
import { signPasswordResetToken, verifyPasswordResetToken } from '../utils/jwt.js';
import { hashPassword, sha256 } from '../utils/crypto.js';
import { sendPasswordReset } from '../utils/mail.js';
import { emailCodeHash, sendEmailCode } from '../services/email-code.service.js';
import { z } from 'zod';

const deadLink = () => Object.assign(new Error('This reset link has expired or was already used. Ask for a new one.'), {
  statusCode: 400, isOperational: true, code: 'invalid_reset_token',
});

/** The account a reset link still belongs to: signed by us, newest, unused and under one hour old. */
async function userForResetToken(token: string) {
  let payload: any;
  try {
    payload = verifyPasswordResetToken(token);
  } catch {
    throw deadLink();
  }
  if (payload.payload.type !== 'password_reset') throw deadLink();
  const user = await authModel.findById(payload.payload.sub);
  if (!user?.resetTokenExpiresAt || new Date(user.resetTokenExpiresAt) < new Date() || user.resetTokenHash !== sha256(token)) {
    throw deadLink();
  }
  return user;
}

export const passwordController = {
  /** Email a new verification code. */
  async requestVerifyEmail(req: Request, res: Response) {
    const { email } = z.object({ email: z.string().email() }).parse(req.body);
    const user = await authModel.findByEmail(email);
    if (user && !user.verified) await sendEmailCode(user.id, user.email, user.name);
    // The same answer either way, so it does not reveal whether the account exists.
    res.json({ message: 'If the account exists, a verification code has been sent.' });
  },

  /** Verify an email address with the emailed code. */
  async verifyEmail(req: Request, res: Response) {
    const { email, code } = z.object({ email: z.string().email(), code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code') }).parse(req.body);
    const user = await authModel.findByEmail(email);
    const stored = user ? await authModel.takeVerificationAttempt(user.id) : null;
    if (!user || !stored || stored !== emailCodeHash(user.id, code)) {
      throw Object.assign(new Error('That code is wrong or has expired. Ask for a new one, or wait an hour after many tries.'), { statusCode: 400, isOperational: true, code: 'invalid_verification_code' });
    }
    await authModel.clearVerificationToken(user.id);
    res.json({ message: 'Email verified successfully.' });
  },

  /** Request password reset. Sends a reset link via Mailpit. */
  async forgotPassword(req: Request, res: Response) {
    const { email } = z.object({ email: z.string().email() }).parse(req.body);

    const user = await authModel.findByEmail(email);
    if (!user) {
      return res.json({ message: 'If the account exists, a reset link has been sent.' });
    }
    if (!user.verified) {
      return res.json({ message: 'If the account exists, a reset link has been sent.' });
    }
    const token = await signPasswordResetToken(user.id, user.email);
    const tokenHash = sha256(token);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await authModel.setResetToken(user.id, tokenHash, expiresAt);
    // Email is best-effort: do not fail password reset if SMTP is unavailable
    try {
      await sendPasswordReset(user.email, token, user.name);
    } catch {
      // Email delivery failure should not block password reset
    }
    res.json({ message: 'If the account exists, a reset link has been sent.' });
  },

  /** Lets the reset page say a link is dead before asking for a password. */
  async checkResetToken(req: Request, res: Response) {
    const { token } = z.object({ token: z.string() }).parse(req.body);
    await userForResetToken(token);
    res.json({ valid: true });
  },

  /** Reset password with token. */
  async resetPassword(req: Request, res: Response) {
    const { token, password } = z.object({
      token: z.string(),
      password: z.string().min(10).max(128),
    }).parse(req.body);
    const user = await userForResetToken(token);
    const passwordHash = await hashPassword(password);
    // Matching on the hash too means two requests cannot both use one link.
    const updated = await pool.query(
      `UPDATE users SET password_hash = $1, reset_token_hash = NULL, reset_token_expires_at = NULL, failed_attempts = 0, locked_until = NULL
       WHERE id = $2 AND reset_token_hash = $3`,
      [passwordHash, user.id, sha256(token)],
    );
    if (!updated.rowCount) throw deadLink();
    // Revoke all sessions on password reset
    await authModel.revokeAllSessions(user.id);
    res.json({ message: 'Password reset successfully. Please sign in again.' });
  },
};
