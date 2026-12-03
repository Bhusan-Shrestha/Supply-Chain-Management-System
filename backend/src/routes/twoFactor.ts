import { Router } from 'express';
import { authenticate, requireAuth } from '../middleware/auth.js';
import { twoFactorController } from '../controllers/twoFactor.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

// Login completion requires the short-lived challenge returned after password verification.
router.post('/auth/2fa-verify', asyncHandler(twoFactorController.verifyLogin));

// Authenticated 2FA management endpoints
router.get('/2fa/status', authenticate, requireAuth, asyncHandler(twoFactorController.status));
router.post('/2fa/setup', authenticate, requireAuth, asyncHandler(twoFactorController.setup));
router.post('/2fa/enable', authenticate, requireAuth, asyncHandler(twoFactorController.enable));
router.post('/2fa/disable', authenticate, requireAuth, asyncHandler(twoFactorController.disable));
router.post('/2fa/verify', authenticate, requireAuth, asyncHandler(twoFactorController.verify));

export default router;
