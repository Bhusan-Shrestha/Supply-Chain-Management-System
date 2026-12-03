import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { passwordController, resetRequestTimestamps } from './password.controller.js';
import { authModel } from '../models/auth.model.js';

// Use vi.hoisted so mock objects exist before vi.mock factories are hoisted.
const mockFindByEmail = vi.hoisted(() => vi.fn());
const mockSetResetToken = vi.hoisted(() => vi.fn());
const mockSendPasswordReset = vi.hoisted(() => vi.fn());

vi.mock('../models/auth.model.js', () => ({
  authModel: {
    findByEmail: mockFindByEmail,
    setResetToken: mockSetResetToken,
  },
}));
vi.mock('../utils/mail.js', () => ({
  sendPasswordReset: mockSendPasswordReset,
}));

function makeReq(overrides: any = {}): Request & { body?: any } {
  return { body: {}, ...overrides } as any;
}

function makeRes(): Response & { statusCode?: number; body?: any; jsonCalls: any[]; statusCalls: number[] } {
  const res: any = {
    jsonCalls: [],
    statusCalls: [],
  };
  res.status = vi.fn((code: number) => {
    res.statusCalls.push(code);
    return res;
  });
  res.json = vi.fn((body: any) => {
    res.jsonCalls.push(body);
    res.body = body;
    return res;
  });
  res.statusCode = 200;
  return res;
}

const EMAIL = 'user@example.com';
const USER = {
  id: 'user-1',
  email: EMAIL,
  kind: 'org_admin',
  organizationId: 'org-1',
  verified: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  // Reset the in-memory rate limiter between tests
  resetRequestTimestamps.clear();
  mockFindByEmail.mockResolvedValue(USER);
  mockSetResetToken.mockResolvedValue(undefined);
  mockSendPasswordReset.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('passwordController.forgotPassword — rate limiting', () => {
  it('allows up to 3 reset requests per hour per email', async () => {
    const req1 = makeReq({ body: { email: EMAIL } });
    const res1 = makeRes();
    await passwordController.forgotPassword(req1, res1);
    expect(res1.statusCode).toBe(200);

    const req2 = makeReq({ body: { email: EMAIL } });
    const res2 = makeRes();
    await passwordController.forgotPassword(req2, res2);
    expect(res2.statusCode).toBe(200);

    const req3 = makeReq({ body: { email: EMAIL } });
    const res3 = makeRes();
    await passwordController.forgotPassword(req3, res3);
    expect(res3.statusCode).toBe(200);

    expect(mockFindByEmail).toHaveBeenCalledTimes(3);
    expect(mockSendPasswordReset).toHaveBeenCalledTimes(3);
  });

  it('rejects the 4th reset request within the hour with 429', async () => {
    // First 3 succeed
    for (let i = 0; i < 3; i++) {
      const req = makeReq({ body: { email: EMAIL } });
      const res = makeRes();
      await passwordController.forgotPassword(req, res);
      expect(res.statusCode).toBe(200);
    }

    // 4th should be rate limited
    const req4 = makeReq({ body: { email: EMAIL } });
    const res4 = makeRes();

    await expect(passwordController.forgotPassword(req4, res4)).rejects.toMatchObject({
      statusCode: 429,
      code: 'reset_request_rate_limited',
    });

    // No email should have been sent for the 4th request
    expect(mockSendPasswordReset).toHaveBeenCalledTimes(3);
  });

  it('is case-insensitive for email rate limiting', async () => {
    // Use 3 requests with different casing
    for (const email of [EMAIL, 'User@Example.COM', 'USER@example.com']) {
      const req = makeReq({ body: { email } });
      const res = makeRes();
      await passwordController.forgotPassword(req, res);
      expect(res.statusCode).toBe(200);
    }

    // 4th with any casing should be rate limited
    const req4 = makeReq({ body: { email: 'USER@EXAMPLE.COM' } });
    const res4 = makeRes();
    await expect(passwordController.forgotPassword(req4, res4)).rejects.toMatchObject({
      statusCode: 429,
      code: 'reset_request_rate_limited',
    });
  });

  it('does not rate limit different emails independently', async () => {
    // 3 requests for email A
    for (let i = 0; i < 3; i++) {
      const req = makeReq({ body: { email: 'a@example.com' } });
      const res = makeRes();
      await passwordController.forgotPassword(req, res);
      expect(res.statusCode).toBe(200);
    }

    // email B should still work
    const reqB = makeReq({ body: { email: 'b@example.com' } });
    const resB = makeRes();
    await passwordController.forgotPassword(reqB, resB);
    expect(resB.statusCode).toBe(200);
  });

  it('sends reset email when under the limit', async () => {
    const req = makeReq({ body: { email: EMAIL } });
    const res = makeRes();

    await passwordController.forgotPassword(req, res);

    expect(mockSendPasswordReset).toHaveBeenCalledWith(EMAIL, expect.any(String), USER.name);
    expect(res.body.message).toBe('Password reset link sent.');
  });

  it('does not reveal whether email exists when not found', async () => {
    mockFindByEmail.mockResolvedValue(null);

    const req = makeReq({ body: { email: 'nonexistent@example.com' } });
    const res = makeRes();

    await passwordController.forgotPassword(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.message).toBe('If the account exists, a reset link has been sent.');
    expect(mockSendPasswordReset).not.toHaveBeenCalled();
  });
});
