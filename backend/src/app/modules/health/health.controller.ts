// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { healthRepository } from './health.repository.js';

function asyncHandler(fn: (req: Request, res: Response, next: (err?: unknown) => void) => Promise<unknown>) {
  return (req: Request, res: Response, next: (err?: unknown) => void) =>
    Promise.resolve(fn(req, res, next)).catch(next);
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
  { method: 'get', path: '/health', handler: asyncHandler(healthController.health.bind(healthController)) },
  { method: 'get', path: '/health/live', handler: asyncHandler(healthController.healthLive.bind(healthController)) },
  {
    method: 'get',
    path: '/health/ready',
    handler: asyncHandler(healthController.healthReady.bind(healthController)),
  },
  { method: 'get', path: '/metrics', handler: asyncHandler(healthController.metrics.bind(healthController)) },
];

