// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { returnModel } from '../models/return.model.js';
import { z } from 'zod';

export const returnController = {
  async list(req: Request, res: Response) {
    const user = req.user;
    const returns = await returnModel.list(user.organizationId ?? null, user.kind);
    res.json(returns);
  },



  async decide(req: Request, res: Response) {
    const { decision, reason } = z.object({
      decision: z.enum(['approve', 'reject']),
      reason: z.string().optional(),
    }).parse(req.body);
    const user = req.user;
    const result = await returnModel.decide(req.params.id as string, decision, user.id, reason ?? null, user.organizationId ?? null);
    res.json(result);
  },



};
