import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { approvalController } from '../controllers/approval.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/approval-rules', authenticate, requireAuth, asyncHandler(approvalController.listRules.bind(approvalController)));
router.post('/approval-rules', authenticate, requireAuth, requirePermission('approval.manage_rules'), asyncHandler(approvalController.createRule.bind(approvalController)));

router.get('/approval-requests', authenticate, requireAuth, asyncHandler(approvalController.listRequests.bind(approvalController)));
router.get('/approval-requests/:id', authenticate, requireAuth, asyncHandler(approvalController.getById.bind(approvalController)));
router.post('/approval-requests', authenticate, requireAuth, asyncHandler(approvalController.createRequest.bind(approvalController)));
router.post('/approval-requests/:id/decision', authenticate, requireAuth, requirePermission('approval.decide'), asyncHandler(approvalController.decide.bind(approvalController)));

export default router;

