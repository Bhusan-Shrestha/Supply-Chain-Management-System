import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { bomController } from '../controllers/bom.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/boms', authenticate, requireAuth, requirePermission('bom.manage'), asyncHandler(bomController.list.bind(bomController)));
router.get('/boms/:id', authenticate, requireAuth, requirePermission('bom.manage'), asyncHandler(bomController.getById.bind(bomController)));
router.post('/boms', authenticate, requireAuth, requirePermission('bom.manage'), asyncHandler(bomController.create.bind(bomController)));
router.put('/boms/:id', authenticate, requireAuth, requirePermission('bom.manage'), asyncHandler(bomController.update.bind(bomController)));
router.delete('/boms/:id', authenticate, requireAuth, requirePermission('bom.manage'), asyncHandler(bomController.remove.bind(bomController)));

export default router;


