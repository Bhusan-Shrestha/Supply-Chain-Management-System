// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth } from '../middleware/auth.js';
import { authModel } from '../models/auth.model.js';
import { pool } from '../db/postgres.js';
import { hashPassword, comparePassword } from '../utils/crypto.js';
import { toSessionProfile } from '../utils/user-profile.js';
import { z } from 'zod';
import { authRateLimiter } from '../middleware/rateLimit.js';
import { closeAccount } from '../models/account.model.js';

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

const router: Router = Router();

/** Change the signed-in user's password. Requires current password + new password. */
router.post('/me/password', authRateLimiter, authenticate, requireAuth, asyncHandler(async (req: any, res: any) => {
  const { currentPassword, newPassword } = z.object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: z.string().min(10, 'New password must be at least 10 characters').max(128),
  }).parse(req.body);

  const user = await authModel.findById(req.user.id);
  if (!user) throw Object.assign(new Error('User not found'), { statusCode: 404, isOperational: true });

  const passwordHash = await authModel.getPasswordHash(user.id);
  if (!passwordHash) throw Object.assign(new Error('User not found'), { statusCode: 404, isOperational: true });

  const valid = await comparePassword(currentPassword, passwordHash);
  if (!valid) throw Object.assign(new Error('Current password is incorrect'), { statusCode: 400, isOperational: true, code: 'invalid_current_password' });

  const newPasswordHash = await hashPassword(newPassword);
  await pool.query(`UPDATE users SET password_hash = $1, failed_attempts = 0, locked_until = NULL, updated_at = NOW() WHERE id = $2`, [newPasswordHash, user.id]);

  // Revoke all sessions on password change so all devices must sign in again
  await authModel.revokeAllSessions(user.id);

  res.json({ message: 'Password changed successfully. Please sign in again on all devices.' });
}));

/** Update the signed-in user's profile (name, email, phone). */
router.put('/me', authenticate, requireAuth, asyncHandler(async (req: any, res: any) => {
  const { name, email, phone, currentPassword } = z.object({
    name: z.string().min(1).max(120).optional(),
    email: z.string().email().optional(),
    currentPassword: z.string().max(128).optional(),
    // Phone is a required registration detail, so an empty string is rejected rather
    // than stored as a blank that later renders as "Not added".
    phone: z.string().trim().min(1, 'Enter your phone number').max(30).optional(),
  }).parse(req.body);

  const user = await authModel.findById(req.user.id);
  if (!user) throw Object.assign(new Error('User not found'), { statusCode: 404, isOperational: true });

  // Otherwise a stolen session could move the account to another address and reset the password.
  if (email && email.toLowerCase() !== user.email.toLowerCase()) {
    const hash = await authModel.getPasswordHash(user.id);
    if (!currentPassword || !hash || !(await comparePassword(currentPassword, hash))) {
      throw Object.assign(new Error('Enter your current password to change your email'), { statusCode: 400, isOperational: true, code: 'invalid_current_password' });
    }
  }

  try {
    await authModel.updateUser(req.user.id, { name, email, phone: phone ?? undefined, kind: req.user.kind, organizationId: req.user.organizationId! });
  } catch (err) {
    if ((err as { code?: string }).code === '23505') {
      throw Object.assign(new Error('An account with this email already exists'), { statusCode: 409, isOperational: true, code: 'email_taken' });
    }
    throw err;
  }
  const updated = await authModel.findById(req.user.id);
  if (!updated) throw Object.assign(new Error('User not found'), { statusCode: 404, isOperational: true });
  res.json(toSessionProfile(updated));
}));

/** Close the signed-in user's account. The password proves it is them, not just an open tab. */
router.post('/me/delete', authRateLimiter, authenticate, requireAuth, asyncHandler(async (req: any, res: any) => {
  const { password } = z.object({ password: z.string().min(1, 'Enter your password').max(128) }).parse(req.body);
  const hash = await authModel.getPasswordHash(req.user.id);
  if (!hash || !(await comparePassword(password, hash))) {
    throw Object.assign(new Error('Current password is incorrect'), { statusCode: 400, isOperational: true, code: 'invalid_current_password' });
  }
  await closeAccount(req.user.id, req.user.organizationId ?? null);
  res.status(204).end();
}));

export default router;
