import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Request, Response, NextFunction } from 'express';
import {
  authenticate, requireAuth, requirePermission, requireRole, notFound, errorHandler,
} from './auth.js';
import { jwt } from '../utils/jwt.js';

vi.mock('../utils/jwt.js', () => ({
  jwt: { verifyToken: vi.fn() },
}));

const mockVerify = vi.mocked(jwt.verifyToken);

function makeReq(overrides: Partial<Request> = {}): Request & { user?: any } {
  return { headers: {}, ...overrides } as Request & { user?: any };
}

function makeRes(): Response & { statusCode?: number; body?: any; headers?: Record<string, string> } {
  const res: any = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  res.getHeader = vi.fn().mockReturnValue(undefined);
  return res;
}

function makeNext(): NextFunction {
  return vi.fn() as unknown as NextFunction;
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('authenticate', () => {
  it('calls next() without setting user when no Authorization header', () => {
    const req = makeReq({ headers: {} });
    const res = makeRes();
    const next = makeNext();

    authenticate(req, res as any, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.user).toBeUndefined();
    expect(mockVerify).not.toHaveBeenCalled();
  });

  it('calls next() without setting user when header is not Bearer', () => {
    const req = makeReq({ headers: { authorization: 'Basic abc123' } });
    const res = makeRes();
    const next = makeNext();

    authenticate(req, res as any, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.user).toBeUndefined();
    expect(mockVerify).not.toHaveBeenCalled();
  });

  it('sets req.user on valid token', () => {
    mockVerify.mockReturnValue({ payload: { sub: 'u1', email: 'a@b.com', kind: 'org_admin', org: 'o1', orgType: 'retailer', permissions: ['order.view'] } });
    const req = makeReq({ headers: { authorization: 'Bearer valid.token' } });
    const res = makeRes();
    const next = makeNext();

    authenticate(req, res as any, next);

    expect(mockVerify).toHaveBeenCalledWith('valid.token');
    expect(req.user).toEqual({
      id: 'u1', email: 'a@b.com', kind: 'org_admin', organizationId: 'o1',
      organizationType: 'retailer', permissions: ['order.view'],
    });
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('treats invalid token as unauthenticated and still calls next', () => {
    mockVerify.mockImplementation(() => { throw new Error('invalid'); });
    const req = makeReq({ headers: { authorization: 'Bearer bad.token' } });
    const res = makeRes();
    const next = makeNext();

    authenticate(req, res as any, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.user).toBeUndefined();
  });
});

describe('requireAuth', () => {
  it('calls next with 401 error when no user', () => {
    const req = makeReq({});
    const res = makeRes();
    const next = makeNext();

    requireAuth(req, res as any, next);

    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err.statusCode).toBe(401);
    expect(err.message).toBe('Authentication required');
  });

  it('calls next when user is present', () => {
    const req = makeReq({ user: { id: 'u1' } });
    const res = makeRes();
    const next = makeNext();

    requireAuth(req, res as any, next);

    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err).toBeUndefined();
  });
});

describe('requirePermission', () => {
  it('calls next when user has one of the required permissions', () => {
    const req = makeReq({ user: { permissions: ['order.view', 'order.create'] } });
    const res = makeRes();
    const next = makeNext();

    requirePermission('order.create', 'order.delete')(req, res as any, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toBeUndefined();
  });

  it('calls next with 403 when user has none of the required permissions', () => {
    const req = makeReq({ user: { permissions: ['order.view'] } });
    const res = makeRes();
    const next = makeNext();

    requirePermission('order.delete', 'order.cancel')(req, res as any, next);

    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err.statusCode).toBe(403);
    expect(err.message).toBe('Insufficient permissions');
  });

  it('calls next with 401 when no user', () => {
    const req = makeReq({});
    const res = makeRes();
    const next = makeNext();

    requirePermission('order.view')(req, res as any, next);

    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err.statusCode).toBe(401);
  });
});

describe('requireRole', () => {
  it('calls next when user kind matches a required role', () => {
    const req = makeReq({ user: { kind: 'retailer' } });
    const res = makeRes();
    const next = makeNext();

    requireRole('retailer', 'wholesaler')(req, res as any, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toBeUndefined();
  });

  it('calls next with 403 when user kind matches no required role', () => {
    const req = makeReq({ user: { kind: 'customer' } });
    const res = makeRes();
    const next = makeNext();

    requireRole('retailer', 'wholesaler')(req, res as any, next);

    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err.statusCode).toBe(403);
    expect(err.message).toBe('Insufficient role');
  });

  it('calls next with 401 when no user', () => {
    const req = makeReq({});
    const res = makeRes();
    const next = makeNext();

    requireRole('retailer')(req, res as any, next);

    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err.statusCode).toBe(401);
  });
});

describe('notFound', () => {
  it('calls next with 404 error', () => {
    const req = makeReq({ method: 'GET', originalUrl: '/api/v1/orders/999' });
    const res = makeRes();
    const next = makeNext();

    notFound(req, res as any, next);

    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err.statusCode).toBe(404);
    expect(err.code).toBe('not_found');
  });
});

describe('errorHandler', () => {
  it('returns 500 for non-operational error without statusCode', () => {
    const err = new Error('boom');
    const req = makeReq({});
    const res = makeRes();
    const next = makeNext();

    errorHandler(err, req as any, res as any, next);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      success: false,
      code: 'internal_error',
      title: 'Internal Server Error',
    }));
  });

  it('uses operational error statusCode and message', () => {
    const err: any = new Error('Insufficient permissions');
    err.statusCode = 403;
    err.isOperational = true;
    err.code = 'forbidden';
    const req = makeReq({});
    const res = makeRes();
    const next = makeNext();

    errorHandler(err, req as any, res as any, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      success: false,
      code: 'forbidden',
      title: 'Insufficient permissions',
    }));
  });

  it('includes correlationId from requestId', () => {
    const err: any = new Error('not found');
    err.statusCode = 404;
    err.isOperational = true;
    const req = makeReq({ requestId: 'req-123' });
    const res = makeRes();
    const next = makeNext();

    errorHandler(err, req as any, res as any, next);

    const body = res.json.mock.calls[0][0];
    expect(body.correlationId).toBe('req-123');
  });
});
