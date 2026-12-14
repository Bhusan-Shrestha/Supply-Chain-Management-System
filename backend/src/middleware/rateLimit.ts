// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import rateLimit from 'express-rate-limit';
import { logger } from '../utils/logger.js';
import { rateLimitStore } from '../utils/rate-limit-store.js';

/**
 * General API rate limiter: 300 requests per 1 minute per IP.
 * Applied to all /api/v1 routes.
 */
export const apiRateLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 300, // limit each IP to 300 requests per windowMs
  standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
  legacyHeaders: false, // Disable the `X-RateLimit-*` headers
  message: {
    error: 'Too many requests, please try again later.',
    code: 'rate_limited',
  },
  handler: (_req, res) => {
    res.status(429).json({
      error: 'Too many requests, please try again later.',
      code: 'rate_limited',
    });
  },
});

/**
 * Strict auth rate limiter: 10 requests per 1 minute per IP.
 * Applied to login, register, and password reset endpoints.
 */
export const authRateLimiter = rateLimit({
  store: rateLimitStore('rl:auth:'),
  passOnStoreError: true,
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 10, // limit each IP to 10 requests per windowMs
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many authentication attempts, please try again later.',
    code: 'rate_limited',
  },
  handler: (_req, res) => {
    res.status(429).json({
      error: 'Too many authentication attempts, please try again later.',
      code: 'rate_limited',
    });
  },
});

/**
 * Token refresh: 60 requests per minute per IP. Every page load and every open tab refreshes once,
 * so this is looser than login, but still stops a loop.
 */
export const refreshRateLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({ error: 'Too many requests, please try again later.', code: 'rate_limited' });
  },
});

/**
 * Strict registration rate limiter: 5 requests per 1 minute per IP.
 * Applied to organization/customer registration endpoints.
 */
export const registerRateLimiter = rateLimit({
  store: rateLimitStore('rl:register:'),
  passOnStoreError: true,
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 5, // limit each IP to 5 registration attempts per windowMs
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many registration attempts, please try again later.',
    code: 'rate_limited',
  },
  handler: (_req, res) => {
    res.status(429).json({
      error: 'Too many registration attempts, please try again later.',
      code: 'rate_limited',
    });
  },
});

/**
 * Log rate limit events for monitoring.
 */
export function rateLimitLogger(req: any, res: any, next: any) {
  res.on('finish', () => {
    if (res.statusCode === 429) {
      logger.warn({
        event: 'rate_limit_exceeded',
        ip: req.ip,
        path: req.originalUrl,
        method: req.method,
      }, 'Rate limit exceeded');
    }
  });
  next();
}
