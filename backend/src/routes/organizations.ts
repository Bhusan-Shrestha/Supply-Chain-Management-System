import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { requireUuidParams } from '../middleware/params.js';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { organizationController } from '../controllers/organization.controller.js';

const router: Router = Router();
requireUuidParams(router, 'id');

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/organizations', authenticate, requireAuth, asyncHandler(organizationController.list.bind(organizationController)));
router.get('/organizations/directory', authenticate, requireAuth, asyncHandler(organizationController.directory.bind(organizationController)));
router.get('/organizations/:id', authenticate, requireAuth, asyncHandler(organizationController.getById.bind(organizationController)));
router.put(
  '/organizations/:id',
  authenticate,
  requireAuth,
  requirePermission('org.update'),
  asyncHandler(organizationController.update.bind(organizationController)),
);

export default router;



