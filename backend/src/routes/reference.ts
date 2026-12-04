import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth } from '../middleware/auth.js';
import { referenceController } from '../controllers/reference.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/reference/provinces', authenticate, asyncHandler(referenceController.listProvinces.bind(referenceController)));
router.get('/reference/districts', authenticate, asyncHandler(referenceController.listDistricts.bind(referenceController)));
router.get('/reference/local-levels', authenticate, asyncHandler(referenceController.listLocalLevels.bind(referenceController)));
router.get('/reference/marketplace', authenticate, asyncHandler(referenceController.listMarketplace.bind(referenceController)));

router.get('/addresses', authenticate, requireAuth, asyncHandler(referenceController.listAddresses.bind(referenceController)));
router.post('/addresses', authenticate, requireAuth, asyncHandler(referenceController.createAddress.bind(referenceController)));
router.get('/addresses/:id', authenticate, requireAuth, asyncHandler(referenceController.getAddress.bind(referenceController)));
router.put('/addresses/:id', authenticate, requireAuth, asyncHandler(referenceController.updateAddress.bind(referenceController)));
router.delete('/addresses/:id', authenticate, requireAuth, asyncHandler(referenceController.deleteAddress.bind(referenceController)));

export default router;



