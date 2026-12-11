import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, Response } from 'express';

import { inventoryModel } from '../models/inventory.model.js';
import { inventoryController } from './inventory.controller.js';

vi.mock('../models/inventory.model.js', () => ({
  inventoryModel: {
    listStockMovements: vi.fn(),
    getInventorySummary: vi.fn(),
    listStockBalances: vi.fn(),
    createStockMovement: vi.fn(),
    allocateFefo: vi.fn(),
    createStockReservation: vi.fn(),
    listReservations: vi.fn(),
    releaseReservation: vi.fn(),
    listNearExpiry: vi.fn(),
  },
}));

// Valid RFC 4122 UUIDs (version 4 variant)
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
      permissions: ['inventory.view', 'stock.adjust'],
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
        body: { productId: TEST_PRODUCT_ID, type: 'IN', quantity: 50, reason: 'Restock' },
      });
      const res = makeRes();
      vi.mocked(inventoryModel.createStockMovement).mockResolvedValue({ id: 'mov-1' });

      await inventoryController.createStockMovement(req, res);

      expect(res.statusCalls).toContain(201);
    });
  });

  describe('allocateFefo', () => {
    it('allocates stock using FEFO', async () => {
      const req = makeReq({
        body: { productId: TEST_PRODUCT_ID, quantity: 5 },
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
        body: { productId: TEST_PRODUCT_ID, quantity: 10 },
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