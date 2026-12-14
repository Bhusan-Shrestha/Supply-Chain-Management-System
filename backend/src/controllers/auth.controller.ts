// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { createHash, randomUUID, randomBytes } from 'node:crypto';
import { sha256 } from '../utils/crypto.js';
import { verifyGoogleCredential } from '../utils/google.js';
import type { DbUser } from '../types/db.types.js';
import { authModel } from '../models/auth.model.js';
import { organizationModel } from '../models/organization.model.js';
import { jwt, signAccessToken, signRefreshToken, signEmailVerificationToken } from '../utils/jwt.js';
import { comparePassword, hashPassword } from '../utils/crypto.js';
import { sendVerifyEmail } from '../utils/mail.js';
import { ORGANIZATION_PERMISSIONS } from '../utils/permissions.js';
import { config } from '../config/index.js';
import { z } from 'zod';

const crypto = { randomUUID };

let cachedDummyHash: Promise<string> | undefined;
const dummyHash = () => (cachedDummyHash ??= hashPassword('not-a-real-password'));

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  rememberMe: z.boolean().optional(),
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
  googleCredential: z.string().max(4096).optional(),
});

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

async function startSession(res: Response, user: DbUser, rememberMe: boolean) {
  await authModel.resetFailedAttempts(user.id);

  const permissions = await authModel.getPermissions(user.id);
  const sessionId = await authModel.createSession(user.id, rememberMe);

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
}

async function googleProfile(credential: string) {
  if (!config.GOOGLE_CLIENT_ID) throw Object.assign(new Error('Google sign-in is not enabled'), { statusCode: 404, isOperational: true });
  return verifyGoogleCredential(credential, config.GOOGLE_CLIENT_ID);
}

/** For accounts that sign in with Google. "Forgot password" sets a real one if they want it. */
const unusablePassword = () => hashPassword(randomBytes(32).toString('base64url'));

