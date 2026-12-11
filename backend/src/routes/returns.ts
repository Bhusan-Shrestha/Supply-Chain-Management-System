import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { requireUuidParams } from '../middleware/params.js';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { returnController } from '../controllers/return.controller.js';

const router: Router = Router();
requireUuidParams(router, 'id');

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/returns', authenticate, requireAuth, requirePermission('return.view'), asyncHandler(returnController.list.bind(returnController)));
router.post('/returns/:id/decide', authenticate, requireAuth, requirePermission('return.decide'), asyncHandler(returnController.decide.bind(returnController)));

export default router;



