import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { userController } from '../controllers/user.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.post('/users', authenticate, requireAuth, requirePermission('user.create'), asyncHandler(userController.create));
router.get('/users', authenticate, requireAuth, requirePermission('user.view'), asyncHandler(userController.list));
router.get('/users/:id', authenticate, requireAuth, requirePermission('user.view'), asyncHandler(userController.getById));
router.put('/users/:id', authenticate, requireAuth, requirePermission('user.update'), asyncHandler(userController.update));
router.post('/users/:id/deactivate', authenticate, requireAuth, requirePermission('user.deactivate'), asyncHandler(userController.deactivate));
router.post('/users/:id/activate', authenticate, requireAuth, requirePermission('user.update'), asyncHandler(userController.activate));
router.post('/users/:id/lock', authenticate, requireAuth, requirePermission('platform.user.lock'), asyncHandler(userController.lock));
router.post('/users/:id/unlock', authenticate, requireAuth, requirePermission('platform.user.lock'), asyncHandler(userController.unlock));
router.post('/users/:id/permissions', authenticate, requireAuth, requirePermission('permission.assign'), asyncHandler(userController.setPermissions));

export default router;
