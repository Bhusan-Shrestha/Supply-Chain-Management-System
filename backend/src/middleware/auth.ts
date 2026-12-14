// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { jwt } from '../utils/jwt.js';

/**
 * Paths that do not require authentication. All other /api/v1 paths require a valid JWT.
 * Kept here so a new route added later cannot accidentally be left unauthenticated.
 */
/*
 * Express 5 strips the mount prefix from req.path. Since this middleware is
 * mounted at /api/v1 (app.ts), req.path is /auth/login not /api/v1/auth/login.
 * PUBLIC_PATHS must use mount-relative paths to match req.path.
 */
const PUBLIC_PATHS = new Set([
  '/auth/google',
  '/auth/login',
  '/auth/refresh',
  '/auth/logout',
  '/auth/verify-email',
  '/auth/request-verify-email',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/reset-password/check',
  '/auth/register/organization',
  '/reference/provinces',
  '/reference/districts',
  '/reference/local-levels',
]);

export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  // Product images are embedded in <img> tags, which cannot send a Bearer token.
  // The image or product UUID is the capability; only registered product images are exposed.
  const isPublic =
    PUBLIC_PATHS.has(req.path) ||
    (req.path?.startsWith('/files/public/product-images/') ?? false);

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    if (isPublic) return next();
    const err: any = new Error('Authentication required');
    err.statusCode = 401;
    err.isOperational = true;
    return next(err);
  }

  const token = authHeader.slice(7);
  try {
    const payload: any = jwt.verifyToken(token);
    // Refresh, email-verification and password-reset tokens carry a `type`. Only access tokens do not.
    if (payload.payload.type) throw new Error('Not an access token');
    req.user = {
      id: payload.payload.sub ?? '',
      email: payload.payload.email ?? '',
      kind: payload.payload.kind ?? 'retailer',
      organizationId: payload.payload.org ?? null,
      organizationType: payload.payload.orgType ?? null,
      permissions: Array.isArray(payload.payload.permissions) ? payload.payload.permissions : [],
    };
  } catch {
    if (isPublic) return next();
    const err: any = new Error('Invalid or expired token');
    err.statusCode = 401;
    err.isOperational = true;
    return next(err);
  }
  next();
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) {
    const err: any = new Error('Authentication required');
    err.statusCode = 401;
    err.isOperational = true;
    return next(err);
  }
  next();
}

export function requirePermission(...permissions: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      const err: any = new Error('Authentication required');
      err.statusCode = 401;
      err.isOperational = true;
      return next(err);
    }
    const userPermissions = req.user.permissions ?? [];
    const hasPermission = permissions.some((p) => userPermissions.includes(p));
    if (!hasPermission) {
      const err: any = new Error('Insufficient permissions');
      err.statusCode = 403;
      err.isOperational = true;
      return next(err);
    }
    next();
  };
}

export function notFound(req: Request, _res: Response, next: NextFunction): void {
  const err: any = new Error(`Not found: ${req.method} ${req.originalUrl}`);
  err.statusCode = 404;
  err.isOperational = true;
  err.code = 'not_found';
  next(err);
}

const PG_ERRORS: Record<string, { status: number; code: string; message: string }> = {
  '22P02': { status: 400, code: 'invalid_value', message: 'One of the values is not in the right format' },
  '22007': { status: 400, code: 'invalid_value', message: 'One of the dates is not valid' },
  '22008': { status: 400, code: 'invalid_value', message: 'One of the dates is not valid' },
  '22003': { status: 400, code: 'invalid_value', message: 'One of the numbers is too large' },
  '23503': { status: 409, code: 'related_record', message: 'This refers to something that no longer exists, or is still in use' },
  '23505': { status: 409, code: 'already_exists', message: 'That already exists' },
};

export function errorHandler(
  err: Error & { statusCode?: number; isOperational?: boolean; code?: string; title?: string; detail?: string; issues?: { path?: string; message?: string }[] },
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  // Convert Zod validation errors to 400 responses
  if (err instanceof ZodError) {
    const statusCode = 400;
    const correlationId = (req as Request & { requestId?: string }).requestId ?? res.getHeader('X-Request-Id') ?? undefined;
    const zodErr = err as ZodError;
    res.status(statusCode).json({
      success: false,
      code: 'validation_failed',
      title: 'Request validation failed',
      detail: undefined,
      errors: zodErr.issues.map((e: any) => ({
        path: e.path.join('.'),
        message: e.message,
      })),
      correlationId,
    });
    return;
  }

  // Bad input that only the database notices is the caller's fault, not a server crash.
  const database = err.statusCode === undefined ? PG_ERRORS[err.code ?? ''] : undefined;
  if (database) err = Object.assign(new Error(database.message), { statusCode: database.status, isOperational: true, code: database.code });

  const statusCode = err.statusCode ?? 500;
  const isOperational = err.isOperational ?? false;
  const correlationId = (req as Request & { requestId?: string }).requestId ?? res.getHeader('X-Request-Id') ?? undefined;
  res.status(statusCode).json({
    success: false,
    code: err.code ?? (statusCode >= 500 ? 'internal_error' : 'request_failed'),
    title: err.title ?? (isOperational ? err.message : 'Internal Server Error'),
    detail: isOperational ? err.detail ?? undefined : undefined,
    errors: err.issues ?? undefined,
    correlationId,
    ...(process.env.NODE_ENV === 'development' && !isOperational && { stack: err.stack }),
  });
}

