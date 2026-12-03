import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { notificationController } from '../controllers/notification.controller.js';
import { outboxProcessor } from '../services/outbox.service.js';

const router: Router = Router();

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/notifications', authenticate, requireAuth, asyncHandler(notificationController.listNotifications));
router.post('/notifications', authenticate, requireAuth, requirePermission('dashboard.view'), asyncHandler(notificationController.createNotification));
router.post('/notifications/:id/read', authenticate, requireAuth, asyncHandler(notificationController.markNotificationRead));

router.post('/files/prepare', authenticate, requireAuth, requirePermission('file.upload'), asyncHandler(notificationController.prepareFile));
router.post('/files/:id/verify', authenticate, requireAuth, asyncHandler(notificationController.verifyFile));
router.get('/files/:id', authenticate, requireAuth, asyncHandler(notificationController.getFile));
router.get('/files/:id/signed-url', authenticate, requireAuth, asyncHandler(notificationController.getSignedUrl));

router.get('/chat/messages', authenticate, requireAuth, asyncHandler(notificationController.listChatMessages));
router.post('/chat/messages', authenticate, requireAuth, requirePermission('chat.use'), asyncHandler(notificationController.createChatMessage));

// Data retention cleanup (platform admin only)
router.post('/maintenance/cleanup/notifications', authenticate, requireAuth, requirePermission('platform.audit.view'), asyncHandler(notificationController.cleanupNotifications));
router.post('/maintenance/cleanup/audit-events', authenticate, requireAuth, requirePermission('platform.audit.view'), asyncHandler(notificationController.cleanupAuditEvents));
router.post('/maintenance/cleanup/chat-messages', authenticate, requireAuth, requirePermission('platform.audit.view'), asyncHandler(notificationController.cleanupChatMessages));

// Outbox processing - publish pending outbox entries as email jobs (platform admin only)
router.post('/maintenance/outbox/process', authenticate, requireAuth, requirePermission('platform.audit.view'), asyncHandler(async (_req, res) => {
  const processed = await outboxProcessor.process();
  res.json({ processed });
}));

export default router;
