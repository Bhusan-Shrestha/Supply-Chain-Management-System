import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import { requireUuidParams } from '../middleware/params.js';
import { authenticate, requireAuth } from '../middleware/auth.js';
import { chatModel } from '../models/chat.model.js';
import { notifyMessage, readMessages } from '../services/notify.service.js';

const router: Router = Router();
requireUuidParams(router, 'userId', 'productId');

function handle(fn: (req: Request, res: Response) => Promise<unknown>) {
  return [
    authenticate,
    requireAuth,
    (req: Request, res: Response, next: NextFunction) => void fn(req, res).catch(next),
  ];
}

const fail = (status: number, message: string) =>
  Object.assign(new Error(message), { statusCode: status, isOperational: true });

const searchText = (value: unknown) => z.string().max(80).default('').parse(value).trim();

const messageSchema = z
  .strictObject({
    body: z.string().trim().max(2000).default(''),
    productId: z.string().uuid().nullable().optional(),
  })
  .refine((m) => m.body !== '' || m.productId, { message: 'Write a message or add a product', path: ['body'] });

router.get('/chat/people', ...handle(async (req, res) => {
  res.json(await chatModel.listPeople(req.user!.id, z.string().uuid().parse(req.query.organization)));
}));

router.get('/chat/conversations', ...handle(async (req, res) => {
  res.json(await chatModel.listConversations(req.user!.id));
}));

router.get('/chat/messages/:userId', ...handle(async (req, res) => {
  const peer = req.params.userId as string;
  await readMessages(req.user!.id, peer);
  res.json(await chatModel.listMessages(req.user!.id, peer));
}));

router.post('/chat/messages/:userId', ...handle(async (req, res) => {
  const { body, productId } = messageSchema.parse(req.body);
  if (productId && !(await chatModel.canShare(productId, req.user!.organizationId))) {
    throw fail(404, 'You cannot share this product');
  }
  const sent = await chatModel.send(req.user!.id, req.params.userId as string, body, productId ?? null);
  if (!sent) throw fail(404, 'This person cannot receive messages');
  await notifyMessage(req.params.userId as string, { id: req.user!.id, name: await chatModel.nameOf(req.user!.id) }, body || 'Shared a product');
  res.status(201).json(sent);
}));

router.get('/chat/products', ...handle(async (req, res) => {
  res.json(await chatModel.searchProducts(req.user!.organizationId, searchText(req.query.search)));
}));

router.get('/chat/products/:productId', ...handle(async (req, res) => {
  const product = await chatModel.getProduct(req.params.productId as string, req.user!.organizationId, req.user!.id);
  if (!product) throw fail(404, 'This product is no longer available');
  res.json(product);
}));

export default router;
