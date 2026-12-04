import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { tradeRuleController } from '../controllers/tradeRule.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/trade-rules', authenticate, requireAuth, asyncHandler(tradeRuleController.list.bind(tradeRuleController)));
router.post('/trade-rules', authenticate, requireAuth, requirePermission('platform.organization.review'), asyncHandler(tradeRuleController.create.bind(tradeRuleController)));
router.patch('/trade-rules/:id', authenticate, requireAuth, requirePermission('platform.organization.review'), asyncHandler(tradeRuleController.update.bind(tradeRuleController)));
router.get('/trade-rules/check', authenticate, requireAuth, asyncHandler(tradeRuleController.check.bind(tradeRuleController)));

export default router;



