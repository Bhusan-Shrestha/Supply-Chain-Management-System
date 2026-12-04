// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { Router } from 'express';
import { healthRoutes } from './health.controller.js';

/** Build an Express router from the health route definitions. */
const router: Router = Router();
for (const { method, path, handler } of healthRoutes) {
  (router as any)[method](path, handler);
}

export { healthController } from './health.controller.js';
export { healthRepository } from './health.repository.js';
export default router;

