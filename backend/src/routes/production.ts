import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { productionController } from '../controllers/production.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/production', authenticate, requireAuth, requirePermission('production.view'), asyncHandler(productionController.list));
router.get('/production/:id', authenticate, requireAuth, requirePermission('production.view'), asyncHandler(productionController.getById));
router.post('/production', authenticate, requireAuth, requirePermission('production.run'), asyncHandler(productionController.run));

export default router;
