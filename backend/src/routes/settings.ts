// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth } from '../middleware/auth.js';
import { authModel } from '../models/auth.model.js';
import { pool } from '../db/postgres.js';
import { hashPassword, comparePassword } from '../utils/crypto.js';
import { toSessionProfile } from '../utils/user-profile.js';
import { z } from 'zod';

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

const router: Router = Router();

/** Change the signed-in user's password. Requires current password + new password. */
router.post('/me/password', authenticate, requireAuth, asyncHandler(async (req: any, res: any) => {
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

/** Get the signed-in user's profile (includes phone). */
router.get('/me', authenticate, requireAuth, asyncHandler(async (req: any, res: any) => {
  const user = await authModel.findById(req.user.id);
  if (!user) throw Object.assign(new Error('User not found'), { statusCode: 404, isOperational: true });
  res.json(toSessionProfile(user));
}));

/** Update the signed-in user's profile (name, email, phone). */
router.put('/me', authenticate, requireAuth, asyncHandler(async (req: any, res: any) => {
  const { name, email, phone } = z.object({
    name: z.string().min(1).max(120).optional(),
    email: z.string().email().optional(),
    // Phone is a required registration detail, so an empty string is rejected rather
    // than stored as a blank that later renders as "Not added".
    phone: z.string().trim().min(1, 'Enter your phone number').max(30).optional(),
  }).parse(req.body);

  const user = await authModel.findById(req.user.id);
  if (!user) throw Object.assign(new Error('User not found'), { statusCode: 404, isOperational: true });

  await authModel.updateUser(req.user.id, { name, email, phone: phone ?? undefined, kind: req.user.kind, organizationId: req.user.organizationId! });
  const updated = await authModel.findById(req.user.id);
  if (!updated) throw Object.assign(new Error('User not found'), { statusCode: 404, isOperational: true });
  res.json(toSessionProfile(updated));
}));

export default router;
