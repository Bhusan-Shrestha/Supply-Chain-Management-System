import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { organizationController } from '../controllers/organization.controller.js';

const router: Router = Router();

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
router.post('/organizations/register', asyncHandler(organizationController.register.bind(organizationController)));
router.post(
  '/organizations/:id/decision',
  authenticate,
  requireAuth,
  requirePermission('org.update'),
  asyncHandler(organizationController.decide.bind(organizationController)),
);
router.post(
  '/organizations/:id/suspend',
  authenticate,
  requireAuth,
  requirePermission('org.update'),
  asyncHandler(organizationController.suspend.bind(organizationController)),
);
router.post(
  '/organizations/:id/reactivate',
  authenticate,
  requireAuth,
  requirePermission('org.update'),
  asyncHandler(organizationController.reactivate.bind(organizationController)),
);

export default router;



