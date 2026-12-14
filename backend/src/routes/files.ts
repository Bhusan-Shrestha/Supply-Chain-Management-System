import type { Request, Response, NextFunction } from 'express';
import { Router, raw } from 'express';
import { requireUuidParams } from '../middleware/params.js';
import { authenticate, requireAuth } from '../middleware/auth.js';
import { fileController } from '../controllers/file.controller.js';

const router: Router = Router();
requireUuidParams(router, 'imageId');

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

// Public product images: served through the API so the frontend stays same-origin.
router.get(
  ['/files/public/product-images/:imageId', '/files/public/product-images/by-product/:productId'],
  asyncHandler(fileController.getPublicProductImage.bind(fileController)),
);

router.post(
  '/files/upload/direct',
  authenticate,
  requireAuth,
  raw({ type: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'], limit: '5mb' }),
  asyncHandler(fileController.uploadDirect.bind(fileController)),
);


export default router;
