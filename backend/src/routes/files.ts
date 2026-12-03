import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { fileController } from '../controllers/file.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.post('/files/prepare', authenticate, requireAuth, requirePermission('file.upload'), asyncHandler(fileController.prepareUpload));
router.post('/files/:id/verify', authenticate, requireAuth, asyncHandler(fileController.verifyUpload));
router.get('/files/:id', authenticate, requireAuth, asyncHandler(fileController.getFile));
router.get('/files/:id/download-url', authenticate, requireAuth, asyncHandler(fileController.getDownloadUrl));
router.get('/files', authenticate, requireAuth, asyncHandler(fileController.listFiles));
router.post('/files/upload/:id', authenticate, requireAuth, requirePermission('file.upload'), asyncHandler(fileController.uploadFile));

export default router;
