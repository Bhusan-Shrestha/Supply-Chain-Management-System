import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { organizationController } from '../controllers/organization.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/organizations', authenticate, requireAuth, asyncHandler(organizationController.list));
router.get('/organizations/:id', authenticate, requireAuth, asyncHandler(organizationController.getById));
router.post('/organizations/register', asyncHandler(organizationController.register));
router.post(
  '/organizations/:id/decision',
  authenticate,
  requireAuth,
  requirePermission('platform.organization.review'),
  asyncHandler(organizationController.decide),
);
router.post(
  '/organizations/:id/suspend',
  authenticate,
  requireAuth,
  requirePermission('platform.organization.suspend'),
  asyncHandler(organizationController.suspend),
);
router.post(
  '/organizations/:id/reactivate',
  authenticate,
  requireAuth,
  requirePermission('platform.organization.suspend'),
  asyncHandler(organizationController.reactivate),
);

export default router;
