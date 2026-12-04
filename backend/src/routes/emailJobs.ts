import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { emailJobController } from '../controllers/emailJob.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

// Process pending email jobs (platform admin only - could be a cron job)
router.post('/maintenance/email/process', authenticate, requireAuth, requirePermission('platform.audit.view'), asyncHandler(emailJobController.processJobs.bind(emailJobController)));
router.get('/maintenance/email/failed', authenticate, requireAuth, requirePermission('platform.audit.view'), asyncHandler(emailJobController.listFailedJobs.bind(emailJobController)));
router.post('/maintenance/email/failed/:id/retry', authenticate, requireAuth, requirePermission('platform.audit.view'), asyncHandler(emailJobController.retryFailedJob.bind(emailJobController)));

export default router;


