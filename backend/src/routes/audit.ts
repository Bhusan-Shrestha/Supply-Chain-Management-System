import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { auditController } from '../controllers/audit.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/audit-events', authenticate, requireAuth, requirePermission('audit.view'), asyncHandler(auditController.list));
router.get('/audit-events/:id', authenticate, requireAuth, requirePermission('audit.view'), asyncHandler(auditController.getById));
router.post('/audit-events', authenticate, requireAuth, requirePermission('audit.view'), asyncHandler(auditController.create));
router.get('/audit-events/stats', authenticate, requireAuth, requirePermission('audit.view'), asyncHandler(auditController.getStats));

export default router;
