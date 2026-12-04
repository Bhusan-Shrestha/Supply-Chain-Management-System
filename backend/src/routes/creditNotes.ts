import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { creditNoteController } from '../controllers/creditNote.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/credit-notes', authenticate, requireAuth, requirePermission('credit.manage'), asyncHandler(creditNoteController.list.bind(creditNoteController)));
router.get('/credit-notes/:id', authenticate, requireAuth, requirePermission('credit.manage'), asyncHandler(creditNoteController.getById.bind(creditNoteController)));
router.post('/credit-notes', authenticate, requireAuth, requirePermission('credit.manage'), asyncHandler(creditNoteController.create.bind(creditNoteController)));

export default router;