export const authController = {
  async login(req: Request, res: Response) {
    const { email, password, rememberMe } = loginSchema.parse(req.body);
    const user = await authModel.findByEmail(email);

    // Always run one password check, so an unknown email takes as long as a wrong password
    // and the answer never says which of the two it was.
    const hash = user?.passwordHash ?? (await dummyHash());
    const valid = await comparePassword(password, hash);
    if (!user || !user.passwordHash || !valid) {
      if (user && !user.locked && !(user.lockedUntil && new Date(user.lockedUntil) > new Date())) {
        await authModel.recordFailedAttempt(user.id);
      }
      throw Object.assign(new Error('Invalid credentials'), { statusCode: 401, isOperational: true, code: 'invalid_credentials' });
    }

    // Account state is revealed only to someone who knows the password.
    if (!user.active) throw Object.assign(new Error('Account deactivated'), { statusCode: 401, isOperational: true, code: 'account_deactivated' });
    if (user.locked || (user.lockedUntil && new Date(user.lockedUntil) > new Date())) {
      throw Object.assign(new Error('Account locked'), { statusCode: 401, isOperational: true, code: 'account_locked' });
    }
    if (!user.verified) {
      const err: any = new Error('Email not verified. Request a verification email instead.');
      err.statusCode = 401;
      err.isOperational = true;
      err.code = 'email_not_verified';
      throw err;
    }
    await startSession(res, user, rememberMe ?? false);
  },

  /** The client ID the sign-in button needs; null when Google sign-in is off. */
  async googleConfig(_req: Request, res: Response) {
    res.json({ clientId: config.GOOGLE_CLIENT_ID ?? null });
  },

  async googleSignIn(req: Request, res: Response) {
    const { credential, rememberMe } = z.object({ credential: z.string().min(1).max(4096), rememberMe: z.boolean().optional() }).parse(req.body);
    const { email } = await googleProfile(credential);
    const user = await authModel.findByEmail(email);
    if (!user) throw Object.assign(new Error('No account uses this Google email. Create an account first.'), { statusCode: 404, isOperational: true, code: 'google_no_account' });
    if (!user.active) throw Object.assign(new Error('Account deactivated'), { statusCode: 401, isOperational: true, code: 'account_deactivated' });
    if (user.locked || (user.lockedUntil && new Date(user.lockedUntil) > new Date())) {
      throw Object.assign(new Error('Account locked'), { statusCode: 401, isOperational: true, code: 'account_locked' });
    }
    // Someone else could have registered this email and be waiting for its owner: drop their password.
    if (!user.verified) await authModel.claimUnverified(user.id, await unusablePassword());
    await startSession(res, user, rememberMe ?? false);
  },

  async refresh(req: Request, res: Response) {
    const token = parseCookies(req.headers.cookie).scms_refresh ?? req.body?.refreshToken;
    if (!token) throw Object.assign(new Error('Authentication required'), { statusCode: 401, isOperational: true, code: 'authentication_required' });

    let payload: any;
    try {
      payload = jwt.verifyToken(token);
    } catch {
      throw Object.assign(new Error('Invalid or expired session'), { statusCode: 401, isOperational: true, code: 'invalid_session' });
    }
    if (payload.payload.type !== 'refresh') {
      throw Object.assign(new Error('Invalid session'), { statusCode: 401, isOperational: true, code: 'invalid_session' });
    }
    const userId = payload.payload.sub;
    const sessionId = payload.payload.sid;

    const session = await authModel.findSession(sessionId, userId);
    if (!session) throw Object.assign(new Error('Invalid session'), { statusCode: 401, isOperational: true, code: 'invalid_session' });

    // Rotate in ONE statement: the swap only succeeds for the holder of the current token, so two
    // simultaneous refreshes cannot both win. A token that no longer matches was already used
    // (stolen or replayed), so the whole session family is revoked -- except inside a short grace
    // window, where it is almost certainly the same browser retrying after a lost response.
    const newRefreshToken = signRefreshToken(userId, sessionId);
    const rotated = await authModel.rotateRefreshToken(sessionId, sha256(token), newRefreshToken);
    if (!rotated) {
      // Inside the grace window the other request already set the new cookie; just issue an access token.
      if (!(await authModel.wasRecentlyRotated(sessionId, sha256(token)))) {
        await authModel.revokeAllSessions(userId);
        throw Object.assign(new Error('Refresh token reuse detected — all sessions revoked'), {
          statusCode: 401, isOperational: true, code: 'refresh_token_reuse',
        });
      }
    }

    const user = await authModel.findById(userId);
    if (!user || !user.active || !user.verified || user.locked
      || (user.lockedUntil && new Date(user.lockedUntil) > new Date())) {
      throw Object.assign(new Error('Account is not available'), { statusCode: 401, isOperational: true, code: 'account_unavailable' });
    }

    const permissions = await authModel.getPermissions(user.id);
    const accessToken = signAccessToken(user.id, user.email, user.kind, user.organizationId, sessionId, permissions);

    const isSecure = config.NODE_ENV === 'production';
    if (rotated) {
      res.cookie('scms_refresh', newRefreshToken, {
        httpOnly: true, secure: isSecure, sameSite: 'lax', path: '/api/v1', maxAge: 7 * 24 * 60 * 60 * 1000,
      });
    }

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
    res.clearCookie('scms_refresh', { path: '/api/v1' });
    res.status(204).end();
  },


  async registerOrganization(req: Request, res: Response) {
    const { organization, admin, googleCredential } = organizationRegisterSchema.parse(req.body);
    const google = googleCredential ? await googleProfile(googleCredential) : null;
    if (google && google.email !== admin.email.toLowerCase()) {
      throw Object.assign(new Error('Use the email address of the Google account you chose'), { statusCode: 400, isOperational: true, code: 'google_email_mismatch' });
    }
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
    const passwordHash = google ? await unusablePassword() : await hashPassword(admin.password);

    await organizationModel.create(orgId, organization.name, organization.type, organization.panVat,
      organization.mobile ?? null, organization.address ?? {});
    // Org admin is not verified until they verify email; not approved until org is approved
    await authModel.createOrgUser(userId, orgId, admin.name, admin.email, passwordHash, ORGANIZATION_PERMISSIONS, organization.type, Boolean(google), admin.mobile);

    if (google) return void res.status(201).json({ status: 'pending', emailVerificationRequired: false });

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


