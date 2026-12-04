import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Request, Response } from 'express';
import { authController } from './auth.controller.js';
import { authModel } from '../models/auth.model.js';
import { organizationModel } from '../models/organization.model.js';
import { hashPassword, sha256, comparePassword } from '../utils/crypto.js';

// Hoisted mocks.
const mockFindByEmail = vi.hoisted(() => vi.fn());
const mockCreateSession = vi.hoisted(() => vi.fn());
const mockCreateCustomer = vi.hoisted(() => vi.fn());
const mockResetFailedAttempts = vi.hoisted(() => vi.fn());
const mockRecordFailedAttempt = vi.hoisted(() => vi.fn());
const mockCreateLoginChallenge = vi.hoisted(() => vi.fn());
const mockGetPermissions = vi.hoisted(() => vi.fn());
const mockUpdateSessionRefreshToken = vi.hoisted(() => vi.fn());
const mockRevokeSessionByRefreshToken = vi.hoisted(() => vi.fn());
const mockRevokeAllSessions = vi.hoisted(() => vi.fn());
const mockFindSession = vi.hoisted(() => vi.fn());
const mockFindById = vi.hoisted(() => vi.fn());
const mockEmailTaken = vi.hoisted(() => vi.fn());
const mockPanVatTaken = vi.hoisted(() => vi.fn());
const mockSetVerificationToken = vi.hoisted(() => vi.fn());
const mockCreateOrgAdmin = vi.hoisted(() => vi.fn());
const mockOrgCreate = vi.hoisted(() => vi.fn());
const mockSignAccessToken = vi.hoisted(() => vi.fn(async () => 'access-token-123'));
const mockSignRefreshToken = vi.hoisted(() => vi.fn(async () => 'refresh-token-456'));

vi.mock('../models/auth.model.js', () => ({
  authModel: {
    findByEmail: mockFindByEmail,
    createSession: mockCreateSession,
    createCustomer: mockCreateCustomer,
    resetFailedAttempts: mockResetFailedAttempts,
    recordFailedAttempt: mockRecordFailedAttempt,
    createLoginChallenge: mockCreateLoginChallenge,
    getPermissions: mockGetPermissions,
    updateSessionRefreshToken: mockUpdateSessionRefreshToken,
    revokeSessionByRefreshToken: mockRevokeSessionByRefreshToken,
    revokeAllSessions: mockRevokeAllSessions,
    findSession: mockFindSession,
    findById: mockFindById,
    emailTaken: mockEmailTaken,
    createOrgAdmin: mockCreateOrgAdmin,
    setVerificationToken: mockSetVerificationToken,
  },
}));

vi.mock('../models/organization.model.js', () => ({
  organizationModel: {
    panVatTaken: mockPanVatTaken,
    create: mockOrgCreate,
  },
}));

vi.mock('../db/postgres.js', () => ({
  pool: { query: vi.fn() },
}));

vi.mock('../utils/crypto.js', () => ({
  hashPassword: vi.fn(async (pw: string) => `hash:${pw}`),
  comparePassword: vi.fn(async (pw: string, hash: string) => hash === `hash:${pw}`),
  sha256: vi.fn((value: string) => `sha256:${value}`),
}));

vi.mock('../utils/jwt.js', () => ({
  signAccessToken: mockSignAccessToken,
  signRefreshToken: mockSignRefreshToken,
  signEmailVerificationToken: vi.fn(async () => 'verify-token'),
  verifyEmailVerificationToken: vi.fn(() => ({ payload: { sub: 'user-1', type: 'email_verification' } })),
  signPasswordResetToken: vi.fn(async () => 'reset-token'),
  verifyPasswordResetToken: vi.fn(() => ({ payload: { sub: 'user-1', type: 'password_reset' } })),
}));

vi.mock('../utils/mail.js', () => ({
  sendVerifyEmail: vi.fn(),
}));

