import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { groupController } from '../controllers/group.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/groups', authenticate, requireAuth, requirePermission('group.view'), asyncHandler(groupController.list.bind(groupController)));
router.get('/groups/:id', authenticate, requireAuth, requirePermission('group.view'), asyncHandler(groupController.getById.bind(groupController)));
router.post('/groups', authenticate, requireAuth, requirePermission('group.manage'), asyncHandler(groupController.create.bind(groupController)));
router.put('/groups/:id', authenticate, requireAuth, requirePermission('group.manage'), asyncHandler(groupController.update.bind(groupController)));
router.delete('/groups/:id', authenticate, requireAuth, requirePermission('group.manage'), asyncHandler(groupController.remove.bind(groupController)));

export default router;


