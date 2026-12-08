import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { dashboardController } from '../controllers/dashboard.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/dashboards', authenticate, requireAuth, requirePermission('dashboard.view'), asyncHandler(dashboardController.listDashboards.bind(dashboardController)));
router.post('/dashboards', authenticate, requireAuth, requirePermission('dashboard.view'), asyncHandler(dashboardController.createDashboard.bind(dashboardController)));

// Organization dashboard - aggregated metrics
router.get('/dashboards/organization', authenticate, requireAuth, requirePermission('dashboard.view'), asyncHandler(dashboardController.getOrganizationDashboard.bind(dashboardController)));

// Customer dashboard - the customer's own orders (requires order.view, which customers have)
router.get('/dashboards/customer', authenticate, requireAuth, requirePermission('order.view'), asyncHandler(dashboardController.getCustomerDashboard.bind(dashboardController)));

// Platform dashboard - org-wide metrics (platform admin only)
router.get('/dashboards/platform', authenticate, requireAuth, requirePermission('platform.dashboard.view'), asyncHandler(dashboardController.getPlatformDashboard.bind(dashboardController)));

// Export jobs
router.get('/exports', authenticate, requireAuth, requirePermission('report.export'), asyncHandler(dashboardController.listExports.bind(dashboardController)));
router.post('/exports', authenticate, requireAuth, requirePermission('report.export'), asyncHandler(dashboardController.createExport.bind(dashboardController)));
router.get('/exports/:id', authenticate, requireAuth, requirePermission('report.export'), asyncHandler(dashboardController.getExportById.bind(dashboardController)));
router.post('/exports/:id/process', authenticate, requireAuth, requirePermission('report.export'), asyncHandler(dashboardController.processExport.bind(dashboardController)));

router.get('/reviews', authenticate, requireAuth, asyncHandler(dashboardController.listReviews.bind(dashboardController)));
router.post('/reviews', authenticate, requireAuth, requirePermission('product.view'), asyncHandler(dashboardController.createReview.bind(dashboardController)));
router.post('/reviews/:id/reply', authenticate, requireAuth, requirePermission('review.reply'), asyncHandler(dashboardController.replyReview.bind(dashboardController)));

export default router;


