import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { userController } from '../controllers/user.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.post('/users', authenticate, requireAuth, requirePermission('user.create'), asyncHandler(userController.create.bind(userController)));
router.get('/users', authenticate, requireAuth, requirePermission('user.view'), asyncHandler(userController.list.bind(userController)));
router.get('/users/:id', authenticate, requireAuth, requirePermission('user.view'), asyncHandler(userController.getById.bind(userController)));
router.put('/users/:id', authenticate, requireAuth, requirePermission('user.update'), asyncHandler(userController.update.bind(userController)));
router.post('/users/:id/deactivate', authenticate, requireAuth, requirePermission('user.deactivate'), asyncHandler(userController.deactivate.bind(userController)));
router.post('/users/:id/activate', authenticate, requireAuth, requirePermission('user.update'), asyncHandler(userController.activate.bind(userController)));
router.post('/users/:id/lock', authenticate, requireAuth, requirePermission('platform.user.lock'), asyncHandler(userController.lock.bind(userController)));
router.post('/users/:id/unlock', authenticate, requireAuth, requirePermission('platform.user.lock'), asyncHandler(userController.unlock.bind(userController)));
router.post('/users/:id/permissions', authenticate, requireAuth, requirePermission('permission.assign'), asyncHandler(userController.setPermissions.bind(userController)));

export default router;



