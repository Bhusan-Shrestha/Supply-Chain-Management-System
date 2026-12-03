import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { returnController } from '../controllers/return.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/returns', authenticate, requireAuth, requirePermission('return.view'), asyncHandler(returnController.list));
router.get('/returns/:id', authenticate, requireAuth, requirePermission('return.view'), asyncHandler(returnController.getById));
router.post('/returns', authenticate, requireAuth, requirePermission('return.request'), asyncHandler(returnController.create));
router.post('/returns/:id/decide', authenticate, requireAuth, requirePermission('return.decide'), asyncHandler(returnController.decide));
router.post('/returns/:id/request-pickup', authenticate, requireAuth, requirePermission('return.receive'), asyncHandler(returnController.requestPickup));
router.post('/returns/:id/complete-pickup', authenticate, requireAuth, requirePermission('return.receive'), asyncHandler(returnController.completePickup));
router.post('/returns/:id/return-stock', authenticate, requireAuth, requirePermission('return.receive'), asyncHandler(returnController.returnStock));
router.post('/returns/:id/issue-credit-note', authenticate, requireAuth, requirePermission('credit.manage'), asyncHandler(returnController.issueCreditNote));

export default router;
