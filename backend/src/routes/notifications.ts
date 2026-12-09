import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { notificationController } from '../controllers/notification.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/notifications', authenticate, requireAuth, asyncHandler(notificationController.listNotifications.bind(notificationController)));
router.post('/notifications', authenticate, requireAuth, requirePermission('dashboard.view'), asyncHandler(notificationController.createNotification.bind(notificationController)));
router.post('/notifications/:id/read', authenticate, requireAuth, asyncHandler(notificationController.markNotificationRead.bind(notificationController)));

// Data retention cleanup (platform admin only)
router.post('/maintenance/cleanup/notifications', authenticate, requireAuth, requirePermission('platform.audit.view'), asyncHandler(notificationController.cleanupNotifications.bind(notificationController)));
router.post('/maintenance/cleanup/audit-events', authenticate, requireAuth, requirePermission('platform.audit.view'), asyncHandler(notificationController.cleanupAuditEvents.bind(notificationController)));

export default router;



