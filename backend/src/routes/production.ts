import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { requireUuidParams } from '../middleware/params.js';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { productionController } from '../controllers/production.controller.js';

const router: Router = Router();
requireUuidParams(router, 'id');

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/production', authenticate, requireAuth, requirePermission('production.view'), asyncHandler(productionController.list.bind(productionController)));
router.get('/production/:id', authenticate, requireAuth, requirePermission('production.view'), asyncHandler(productionController.getById.bind(productionController)));
router.post('/production', authenticate, requireAuth, requirePermission('production.run'), asyncHandler(productionController.run.bind(productionController)));

export default router;

