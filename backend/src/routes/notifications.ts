import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { requireUuidParams } from '../middleware/params.js';
import { authenticate, requireAuth } from '../middleware/auth.js';
import { notificationController } from '../controllers/notification.controller.js';

const router: Router = Router();
requireUuidParams(router, 'id');

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/notifications', authenticate, requireAuth, asyncHandler(notificationController.listNotifications.bind(notificationController)));
router.post('/notifications/read-all', authenticate, requireAuth, asyncHandler(notificationController.markAllRead.bind(notificationController)));
router.post('/notifications/:id/read', authenticate, requireAuth, asyncHandler(notificationController.markNotificationRead.bind(notificationController)));


export default router;



