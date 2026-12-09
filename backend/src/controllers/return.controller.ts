// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { returnModel } from '../models/return.model.js';
import { z } from 'zod';

export const returnController = {
  async list(req: Request, res: Response) {
    const user = req.user;
    const returns = await returnModel.list(user.organizationId, user.kind);
    res.json(returns);
  },

  async getById(req: Request, res: Response) {
    const ret = await returnModel.getById(req.params.id as string);
    if (!ret) throw Object.assign(new Error('Return not found'), { statusCode: 404, isOperational: true });
    res.json(ret);
  },

  async create(req: Request, res: Response) {
    const { orderId, reason } = z.object({
      orderId: z.string().uuid(),
      reason: z.string().min(1).max(500),
    }).parse(req.body);
    const id = randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const created = await returnModel.create(id, orderId, orgId, reason);
    res.status(201).json(created);
  },

  async decide(req: Request, res: Response) {
    const { decision, reason } = z.object({
      decision: z.enum(['approve', 'reject']),
      reason: z.string().optional(),
    }).parse(req.body);
    const user = req.user;
    const result = await returnModel.decide(req.params.id as string, decision, user.id, reason ?? null);
    res.json(result);
  },

  async requestPickup(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    const result = await returnModel.requestPickup(req.params.id as string, orgId);
    res.json(result);
  },

  async completePickup(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    const result = await returnModel.completePickup(req.params.id as string, orgId);
    res.json(result);
  },

  async returnStock(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    const result = await returnModel.returnStock(req.params.id as string, orgId);
    res.json(result);
  },

  async issueCreditNote(req: Request, res: Response) {
    const { amount, reason } = z.object({
      amount: z.string().regex(/^\d+\.\d{2}$/),
      reason: z.string().min(1).max(500),
    }).parse(req.body);
    const orgId = req.user?.organizationId ?? null;
    const result = await returnModel.issueCreditNote(req.params.id as string, orgId, amount, reason);
    res.status(201).json(result);
  },
};



