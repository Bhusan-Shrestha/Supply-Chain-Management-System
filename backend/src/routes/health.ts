// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { pool } from '../db/postgres.js';

const router: Router = Router();

router.get('/health', asyncHandler(async (_req, res) => {
  await pool.query(`SELECT 1`);
  res.json({ status: 'ok', service: 'scms-backend', timestamp: new Date().toISOString() });
}));

router.get('/health/live', asyncHandler(async (_req: Request, res: Response) => {
  res.json({ status: 'ok' });
}));

router.get('/health/ready', asyncHandler(async (_req, res) => {
  await pool.query(`SELECT 1`);
  res.json({ status: 'ok', database: 'connected' });
}));

router.get('/metrics', asyncHandler(async (_req: Request, res: Response) => {
  res.type('text/plain').send('# HELP http_requests_total Total HTTP requests\n# TYPE http_requests_total counter\nhttp_requests_total 0\n');
}));

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

export default router;

