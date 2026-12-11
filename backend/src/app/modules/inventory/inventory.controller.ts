import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { inventoryModel } from '../../../models/inventory.model.js';
import { z } from 'zod';

type AuthUser = {
  id: string;
  email: string;
  kind: string;
  organizationId: string | null;
  organizationType: string | null;
  permissions: string[];
};

type AuthRequest = Request & { user?: AuthUser };

function asyncHandler(fn: (req: AuthRequest, res: Response, next: (err?: unknown) => void) => Promise<unknown>) {
  return (req: AuthRequest, res: Response, next: (err?: unknown) => void) =>
    Promise.resolve(fn(req, res, next)).catch(next);
}

export const inventoryController = {
  async listStockMovements(req: AuthRequest, res: Response) {
    const user = req.user;
    const orgId = user?.organizationId ?? null;
    const movements = await inventoryModel.listStockMovements(orgId, false);
    res.json(movements);
  },

  async getInventorySummary(req: AuthRequest, res: Response) {
    const user = req.user;
    const orgId = user?.organizationId ?? null;
    const summary = await inventoryModel.getInventorySummary(orgId, false);
    res.json(summary);
  },

  async listStockBalances(req: AuthRequest, res: Response) {
    const user = req.user;
    const orgId = user?.organizationId ?? null;
    const balances = await inventoryModel.listStockBalances(orgId, false);
    res.json(balances);
  },

  async createStockMovement(req: AuthRequest, res: Response) {
    const { productId, batchId, type, quantity, reference, reason } = z.object({
      productId: z.string().uuid(),
      batchId: z.string().uuid().optional(),
      type: z.enum(['IN', 'OUT']),
      quantity: z.number().int().positive(),
      reference: z.string().max(100).optional(),
      reason: z.string().min(1).max(200),
    }).parse(req.body);
    const id = randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const created = await inventoryModel.createStockMovement(id, orgId, {
      productId, batchId, type, quantity, reference, reason,
    });
    res.status(201).json(created);
  },

  async createStockReservation(req: AuthRequest, res: Response) {
    const { productId, quantity, unitPrice } = z.object({
      productId: z.string().uuid(),
      quantity: z.number().int().positive(),
      unitPrice: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
    }).parse(req.body);
    const id = randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const created = await inventoryModel.createStockReservation(id, orgId, {
      productId,
      quantity,
      unitPrice,
    });
    res.status(201).json(created);
  },

  async listReservations(req: AuthRequest, res: Response) {
    const user = req.user;
    const reservations = await inventoryModel.listReservations(
      user.organizationId ?? null, false,
    );
    res.json(reservations);
  },

  async releaseReservation(req: AuthRequest, res: Response) {
    const user = req.user;
    const result = await inventoryModel.releaseReservation(
      req.params.id as string, user.organizationId ?? null,
    );
    res.json(result);
  },

  async listNearExpiry(req: AuthRequest, res: Response) {
    const user = req.user;
    const nearExpiry = await inventoryModel.listNearExpiry(
      user.organizationId ?? null, false,
    );
    res.json(nearExpiry);
  },

  async allocateFefo(req: AuthRequest, res: Response) {
    const { productId, quantity } = z.object({
      productId: z.string().uuid(),
      quantity: z.number().int().positive(),
    }).parse(req.body);
    const orgId = req.user?.organizationId ?? null;
    const result = await inventoryModel.allocateFefo(orgId, { productId, quantity });
    res.status(201).json(result);
  },
};

export const inventoryRoutes = [
  { method: 'get', path: '/stock/movements', handler: asyncHandler(inventoryController.listStockMovements.bind(inventoryController)) },
  { method: 'get', path: '/stock/balances', handler: asyncHandler(inventoryController.listStockBalances.bind(inventoryController)) },
  { method: 'post', path: '/stock/movements', handler: asyncHandler(inventoryController.createStockMovement.bind(inventoryController)) },
  { method: 'post', path: '/stock/allocate/fefo', handler: asyncHandler(inventoryController.allocateFefo.bind(inventoryController)) },
  { method: 'post', path: '/stock/reservations', handler: asyncHandler(inventoryController.createStockReservation.bind(inventoryController)) },
  { method: 'get', path: '/stock/reservations', handler: asyncHandler(inventoryController.listReservations.bind(inventoryController)) },
  { method: 'post', path: '/stock/reservations/:id/release', handler: asyncHandler(inventoryController.releaseReservation.bind(inventoryController)) },
  { method: 'get', path: '/stock/near-expiry', handler: asyncHandler(inventoryController.listNearExpiry.bind(inventoryController)) },
  { method: 'get', path: '/inventory', handler: asyncHandler(inventoryController.getInventorySummary.bind(inventoryController)) },
] as const;