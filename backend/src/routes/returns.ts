import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { returnController } from '../controllers/return.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/returns', authenticate, requireAuth, requirePermission('return.view'), asyncHandler(returnController.list.bind(returnController)));
router.get('/returns/:id', authenticate, requireAuth, requirePermission('return.view'), asyncHandler(returnController.getById.bind(returnController)));
router.post('/returns', authenticate, requireAuth, requirePermission('return.request'), asyncHandler(returnController.create.bind(returnController)));
router.post('/returns/:id/decide', authenticate, requireAuth, requirePermission('return.decide'), asyncHandler(returnController.decide.bind(returnController)));
router.post('/returns/:id/request-pickup', authenticate, requireAuth, requirePermission('return.receive'), asyncHandler(returnController.requestPickup.bind(returnController)));
router.post('/returns/:id/complete-pickup', authenticate, requireAuth, requirePermission('return.receive'), asyncHandler(returnController.completePickup.bind(returnController)));
router.post('/returns/:id/return-stock', authenticate, requireAuth, requirePermission('return.receive'), asyncHandler(returnController.returnStock.bind(returnController)));
router.post('/returns/:id/issue-credit-note', authenticate, requireAuth, requirePermission('credit.manage'), asyncHandler(returnController.issueCreditNote.bind(returnController)));

export default router;



