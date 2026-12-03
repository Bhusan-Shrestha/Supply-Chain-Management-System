import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { inventoryRepository } from './inventory.repository.js';
import { z } from 'zod';

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

const createWarehouseSchema = z.object({
  name: z.string().min(1).max(120),
  code: z.string().min(1).max(30),
  location: z.string().optional(),
  capacity: z.number().int().min(0).optional(),
});

export const inventoryController = {
  async listWarehouses(req: Request, res: Response) {
    const user = (req as any).user;
    const warehouses = await inventoryRepository.listWarehouses(
      user.organizationId ?? null, user.kind === 'platform_admin',
    );
    res.json(warehouses);
  },

  async getWarehouse(req: Request, res: Response) {
    const user = (req as any).user;
    const warehouse = await inventoryRepository.getWarehouse(
      req.params.id as string, user.organizationId ?? null, user.kind === 'platform_admin',
    );
    if (!warehouse) {
      throw Object.assign(new Error('Warehouse not found'), { statusCode: 404, isOperational: true });
    }
    res.json(warehouse);
  },

  async createWarehouse(req: Request, res: Response) {
    const { name, code, location, capacity } = createWarehouseSchema.parse(req.body);
    const id = randomUUID();
    const orgId = (req as any).user?.organizationId ?? null;
    const created = await inventoryRepository.createWarehouse(id, orgId, { name, code, location, capacity });
    res.status(201).json(created);
  },

  async listStockMovements(req: Request, res: Response) {
    const user = (req as any).user;
    const movements = await inventoryRepository.listStockMovements(
      user.organizationId ?? null, user.kind === 'platform_admin',
    );
    res.json(movements);
  },

  async getInventorySummary(req: Request, res: Response) {
    const user = (req as any).user;
    const summary = await inventoryRepository.getInventorySummary(
      user.organizationId ?? null, user.kind === 'platform_admin',
    );
    res.json(summary);
  },
};

export const inventoryRoutes = [
  { method: 'get', path: '/warehouses', handler: asyncHandler(inventoryController.listWarehouses) },
  { method: 'get', path: '/warehouses/:id', handler: asyncHandler(inventoryController.getWarehouse) },
  {
    method: 'post',
    path: '/warehouses',
    handler: asyncHandler(inventoryController.createWarehouse),
  },
  {
    method: 'get',
    path: '/stock/movements',
    handler: asyncHandler(inventoryController.listStockMovements),
  },
  {
    method: 'get',
    path: '/inventory',
    handler: asyncHandler(inventoryController.getInventorySummary),
  },
] as const;
