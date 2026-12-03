import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { groupController } from '../controllers/group.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/groups', authenticate, requireAuth, requirePermission('group.view'), asyncHandler(groupController.list));
router.get('/groups/:id', authenticate, requireAuth, requirePermission('group.view'), asyncHandler(groupController.getById));
router.post('/groups', authenticate, requireAuth, requirePermission('group.manage'), asyncHandler(groupController.create));
router.put('/groups/:id', authenticate, requireAuth, requirePermission('group.manage'), asyncHandler(groupController.update));
router.delete('/groups/:id', authenticate, requireAuth, requirePermission('group.manage'), asyncHandler(groupController.remove));

export default router;
