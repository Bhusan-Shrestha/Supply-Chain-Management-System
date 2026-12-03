import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { claimController } from '../controllers/claim.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/claims', authenticate, requireAuth, requirePermission('return.view'), asyncHandler(claimController.list));
router.get('/claims/:id', authenticate, requireAuth, requirePermission('return.view'), asyncHandler(claimController.getById));
router.post('/claims', authenticate, requireAuth, requirePermission('return.request'), asyncHandler(claimController.create));
router.post('/claims/:id/decide', authenticate, requireAuth, requirePermission('return.decide'), asyncHandler(claimController.decide));

export default router;
