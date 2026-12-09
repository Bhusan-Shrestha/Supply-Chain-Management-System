// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { bomModel } from '../models/bom.model.js';
import { z } from 'zod';

export const bomController = {
  async list(req: Request, res: Response) {
    const user = req.user;
    const boms = await bomModel.list(user.organizationId, user.kind);
    res.json(boms);
  },

  async getById(req: Request, res: Response) {
    const bom = await bomModel.getById(req.params.id as string);
    if (!bom) throw Object.assign(new Error('BOM not found'), { statusCode: 404, isOperational: true });
    res.json(bom);
  },

  async create(req: Request, res: Response) {
    const { finishedProductId, version, lines } = z.object({
      finishedProductId: z.string().uuid(),
      version: z.string().trim().min(1).max(30),
      lines: z.array(z.object({
        componentProductId: z.string().uuid(),
        quantity: z.number().int().positive(),
      })).min(1).max(40),
    }).parse(req.body);
    const id = randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const created = await bomModel.create(id, orgId, { finishedProductId, version, lines });
    res.status(201).json(created);
  },

  async update(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    const { finishedProductId, version, lines, active } = z.object({
      finishedProductId: z.string().uuid().optional(),
      version: z.string().trim().min(1).max(30).optional(),
      lines: z.array(z.object({
        componentProductId: z.string().uuid(),
        quantity: z.number().int().positive(),
      })).optional(),
      active: z.boolean().optional(),
    }).parse(req.body);
    await bomModel.update(req.params.id as string, orgId, {
      finishedProductId, version, lines, active,
    });
    res.json({ id: req.params.id });
  },

  async remove(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    await bomModel.remove(req.params.id as string, orgId);
    res.status(204).end();
  },
};


