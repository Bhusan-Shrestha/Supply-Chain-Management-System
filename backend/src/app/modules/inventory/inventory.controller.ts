import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { inventoryRepository } from './inventory.repository.js';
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

const createWarehouseSchema = z.object({
  name: z.string().min(1).max(120),
  code: z.string().min(1).max(30),
  location: z.string().optional(),
  capacity: z.number().int().min(0).optional(),
});

export const inventoryController = {
  async listWarehouses(req: AuthRequest, res: Response) {
    const user = req.user;
    const orgId = user?.organizationId ?? null;
    const isPlatform = user?.kind === 'platform_admin';
    const warehouses = await inventoryRepository.listWarehouses(orgId, isPlatform);
    res.json(warehouses);
  },

  async getWarehouse(req: AuthRequest, res: Response) {
    const user = req.user;
    const orgId = user?.organizationId ?? null;
    const isPlatform = user?.kind === 'platform_admin';
    const warehouse = await inventoryRepository.getWarehouse(
      req.params.id as string, orgId, isPlatform,
    );
    if (!warehouse) {
      throw Object.assign(new Error('Warehouse not found'), { statusCode: 404, isOperational: true });
    }
    res.json(warehouse);
  },

  async createWarehouse(req: AuthRequest, res: Response) {
    const { name, code, location, capacity } = createWarehouseSchema.parse(req.body);
    const id = randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const created = await inventoryRepository.createWarehouse(id, orgId, { name, code, location, capacity });
    res.status(201).json(created);
  },

  async listStockMovements(req: AuthRequest, res: Response) {
    const user = req.user;
    const orgId = user?.organizationId ?? null;
    const isPlatform = user?.kind === 'platform_admin';
    const movements = await inventoryRepository.listStockMovements(orgId, isPlatform);
    res.json(movements);
  },

  async getInventorySummary(req: AuthRequest, res: Response) {
    const user = req.user;
    const orgId = user?.organizationId ?? null;
    const isPlatform = user?.kind === 'platform_admin';
    const summary = await inventoryRepository.getInventorySummary(orgId, isPlatform);
    res.json(summary);
  },
};

export const inventoryRoutes = [
  { method: 'get', path: '/warehouses', handler: asyncHandler(inventoryController.listWarehouses.bind(inventoryController)) },
  { method: 'get', path: '/warehouses/:id', handler: asyncHandler(inventoryController.getWarehouse.bind(inventoryController)) },
  {
    method: 'post',
    path: '/warehouses',
    handler: asyncHandler(inventoryController.createWarehouse.bind(inventoryController)),
  },
  {
    method: 'get',
    path: '/stock/movements',
    handler: asyncHandler(inventoryController.listStockMovements.bind(inventoryController)),
  },
  {
    method: 'get',
    path: '/inventory',
    handler: asyncHandler(inventoryController.getInventorySummary.bind(inventoryController)),
  },
] as const;
