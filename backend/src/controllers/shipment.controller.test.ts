import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, Response } from 'express';

import { shipmentModel } from '../models/shipment.model.js';
import { shipmentController } from './shipment.controller.js';

vi.mock('../models/shipment.model.js', () => ({
  shipmentModel: {
    listShipments: vi.fn(),
    createShipment: vi.fn(),
    getShipment: vi.fn(),
    assignShipment: vi.fn(),
    dispatchShipment: vi.fn(),
    deliverShipment: vi.fn(),
    returnShipment: vi.fn(),
  },
}));

// Valid RFC 4122 UUIDs (version 4 variant)
const TEST_SHIPMENT_ID = '11111111-1111-4111-8111-111111111111';
const TEST_ORDER_ID = '22222222-2222-4222-8222-222222222222';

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
      permissions: ['shipment.view', 'shipment.create', 'shipment.assign', 'shipment.dispatch', 'shipment.deliver', 'payment.record', 'payment.confirm'],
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

describe('shipmentController', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('listShipments', () => {
    it('returns list of shipments', async () => {
      const req = makeReq();
      const res = makeRes();
      vi.mocked(shipmentModel.listShipments).mockResolvedValue([]);

      await shipmentController.listShipments(req, res);

      expect(res.json).toHaveBeenCalledWith([]);
    });
  });

  describe('createShipment', () => {
    it('creates a shipment', async () => {
      const req = makeReq({ body: { orderId: TEST_ORDER_ID } });
      const res = makeRes();
      vi.mocked(shipmentModel.createShipment).mockResolvedValue({ id: TEST_SHIPMENT_ID, status: 'pending' });

      await shipmentController.createShipment(req, res);

      expect(shipmentModel.createShipment).toHaveBeenCalledWith(
        expect.any(String), TEST_ORDER_ID, 'org-1', 'user-1',
      );
      expect(res.statusCalls).toContain(201);
      expect(res.json).toHaveBeenCalledWith({ id: TEST_SHIPMENT_ID, status: 'pending' });
    });
  });

  describe('getShipment', () => {
    it('returns shipment by id', async () => {
      const req = makeReq({ params: { id: TEST_SHIPMENT_ID } });
      const res = makeRes();
      const mockShipment = { id: TEST_SHIPMENT_ID, orderId: TEST_ORDER_ID, status: 'pending' };
      vi.mocked(shipmentModel.getShipment).mockResolvedValue(mockShipment);

      await shipmentController.getShipment(req, res);

      expect(res.json).toHaveBeenCalledWith(mockShipment);
    });

    it('returns 404 when shipment not found', async () => {
      const req = makeReq({ params: { id: TEST_SHIPMENT_ID } });
      const res = makeRes();
      vi.mocked(shipmentModel.getShipment).mockResolvedValue(null);

      let thrown: any;
      try {
        await shipmentController.getShipment(req, res);
      } catch (err) {
        thrown = err;
      }
      expect(thrown.statusCode).toBe(404);
    });
  });

  describe('assignShipment', () => {
    it('assigns a shipment', async () => {
      const req = makeReq({ params: { id: TEST_SHIPMENT_ID }, body: { carrier: 'FastDelivery' } });
      const res = makeRes();
      vi.mocked(shipmentModel.assignShipment).mockResolvedValue({ id: TEST_SHIPMENT_ID, status: 'assigned' });

      await shipmentController.assignShipment(req, res);

      expect(res.json).toHaveBeenCalledWith({ id: TEST_SHIPMENT_ID, status: 'assigned' });
    });
  });

  describe('dispatchShipment', () => {
    it('dispatches a shipment', async () => {
      const req = makeReq({ params: { id: TEST_SHIPMENT_ID }, body: { trackingNumber: 'TRK-001' } });
      const res = makeRes();
      vi.mocked(shipmentModel.dispatchShipment).mockResolvedValue({ id: TEST_SHIPMENT_ID, status: 'dispatched' });

      await shipmentController.dispatchShipment(req, res);

      expect(res.json).toHaveBeenCalledWith({ id: TEST_SHIPMENT_ID, status: 'dispatched' });
    });
  });

  describe('deliverShipment', () => {
    it('delivers a shipment', async () => {
      const req = makeReq({ params: { id: TEST_SHIPMENT_ID } });
      const res = makeRes();
      vi.mocked(shipmentModel.deliverShipment).mockResolvedValue({ id: TEST_SHIPMENT_ID, status: 'delivered' });

      await shipmentController.deliverShipment(req, res);

      expect(res.json).toHaveBeenCalledWith({ id: TEST_SHIPMENT_ID, status: 'delivered' });
    });
  });

  describe('returnShipment', () => {
    it('returns a shipment to sender', async () => {
      const req = makeReq({ params: { id: TEST_SHIPMENT_ID }, body: { reason: 'Customer refused' } });
      const res = makeRes();
      vi.mocked(shipmentModel.returnShipment).mockResolvedValue({ id: TEST_SHIPMENT_ID, status: 'returned' });

      await shipmentController.returnShipment(req, res);

      expect(res.json).toHaveBeenCalledWith({ id: TEST_SHIPMENT_ID, status: 'returned' });
    });
  });
});
