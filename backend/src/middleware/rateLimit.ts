// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import rateLimit from 'express-rate-limit';
import { logger } from '../utils/logger.js';

/**
 * General API rate limiter: 100 requests per 15 minutes per IP.
 * Applied to all /api/v1 routes.
 */
export const apiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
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
 * Strict auth rate limiter: 10 requests per 15 minutes per IP.
 * Applied to login, register, and password reset endpoints.
 */
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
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
 * Strict registration rate limiter: 5 requests per 15 minutes per IP.
 * Applied to organization/customer registration endpoints.
 */
export const registerRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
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
 * Export rate limiter: 20 requests per 15 minutes per IP.
 * Applied to export generation endpoints.
 */
export const exportRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // limit each IP to 20 export requests per windowMs
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many export requests, please try again later.',
    code: 'rate_limited',
  },
  handler: (_req, res) => {
    res.status(429).json({
      error: 'Too many export requests, please try again later.',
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

