// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { Router } from 'express';
import { authenticate, requireAuth } from '../middleware/auth.js';
import { authController } from '../controllers/auth.controller.js';
import { passwordController } from '../controllers/password.controller.js';

const router: Router = Router();

router.post('/auth/login', authController.login);
router.post('/auth/refresh', authController.refresh);
router.post('/auth/logout', authController.logout);
router.get('/auth/me', authenticate, requireAuth, authController.me);
router.get('/me', authenticate, requireAuth, authController.me);

// Public registration
router.post('/auth/register/customer', authController.registerCustomer);
router.post('/auth/register/organization', authController.registerOrganization);

// Email verification
router.post('/auth/verify-email', passwordController.verifyEmail);
router.post('/auth/request-verify-email', passwordController.requestVerifyEmail);

// Password reset
router.post('/auth/forgot-password', passwordController.forgotPassword);
router.post('/auth/reset-password', passwordController.resetPassword);

export default router;

