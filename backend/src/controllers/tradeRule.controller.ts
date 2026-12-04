// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { tradeRuleModel } from '../models/tradeRule.model.js';
import { z } from 'zod';

export const tradeRuleController = {
  async list(_req: Request, res: Response) {
    const rules = await tradeRuleModel.list();
    res.json(rules);
  },

  async create(req: Request, res: Response) {
    const { sellerOrganizationType, buyerOrganizationType, allowed, reason } = z.object({
      sellerOrganizationType: z.enum(['manufacturer', 'wholesaler', 'retailer']),
      buyerOrganizationType: z.enum(['manufacturer', 'wholesaler', 'retailer', 'customer']),
      allowed: z.boolean().default(true),
      reason: z.string().optional(),
    }).parse(req.body);
    const id = randomUUID();
    try {
      const created = await tradeRuleModel.create(id, {
        sellerOrganizationType, buyerOrganizationType, allowed, reason,
      });
      res.status(201).json(created);
    } catch (err) {
      if ((err as any).code === '23505') {
        // Duplicate trade rule - return existing
        const existing = await tradeRuleModel.check(sellerOrganizationType, buyerOrganizationType);
        res.status(200).json({ id, ...existing, message: 'Trade rule already exists' });
      } else {
        throw err;
      }
    }
  },

  async update(req: Request, res: Response) {
    const { allowed } = z.object({ allowed: z.boolean() }).parse(req.body);
    const updated = await tradeRuleModel.update(req.params.id as string, allowed);
    if (!updated) throw Object.assign(new Error('Trade rule not found'), { statusCode: 404, isOperational: true });
    res.json(updated);
  },

  async check(req: Request, res: Response) {
    const { sellerOrganizationType, buyerOrganizationType } = z.object({
      sellerOrganizationType: z.enum(['manufacturer', 'wholesaler', 'retailer']),
      buyerOrganizationType: z.enum(['manufacturer', 'wholesaler', 'retailer', 'customer']),
    }).parse(req.query);
    const result = await tradeRuleModel.check(sellerOrganizationType, buyerOrganizationType);
    res.json(result);
  },
};


