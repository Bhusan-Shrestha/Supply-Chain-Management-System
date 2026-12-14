import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth } from '../middleware/auth.js';
import { getMongo } from '../db/mongo.js';
import { chatModel } from '../models/chat.model.js';
import { dataVersion } from '../services/live.service.js';

const router: Router = Router();

/** One small request the browser repeats: has anything changed, and what has this person not seen. */
router.get('/live', authenticate, requireAuth, (req: Request, res: Response, next: NextFunction) => {
  const organizationId = req.user!.organizationId ?? null;
  const unseen = (link: RegExp) => getMongo().collection('notifications').countDocuments({ organizationId, read: false, link });
  void Promise.all([unseen(/^\/orders\//), unseen(/^\/reviews/), unseen(/^\/returns/), unseen(/^\/claims/), chatModel.unread(req.user!.id)])
    .then(([orders, reviews, returns, claims, chat]) => res.json({ version: dataVersion(), orders, reviews, returns, claims, chat }))
    .catch(next);
});

export default router;