function makeReq(overrides: any = {}): Request & { headers?: Record<string, string>; body?: any; user?: any } {
  return {
    headers: {},
    body: {},
    user: undefined,
    ...overrides,
  } as any;
}

function makeRes(): Response & { statusCode?: number; body?: any; jsonCalls: any[]; statusCalls: number[]; cookieCalls: any[]; clearCookieCalls: string[] } {
  const res: any = {
    jsonCalls: [],
    statusCalls: [],
    cookieCalls: [],
    clearCookieCalls: [],
  };
  res.status = vi.fn((code: number) => {
    res.statusCalls.push(code);
    return res;
  });
  res.json = vi.fn((body: any) => {
    res.jsonCalls.push(body);
    res.body = body;
    res.statusCode = res.statusCode || 200;
    return res;
  });
  res.cookie = vi.fn((_name: string, _value: string, _opts: any) => {
    res.cookieCalls.push({ name: _name, value: _value, opts: _opts });
    return res;
  });
  res.clearCookie = vi.fn((_name: string, _opts: any) => {
    res.clearCookieCalls.push(_name);
    return res;
  });
  res.end = vi.fn(() => res);
  res.statusCode = 200;
  return res;
}

const USER_ID = '11111111-1111-4111-8111-111111111111';
const ORG_ID = '22222222-2222-4222-8222-222222222222';
const SESSION_ID = '33333333-3333-4333-8333-333333333333';

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('authController.login', () => {
  it('rejects a deactivated user', async () => {
    mockFindByEmail.mockResolvedValue({ id: USER_ID, active: false });
    const res = makeRes();
    await expect(
      authController.login(makeReq({ body: { email: 'a@b.com', password: 'pw' } }), res),
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  it('rejects a locked user', async () => {
    mockFindByEmail.mockResolvedValue({
      id: USER_ID, active: true, locked: true, locked_until: new Date(Date.now() + 60000).toISOString(),
    });
    const res = makeRes();
    await expect(
      authController.login(makeReq({ body: { email: 'a@b.com', password: 'pw' } }), res),
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  it('records failed attempt and rejects on wrong password', async () => {
    mockFindByEmail.mockResolvedValue({
      id: USER_ID, active: true, locked: false, approved: true, verified: true,
      passwordHash: await hashPassword('correct'),
    });
    const res = makeRes();
    await expect(
      authController.login(makeReq({ body: { email: 'a@b.com', password: 'wrong' } }), res),
    ).rejects.toMatchObject({ statusCode: 401 });
    expect(mockRecordFailedAttempt).toHaveBeenCalledWith(USER_ID);
  });

  it('issues a 2FA challenge when two-factor is enabled', async () => {
    mockFindByEmail.mockResolvedValue({
      id: USER_ID, active: true, locked: false, approved: true, verified: true,
      twoFactorEnabled: true, passwordHash: await hashPassword('correct'),
      organizationType: 'manufacturer',
    });
    const res = makeRes();
    await authController.login(
      makeReq({ body: { email: 'a@b.com', password: 'correct', rememberMe: true } }),
      res,
    );
    expect(res.body.status).toBe('2fa_required');
    expect(mockCreateLoginChallenge).toHaveBeenCalled();
  });

  it('issues tokens on successful login', async () => {
    mockFindByEmail.mockResolvedValue({
      id: USER_ID, active: true, locked: false, approved: true, verified: true,
      twoFactorEnabled: false, passwordHash: await hashPassword('correct'),
      email: 'a@b.com', kind: 'org_admin', organizationId: ORG_ID,
    });
    mockGetPermissions.mockResolvedValue(['product.view']);
    mockCreateSession.mockResolvedValue(SESSION_ID);

    const res = makeRes();
    await authController.login(
      makeReq({ body: { email: 'a@b.com', password: 'correct' } }),
      res,
    );
    expect(res.statusCode).toBe(200);
    expect(res.body.accessToken).toBeDefined();
    expect(mockCreateSession).toHaveBeenCalledWith(USER_ID, false);
    expect(mockUpdateSessionRefreshToken).toHaveBeenCalledWith(SESSION_ID, expect.any(String));
    expect(res.cookieCalls.some((c: any) => c.name === 'scms_refresh')).toBe(true);
  });
});

describe('authController.logout', () => {
  it('revokes the refresh token session on logout', async () => {
    const refreshToken = 'refresh-token-123';
    await authController.logout(
      makeReq({ headers: { cookie: `scms_refresh=${refreshToken}` } }),
      makeRes(),
    );
    expect(mockRevokeSessionByRefreshToken).toHaveBeenCalledWith(refreshToken);
  });

  it('clears the refresh cookie on logout', async () => {
    const res = makeRes();
    await authController.logout(makeReq(), res);
    expect(res.clearCookieCalls).toContain('scms_refresh');
  });
});

describe('authController.me', () => {
  it('returns the current user session', async () => {
    const req = makeReq({
      user: { id: USER_ID, email: 'a@b.com', kind: 'org_admin', organizationId: ORG_ID, permissions: ['product.view'] },
    });
    const res = makeRes();
    await authController.me(req, res);
    expect(res.json).toHaveBeenCalledWith({
      id: USER_ID, email: 'a@b.com', kind: 'org_admin', organizationId: ORG_ID, permissions: ['product.view'],
    });
  });
});

describe('authController.registerCustomer', () => {
  it('creates a customer account', async () => {
    mockEmailTaken.mockResolvedValue(false);
    mockCreateCustomer.mockResolvedValue(undefined);
    const res = makeRes();
    await authController.registerCustomer(
      makeReq({ body: { name: 'New User', email: 'new@example.com', mobile: '9876543210', password: 'SecurePass123!' } }),
      res,
    );
    expect(res.statusCalls).toContain(201);
    expect(mockCreateCustomer).toHaveBeenCalledWith(
      expect.any(String), 'New User', 'new@example.com', expect.any(String),
    );
  });

  it('rejects when email is already taken', async () => {
    mockEmailTaken.mockResolvedValue(true);
    await expect(
      authController.registerCustomer(
        makeReq({ body: { name: 'New User', email: 'taken@example.com', mobile: '9876543210', password: 'SecurePass123!' } }),
        makeRes(),
      ),
    ).rejects.toMatchObject({ statusCode: 409, code: 'email_taken' });
  });
});

describe('authController.registerOrganization', () => {
  it('creates an organization and org admin user', async () => {
    mockPanVatTaken.mockResolvedValue(false);
    mockEmailTaken.mockResolvedValue(false);
    mockOrgCreate.mockResolvedValue(undefined);
    const res = makeRes();
    await authController.registerOrganization(
      makeReq({
        body: {
          organization: { name: 'Acme', type: 'manufacturer', panVat: 'SCMS-ACME' },
          admin: { name: 'Admin', email: 'admin@acme.com', mobile: '9876543210', password: 'SecurePass123!' },
        },
      }),
      res,
    );
    expect(res.statusCalls).toContain(201);
    expect(mockOrgCreate).toHaveBeenCalled();
    expect(mockSetVerificationToken).toHaveBeenCalled();
  });

  it('rejects when PAN/VAT is already taken', async () => {
    mockPanVatTaken.mockResolvedValue(true);
    await expect(
      authController.registerOrganization(
        makeReq({
          body: {
            organization: { name: 'Acme', type: 'manufacturer', panVat: 'SCMS-ACME' },
            admin: { name: 'Admin', email: 'admin@acme.com', mobile: '9876543210', password: 'SecurePass123!' },
          },
        }),
        makeRes(),
      ),
    ).rejects.toMatchObject({ statusCode: 409, code: 'pan_vat_taken' });
  });
});
