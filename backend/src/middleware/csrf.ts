// CSRF protection middleware using the double-submit cookie pattern.
//
// The server sets a csrf_token cookie (not httpOnly, so the frontend can read it).
// On state-changing requests (POST, PUT, PATCH, DELETE), the client must send the
// same value in the X-CSRF-Token header. The middleware compares the two.
//
// Safe methods (GET, HEAD, OPTIONS) are exempt.
// Public authentication endpoints (login, register, refresh, password reset) are also exempt
// because they are the first requests a user makes before having a CSRF token.

import type { Request, Response, NextFunction } from 'express';
import { randomBytes } from 'node:crypto';

const STATE_CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// Public endpoints that don't require CSRF protection (first requests before having a token)
// These are relative to the /api/v1 mount point
const CSRF_EXEMPT_PATHS = new Set([
  '/auth/google',
  '/auth/login',
  '/auth/refresh',
  '/auth/logout',
  '/auth/register/organization',
  '/auth/verify-email',
  '/auth/request-verify-email',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/reset-password/check',
]);

function generateToken(): string {
  return randomBytes(32).toString('hex');
}

function getCookie(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key === name) return value;
  }
  return undefined;
}

/**
 * Middleware: issues a CSRF token cookie on every response and validates it
 * on state-changing requests.
 */
export function csrfProtection(req: Request, res: Response, next: NextFunction): void {
  // A response that sets a cookie is never cached at the edge, and product images should be.
  if (req.method === 'GET' && req.path?.startsWith('/files/public/')) return next();

  // Always ensure a csrf_token cookie exists for the client to read.
  const existingToken = getCookie(req.headers.cookie, 'csrf_token');
  const token = existingToken ?? generateToken();
  res.cookie('csrf_token', token, {
    httpOnly: false, // frontend JavaScript must be able to read it
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  });

  // Safe methods do not need CSRF validation.
  if (!STATE_CHANGING.has(req.method)) return next();

  // Exempt public authentication endpoints from CSRF validation.
  // req.path is relative to the /api/v1 mount point
  if (CSRF_EXEMPT_PATHS.has(req.path)) return next();

  const headerToken = req.headers['x-csrf-token'] as string | undefined;
  if (!headerToken || headerToken !== token) {
    const err: any = new Error('CSRF token missing or mismatched');
    err.statusCode = 403;
    err.isOperational = true;
    err.code = 'csrf_failed';
    return next(err);
  }

  next();
}
