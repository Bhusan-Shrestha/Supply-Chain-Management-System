import type { Request, Response, NextFunction } from 'express';
import { Router, raw } from 'express';
import { authenticate, requireAuth } from '../middleware/auth.js';
import { fileController } from '../controllers/file.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

// Public product images: served through the API so the frontend stays same-origin.
router.get(
  '/files/public/product-images/:imageId',
  asyncHandler(fileController.getPublicProductImage.bind(fileController)),
);

router.post(
  '/files/upload/direct',
  authenticate,
  requireAuth,
  raw({ type: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'], limit: '5mb' }),
  asyncHandler(fileController.uploadDirect.bind(fileController)),
);

router.post('/files/upload/prepare', authenticate, requireAuth, asyncHandler(fileController.prepareUpload.bind(fileController)));
router.post('/files/upload/:id/confirm', authenticate, requireAuth, asyncHandler(fileController.confirmUpload.bind(fileController)));
router.get('/files/:id/url', authenticate, requireAuth, asyncHandler(fileController.getFileUrl.bind(fileController)));
router.delete('/files/:id', authenticate, requireAuth, asyncHandler(fileController.deleteFile.bind(fileController)));

export default router;
