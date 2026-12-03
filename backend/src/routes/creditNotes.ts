import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { creditNoteController } from '../controllers/creditNote.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/credit-notes', authenticate, requireAuth, requirePermission('credit.manage'), asyncHandler(creditNoteController.list));
router.get('/credit-notes/:id', authenticate, requireAuth, requirePermission('credit.manage'), asyncHandler(creditNoteController.getById));
router.post('/credit-notes', authenticate, requireAuth, requirePermission('credit.manage'), asyncHandler(creditNoteController.create));

export default router;
