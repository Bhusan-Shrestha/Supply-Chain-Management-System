import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Request, Response } from 'express';
import request from 'supertest';
import express from 'express';

// Mock models before importing route modules
const mockInventoryModel = vi.hoisted(() => ({
  listStockBalances: vi.fn(),
  createStockMovement: vi.fn(),
  allocateFefo: vi.fn(),
  createStockReservation: vi.fn(),
  listReservations: vi.fn(),
  releaseReservation: vi.fn(),
  listNearExpiry: vi.fn(),
  getInventorySummary: vi.fn(),
}));

const mockAuthState = vi.hoisted(() => ({ authenticated: true }));

vi.mock('../models/inventory.model.js', () => ({
  inventoryModel: mockInventoryModel,
}));

// Mock auth middleware
vi.mock('../middleware/auth.js', () => ({
  authenticate: vi.fn((req: Request, _res: Response, next: any) => {
    if (mockAuthState.authenticated) {
      (req as any).user = {
        id: 'user-1',
        email: 'admin@example.com',
        kind: 'org_admin',
        organizationId: 'org-1',
        organizationType: 'retailer',
        permissions: ['inventory.view', 'inventory.manage'],
      };
    }
    next();
  }),
  requireAuth: vi.fn((req: Request, _res: Response, next: any) => {
    if (!(req as any).user) {
      return next(Object.assign(new Error('Auth required'), { statusCode: 401 }));
    }
    next();
  }),
  requirePermission: (...perms: string[]) => (req: Request, _res: Response, next: any) => {
    next();
  },
}));

import inventoryRoutes from './inventory.js';

function makeApp() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use('/api/v1', inventoryRoutes);
  app.use((err: any, _req: Request, res: Response, _next: any) => {
    const status = err.statusCode ?? 500;
    res.status(status).json({
      success: false,
      code: err.code ?? 'internal_error',
      title: err.message ?? 'Internal Server Error',
    });
  });
  return app;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockAuthState.authenticated = true;
});

afterEach(() => {
  vi.restoreAllMocks();
});

const UUID = '11111111-1111-4111-8111-111111111111';

describe('API — Inventory routes', () => {
  it('GET /api/v1/stock/balances — lists stock balances', async () => {
    mockInventoryModel.listStockBalances.mockResolvedValue([
      { productId: 'p1', onHand: 100, reserved: 10, available: 90 },
    ]);

    const app = makeApp();
    const res = await request(app).get('/api/v1/stock/balances');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].onHand).toBe(100);
  });

  it('POST /api/v1/stock/movements — creates stock movement', async () => {
    mockInventoryModel.createStockMovement.mockResolvedValue({
      id: UUID, productId: 'p1', type: 'IN', quantity: 50, reason: 'Purchase receipt',
    });

    const app = makeApp();
    const res = await request(app).post('/api/v1/stock/movements').send({
      productId: UUID,
      type: 'IN',
      quantity: 50,
      reason: 'Purchase receipt',
    });

    expect(res.status).toBe(201);
    expect(res.body.type).toBe('IN');
    expect(res.body.quantity).toBe(50);
  });

  it('POST /api/v1/stock/movements — invalid input returns error', async () => {
    const app = makeApp();
    const res = await request(app).post('/api/v1/stock/movements').send({
      productId: 'not-a-uuid',
      type: 'INVALID',
      quantity: 0,
    });

    expect(res.status).toBe(500);
  });

  it('POST /api/v1/stock/allocate/fefo — allocates stock FEFO', async () => {
    mockInventoryModel.allocateFefo.mockResolvedValue({
      allocations: [{ batchId: 'b1', batchNumber: 'BATCH-001', quantity: 5 }],
      totalAllocated: 5,
    });

    const app = makeApp();
    const res = await request(app).post('/api/v1/stock/allocate/fefo').send({
      productId: UUID,
      quantity: 5,
    });

    expect(res.status).toBe(201);
    expect(res.body.totalAllocated).toBe(5);
    expect(mockInventoryModel.allocateFefo).toHaveBeenCalledWith('org-1', {
      productId: UUID,
      quantity: 5,
    });
  });

  it('POST /api/v1/stock/allocate/fefo — 400 on insufficient stock', async () => {
    mockInventoryModel.allocateFefo.mockRejectedValue(
      Object.assign(new Error('Insufficient stock'), { statusCode: 400, code: 'insufficient_stock' }),
    );

    const app = makeApp();
    const res = await request(app).post('/api/v1/stock/allocate/fefo').send({
      productId: UUID,
      quantity: 10000,
    });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('insufficient_stock');
  });

  it('POST /api/v1/stock/reservations — creates reservation', async () => {
    mockInventoryModel.createStockReservation.mockResolvedValue({
      id: UUID, productId: 'p1', quantity: 10, status: 'active',
    });

    const app = makeApp();
    const res = await request(app).post('/api/v1/stock/reservations').send({
      productId: UUID,
      quantity: 10,
    });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('active');
  });

  it('POST /api/v1/stock/reservations/:id/release — releases reservation', async () => {
    mockInventoryModel.releaseReservation.mockResolvedValue({ id: UUID, status: 'released' });

    const app = makeApp();
    const res = await request(app).post(`/api/v1/stock/reservations/${UUID}/release`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('released');
    expect(mockInventoryModel.releaseReservation).toHaveBeenCalledWith(UUID, 'org-1');
  });

  it('GET /api/v1/stock/reservations — lists active reservations', async () => {
    mockInventoryModel.listReservations.mockResolvedValue([
      { id: UUID, productId: 'p1', quantity: 10, status: 'active' },
    ]);

    const app = makeApp();
    const res = await request(app).get('/api/v1/stock/reservations');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
  });

  it('GET /api/v1/stock/near-expiry — lists near-expiry batches', async () => {
    mockInventoryModel.listNearExpiry.mockResolvedValue([
      { batchNumber: 'BATCH-001', expiryDate: '2027-01-15', currentQuantity: 50 },
    ]);

    const app = makeApp();
    const res = await request(app).get('/api/v1/stock/near-expiry');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
  });

  it('GET /api/v1/inventory — gets inventory summary', async () => {
    mockInventoryModel.getInventorySummary.mockResolvedValue({
      productCount: 10,
      totalOnHand: 1000,
      totalReserved: 100,
      totalAvailable: 900,
    });

    const app = makeApp();
    const res = await request(app).get('/api/v1/inventory');

    expect(res.status).toBe(200);
    expect(res.body.productCount).toBe(10);
    expect(res.body.totalOnHand).toBe(1000);
  });
});