import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { bomController } from '../controllers/bom.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/boms', authenticate, requireAuth, requirePermission('bom.manage'), asyncHandler(bomController.list));
router.get('/boms/:id', authenticate, requireAuth, requirePermission('bom.manage'), asyncHandler(bomController.getById));
router.post('/boms', authenticate, requireAuth, requirePermission('bom.manage'), asyncHandler(bomController.create));
router.put('/boms/:id', authenticate, requireAuth, requirePermission('bom.manage'), asyncHandler(bomController.update));
router.delete('/boms/:id', authenticate, requireAuth, requirePermission('bom.manage'), asyncHandler(bomController.remove));

export default router;
