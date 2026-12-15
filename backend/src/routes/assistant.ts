import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { authenticate, requireAuth } from '../middleware/auth.js';
import { rateLimitStore } from '../utils/rate-limit-store.js';
import { assistant } from '../services/assistant.service.js';

const router: Router = Router();

// The free NVIDIA key is shared by everyone, so each person gets a small allowance.
const busy = (message: string) => (_req: Request, res: Response) => { res.status(429).json({ error: message, code: 'rate_limited' }); };
const perUser = rateLimit({
  store: rateLimitStore('rl:assistant:user:'), passOnStoreError: true,
  windowMs: 60_000, max: 10, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => req.user.id,
  handler: busy('Slow down: you can send 10 messages a minute.'),
});
// The free key is one shared allowance, so everyone together is capped too.
const everyone = rateLimit({
  store: rateLimitStore('rl:assistant:all:'), passOnStoreError: true,
  windowMs: 60_000, max: 40, standardHeaders: false, legacyHeaders: false,
  keyGenerator: () => 'all',
  handler: busy('The assistant is busy right now. Try again in a minute.'),
});

const guard = (fn: (req: Request, res: Response) => Promise<unknown>, ...before: RequestHandler[]) => [
  authenticate,
  requireAuth,
  (req: Request, res: Response, next: NextFunction) => {
    if (!req.user.organizationId) {
      res.status(403).json({ error: 'Join an organization to use the assistant.', code: 'no_organization' });
      return;
    }
    next();
  },
  ...before,
  (req: Request, res: Response, next: NextFunction) => void fn(req, res).catch(next),
];

router.get('/assistant/messages', ...guard(async (req, res) => {
  res.json({ data: await assistant.messages(req.user.id) });
}));
router.post('/assistant/messages', ...guard(async (req, res) => {
  const { message } = z.strictObject({ message: z.string().trim().min(1).max(1000) }).parse(req.body);
  const user = { id: req.user.id, email: req.user.email, organizationId: req.user.organizationId! };
  res.json({ reply: await assistant.ask(user, message) });
}, perUser, everyone));
router.delete('/assistant/messages', ...guard(async (req, res) => {
  await assistant.clear(req.user.id);
  res.json({ ok: true });
}));

export default router;
