// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { authModel } from '../models/auth.model.js';
import { signAccessToken, signRefreshToken } from '../utils/jwt.js';
import { sha256 } from '../utils/crypto.js';
import { generateSecret, generateRecoveryCodes, getAuthUrl, verifyToken } from '../utils/totp.js';
import { z } from 'zod';

export const twoFactorController = {
  /** Check if 2FA is enabled for the current user. */
  async status(req: Request, res: Response) {
    const userId = req.user?.id;
    if (!userId) {
      const err: any = new Error('Authentication required');
      err.statusCode = 401;
      err.isOperational = true;
      throw err;
    }

    const user = await authModel.findById(userId);
    if (!user) {
      const err: any = new Error('User not found');
      err.statusCode = 404;
      err.isOperational = true;
      throw err;
    }

    res.json({
      enabled: Boolean(user.twoFactorEnabled),
      hasSecret: Boolean(user.twoFactorSecret),
    });
  },

  /** Begin 2FA setup: generate secret and recovery codes, return QR URL. */
  async setup(req: Request, res: Response) {
    const userId = req.user?.id;
    const email = req.user?.email;
    if (!userId || !email) {
      const err: any = new Error('Authentication required');
      err.statusCode = 401;
      err.isOperational = true;
      throw err;
    }

    const user = await authModel.findById(userId);
    if (!user) {
      const err: any = new Error('User not found');
      err.statusCode = 404;
      err.isOperational = true;
      throw err;
    }

    if (user.twoFactorEnabled) {
      const err: any = new Error('Two-factor authentication is already enabled');
      err.statusCode = 400;
      err.isOperational = true;
      err.code = '2fa_already_enabled';
      throw err;
    }

    const secret = generateSecret();
    const recoveryCodes = generateRecoveryCodes();
    const authUrl = getAuthUrl(secret, email);

    // Store secret and recovery codes but don't enable yet (pending verification)
    await authModel.setTwoFactorSetup(userId, secret, recoveryCodes);

    res.json({
      secret,
      authUrl,
      recoveryCodes,
      message: 'Scan the QR code with your authenticator app, then verify with a 6-digit code to enable 2FA.',
    });
  },

  /** Verify a TOTP code and enable 2FA. */
  async enable(req: Request, res: Response) {
    const userId = req.user?.id;
    if (!userId) {
      const err: any = new Error('Authentication required');
      err.statusCode = 401;
      err.isOperational = true;
      throw err;
    }

    const { token } = z.object({ token: z.string().length(6) }).parse(req.body);

    const user = await authModel.findById(userId);
    if (!user) {
      const err: any = new Error('User not found');
      err.statusCode = 404;
      err.isOperational = true;
      throw err;
    }

    if (!user.twoFactorSecret) {
      const err: any = new Error('Two-factor setup not initiated. Call /auth/2fa/setup first.');
      err.statusCode = 400;
      err.isOperational = true;
      err.code = '2fa_not_setup';
      throw err;
    }

    const valid = verifyToken(token, user.twoFactorSecret);
    if (!valid) {
      const err: any = new Error('Invalid verification code');
      err.statusCode = 400;
      err.isOperational = true;
      err.code = 'invalid_code';
      throw err;
    }

    await authModel.enableTwoFactor(userId);

    res.json({
      enabled: true,
      message: 'Two-factor authentication is now enabled.',
    });
  },

  /** Disable 2FA for the current user. */
  async disable(req: Request, res: Response) {
    const userId = req.user?.id;
    if (!userId) {
      const err: any = new Error('Authentication required');
      err.statusCode = 401;
      err.isOperational = true;
      throw err;
    }

    await authModel.disableTwoFactor(userId);

    res.json({
      enabled: false,
      message: 'Two-factor authentication has been disabled.',
    });
  },

  /** Verify a 2FA token (used as a second step during login). */
  async verify(req: Request, res: Response) {
    const userId = req.user?.id;
    if (!userId) {
      const err: any = new Error('Authentication required');
      err.statusCode = 401;
      err.isOperational = true;
      throw err;
    }

    const { token } = z.object({ token: z.string().length(6) }).parse(req.body);

    const user = await authModel.findById(userId);
    if (!user || !user.twoFactorEnabled) {
      const err: any = new Error('Two-factor authentication is not enabled for this user');
      err.statusCode = 400;
      err.isOperational = true;
      err.code = '2fa_not_enabled';
      throw err;
    }

    const valid = verifyToken(token, user.twoFactorSecret ?? '');
    if (!valid) {
      const err: any = new Error('Invalid verification code');
      err.statusCode = 400;
      err.isOperational = true;
      err.code = 'invalid_code';
      throw err;
    }

    res.json({ verified: true });
  },

  /** Verify TOTP against a short-lived challenge issued after password verification. */
  async verifyLogin(req: Request, res: Response) {
    const { challenge, token } = z.object({
      challenge: z.string().min(32).max(128),
      token: z.string().length(6),
    }).parse(req.body);

    const challengeHash = sha256(challenge);
    const pending = await authModel.findLoginChallenge(challengeHash);
    if (!pending) {
      throw Object.assign(new Error('Invalid or expired 2FA login challenge'), {
        statusCode: 401, isOperational: true,
      });
    }

    const user = await authModel.findById(pending.userId);
    if (!user) {
      throw Object.assign(new Error('Invalid or expired 2FA login challenge'), {
        statusCode: 401, isOperational: true,
      });
    }
    if (!user.active || !user.approved || !user.verified || user.locked
      || (user.lockedUntil && new Date(user.lockedUntil) > new Date())) {
      throw Object.assign(new Error('Account is not available'), { statusCode: 401, isOperational: true });
    }

    if (!user.twoFactorEnabled) {
      const err: any = new Error('Two-factor authentication is not enabled for this user');
      err.statusCode = 400;
      err.isOperational = true;
      err.code = '2fa_not_enabled';
      throw err;
    }

    const valid = verifyToken(token, user.twoFactorSecret ?? '');
    if (!valid) {
      const err: any = new Error('Invalid verification code');
      err.statusCode = 400;
      err.isOperational = true;
      err.code = 'invalid_code';
      throw err;
    }

    const consumed = await authModel.consumeLoginChallenge(challengeHash);
    if (!consumed || consumed.userId !== user.id) {
      throw Object.assign(new Error('Invalid or expired 2FA login challenge'), {
        statusCode: 401, isOperational: true,
      });
    }

    const permissions = await authModel.getPermissions(user.id);
    const sessionId = await authModel.createSession(user.id, consumed.rememberMe);

    const accessToken = await signAccessToken(user.id, user.email, user.kind, user.organizationId, sessionId, permissions);
    const refreshToken = await signRefreshToken(user.id, sessionId);

    await authModel.updateSessionRefreshToken(sessionId, refreshToken);

    const isSecure = process.env.NODE_ENV === 'production';
    res.cookie('scms_refresh', refreshToken, {
      httpOnly: true,
      secure: isSecure,
      sameSite: 'strict',
      path: '/api/v1/auth',
      maxAge: (consumed.rememberMe ? 7 : 1) * 24 * 60 * 60 * 1000,
    });

    res.json({
      status: 'authenticated',
      accessToken,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      user: {
        id: user.id, name: user.name, email: user.email, kind: user.kind,
        organization: user.organizationId && user.organizationType ? { id: user.organizationId, name: '', type: user.organizationType } : null,
        permissions,
      },
    });
  },
};


