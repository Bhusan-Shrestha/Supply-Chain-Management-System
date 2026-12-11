// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { inventoryModel } from '../models/inventory.model.js';
import { z } from 'zod';

const crypto = { randomUUID };

export const inventoryController = {
  async listStockBalances(req: Request, res: Response) {
    const user = req.user;
    const balances = await inventoryModel.listStockBalances(
      user.organizationId ?? null, false,
    );
    res.json(balances);
  },

  async listStockMovements(req: Request, res: Response) {
    const user = req.user;
    const movements = await inventoryModel.listStockMovements(
      user.organizationId ?? null, false,
    );
    res.json(movements);
  },

  async getInventorySummary(req: Request, res: Response) {
    const user = req.user;
    const summary = await inventoryModel.getInventorySummary(
      user.organizationId ?? null, false,
    );
    res.json(summary);
  },

  async createStockMovement(req: Request, res: Response) {
    const { productId, batchId, type, quantity, reference, reason } = z.object({
      productId: z.string().uuid(),
      batchId: z.string().uuid().optional(),
      type: z.enum(['IN', 'OUT']),
      quantity: z.number().int().positive(),
      reference: z.string().max(100).optional(),
      reason: z.string().min(1).max(200),
    }).parse(req.body);
    const id = crypto.randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const created = await inventoryModel.createStockMovement(id, orgId, {
      productId, batchId, type, quantity, reference, reason,
    });
    res.status(201).json(created);
  },

  async createStockReservation(req: Request, res: Response) {
    const { productId, quantity, unitPrice } = z.object({
      productId: z.string().uuid(),
      quantity: z.number().int().positive(),
      unitPrice: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
    }).parse(req.body);
    const id = crypto.randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const created = await inventoryModel.createStockReservation(id, orgId, {
      productId,
      quantity,
      unitPrice,
    });
    res.status(201).json(created);
  },

  async listReservations(req: Request, res: Response) {
    const user = req.user;
    const reservations = await inventoryModel.listReservations(
      user.organizationId ?? null, false,
    );
    res.json(reservations);
  },

  async releaseReservation(req: Request, res: Response) {
    const user = req.user;
    const result = await inventoryModel.releaseReservation(
      req.params.id as string, user.organizationId ?? null,
    );
    res.json(result);
  },

  async listNearExpiry(req: Request, res: Response) {
    const user = req.user;
    const nearExpiry = await inventoryModel.listNearExpiry(
      user.organizationId ?? null, false,
    );
    res.json(nearExpiry);
  },

  async allocateFefo(req: Request, res: Response) {
    const { productId, quantity } = z.object({
      productId: z.string().uuid(),
      quantity: z.number().int().positive(),
    }).parse(req.body);
    const orgId = req.user?.organizationId ?? null;
    const result = await inventoryModel.allocateFefo(orgId, { productId, quantity });
    res.status(201).json(result);
  },
};