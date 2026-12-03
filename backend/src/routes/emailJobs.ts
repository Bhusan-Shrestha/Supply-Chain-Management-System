import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { emailJobController } from '../controllers/emailJob.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

// Process pending email jobs (platform admin only - could be a cron job)
router.post('/maintenance/email/process', authenticate, requireAuth, requirePermission('platform.audit.view'), asyncHandler(emailJobController.processJobs));
router.get('/maintenance/email/failed', authenticate, requireAuth, requirePermission('platform.audit.view'), asyncHandler(emailJobController.listFailedJobs));
router.post('/maintenance/email/failed/:id/retry', authenticate, requireAuth, requirePermission('platform.audit.view'), asyncHandler(emailJobController.retryFailedJob));

export default router;
