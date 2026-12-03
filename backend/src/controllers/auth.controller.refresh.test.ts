import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { authController } from './auth.controller.js';
import { authModel } from '../models/auth.model.js';
import { twoFactorController } from './twoFactor.controller.js';
import { hashPassword } from '../utils/crypto.js';

// Use vi.hoisted so mock objects exist before vi.mock factories are hoisted.
const mockQuery = vi.hoisted(() => vi.fn());

vi.mock('../db/postgres.js', () => ({
  pool: { query: mockQuery },
}));

vi.mock('../models/auth.model.js', () => ({
  authModel: {
    findSession: vi.fn(),
    revokeAllSessions: vi.fn(),
    revokeSessionByRefreshToken: vi.fn(),
    updateSessionRefreshToken: vi.fn(),
    createLoginChallenge: vi.fn(),
    findLoginChallenge: vi.fn(),
    consumeLoginChallenge: vi.fn(),
    createSession: vi.fn(),
    getPermissions: vi.fn(),
    findByEmail: vi.fn(),
    findById: vi.fn(),
    resetFailedAttempts: vi.fn(),
  },
}));

vi.mock('../utils/totp.js', () => ({
  generateSecret: vi.fn(),
  generateRecoveryCodes: vi.fn(),
  getAuthUrl: vi.fn(),
  verifyToken: vi.fn(() => true),
}));

const mockFindSession = vi.mocked(authModel.findSession);
const mockRevokeAllSessions = vi.mocked(authModel.revokeAllSessions);
const mockRevokeSessionByRefreshToken = vi.mocked(authModel.revokeSessionByRefreshToken);
const mockUpdateSessionRefreshToken = vi.mocked(authModel.updateSessionRefreshToken);
const mockCreateLoginChallenge = vi.mocked(authModel.createLoginChallenge);
const mockFindLoginChallenge = vi.mocked(authModel.findLoginChallenge);
const mockConsumeLoginChallenge = vi.mocked(authModel.consumeLoginChallenge);
const mockCreateSession = vi.mocked(authModel.createSession);
const mockGetPermissions = vi.mocked(authModel.getPermissions);
const mockFindByEmail = vi.mocked(authModel.findByEmail);
const mockFindById = vi.mocked(authModel.findById);

const JWT_SECRET = process.env.JWT_SECRET ?? 'change_this_jwt_secret_in_production';

