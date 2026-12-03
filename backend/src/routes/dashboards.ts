import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { dashboardController } from '../controllers/dashboard.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/dashboards', authenticate, requireAuth, requirePermission('dashboard.view'), asyncHandler(dashboardController.listDashboards));
router.post('/dashboards', authenticate, requireAuth, requirePermission('dashboard.view'), asyncHandler(dashboardController.createDashboard));

// Organization dashboard - aggregated metrics
router.get('/dashboards/organization', authenticate, requireAuth, requirePermission('dashboard.view'), asyncHandler(dashboardController.getOrganizationDashboard));

// Platform dashboard - org-wide metrics (platform admin only)
router.get('/dashboards/platform', authenticate, requireAuth, requirePermission('platform.dashboard.view'), asyncHandler(dashboardController.getPlatformDashboard));

// Export jobs
router.get('/exports', authenticate, requireAuth, requirePermission('report.export'), asyncHandler(dashboardController.listExports));
router.post('/exports', authenticate, requireAuth, requirePermission('report.export'), asyncHandler(dashboardController.createExport));
router.get('/exports/:id', authenticate, requireAuth, requirePermission('report.export'), asyncHandler(dashboardController.getExportById));
router.post('/exports/:id/process', authenticate, requireAuth, requirePermission('report.export'), asyncHandler(dashboardController.processExport));

router.get('/reviews', authenticate, requireAuth, asyncHandler(dashboardController.listReviews));
router.post('/reviews', authenticate, requireAuth, requirePermission('product.view'), asyncHandler(dashboardController.createReview));
router.post('/reviews/:id/reply', authenticate, requireAuth, requirePermission('review.reply'), asyncHandler(dashboardController.replyReview));

router.get('/users', authenticate, requireAuth, requirePermission('user.view'), asyncHandler(dashboardController.listUsers));
router.post('/users', authenticate, requireAuth, requirePermission('user.create'), asyncHandler(dashboardController.createUser));

router.get('/groups', authenticate, requireAuth, requirePermission('group.view'), asyncHandler(dashboardController.listGroups));
router.post('/groups', authenticate, requireAuth, requirePermission('group.manage'), asyncHandler(dashboardController.createGroup));

export default router;
