import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { discountController } from '../controllers/discount.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/discounts', authenticate, requireAuth, requirePermission('discount.manage'), asyncHandler(discountController.list.bind(discountController)));
router.get('/discounts/:id', authenticate, requireAuth, requirePermission('discount.manage'), asyncHandler(discountController.getById.bind(discountController)));
router.post('/discounts', authenticate, requireAuth, requirePermission('discount.manage'), asyncHandler(discountController.create.bind(discountController)));
router.put('/discounts/:id', authenticate, requireAuth, requirePermission('discount.manage'), asyncHandler(discountController.update.bind(discountController)));
router.delete('/discounts/:id', authenticate, requireAuth, requirePermission('discount.manage'), asyncHandler(discountController.remove.bind(discountController)));

export default router;


