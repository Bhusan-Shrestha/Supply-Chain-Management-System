// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response, NextFunction } from 'express';
import { pool } from '../db/postgres.js';

/**
 * IP restriction middleware.
 * Checks incoming request IP against ip_restrictions table.
 * - If any active 'deny' rule matches the IP, request is rejected (403).
 * - If any active 'allow' rules exist, only matching IPs are permitted (403 otherwise).
 * - If no rules exist, all IPs are permitted.
 */
export async function ipRestriction(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const clientIp = req.ip ?? req.socket.remoteAddress ?? '';
  // Normalize IPv6 loopback
  const normalizedIp = clientIp === '::1' || clientIp === '::ffff:127.0.0.1' ? '127.0.0.1' : clientIp;

  try {
    // Check for active deny rules matching this IP
    const denyResult = await pool.query(
      `SELECT id FROM ip_restrictions WHERE type = 'deny' AND active = true AND ip_address = $1 LIMIT 1`,
      [normalizedIp],
    );
    if (denyResult.rows.length > 0) {
      const err: any = new Error('IP address is blocked');
      err.statusCode = 403;
      err.isOperational = true;
      err.code = 'ip_blocked';
      return next(err);
    }

    // Check if any allow rules exist at all (allowlist mode)
    const allowCountResult = await pool.query(
      `SELECT COUNT(*) FROM ip_restrictions WHERE type = 'allow' AND active = true`,
    );
    const allowCount = Number(allowCountResult.rows[0]?.count ?? 0);

    if (allowCount > 0) {
      // Allowlist mode: only explicitly allowed IPs pass
      const allowResult = await pool.query(
        `SELECT id FROM ip_restrictions WHERE type = 'allow' AND active = true AND ip_address = $1 LIMIT 1`,
        [normalizedIp],
      );
      if (allowResult.rows.length === 0) {
        const err: any = new Error('IP address is not on the allowlist');
        err.statusCode = 403;
        err.isOperational = true;
        err.code = 'ip_not_allowed';
        return next(err);
      }
    }

    next();
  } catch (err) {
    // If the table doesn't exist yet (fresh deployment), fail open
    if ((err as any).code === '42P01') {
      next();
      return;
    }
    next(err);
  }
}

