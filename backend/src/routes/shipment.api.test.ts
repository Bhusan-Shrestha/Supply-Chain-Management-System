import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Request, Response } from 'express';
import request from 'supertest';
import express from 'express';

// Mock models before importing route modules
const mockShipmentModel = vi.hoisted(() => ({
  listShipments: vi.fn(),
  createShipment: vi.fn(),
  getShipment: vi.fn(),
  assignShipment: vi.fn(),
  dispatchShipment: vi.fn(),
  deliverShipment: vi.fn(),
  recordPayment: vi.fn(),
  listPayments: vi.fn(),
  listPaymentProofs: vi.fn(),
  verifyPayment: vi.fn(),
  submitPaymentProof: vi.fn(),
  verifyPaymentProof: vi.fn(),
}));

vi.mock('../models/shipment.model.js', () => ({
  shipmentModel: mockShipmentModel,
}));

// Mock auth middleware
vi.mock('../middleware/auth.js', () => ({
  authenticate: vi.fn((req: Request, _res: Response, next: any) => {
    (req as any).user = {
      id: 'user-1',
      email: 'admin@example.com',
      kind: 'org_admin',
      organizationId: 'org-1',
      organizationType: 'retailer',
      permissions: ['shipment.view', 'shipment.manage', 'payment.view', 'payment.record', 'payment.upload_proof', 'payment.verify_proof'],
    };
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

import shipmentRoutes from './shipments.js';

function makeApp() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use('/api/v1', shipmentRoutes);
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
});

afterEach(() => {
  vi.restoreAllMocks();
});

const UUID = '11111111-1111-4111-8111-111111111111';

describe('API — Shipment routes', () => {
  it('GET /api/v1/payments/proofs — lists payment proofs', async () => {
    mockShipmentModel.listPaymentProofs.mockResolvedValue([]);

    const app = makeApp();
    const res = await request(app).get('/api/v1/payments/proofs');

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(mockShipmentModel.listPaymentProofs).toHaveBeenCalledWith('org-1', false, undefined, 'user-1');
  });

  it('GET /api/v1/shipments — lists shipments', async () => {
    mockShipmentModel.listShipments.mockResolvedValue([
      { id: 's1', orderId: 'o1', carrier: 'FastDelivery', status: 'dispatched' },
    ]);

    const app = makeApp();
    const res = await request(app).get('/api/v1/shipments');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].carrier).toBe('FastDelivery');
  });

  it('POST /api/v1/shipments — creates shipment', async () => {
    mockShipmentModel.createShipment.mockResolvedValue({ id: UUID, orderId: 'o1' });

    const app = makeApp();
    const res = await request(app).post('/api/v1/shipments').send({
      orderId: UUID,
    });

    expect(res.status).toBe(201);
    expect(res.body.id).toEqual(expect.any(String));
    expect(mockShipmentModel.createShipment).toHaveBeenCalledWith(
      expect.any(String), UUID, 'org-1', 'user-1',
    );
  });

  it('GET /api/v1/shipments/:id — gets single shipment', async () => {
    mockShipmentModel.getShipment.mockResolvedValue({
      id: UUID, orderId: 'o1', carrier: 'FastDelivery', status: 'delivered',
    });

    const app = makeApp();
    const res = await request(app).get(`/api/v1/shipments/${UUID}`);

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(UUID);
  });

  it('GET /api/v1/shipments/:id — 404 when not found', async () => {
    mockShipmentModel.getShipment.mockResolvedValue(null);

    const app = makeApp();
    const res = await request(app).get(`/api/v1/shipments/${UUID}`);

    expect(res.status).toBe(404);
  });

  it('POST /api/v1/shipments/:id/assign — assigns carrier', async () => {
    mockShipmentModel.assignShipment.mockResolvedValue({
      id: UUID, carrier: 'Himalayan Express', status: 'assigned',
    });

    const app = makeApp();
    const res = await request(app).post(`/api/v1/shipments/${UUID}/assign`).send({
      carrier: 'Himalayan Express',
    });

    expect(res.status).toBe(200);
    expect(res.body.carrier).toBe('Himalayan Express');
    expect(mockShipmentModel.assignShipment).toHaveBeenCalledWith(
      UUID, 'Himalayan Express', 'org-1', 'user-1',
    );
  });

  it('POST /api/v1/shipments/:id/dispatch — dispatches shipment', async () => {
    mockShipmentModel.dispatchShipment.mockResolvedValue({
      id: UUID, trackingNumber: 'TRK-12345', status: 'dispatched',
    });

    const app = makeApp();
    const res = await request(app).post(`/api/v1/shipments/${UUID}/dispatch`).send({
      trackingNumber: 'TRK-12345',
    });

    expect(res.status).toBe(200);
    expect(res.body.trackingNumber).toBe('TRK-12345');
  });

  it('POST /api/v1/shipments/:id/deliver — delivers shipment', async () => {
    mockShipmentModel.deliverShipment.mockResolvedValue({
      id: UUID, status: 'delivered',
    });

    const app = makeApp();
    const res = await request(app).post(`/api/v1/shipments/${UUID}/deliver`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('delivered');
  });

  it('POST /api/v1/orders/:orderId/payments — records payment', async () => {
    mockShipmentModel.recordPayment.mockResolvedValue({
      id: UUID, orderId: 'o1', amount: '500.00', paymentMethod: 'QR', proofVerified: false,
    });

    const app = makeApp();
    const res = await request(app).post(`/api/v1/orders/${UUID}/payments`).send({
      amount: '500.00',
      paymentMethod: 'QR',
    });

    expect(res.status).toBe(201);
    expect(res.body.amount).toBe('500.00');
    expect(mockShipmentModel.recordPayment).toHaveBeenCalledWith(
      expect.any(String), UUID, 'org-1', 'user-1', '500.00', 'QR',
    );
  });

  it('GET /api/v1/orders/:orderId/payments — lists payments', async () => {
    mockShipmentModel.listPayments.mockResolvedValue([
      { id: UUID, orderId: 'o1', amount: '500.00', paymentMethod: 'QR', proofVerified: false },
    ]);

    const app = makeApp();
    const res = await request(app).get(`/api/v1/orders/${UUID}/payments`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
  });

  it('POST /api/v1/orders/:orderId/payments/:paymentId/verify — verifies payment', async () => {
    mockShipmentModel.verifyPayment.mockResolvedValue({ id: UUID, verified: true });

    const app = makeApp();
    const res = await request(app).post(`/api/v1/orders/${UUID}/payments/${UUID}/verify`);

    expect(res.status).toBe(200);
    expect(res.body.verified).toBe(true);
  });

  it('POST /api/v1/payments/:orderId/proof — submits payment proof', async () => {
    mockShipmentModel.listPayments.mockResolvedValue([{ id: UUID, orderId: 'o1' }]);
    mockShipmentModel.submitPaymentProof.mockResolvedValue({
      id: UUID, orderId: 'o1', proofType: 'QR', verified: false,
    });

    const app = makeApp();
    const res = await request(app).post(`/api/v1/payments/${UUID}/proof`).send({
      proofImage: 'proof-image-data',
      proofType: 'QR',
    });

    expect(res.status).toBe(201);
    expect(res.body.proofType).toBe('QR');
  });

  it('POST /api/v1/payments/:orderId/proof/:proofId/verify — verifies payment proof', async () => {
    mockShipmentModel.verifyPaymentProof.mockResolvedValue({ id: UUID, verified: true });

    const app = makeApp();
    const res = await request(app).post(`/api/v1/payments/${UUID}/proof/${UUID}/verify`).send({
      verified: true,
      reason: 'Valid proof',
    });

    expect(res.status).toBe(200);
    expect(res.body.verified).toBe(true);
    expect(mockShipmentModel.verifyPaymentProof).toHaveBeenCalledWith(
      UUID,
      UUID,
      true,
      'Valid proof',
      'user-1',
      'org-1',
      false,
    );
  });
});
