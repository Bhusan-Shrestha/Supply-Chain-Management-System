import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { auditController } from '../controllers/audit.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/audit-events', authenticate, requireAuth, requirePermission('audit.view'), asyncHandler(auditController.list.bind(auditController)));
router.get('/audit-events/:id', authenticate, requireAuth, requirePermission('audit.view'), asyncHandler(auditController.getById.bind(auditController)));
router.post('/audit-events', authenticate, requireAuth, requirePermission('audit.view'), asyncHandler(auditController.create.bind(auditController)));
router.get('/audit-events/stats', authenticate, requireAuth, requirePermission('audit.view'), asyncHandler(auditController.getStats.bind(auditController)));

export default router;

