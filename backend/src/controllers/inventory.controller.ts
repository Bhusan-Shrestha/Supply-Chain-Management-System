// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { inventoryModel } from '../models/inventory.model.js';
import { z } from 'zod';

const crypto = { randomUUID };

export const inventoryController = {
  async listWarehouses(req: Request, res: Response) {
    const user = req.user;
    const warehouses = await inventoryModel.listWarehouses(
      user.organizationId ?? null, user.kind === 'platform_admin',
    );
    res.json(warehouses);
  },

  async getWarehouse(req: Request, res: Response) {
    const user = req.user;
    const warehouse = await inventoryModel.getWarehouse(
      req.params.id as string, user.organizationId ?? null, user.kind === 'platform_admin',
    );
    if (!warehouse) throw Object.assign(new Error('Warehouse not found'), { statusCode: 404, isOperational: true });
    res.json(warehouse);
  },

  async createWarehouse(req: Request, res: Response) {
    const { name, code, location, capacity } = z.object({
      name: z.string().min(1).max(120),
      code: z.string().min(1).max(30),
      location: z.string().optional(),
      capacity: z.number().int().min(0).optional(),
    }).parse(req.body);
    const id = crypto.randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const created = await inventoryModel.createWarehouse(id, orgId, { name, code, location, capacity });
    res.status(201).json(created);
  },

  async listStockBalances(req: Request, res: Response) {
    const user = req.user;
    const balances = await inventoryModel.listStockBalances(
      user.organizationId ?? null, user.kind === 'platform_admin',
    );
    res.json(balances);
  },

  async listStockMovements(req: Request, res: Response) {
    const user = req.user;
    const movements = await inventoryModel.listStockMovements(
      user.organizationId ?? null, user.kind === 'platform_admin',
    );
    res.json(movements);
  },

  async getInventorySummary(req: Request, res: Response) {
    const user = req.user;
    const summary = await inventoryModel.getInventorySummary(
      user.organizationId ?? null, user.kind === 'platform_admin',
    );
    res.json(summary);
  },

  async createStockMovement(req: Request, res: Response) {
    const { productId, warehouseId, batchId, type, quantity, reference, reason } = z.object({
      productId: z.string().uuid(),
      warehouseId: z.string().uuid(),
      batchId: z.string().uuid().optional(),
      type: z.enum(['IN', 'OUT']),
      quantity: z.number().int().positive(),
      reference: z.string().max(100).optional(),
      reason: z.string().min(1).max(200),
    }).parse(req.body);
    const id = crypto.randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const created = await inventoryModel.createStockMovement(id, orgId, {
      productId, warehouseId, batchId, type, quantity, reference, reason,
    });
    res.status(201).json(created);
  },

  async transferStock(req: Request, res: Response) {
    const { productId, fromWarehouseId, toWarehouseId, batchId, quantity, reference, reason } = z.object({
      productId: z.string().uuid(),
      fromWarehouseId: z.string().uuid(),
      toWarehouseId: z.string().uuid(),
      batchId: z.string().uuid().optional(),
      quantity: z.number().int().positive(),
      reference: z.string().max(100).optional(),
      reason: z.string().min(1).max(200),
    }).parse(req.body);
    const id = crypto.randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const result = await inventoryModel.transferStock(id, orgId, {
      productId, fromWarehouseId, toWarehouseId, batchId, quantity, reference, reason,
    });
    res.status(201).json(result);
  },

  async listStockTransfers(req: Request, res: Response) {
    const user = req.user;
    const transfers = await inventoryModel.listStockTransfers(
      user.organizationId ?? null, user.kind === 'platform_admin',
    );
    res.json({ data: transfers, meta: { total: transfers.length } });
  },

  async allocateFefo(req: Request, res: Response) {
    const { productId, warehouseId, quantity } = z.object({
      productId: z.string().uuid(),
      warehouseId: z.string().uuid(),
      quantity: z.number().int().positive(),
    }).parse(req.body);
    const orgId = req.user?.organizationId ?? null;
    const result = await inventoryModel.allocateFefo(orgId, { productId, warehouseId, quantity });
    res.status(201).json(result);
  },

  async createStockReservation(req: Request, res: Response) {
    const { productId, quantity, warehouseId } = z.object({
      productId: z.string().uuid(),
      quantity: z.number().int().positive(),
      warehouseId: z.string().uuid(),
    }).parse(req.body);
    const id = crypto.randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const created = await inventoryModel.createStockReservation(id, orgId, { productId, quantity, warehouseId });
    res.status(201).json(created);
  },

  async listReservations(req: Request, res: Response) {
    const user = req.user;
    const reservations = await inventoryModel.listReservations(
      user.organizationId ?? null, user.kind === 'platform_admin',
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
      user.organizationId ?? null, user.kind === 'platform_admin',
    );
    res.json(nearExpiry);
  },
};


