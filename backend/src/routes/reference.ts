import { Router } from 'express';
import { authenticate, requireAuth } from '../middleware/auth.js';
import { referenceController } from '../controllers/reference.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/reference/provinces', authenticate, asyncHandler(referenceController.listProvinces));
router.get('/reference/districts', authenticate, asyncHandler(referenceController.listDistricts));
router.get('/reference/local-levels', authenticate, asyncHandler(referenceController.listLocalLevels));
router.get('/reference/marketplace', authenticate, asyncHandler(referenceController.listMarketplace));

router.get('/addresses', authenticate, requireAuth, asyncHandler(referenceController.listAddresses));
router.post('/addresses', authenticate, requireAuth, asyncHandler(referenceController.createAddress));
router.get('/addresses/:id', authenticate, requireAuth, asyncHandler(referenceController.getAddress));
router.put('/addresses/:id', authenticate, requireAuth, asyncHandler(referenceController.updateAddress));
router.delete('/addresses/:id', authenticate, requireAuth, asyncHandler(referenceController.deleteAddress));

export default router;
