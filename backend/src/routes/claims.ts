import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { claimController } from '../controllers/claim.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/claims', authenticate, requireAuth, requirePermission('return.view'), asyncHandler(claimController.list.bind(claimController)));
router.get('/claims/:id', authenticate, requireAuth, requirePermission('return.view'), asyncHandler(claimController.getById.bind(claimController)));
router.post('/claims', authenticate, requireAuth, requirePermission('return.request'), asyncHandler(claimController.create.bind(claimController)));
router.post('/claims/:id/decide', authenticate, requireAuth, requirePermission('return.decide'), asyncHandler(claimController.decide.bind(claimController)));

export default router;


