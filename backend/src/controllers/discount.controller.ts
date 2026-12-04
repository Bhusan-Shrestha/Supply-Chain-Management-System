// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { discountModel } from '../models/discount.model.js';
import { z } from 'zod';

export const discountController = {
  async list(req: Request, res: Response) {
    const user = req.user;
    const discounts = await discountModel.list(user.organizationId, user.kind);
    res.json(discounts);
  },

  async getById(req: Request, res: Response) {
    const discount = await discountModel.getById(req.params.id as string);
    if (!discount) throw Object.assign(new Error('Discount not found'), { statusCode: 404, isOperational: true });
    res.json(discount);
  },

  async create(req: Request, res: Response) {
    const { name, type, value, appliesTo, minQuantity, startDate, endDate } = z.object({
      name: z.string().min(1).max(120),
      type: z.enum(['percentage', 'fixed']),
      value: z.string().regex(/^\d+(\.\d{1,2})?$/),
      appliesTo: z.enum(['all', 'category', 'product']).default('all'),
      minQuantity: z.number().int().min(1).optional(),
      startDate: z.string().optional(),
      endDate: z.string().optional(),
    }).parse(req.body);
    const id = crypto.randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const created = await discountModel.create(id, orgId, {
      name, type, value, appliesTo, minQuantity, startDate, endDate,
    });
    res.status(201).json(created);
  },

  async update(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    const { name, type, value, appliesTo, minQuantity, startDate, endDate, active } = z.object({
      name: z.string().min(1).max(120).optional(),
      type: z.enum(['percentage', 'fixed']).optional(),
      value: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
      appliesTo: z.enum(['all', 'category', 'product']).optional(),
      minQuantity: z.number().int().min(1).optional(),
      startDate: z.string().optional(),
      endDate: z.string().optional(),
      active: z.boolean().optional(),
    }).parse(req.body);
    await discountModel.update(req.params.id as string, orgId, {
      name, type, value, appliesTo, minQuantity, startDate, endDate, active,
    });
    res.json({ id: req.params.id });
  },

  async remove(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    await discountModel.remove(req.params.id as string, orgId);
    res.status(204).end();
  },
};

import { randomUUID } from 'node:crypto';
const crypto = { randomUUID };