function makeReq(overrides: any = {}): Request & { headers?: Record<string, string>; body?: any } {
  return {
    headers: {},
    body: {},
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

const SESSION_ID = 'session-1';
const USER_ID = 'user-1';
const ORG_ID = 'org-1';

function signToken(sub: string, sid: string): string {
  return jwt.sign({ sub, sid }, JWT_SECRET, { algorithm: 'HS256' });
}

beforeEach(() => {
  mockQuery.mockReset();
  vi.clearAllMocks();

  mockGetPermissions.mockResolvedValue(['product.view', 'order.view']);
  mockFindByEmail.mockResolvedValue({
    id: USER_ID,
    email: 'admin@example.com',
    kind: 'org_admin',
    organizationId: ORG_ID,
    active: true,
  });
  mockFindById.mockResolvedValue({
    id: USER_ID,
    email: 'admin@example.com',
    kind: 'org_admin',
    organizationId: ORG_ID,
    active: true,
    approved: true,
    verified: true,
    locked: false,
    lockedUntil: null,
  });
  mockCreateSession.mockResolvedValue(SESSION_ID);
  mockFindLoginChallenge.mockResolvedValue({ userId: USER_ID, rememberMe: true });
  mockConsumeLoginChallenge.mockResolvedValue({ userId: USER_ID, rememberMe: true });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('authController.refresh — reuse detection', () => {
  it('rotates tokens when presented token matches stored hash', async () => {
    const validToken = signToken(USER_ID, SESSION_ID);
    const storedHash = createHash('sha256').update(validToken).digest('hex');

    mockFindSession.mockResolvedValue({ id: SESSION_ID, user_id: USER_ID, refreshTokenHash: storedHash });

    const req = makeReq({ headers: { cookie: `scms_refresh=${validToken}` } });
    const res = makeRes();

    await authController.refresh(req, res);

    expect(mockUpdateSessionRefreshToken).toHaveBeenCalledWith(SESSION_ID, expect.any(String));
    expect(mockRevokeAllSessions).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(200);
    expect(res.body.accessToken).toBeDefined();
    expect(res.cookieCalls.some((c: any) => c.name === 'scms_refresh')).toBe(true);
  });

  it('revokes all sessions and rejects when presented token does NOT match stored hash (reuse detected)', async () => {
    const oldToken = signToken(USER_ID, SESSION_ID);
    const storedHash = createHash('sha256').update(oldToken).digest('hex');

    mockFindSession.mockResolvedValue({ id: SESSION_ID, user_id: USER_ID, refreshTokenHash: storedHash });

    // Present a DIFFERENT token than what's stored (reuse/replay attack)
    const reusedToken = signToken(USER_ID, 'session-2');

    const req = makeReq({ headers: { cookie: `scms_refresh=${reusedToken}` } });
    const res = makeRes();

    await expect(authController.refresh(req, res)).rejects.toMatchObject({
      statusCode: 401,
      code: 'refresh_token_reuse',
    });

    expect(mockRevokeAllSessions).toHaveBeenCalledWith(USER_ID);
    expect(mockUpdateSessionRefreshToken).not.toHaveBeenCalled();
  });

  it('throws 401 when no session found', async () => {
    const validToken = signToken(USER_ID, SESSION_ID);

    mockFindSession.mockResolvedValue(null);

    const req = makeReq({ headers: { cookie: `scms_refresh=${validToken}` } });
    const res = makeRes();

    await expect(authController.refresh(req, res)).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it('throws 401 when no refresh token provided', async () => {
    const req = makeReq({ headers: {} });
    const res = makeRes();

    await expect(authController.refresh(req, res)).rejects.toMatchObject({
      statusCode: 401,
    });
  });
});

describe('authController.refresh — hash comparison edge cases', () => {
  it('detects reuse when stored hash is empty (placeholder never updated)', async () => {
    const validToken = signToken(USER_ID, SESSION_ID);

    mockFindSession.mockResolvedValue({ id: SESSION_ID, user_id: USER_ID, refreshTokenHash: '' });

    const req = makeReq({ headers: { cookie: `scms_refresh=${validToken}` } });
    const res = makeRes();

    // Empty stored hash won't match presented hash → reuse detected
    await expect(authController.refresh(req, res)).rejects.toMatchObject({
      statusCode: 401,
      code: 'refresh_token_reuse',
    });

    expect(mockRevokeAllSessions).toHaveBeenCalledWith(USER_ID);
  });

  it('allows refresh when stored hash matches exactly', async () => {
    const validToken = signToken(USER_ID, SESSION_ID);
    const storedHash = createHash('sha256').update(validToken).digest('hex');

    mockFindSession.mockResolvedValue({ id: SESSION_ID, user_id: USER_ID, refreshTokenHash: storedHash });

    const req = makeReq({ headers: { cookie: `scms_refresh=${validToken}` } });
    const res = makeRes();

    await authController.refresh(req, res);

    expect(mockUpdateSessionRefreshToken).toHaveBeenCalledWith(SESSION_ID, expect.any(String));
    expect(res.statusCode).toBe(200);
  });

  it('rejects refresh when the account has been deactivated', async () => {
    const validToken = signToken(USER_ID, SESSION_ID);
    const storedHash = createHash('sha256').update(validToken).digest('hex');
    mockFindSession.mockResolvedValue({ id: SESSION_ID, userId: USER_ID, refreshTokenHash: storedHash });
    mockFindById.mockResolvedValue({ id: USER_ID, active: false });

    await expect(authController.refresh(
      makeReq({ headers: { cookie: `scms_refresh=${validToken}` } }),
      makeRes(),
    )).rejects.toMatchObject({ statusCode: 401 });
    expect(mockUpdateSessionRefreshToken).not.toHaveBeenCalled();
  });
});

describe('authController.login and logout', () => {
  it('rejects a deactivated user before issuing any token', async () => {
    mockFindByEmail.mockResolvedValue({ id: USER_ID, active: false });

    await expect(authController.login(
      makeReq({ body: { email: 'admin@example.com', password: 'correct-password' } }),
      makeRes(),
    )).rejects.toMatchObject({ statusCode: 401 });
    expect(mockGetPermissions).not.toHaveBeenCalled();
  });

  it('issues a hashed short-lived 2FA challenge only after password verification', async () => {
    mockFindByEmail.mockResolvedValue({
      id: USER_ID,
      email: 'admin@example.com',
      kind: 'org_admin',
      organizationId: ORG_ID,
      active: true,
      approved: true,
      verified: true,
      locked: false,
      twoFactorEnabled: true,
      passwordHash: await hashPassword('correct-password'),
    });
    const res = makeRes();

    await authController.login(
      makeReq({ body: { email: 'admin@example.com', password: 'correct-password', rememberMe: true } }),
      res,
    );

    expect(res.body.status).toBe('2fa_required');
    expect(res.body.userId).toBeUndefined();
    expect(res.body.challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(mockCreateLoginChallenge).toHaveBeenCalledWith(
      USER_ID,
      expect.stringMatching(/^[a-f0-9]{64}$/),
      true,
    );
  });

  it('revokes the refresh token session on logout', async () => {
    const refreshToken = signToken(USER_ID, SESSION_ID);
    await authController.logout(
      makeReq({ headers: { cookie: `scms_refresh=${refreshToken}` } }),
      makeRes(),
    );
    expect(mockRevokeSessionByRefreshToken).toHaveBeenCalledWith(refreshToken);
  });

  it('rejects 2FA login for a deactivated user', async () => {
    const challenge = 'A'.repeat(43);
    mockFindLoginChallenge.mockResolvedValue({ userId: USER_ID, rememberMe: false });
    mockFindById.mockResolvedValue({ id: USER_ID, active: false });
    const req = makeReq({
      body: { challenge, token: '123456' },
    });

    await expect(twoFactorController.verifyLogin(req, makeRes())).rejects.toMatchObject({
      statusCode: 401,
    });
    expect(authModel.createSession).not.toHaveBeenCalled();
  });

  it('rejects the old userId-only 2FA login request', async () => {
    await expect(twoFactorController.verifyLogin(
      makeReq({ body: { userId: USER_ID, token: '123456' } }),
      makeRes(),
    )).rejects.toMatchObject({ name: 'ZodError' });
    expect(mockFindLoginChallenge).not.toHaveBeenCalled();
  });

  it('creates a session only after consuming a valid password-bound challenge', async () => {
    const challenge = 'A'.repeat(43);
    const challengeHash = createHash('sha256').update(challenge).digest('hex');
    mockFindById.mockResolvedValue({
      id: USER_ID,
      email: 'admin@example.com',
      kind: 'org_admin',
      organizationId: ORG_ID,
      active: true,
      approved: true,
      verified: true,
      locked: false,
      lockedUntil: null,
      twoFactorEnabled: true,
      twoFactorSecret: 'secret',
    });
    const res = makeRes();

    await twoFactorController.verifyLogin(
      makeReq({ body: { challenge, token: '123456' } }),
      res,
    );

    expect(mockFindLoginChallenge).toHaveBeenCalledWith(challengeHash);
    expect(mockConsumeLoginChallenge).toHaveBeenCalledWith(challengeHash);
    expect(mockCreateSession).toHaveBeenCalledWith(USER_ID, true);
    expect(res.body.status).toBe('authenticated');
  });
});
