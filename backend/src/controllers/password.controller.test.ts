import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { passwordController } from './password.controller.js';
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
  mockFindByEmail.mockResolvedValue(USER);
  mockSetResetToken.mockResolvedValue(undefined);
  mockSendPasswordReset.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('passwordController.forgotPassword', () => {
  it('sends reset email when user exists and is verified', async () => {
    const req = makeReq({ body: { email: EMAIL } });
    const res = makeRes();

    await passwordController.forgotPassword(req, res);

    expect(mockSendPasswordReset).toHaveBeenCalledWith(EMAIL, expect.any(String), USER.name);
    expect(res.body.message).toBe('If the account exists, a reset link has been sent.');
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

  it('gives an unverified account the same answer and no reset link', async () => {
    mockFindByEmail.mockResolvedValue({ ...USER, verified: false });

    const req = makeReq({ body: { email: EMAIL } });
    const res = makeRes();

    await passwordController.forgotPassword(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.message).toBe('If the account exists, a reset link has been sent.');
    expect(mockSendPasswordReset).not.toHaveBeenCalled();
  });
});
