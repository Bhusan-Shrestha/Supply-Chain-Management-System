import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { discountController } from '../controllers/discount.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/discounts', authenticate, requireAuth, requirePermission('discount.manage'), asyncHandler(discountController.list));
router.get('/discounts/:id', authenticate, requireAuth, requirePermission('discount.manage'), asyncHandler(discountController.getById));
router.post('/discounts', authenticate, requireAuth, requirePermission('discount.manage'), asyncHandler(discountController.create));
router.put('/discounts/:id', authenticate, requireAuth, requirePermission('discount.manage'), asyncHandler(discountController.update));
router.delete('/discounts/:id', authenticate, requireAuth, requirePermission('discount.manage'), asyncHandler(discountController.remove));

export default router;
