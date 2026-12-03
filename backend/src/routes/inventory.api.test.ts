import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Request, Response } from 'express';
import request from 'supertest';
import express from 'express';

// Mock models before importing route modules
const mockInventoryModel = vi.hoisted(() => ({
  listWarehouses: vi.fn(),
  createWarehouse: vi.fn(),
  listStockBalances: vi.fn(),
  createStockMovement: vi.fn(),
  transferStock: vi.fn(),
  listStockTransfers: vi.fn(),
  allocateFefo: vi.fn(),
  createStockReservation: vi.fn(),
  listReservations: vi.fn(),
  releaseReservation: vi.fn(),
  listNearExpiry: vi.fn(),
}));

const mockInventoryRepository = vi.hoisted(() => ({
  listWarehouses: vi.fn(),
  getWarehouse: vi.fn(),
  createWarehouse: vi.fn(),
  listStockMovements: vi.fn(),
  getInventorySummary: vi.fn(),
}));

const mockAuthState = vi.hoisted(() => ({ authenticated: true }));

vi.mock('../models/inventory.model.js', () => ({
  inventoryModel: mockInventoryModel,
}));

vi.mock('../app/modules/inventory/inventory.repository.js', () => ({
  inventoryRepository: mockInventoryRepository,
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
import inventoryModuleRouter from '../app/modules/inventory/index.js';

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

function makeModuleApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1', inventoryModuleRouter);
  app.post('/api/v1/auth/login', (_req, res) => res.status(200).json({ route: 'login' }));
  app.use((err: any, _req: Request, res: Response, _next: any) => {
    const status = err.statusCode ?? 500;
    res.status(status).json({ success: false });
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
  it('lets public auth routes through the inventory module mount', async () => {
    mockAuthState.authenticated = false;
    const app = makeModuleApp();
    const response = await request(app).post('/api/v1/auth/login');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ route: 'login' });
  });

  it('rejects unauthenticated access through the migration module router', async () => {
    mockAuthState.authenticated = false;
    const app = makeModuleApp();
    const responses = await Promise.all([
      request(app).get('/api/v1/warehouses'),
      request(app).get('/api/v1/warehouses/warehouse-id'),
      request(app).get('/api/v1/stock/movements'),
      request(app).get('/api/v1/inventory'),
      request(app).post('/api/v1/warehouses').send({ name: 'Test', code: 'TEST', capacity: 1 }),
    ]);

    expect(responses.map((response) => response.status)).toEqual([401, 401, 401, 401, 401]);
    expect(mockInventoryRepository.listWarehouses).not.toHaveBeenCalled();
    expect(mockInventoryRepository.getWarehouse).not.toHaveBeenCalled();
    expect(mockInventoryRepository.listStockMovements).not.toHaveBeenCalled();
    expect(mockInventoryRepository.getInventorySummary).not.toHaveBeenCalled();
    expect(mockInventoryRepository.createWarehouse).not.toHaveBeenCalled();
  });

  it('scopes migration-module reads to the authenticated organization', async () => {
    mockInventoryRepository.listWarehouses.mockResolvedValue([]);
    mockInventoryRepository.listStockMovements.mockResolvedValue([]);
    mockInventoryRepository.getInventorySummary.mockResolvedValue({});
    const app = makeModuleApp();

    await Promise.all([
      request(app).get('/api/v1/warehouses'),
      request(app).get('/api/v1/stock/movements'),
      request(app).get('/api/v1/inventory'),
    ]);

    expect(mockInventoryRepository.listWarehouses).toHaveBeenCalledWith('org-1', false);
    expect(mockInventoryRepository.listStockMovements).toHaveBeenCalledWith('org-1', false);
    expect(mockInventoryRepository.getInventorySummary).toHaveBeenCalledWith('org-1', false);
  });

  it('creates a module warehouse with the authenticated organization', async () => {
    mockInventoryRepository.createWarehouse.mockResolvedValue({
      id: UUID, name: 'Main', code: 'MAIN', active: true,
    });
    const app = makeModuleApp();

    const response = await request(app).post('/api/v1/warehouses').send({
      name: 'Main', code: 'MAIN',
    });

    expect(response.status).toBe(201);
    expect(mockInventoryRepository.createWarehouse).toHaveBeenCalledWith(
      expect.any(String), 'org-1', expect.objectContaining({ name: 'Main', code: 'MAIN' }),
    );
  });

  it('GET /api/v1/warehouses — lists warehouses', async () => {
    mockInventoryModel.listWarehouses.mockResolvedValue([
      { id: 'w1', name: 'Main Warehouse', code: 'WH-001' },
    ]);

    const app = makeApp();
    const res = await request(app).get('/api/v1/warehouses');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].name).toBe('Main Warehouse');
  });

  it('POST /api/v1/warehouses — creates warehouse', async () => {
    mockInventoryModel.createWarehouse.mockResolvedValue({
      id: UUID, name: 'East Warehouse', code: 'WH-EAST', active: true,
    });

    const app = makeApp();
    const res = await request(app).post('/api/v1/warehouses').send({
      name: 'East Warehouse',
      code: 'WH-EAST',
      location: 'Kathmandu',
      capacity: 1000,
    });

    expect(res.status).toBe(201);
    expect(res.body.id).toEqual(expect.any(String));
    expect(mockInventoryModel.createWarehouse).toHaveBeenCalledWith(
      expect.any(String),
      'org-1',
      expect.objectContaining({ name: 'East Warehouse', code: 'WH-EAST' }),
    );
  });

  it('GET /api/v1/stock/balances — lists stock balances', async () => {
    mockInventoryModel.listStockBalances.mockResolvedValue([
      { productId: 'p1', warehouseId: 'w1', onHand: 100, reserved: 10, available: 90 },
    ]);

    const app = makeApp();
    const res = await request(app).get('/api/v1/stock/balances');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].onHand).toBe(100);
  });

  it('POST /api/v1/stock/movements — creates stock movement', async () => {
    mockInventoryModel.createStockMovement.mockResolvedValue({
      id: UUID, productId: 'p1', warehouseId: 'w1', type: 'IN', quantity: 50, reason: 'Purchase receipt',
    });

    const app = makeApp();
    const res = await request(app).post('/api/v1/stock/movements').send({
      productId: UUID,
      warehouseId: UUID,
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
      warehouseId: UUID,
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
      warehouseId: UUID,
      quantity: 5,
    });

    expect(res.status).toBe(201);
    expect(res.body.totalAllocated).toBe(5);
    expect(mockInventoryModel.allocateFefo).toHaveBeenCalledWith('org-1', {
      productId: UUID,
      warehouseId: UUID,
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
      warehouseId: UUID,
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
      warehouseId: UUID,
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

  it('POST /api/v1/stock/transfers — transfers stock between warehouses', async () => {
    mockInventoryModel.transferStock.mockResolvedValue({
      id: UUID, productId: 'p1', quantity: 20, fromWarehouseId: 'w1', toWarehouseId: 'w2',
    });

    const app = makeApp();
    const res = await request(app).post('/api/v1/stock/transfers').send({
      productId: UUID,
      fromWarehouseId: UUID,
      toWarehouseId: UUID,
      quantity: 20,
      reason: 'Inter-warehouse transfer',
    });

    expect(res.status).toBe(201);
    expect(res.body.quantity).toBe(20);
  });

  it('GET /api/v1/stock/transfers — lists recorded transfers', async () => {
    mockInventoryModel.listStockTransfers.mockResolvedValue([
      { outbound: { id: UUID }, inbound: { id: '22222222-2222-4222-8222-222222222222' }, reference: 'TR-1' },
    ]);

    const app = makeApp();
    const res = await request(app).get('/api/v1/stock/transfers');

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(mockInventoryModel.listStockTransfers).toHaveBeenCalledWith('org-1', false);
  });
});
