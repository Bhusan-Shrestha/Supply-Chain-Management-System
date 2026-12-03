import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, Response } from 'express';

import { inventoryModel } from '../models/inventory.model.js';
import { inventoryController } from './inventory.controller.js';

vi.mock('../models/inventory.model.js', () => ({
  inventoryModel: {
    listWarehouses: vi.fn(),
    createWarehouse: vi.fn(),
    getWarehouse: vi.fn(),
    listStockMovements: vi.fn(),
    getInventorySummary: vi.fn(),
    listStockBalances: vi.fn(),
    createStockMovement: vi.fn(),
    transferStock: vi.fn(),
    listStockTransfers: vi.fn(),
    allocateFefo: vi.fn(),
    createStockReservation: vi.fn(),
    listReservations: vi.fn(),
    releaseReservation: vi.fn(),
    listNearExpiry: vi.fn(),
  },
}));

// Valid RFC 4122 UUIDs (version 4 variant)
const TEST_WH_ID = '11111111-1111-4111-8111-111111111111';
const TEST_PRODUCT_ID = '22222222-2222-4222-8222-222222222222';
const TEST_RES_ID = '33333333-3333-4333-8333-333333333333';

function makeReq(overrides: any = {}): Request & { user?: any; params: any; query: any; body: any } {
  return {
    params: {},
    query: {},
    body: {},
    user: {
      id: 'user-1',
      email: 'admin@example.com',
      kind: 'org_admin',
      organizationId: 'org-1',
      organizationType: 'retailer',
      permissions: ['inventory.view', 'stock.adjust', 'warehouse.manage', 'stock.transfer'],
    },
    ...overrides,
  } as any;
}

function makeRes(): Response & { statusCode?: number; body?: any; jsonCalls: any[]; statusCalls: number[] } {
  const res: any = {
    jsonCalls: [],
    statusCalls: [],
  };
  res.status = vi.fn((code: number) => {
    res.statusCalls.push(code);
    return res;
  });
  res.json = vi.fn((body: any) => {
    res.jsonCalls.push(body);
    res.body = body;
    res.statusCode = res.statusCode || 200;
    return res;
  });
  return res;
}

