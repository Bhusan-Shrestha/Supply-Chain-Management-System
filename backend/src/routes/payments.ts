import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import { requireUuidParams } from '../middleware/params.js';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { creditModel, paymentModel } from '../models/payment.model.js';

const router: Router = Router();
requireUuidParams(router, 'id', 'sellerId');

const guard = (permission: string | null, fn: (req: Request, res: Response) => Promise<unknown>) => [
  authenticate,
  requireAuth,
  ...(permission ? [requirePermission(permission)] : []),
  (req: Request, res: Response, next: NextFunction) => void fn(req, res).catch(next),
];

const orgOf = (req: Request) => {
  const orgId = req.user.organizationId;
  if (!orgId) throw Object.assign(new Error('Join an organization first'), { statusCode: 403, isOperational: true });
  return orgId;
};
const kindBody = z.strictObject({ kind: z.enum(['full', 'advance', 'balance']) });
const payBody = kindBody.extend({ gateway: z.enum(['khalti', 'esewa']).default('khalti') });

router.get('/orders/:id/payments', ...guard(null, async (req, res) => {
  res.json(await paymentModel.forOrder(req.params.id as string, req.user));
}));
router.post('/orders/:id/pay', ...guard('order.create', async (req, res) => {
  const { kind, gateway } = payBody.parse(req.body);
  res.json(await paymentModel.startOnline(req.params.id as string, req.user, kind, gateway));
}));
router.post('/orders/:id/payments/cash', ...guard('order.process', async (req, res) => {
  res.json(await paymentModel.receiveCash(req.params.id as string, req.user, kindBody.parse(req.body).kind));
}));
router.post('/payments/verify', ...guard(null, async (req, res) => {
  res.json(await paymentModel.verify(z.strictObject({ pidx: z.string().min(1).max(100) }).parse(req.body).pidx, req.user));
}));
router.post('/payments/:id/refund', ...guard('order.approve', async (req, res) => {
  await paymentModel.refund(req.params.id as string, req.user);
  res.json({ ok: true });
}));

router.get('/credit', ...guard(null, async (req, res) => {
  res.json(await creditModel.overview(orgOf(req)));
}));
router.get('/credit/offer/:sellerId', ...guard(null, async (req, res) => {
  res.json({ offer: await creditModel.offer(req.params.sellerId as string) });
}));
router.put('/credit/terms', ...guard('order.approve', async (req, res) => {
  const body = z.strictObject({ dueDays: z.number().int().min(1).max(365), active: z.boolean() }).parse(req.body);
  await creditModel.setTerms(orgOf(req), body);
  res.json({ ok: true });
}));

export default router;
