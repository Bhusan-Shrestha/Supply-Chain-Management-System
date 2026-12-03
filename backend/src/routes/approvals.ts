import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { approvalController } from '../controllers/approval.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/approval-rules', authenticate, requireAuth, asyncHandler(approvalController.listRules));
router.post('/approval-rules', authenticate, requireAuth, requirePermission('approval.manage_rules'), asyncHandler(approvalController.createRule));

router.get('/approval-requests', authenticate, requireAuth, asyncHandler(approvalController.listRequests));
router.get('/approval-requests/:id', authenticate, requireAuth, asyncHandler(approvalController.getById));
router.post('/approval-requests', authenticate, requireAuth, asyncHandler(approvalController.createRequest));
router.post('/approval-requests/:id/decision', authenticate, requireAuth, requirePermission('approval.decide'), asyncHandler(approvalController.decide));

export default router;
