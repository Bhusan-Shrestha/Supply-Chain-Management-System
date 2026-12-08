// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import { pool } from '../db/postgres.js';
import { authModel } from '../models/auth.model.js';
import { organizationModel } from '../models/organization.model.js';
import { jwt, signAccessToken, signRefreshToken, signEmailVerificationToken } from '../utils/jwt.js';
import { comparePassword, hashPassword } from '../utils/crypto.js';
import { sendVerifyEmail } from '../utils/mail.js';
import { config } from '../config/index.js';
import { z } from 'zod';

const crypto = { randomUUID };

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  rememberMe: z.boolean().optional(),
});

const customerRegisterSchema = z.object({
  name: z.string().min(1).max(120),
  email: z.string().email(),
  mobile: z.string().min(1).max(30),
  password: z.string().min(10).max(128),
});

const organizationRegisterSchema = z.object({
  organization: z.object({
    name: z.string().min(1).max(120),
    type: z.enum(['manufacturer', 'wholesaler', 'retailer']),
    panVat: z.string().min(1).max(60),
    mobile: z.string().min(1).max(30).optional(),
    address: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
  }),
  admin: z.object({
    name: z.string().min(1).max(120),
    email: z.string().email(),
    mobile: z.string().min(1).max(30),
    password: z.string().min(10).max(128),
  }),
});

const DEFAULT_ORG_ADMIN_PERMISSIONS: string[] = [
  'org.view', 'org.update',
  'user.view', 'user.create', 'group.view', 'group.manage',
  'product.view', 'product.create', 'product.update', 'product.delete', 'batch.manage',
  'inventory.view', 'stock.receive', 'stock.adjust',
  'warehouse.view', 'warehouse.manage',
  'order.view', 'order.create', 'order.approve', 'order.reject', 'order.cancel', 'order.process', 'order.receive',
  'shipment.view', 'shipment.create', 'shipment.assign', 'shipment.dispatch', 'shipment.deliver',
  'dashboard.view', 'report.view',
];

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    cookies[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
  }
  return cookies;
}

