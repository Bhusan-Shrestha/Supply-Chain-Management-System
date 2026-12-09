// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { productionModel } from '../models/production.model.js';
import { z } from 'zod';

export const productionController = {
  async list(req: Request, res: Response) {
    const user = req.user;
    const runs = await productionModel.list(user.organizationId, user.kind);
    res.json(runs);
  },

  async getById(req: Request, res: Response) {
    const run = await productionModel.getById(req.params.id as string);
    if (!run) throw Object.assign(new Error('Production run not found'), { statusCode: 404, isOperational: true });
    res.json(run);
  },

  async run(req: Request, res: Response) {
    const { bomId, warehouseId, outputQuantity, wastage } = z.object({
      bomId: z.string().uuid(),
      warehouseId: z.string().uuid(),
      outputQuantity: z.number().int().positive(),
      wastage: z.number().int().min(0).default(0),
    }).parse(req.body);
    const id = randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const result = await productionModel.runProduction(id, orgId, {
      bomId, warehouseId, outputQuantity, wastage,
    });
    res.status(201).json(result);
  },
};