describe('inventoryController', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('listWarehouses', () => {
    it('returns list of warehouses', async () => {
      const req = makeReq();
      const res = makeRes();
      vi.mocked(inventoryModel.listWarehouses).mockResolvedValue([]);

      await inventoryController.listWarehouses(req, res);

      expect(res.json).toHaveBeenCalledWith([]);
    });
  });

  describe('getWarehouse', () => {
    it('returns warehouse by id', async () => {
      const req = makeReq({ params: { id: TEST_WH_ID } });
      const res = makeRes();
      const mockWh = { id: TEST_WH_ID, name: 'Main Warehouse', code: 'WH-01' };
      vi.mocked(inventoryModel.getWarehouse).mockResolvedValue(mockWh);

      await inventoryController.getWarehouse(req, res);

      expect(res.json).toHaveBeenCalledWith(mockWh);
    });

    it('returns 404 when warehouse not found', async () => {
      const req = makeReq({ params: { id: TEST_WH_ID } });
      const res = makeRes();
      vi.mocked(inventoryModel.getWarehouse).mockResolvedValue(null);

      let thrown: any;
      try {
        await inventoryController.getWarehouse(req, res);
      } catch (err) {
        thrown = err;
      }
      expect(thrown.statusCode).toBe(404);
    });
  });

  describe('createWarehouse', () => {
    it('creates a warehouse', async () => {
      const req = makeReq({
        body: { name: 'East Warehouse', code: 'EWH-01', location: 'Kathmandu', capacity: 1000 },
      });
      const res = makeRes();
      vi.mocked(inventoryModel.createWarehouse).mockResolvedValue({ id: TEST_WH_ID, name: 'East Warehouse', code: 'EWH-01' });

      await inventoryController.createWarehouse(req, res);

      expect(res.statusCalls).toContain(201);
      expect(res.json).toHaveBeenCalledWith({ id: TEST_WH_ID, name: 'East Warehouse', code: 'EWH-01' });
    });
  });

  describe('listStockMovements', () => {
    it('returns list of stock movements', async () => {
      const req = makeReq();
      const res = makeRes();
      vi.mocked(inventoryModel.listStockMovements).mockResolvedValue([]);

      await inventoryController.listStockMovements(req, res);

      expect(res.json).toHaveBeenCalledWith([]);
    });
  });

  describe('getInventorySummary', () => {
    it('returns inventory summary', async () => {
      const req = makeReq();
      const res = makeRes();
      const mockSummary = { productCount: 10, totalOnHand: 100, totalReserved: 10, totalAvailable: 90 };
      vi.mocked(inventoryModel.getInventorySummary).mockResolvedValue(mockSummary);

      await inventoryController.getInventorySummary(req, res);

      expect(res.json).toHaveBeenCalledWith(mockSummary);
    });
  });

  describe('listStockBalances', () => {
    it('returns list of stock balances', async () => {
      const req = makeReq();
      const res = makeRes();
      vi.mocked(inventoryModel.listStockBalances).mockResolvedValue([]);

      await inventoryController.listStockBalances(req, res);

      expect(res.json).toHaveBeenCalledWith([]);
    });
  });

  describe('createStockMovement', () => {
    it('creates a stock movement', async () => {
      const req = makeReq({
        body: { productId: TEST_PRODUCT_ID, warehouseId: TEST_WH_ID, type: 'IN', quantity: 50, reason: 'Restock' },
      });
      const res = makeRes();
      vi.mocked(inventoryModel.createStockMovement).mockResolvedValue({ id: 'mov-1' });

      await inventoryController.createStockMovement(req, res);

      expect(res.statusCalls).toContain(201);
    });
  });

  describe('transferStock', () => {
    it('transfers stock between warehouses', async () => {
      const req = makeReq({
        body: { productId: TEST_PRODUCT_ID, fromWarehouseId: TEST_WH_ID, toWarehouseId: TEST_WH_ID, quantity: 10, reason: 'Transfer' },
      });
      const res = makeRes();
      vi.mocked(inventoryModel.transferStock).mockResolvedValue({ id: 'mov-1' });

      await inventoryController.transferStock(req, res);

      expect(res.statusCalls).toContain(201);
    });
  });

  describe('listStockTransfers', () => {
    it('returns the transfer list with pagination metadata', async () => {
      const req = makeReq();
      const res = makeRes();
      vi.mocked(inventoryModel.listStockTransfers).mockResolvedValue([]);

      await inventoryController.listStockTransfers(req, res);

      expect(inventoryModel.listStockTransfers).toHaveBeenCalledWith('org-1', false);
      expect(res.json).toHaveBeenCalledWith({ data: [], meta: { total: 0 } });
    });
  });

  describe('allocateFefo', () => {
    it('allocates stock using FEFO', async () => {
      const req = makeReq({
        body: { productId: TEST_PRODUCT_ID, warehouseId: TEST_WH_ID, quantity: 5 },
      });
      const res = makeRes();
      vi.mocked(inventoryModel.allocateFefo).mockResolvedValue({
        allocations: [{ batchId: TEST_PRODUCT_ID, batchNumber: 'B001', quantity: 5 }],
        totalAllocated: 5,
      });

      await inventoryController.allocateFefo(req, res);

      expect(res.statusCalls).toContain(201);
    });
  });

  describe('createStockReservation', () => {
    it('creates a stock reservation', async () => {
      const req = makeReq({
        body: { productId: TEST_PRODUCT_ID, quantity: 10, warehouseId: TEST_WH_ID },
      });
      const res = makeRes();
      vi.mocked(inventoryModel.createStockReservation).mockResolvedValue({ id: TEST_RES_ID });

      await inventoryController.createStockReservation(req, res);

      expect(res.statusCalls).toContain(201);
    });
  });

  describe('listReservations', () => {
    it('returns list of reservations', async () => {
      const req = makeReq();
      const res = makeRes();
      vi.mocked(inventoryModel.listReservations).mockResolvedValue([]);

      await inventoryController.listReservations(req, res);

      expect(res.json).toHaveBeenCalledWith([]);
    });
  });

  describe('releaseReservation', () => {
    it('releases a reservation', async () => {
      const req = makeReq({ params: { id: TEST_RES_ID } });
      const res = makeRes();
      vi.mocked(inventoryModel.releaseReservation).mockResolvedValue({ id: TEST_RES_ID, status: 'released' });

      await inventoryController.releaseReservation(req, res);

      expect(res.json).toHaveBeenCalledWith({ id: TEST_RES_ID, status: 'released' });
    });
  });

  describe('listNearExpiry', () => {
    it('returns near-expiry batches', async () => {
      const req = makeReq();
      const res = makeRes();
      vi.mocked(inventoryModel.listNearExpiry).mockResolvedValue([]);

      await inventoryController.listNearExpiry(req, res);

      expect(res.json).toHaveBeenCalledWith([]);
    });
  });
});
