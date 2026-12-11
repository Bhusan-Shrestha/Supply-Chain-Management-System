import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth } from '../middleware/auth.js';
import { tradeRuleController } from '../controllers/tradeRule.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/trade-rules', authenticate, requireAuth, asyncHandler(tradeRuleController.list.bind(tradeRuleController)));

export default router;



