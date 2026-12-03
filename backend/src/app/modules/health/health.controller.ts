import type { Request, Response } from 'express';
import { healthRepository } from './health.repository.js';

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

export const healthController = {
  async health(_req: Request, res: Response) {
    await healthRepository.checkDatabase();
    res.json({
      status: 'ok',
      service: 'scms-backend',
      timestamp: new Date().toISOString(),
    });
  },

  async healthLive(_req: Request, res: Response) {
    res.json({ status: 'ok' });
  },

  async healthReady(_req: Request, res: Response) {
    await healthRepository.checkDatabase();
    res.json({ status: 'ok', database: 'connected' });
  },

  async metrics(_req: Request, res: Response) {
    res.type('text/plain').send(
      '# HELP http_requests_total Total HTTP requests\n# TYPE http_requests_total counter\nhttp_requests_total 0\n',
    );
  },
};

export const healthRoutes = [
  { method: 'get', path: '/health', handler: asyncHandler(healthController.health) },
  { method: 'get', path: '/health/live', handler: asyncHandler(healthController.healthLive) },
  {
    method: 'get',
    path: '/health/ready',
    handler: asyncHandler(healthController.healthReady),
  },
  { method: 'get', path: '/metrics', handler: asyncHandler(healthController.metrics) },
];
