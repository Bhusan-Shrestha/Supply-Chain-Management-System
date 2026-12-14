import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { requireUuidParams } from '../middleware/params.js';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { referenceController } from '../controllers/reference.controller.js';

const router: Router = Router();
requireUuidParams(router, 'id');

/** Provinces, districts and local levels never change: let the browser keep them for an hour. */
function cacheOneHour(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('Cache-Control', 'private, max-age=3600');
  next();
}

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/reference/districts', authenticate, cacheOneHour, asyncHandler(referenceController.listDistricts.bind(referenceController)));
router.get('/reference/marketplace', authenticate, requireAuth, asyncHandler(referenceController.listMarketplace.bind(referenceController)));

router.get('/addresses', authenticate, requireAuth, asyncHandler(referenceController.listAddresses.bind(referenceController)));
router.post('/addresses', authenticate, requireAuth, requirePermission('address.manage'), asyncHandler(referenceController.createAddress.bind(referenceController)));
router.put('/addresses/:id', authenticate, requireAuth, requirePermission('address.manage'), asyncHandler(referenceController.updateAddress.bind(referenceController)));
router.delete('/addresses/:id', authenticate, requireAuth, requirePermission('address.manage'), asyncHandler(referenceController.deleteAddress.bind(referenceController)));

export default router;



