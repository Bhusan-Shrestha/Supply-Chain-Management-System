import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { tradeRuleController } from '../controllers/tradeRule.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/trade-rules', authenticate, requireAuth, asyncHandler(tradeRuleController.list));
router.post('/trade-rules', authenticate, requireAuth, requirePermission('platform.organization.review'), asyncHandler(tradeRuleController.create));
router.patch('/trade-rules/:id', authenticate, requireAuth, requirePermission('platform.organization.review'), asyncHandler(tradeRuleController.update));
router.get('/trade-rules/check', authenticate, requireAuth, asyncHandler(tradeRuleController.check));

export default router;
