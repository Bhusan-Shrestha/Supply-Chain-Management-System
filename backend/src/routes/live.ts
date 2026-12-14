import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth } from '../middleware/auth.js';
import { getMongo } from '../db/mongo.js';
import { chatModel } from '../models/chat.model.js';
import { dataVersion } from '../services/live.service.js';
import { mine } from '../services/notify.service.js';

const router: Router = Router();

/** One small request the browser repeats: has anything changed, and what has this person not seen. */
router.get('/live', authenticate, requireAuth, (req: Request, res: Response, next: NextFunction) => {
  const organizationId = req.user!.organizationId ?? null;
  const unseen = (link: RegExp) => getMongo().collection('notifications').countDocuments({ organizationId, read: false, link });
  const newest = getMongo().collection('notifications').find(
    { ...mine(req.user!), read: false },
    { projection: { _id: 0, id: 1, title: 1, message: 1, link: 1, createdAt: 1 }, sort: { createdAt: -1 } },
  ).limit(1).next();
  void Promise.all([unseen(/^\/orders\//), unseen(/^\/reviews/), unseen(/^\/returns/), unseen(/^\/claims/), chatModel.unread(req.user!.id), newest])
    .then(([orders, reviews, returns, claims, chat, note]) => res.json({ version: dataVersion(), orders, reviews, returns, claims, chat, note }))
    .catch(next);
});

export default router;
