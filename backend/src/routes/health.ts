import { Router } from 'express';
import { pool } from '../db/postgres.js';

const router: Router = Router();

router.get('/health', asyncHandler(async (_req, res) => {
  await pool.query(`SELECT 1`);
  res.json({ status: 'ok', service: 'scms-backend', timestamp: new Date().toISOString() });
}));

router.get('/health/live', asyncHandler(async (_req, res) => {
  res.json({ status: 'ok' });
}));

router.get('/health/ready', asyncHandler(async (_req, res) => {
  await pool.query(`SELECT 1`);
  res.json({ status: 'ok', database: 'connected' });
}));

router.get('/metrics', asyncHandler(async (_req, res) => {
  res.type('text/plain').send('# HELP http_requests_total Total HTTP requests\n# TYPE http_requests_total counter\nhttp_requests_total 0\n');
}));

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

export default router;