export const authController = {
  async login(req: Request, res: Response) {
    const { email, password, rememberMe } = loginSchema.parse(req.body);
    const user = await authModel.findByEmail(email);
    if (!user) throw Object.assign(new Error('Invalid credentials'), { statusCode: 401, isOperational: true });
    if (!user.active) throw Object.assign(new Error('Account deactivated'), { statusCode: 401, isOperational: true });
    if (user.locked || (user.lockedUntil && new Date(user.lockedUntil) > new Date())) {
      throw Object.assign(new Error('Account locked'), { statusCode: 401, isOperational: true });
    }
    if (!user.approved) throw Object.assign(new Error('Account not approved'), { statusCode: 401, isOperational: true });
    if (!user.verified) {
      // Auto-resend verification email on login attempt so the user gets a fresh link
      // without having to navigate away from the sign-in page.
      const token = signEmailVerificationToken(user.id, user.email);
      const tokenHash = createHash('sha256').update(token).digest('hex');
      await authModel.setVerificationToken(user.id, tokenHash);
      try {
        await sendVerifyEmail(user.email, token, user.name);
      } catch {
        // Email delivery failure should not block the error response; the user can retry.
      }
      const err: any = new Error('Email not verified. A new verification email has been sent to your inbox.');
      err.statusCode = 401;
      err.isOperational = true;
      err.code = 'email_not_verified';
      throw err;
    }

    const valid = await comparePassword(password, user.passwordHash);
    if (!valid) {
      await authModel.recordFailedAttempt(user.id);
      throw Object.assign(new Error('Invalid credentials'), { statusCode: 401, isOperational: true });
    }
    await authModel.resetFailedAttempts(user.id);

    const permissions = await authModel.getPermissions(user.id);
    const sessionId = await authModel.createSession(user.id, rememberMe ?? false);

    const accessToken = signAccessToken(user.id, user.email, user.kind, user.organizationId, sessionId, permissions);
    const refreshToken = signRefreshToken(user.id, sessionId);

    // Store the hash of the actual refresh token so reuse can be detected on next rotation.
    await authModel.updateSessionRefreshToken(sessionId, refreshToken);

    const isSecure = config.NODE_ENV === 'production';
    res.cookie('scms_refresh', refreshToken, {
      httpOnly: true,
      secure: isSecure,
      sameSite: 'lax',
      path: '/api/v1',
      maxAge: rememberMe ? 7 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000,
    });

    const org = user.organizationId && user.organizationType
      ? { id: user.organizationId, name: user.organizationName ?? user.organizationType, type: user.organizationType }
      : null;

    res.json({
      accessToken,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      user: {
        id: user.id, name: user.name, email: user.email, phone: user.phone ?? null, kind: user.kind,
        organization: org,
        permissions,
      },
    });
  },

  async refresh(req: Request, res: Response) {
    const token = parseCookies(req.headers.cookie).scms_refresh ?? req.body.refreshToken;
    if (!token) throw Object.assign(new Error('Authentication required'), { statusCode: 401, isOperational: true });

    const payload: any = jwt.verifyToken(token);
    const userId = payload.payload.sub;
    const sessionId = payload.payload.sid;

    const session = await authModel.findSession(sessionId, userId);
    if (!session) throw Object.assign(new Error('Invalid session'), { statusCode: 401, isOperational: true });

    // Refresh-token reuse detection: the presented token must match the stored hash.
    // A mismatch means the token was reused (stolen or replayed) — revoke the entire family.
    const presentedHash = createHash('sha256').update(token).digest('hex');
    if (session.refreshTokenHash !== presentedHash) {
      await authModel.revokeAllSessions(userId);
      throw Object.assign(new Error('Refresh token reuse detected — all sessions revoked'), {
        statusCode: 401, isOperational: true, code: 'refresh_token_reuse',
      });
    }

    const user = await authModel.findById(userId);
    if (!user || !user.active || !user.approved || !user.verified || user.locked
      || (user.lockedUntil && new Date(user.lockedUntil) > new Date())) {
      throw Object.assign(new Error('Account is not available'), { statusCode: 401, isOperational: true });
    }

    const permissions = await authModel.getPermissions(user.id);
    const accessToken = signAccessToken(user.id, user.email, user.kind, user.organizationId, sessionId, permissions);
    const newRefreshToken = signRefreshToken(user.id, sessionId);

    // Rotate: store the hash of the new refresh token so the next use must present it.
    await authModel.updateSessionRefreshToken(sessionId, newRefreshToken);

    const isSecure = config.NODE_ENV === 'production';
    res.cookie('scms_refresh', newRefreshToken, {
      httpOnly: true, secure: isSecure, sameSite: 'lax', path: '/api/v1', maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    const org = user.organizationId && user.organizationType
      ? { id: user.organizationId, name: user.organizationName ?? user.organizationType, type: user.organizationType }
      : null;

    res.json({
      accessToken,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      user: {
        id: user.id, name: user.name, email: user.email, phone: user.phone ?? null, kind: user.kind,
        organization: org,
        permissions,
      },
    });
  },

  async logout(req: Request, res: Response) {
    const refreshToken = parseCookies(req.headers.cookie).scms_refresh ?? req.body?.refreshToken;
    if (typeof refreshToken === 'string') {
      await authModel.revokeSessionByRefreshToken(refreshToken);
    }
    res.clearCookie('scms_refresh', { path: '/api/v1/auth' });
    res.status(204).end();
  },

  me(req: Request, res: Response) {
    const user = req.user;
    res.json({ id: user.id, email: user.email, kind: user.kind, organizationId: user.organizationId, permissions: user.permissions ?? [] });
  },

  async registerCustomer(req: Request, res: Response) {
    const { name, email, password } = customerRegisterSchema.parse(req.body);
    if (await authModel.emailTaken(email)) {
      const err: any = new Error('An account with this email already exists. Sign in instead.');
      err.statusCode = 409; err.isOperational = true; err.code = 'email_taken';
      throw err;
    }
    const id = crypto.randomUUID();
    const passwordHash = await hashPassword(password);
    // Customer is auto-approved; not verified until email confirmed
    await authModel.createCustomer(id, name, email, passwordHash, true, false);
    // Generate email verification token
    const token = signEmailVerificationToken(id, email);
    const tokenHash = createHash('sha256').update(token).digest('hex');
    await authModel.setVerificationToken(id, tokenHash);
    // Email is best-effort
    try {
      await sendVerifyEmail(email, token, name);
    } catch {
      // Email delivery failure should not block registration
    }
    res.status(201).json({
      status: 'pending',
      emailVerificationRequired: true,
    });
  },

  async registerOrganization(req: Request, res: Response) {
    const { organization, admin } = organizationRegisterSchema.parse(req.body);
    if (await organizationModel.panVatTaken(organization.panVat)) {
      const err: any = new Error('An organization with this PAN or VAT number is already registered.');
      err.statusCode = 409; err.isOperational = true; err.code = 'pan_vat_taken';
      throw err;
    }
    if (await authModel.emailTaken(admin.email)) {
      const err: any = new Error('An account with this email already exists. Sign in instead.');
      err.statusCode = 409; err.isOperational = true; err.code = 'email_taken';
      throw err;
    }
    const orgId = crypto.randomUUID();
    const userId = crypto.randomUUID();
    const passwordHash = await hashPassword(admin.password);

    await organizationModel.create(orgId, organization.name, organization.type, organization.panVat,
      organization.mobile ?? null, organization.address ?? {});
    // Org admin is not verified until they verify email; not approved until org is approved
    await pool.query(
      `INSERT INTO users (id, name, email, password_hash, kind, organization_id, permissions, approved, verified, active, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, false, false, true, NOW(), NOW())`,
      [userId, admin.name, admin.email.toLowerCase(), passwordHash, 'org_admin', orgId, JSON.stringify(DEFAULT_ORG_ADMIN_PERMISSIONS)],
    );

    // Generate email verification token for the org admin
    const token = signEmailVerificationToken(userId, admin.email);
    const tokenHash = createHash('sha256').update(token).digest('hex');
    await authModel.setVerificationToken(userId, tokenHash);
    // Email is best-effort: do not fail registration if SMTP is unavailable
    try {
      await sendVerifyEmail(admin.email, token, admin.name);
    } catch {
      // Email delivery failure should not block account creation
    }

    res.status(201).json({
      status: 'pending',
      emailVerificationRequired: true,
    });
  },
};


