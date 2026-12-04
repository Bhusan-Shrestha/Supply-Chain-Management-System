import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth } from '../middleware/auth.js';
import { twoFactorController } from '../controllers/twoFactor.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

// Login completion requires the short-lived challenge returned after password verification.
router.post('/auth/2fa-verify', asyncHandler(twoFactorController.verifyLogin.bind(twoFactorController)));

// Authenticated 2FA management endpoints
router.get('/2fa/status', authenticate, requireAuth, asyncHandler(twoFactorController.status.bind(twoFactorController)));
router.post('/2fa/setup', authenticate, requireAuth, asyncHandler(twoFactorController.setup.bind(twoFactorController)));
router.post('/2fa/enable', authenticate, requireAuth, asyncHandler(twoFactorController.enable.bind(twoFactorController)));
router.post('/2fa/disable', authenticate, requireAuth, asyncHandler(twoFactorController.disable.bind(twoFactorController)));
router.post('/2fa/verify', authenticate, requireAuth, asyncHandler(twoFactorController.verify.bind(twoFactorController)));

export default router;



