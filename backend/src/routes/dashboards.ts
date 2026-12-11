import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { requireUuidParams } from '../middleware/params.js';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { dashboardController } from '../controllers/dashboard.controller.js';
import { exportController } from '../controllers/export.controller.js';

const router: Router = Router();
requireUuidParams(router, 'id');

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

// Organization dashboard - aggregated metrics
router.get('/dashboards/organization', authenticate, requireAuth, requirePermission('dashboard.view'), asyncHandler(dashboardController.getOrganizationDashboard.bind(dashboardController)));

// Export jobs: the file is built when the job is created and downloaded from object storage.
router.get('/exports', authenticate, requireAuth, requirePermission('report.export'), asyncHandler(exportController.list.bind(exportController)));
router.post('/exports', authenticate, requireAuth, requirePermission('report.export'), asyncHandler(exportController.create.bind(exportController)));
router.get('/exports/:id/download', authenticate, requireAuth, requirePermission('report.export'), asyncHandler(exportController.download.bind(exportController)));
router.delete('/exports/:id', authenticate, requireAuth, requirePermission('report.export'), asyncHandler(exportController.remove.bind(exportController)));

router.get('/reviews', authenticate, requireAuth, asyncHandler(dashboardController.listReviews.bind(dashboardController)));
router.post('/reviews', authenticate, requireAuth, requirePermission('product.view'), asyncHandler(dashboardController.createReview.bind(dashboardController)));
router.post('/reviews/:id/reply', authenticate, requireAuth, requirePermission('review.reply'), asyncHandler(dashboardController.replyReview.bind(dashboardController)));

export default router;


