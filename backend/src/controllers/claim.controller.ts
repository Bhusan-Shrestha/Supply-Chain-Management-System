// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { claimModel } from '../models/claim.model.js';
import { z } from 'zod';

export const claimController = {
  async list(req: Request, res: Response) {
    const user = req.user;
    const orderId =
      (req.params.id as string | undefined) ??
      (req.query.orderId as string | undefined) ??
      null;
    const claims = await claimModel.list(orderId, user.organizationId, user.kind);
    res.json(claims);
  },

  async getById(req: Request, res: Response) {
    const claim = await claimModel.getById(req.params.id as string);
    if (!claim) throw Object.assign(new Error('Claim not found'), { statusCode: 404, isOperational: true });
    res.json(claim);
  },

  async create(req: Request, res: Response) {
    const { orderId, reason, amount } = z.object({
      orderId: z.string().uuid(),
      reason: z.string().min(1).max(500),
      amount: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
    }).parse(req.body);
    const id = randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const claimantId = req.user?.id ?? null;
    const created = await claimModel.create(id, orderId, orgId, reason, claimantId, amount ?? null);
    res.status(201).json(created);
  },

  async decide(req: Request, res: Response) {
    const { decision, reason } = z.object({
      decision: z.enum(['approve', 'reject']),
      reason: z.string().optional(),
    }).parse(req.body);
    const user = req.user;
    const result = await claimModel.decide(req.params.id as string, decision, user.id, reason ?? null);
    res.json(result);
  },
};



