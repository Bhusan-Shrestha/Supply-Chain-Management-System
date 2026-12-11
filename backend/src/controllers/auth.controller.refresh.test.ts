import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { authController } from './auth.controller.js';
import { authModel } from '../models/auth.model.js';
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
    createSession: vi.fn(),
    getPermissions: vi.fn(),
    findByEmail: vi.fn(),
    findById: vi.fn(),
    resetFailedAttempts: vi.fn(),
    recordFailedAttempt: vi.fn(),
    rotateRefreshToken: vi.fn(),
    wasRecentlyRotated: vi.fn(),
  },
}));

const mockFindSession = vi.mocked(authModel.findSession);
const mockRevokeAllSessions = vi.mocked(authModel.revokeAllSessions);
const mockRevokeSessionByRefreshToken = vi.mocked(authModel.revokeSessionByRefreshToken);
const mockUpdateSessionRefreshToken = vi.mocked(authModel.updateSessionRefreshToken);
const mockCreateSession = vi.mocked(authModel.createSession);
const mockGetPermissions = vi.mocked(authModel.getPermissions);
const mockFindByEmail = vi.mocked(authModel.findByEmail);
const mockFindById = vi.mocked(authModel.findById);
const mockRotate = vi.mocked(authModel.rotateRefreshToken);
const mockRecent = vi.mocked(authModel.wasRecentlyRotated);

import { signRefreshToken } from '../utils/jwt.js';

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
  return signRefreshToken(sub, sid);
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
    kind: 'manufacturer',
    organizationId: ORG_ID,
    active: true,
    verified: true,
    locked: false,
    lockedUntil: null,
  });
  mockCreateSession.mockResolvedValue(SESSION_ID);
  mockRotate.mockResolvedValue(true);
  mockRecent.mockResolvedValue(false);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('authController.refresh — rotation and reuse detection', () => {
  const cookieFor = (token: string) => makeReq({ headers: { cookie: `scms_refresh=${token}` } });

  it('rotates the token atomically and sets the new cookie', async () => {
    mockFindSession.mockResolvedValue({ id: SESSION_ID, userId: USER_ID } as any);
    const res = makeRes();

    await authController.refresh(cookieFor(signToken(USER_ID, SESSION_ID)), res);

    expect(mockRotate).toHaveBeenCalledWith(SESSION_ID, expect.any(String), expect.any(String));
    expect(mockRevokeAllSessions).not.toHaveBeenCalled();
    expect(res.body.accessToken).toBeDefined();
    expect(res.cookieCalls.some((c: any) => c.name === 'scms_refresh')).toBe(true);
  });

  it('revokes every session when an already-used token is replayed', async () => {
    mockFindSession.mockResolvedValue({ id: SESSION_ID, userId: USER_ID } as any);
    mockRotate.mockResolvedValue(false);
    mockRecent.mockResolvedValue(false);

    await expect(authController.refresh(cookieFor(signToken(USER_ID, SESSION_ID)), makeRes())).rejects.toMatchObject({
      statusCode: 401,
      code: 'refresh_token_reuse',
    });
    expect(mockRevokeAllSessions).toHaveBeenCalledWith(USER_ID);
  });

  it('does not revoke when the same browser retries inside the grace window, and sets no cookie', async () => {
    mockFindSession.mockResolvedValue({ id: SESSION_ID, userId: USER_ID } as any);
    mockRotate.mockResolvedValue(false);
    mockRecent.mockResolvedValue(true);
    const res = makeRes();

    await authController.refresh(cookieFor(signToken(USER_ID, SESSION_ID)), res);

    expect(mockRevokeAllSessions).not.toHaveBeenCalled();
    expect(res.body.accessToken).toBeDefined();
    expect(res.cookieCalls).toHaveLength(0);
  });

  it('rejects a token that is not a refresh token (for example an access token)', async () => {
    const { signAccessToken } = await import('../utils/jwt.js');
    const accessToken = signAccessToken(USER_ID, 'a@b.c', 'manufacturer', ORG_ID, SESSION_ID, []);

    await expect(authController.refresh(cookieFor(accessToken), makeRes())).rejects.toMatchObject({ statusCode: 401 });
    expect(mockRotate).not.toHaveBeenCalled();
  });

  it('answers 401, not 500, for a garbage token', async () => {
    await expect(authController.refresh(cookieFor('not-a-jwt'), makeRes())).rejects.toMatchObject({ statusCode: 401 });
  });

  it('throws 401 when no session found', async () => {
    mockFindSession.mockResolvedValue(null);
    await expect(authController.refresh(cookieFor(signToken(USER_ID, SESSION_ID)), makeRes())).rejects.toMatchObject({ statusCode: 401 });
  });

  it('throws 401 when no refresh token provided', async () => {
    await expect(authController.refresh(makeReq({ headers: {} }), makeRes())).rejects.toMatchObject({ statusCode: 401 });
  });

  it('rejects refresh when the account has been deactivated', async () => {
    mockFindSession.mockResolvedValue({ id: SESSION_ID, userId: USER_ID } as any);
    mockFindById.mockResolvedValue({ id: USER_ID, active: false } as any);

    await expect(authController.refresh(cookieFor(signToken(USER_ID, SESSION_ID)), makeRes())).rejects.toMatchObject({ statusCode: 401 });
  });
});

describe('authController.login', () => {
  it('gives the same answer for an unknown email and a wrong password', async () => {
    mockFindByEmail.mockResolvedValue(null);
    const unknown = await authController.login(
      makeReq({ body: { email: 'nobody@example.com', password: 'whatever-password' } }), makeRes(),
    ).catch((e) => e);

    mockFindByEmail.mockResolvedValue({
      id: USER_ID, active: true, verified: false, locked: false, passwordHash: await hashPassword('right-password-1'),
    } as any);
    const wrong = await authController.login(
      makeReq({ body: { email: 'admin@example.com', password: 'wrong-password' } }), makeRes(),
    ).catch((e) => e);

    expect(unknown).toMatchObject({ statusCode: 401, code: 'invalid_credentials' });
    expect(wrong).toMatchObject({ statusCode: 401, code: 'invalid_credentials' });
  });

  it('reveals "email not verified" only after the correct password', async () => {
    mockFindByEmail.mockResolvedValue({
      id: USER_ID, active: true, verified: false, locked: false, passwordHash: await hashPassword('right-password-1'),
    } as any);

    await expect(authController.login(
      makeReq({ body: { email: 'admin@example.com', password: 'right-password-1' } }), makeRes(),
    )).rejects.toMatchObject({ code: 'email_not_verified' });
    expect(mockGetPermissions).not.toHaveBeenCalled();
  });
});
