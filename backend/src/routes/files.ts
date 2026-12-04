import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { fileController } from '../controllers/file.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.post('/files/prepare', authenticate, requireAuth, requirePermission('file.upload'), asyncHandler(fileController.prepareUpload.bind(fileController)));
router.post('/files/:id/verify', authenticate, requireAuth, asyncHandler(fileController.verifyUpload.bind(fileController)));
router.get('/files/:id', authenticate, requireAuth, asyncHandler(fileController.getFile.bind(fileController)));
router.get('/files/:id/download-url', authenticate, requireAuth, asyncHandler(fileController.getDownloadUrl.bind(fileController)));
router.get('/files', authenticate, requireAuth, asyncHandler(fileController.listFiles.bind(fileController)));
router.post('/files/upload/:id', authenticate, requireAuth, requirePermission('file.upload'), asyncHandler(fileController.uploadFile.bind(fileController)));
router.delete('/files/:id', authenticate, requireAuth, requirePermission('file.upload'), asyncHandler(fileController.deleteFile.bind(fileController)));

export default router;


