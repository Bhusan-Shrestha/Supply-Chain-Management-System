import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, Response } from 'express';

const mockQuery = vi.hoisted(() => vi.fn());

vi.mock('../db/postgres.js', () => ({
  pool: { query: mockQuery },
}));

import { orderModel } from '../models/order.model.js';
import { orderController } from './order.controller.js';

vi.mock('../models/order.model.js', () => ({
  orderModel: {
    listOrders: vi.fn(),
    getOrder: vi.fn(),
    createOrder: vi.fn(),
    createOrderLines: vi.fn(),
    findByIdempotencyKey: vi.fn(),
    validateTrade: vi.fn(),
    priceOrderLines: vi.fn(),
    transitionStatus: vi.fn(),
    reopen: vi.fn(),
    getCart: vi.fn(),
    createCart: vi.fn(),
    updateCartLine: vi.fn(),
    removeCartLine: vi.fn(),
    clearCart: vi.fn(),
    listOrdersBySeller: vi.fn(),
    listOrdersByBuyer: vi.fn(),
    createClaim: vi.fn(),
    listClaimsByOrder: vi.fn(),
    createReturn: vi.fn(),
    createCreditNote: vi.fn(),
    listCreditNotesByOrder: vi.fn(),
    createPayment: vi.fn(),
    listPaymentsByOrder: vi.fn(),
    verifyPayment: vi.fn(),
  },
}));

// Valid RFC 4122 UUIDs (version 4 variant)
const TEST_ORDER_ID = '11111111-1111-4111-8111-111111111111';
const TEST_PRODUCT_ID = '22222222-2222-4222-8222-222222222222';
const TEST_SELLER_ID = '33333333-3333-4333-8333-333333333333';
const TEST_PAYMENT_ID = '44444444-4444-4444-8444-444444444444';
const TEST_BUYER_ID = '55555555-5555-4555-8555-555555555555';

function makeReq(overrides: any = {}): Request & { user?: any; params: any; query: any; body: any } {
  return {
    params: {},
    query: {},
    body: {},
    user: {
      id: 'user-1',
      email: 'admin@example.com',
      kind: 'org_admin',
      organizationId: TEST_BUYER_ID,
      organizationType: 'retailer',
      permissions: ['order.view', 'order.create'],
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

describe('orderController', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('list', () => {
    it('returns paginated orders', async () => {
      const req = makeReq({ query: { limit: '10', offset: '0' } });
      const res = makeRes();
      const mockData = { data: [], meta: { total: 0, page: 1, limit: 10 } };
      vi.mocked(orderModel.listOrders).mockResolvedValue(mockData);

      await orderController.list(req, res);

      expect(res.json).toHaveBeenCalledWith(mockData);
    });
  });

  describe('getById', () => {
    it('returns order by id', async () => {
      const req = makeReq({ params: { id: TEST_ORDER_ID } });
      const res = makeRes();
      const mockOrder = { id: TEST_ORDER_ID, orderNumber: 'ORD-001', status: 'Pending' };
      vi.mocked(orderModel.getOrder).mockResolvedValue(mockOrder);

      await orderController.getById(req, res);

      expect(res.json).toHaveBeenCalledWith(mockOrder);
    });

    it('returns 404 when order not found', async () => {
      const req = makeReq({ params: { id: TEST_ORDER_ID } });
      const res = makeRes();
      vi.mocked(orderModel.getOrder).mockResolvedValue(null);

      let thrown: any;
      try {
        await orderController.getById(req, res);
      } catch (err) {
        thrown = err;
      }
      expect(thrown.statusCode).toBe(404);
    });
  });

  describe('create', () => {
    it('creates an order successfully', async () => {
      const req = makeReq({
        body: {
          sellerOrganizationId: TEST_SELLER_ID,
          buyerOrganizationId: TEST_BUYER_ID,
          paymentTerm: 'FULL',
          lines: [
            {
              productId: TEST_PRODUCT_ID,
              quantity: 2,
            },
          ],
          idempotencyKey: 'idem-' + TEST_ORDER_ID,
        },
      });
      const res = makeRes();
      vi.mocked(orderModel.findByIdempotencyKey).mockResolvedValue(null);
      vi.mocked(orderModel.validateTrade).mockResolvedValue({ allowed: true, reason: '' });
      vi.mocked(orderModel.priceOrderLines).mockResolvedValue({
        lines: [{ productId: TEST_PRODUCT_ID, quantity: 2 }],
        subtotal: '20.00',
        vatAmount: '2.60',
        total: '22.60',
      } as any);
      vi.mocked(mockQuery).mockResolvedValueOnce({
        rows: [
          { id: TEST_SELLER_ID, type: 'manufacturer', status: 'approved' },
          { id: TEST_BUYER_ID, type: 'retailer', status: 'approved' },
        ],
      });
      vi.mocked(orderModel.createOrder).mockResolvedValue(undefined);
      vi.mocked(orderModel.createOrderLines).mockResolvedValue(undefined);

      await orderController.create(req, res);

      expect(res.statusCalls).toContain(201);
      expect(res.jsonCalls[0]).toMatchObject({ status: 'Pending', total: '22.60' });
      expect(orderModel.validateTrade).toHaveBeenCalledWith('manufacturer', 'retailer');
      expect(orderModel.priceOrderLines).toHaveBeenCalledWith(TEST_SELLER_ID, [
        { productId: TEST_PRODUCT_ID, quantity: 2 },
      ]);
    });

    it('rejects client-supplied prices instead of accepting them as order values', async () => {
      const req = makeReq({
        body: {
          sellerOrganizationId: TEST_SELLER_ID,
          buyerOrganizationId: TEST_BUYER_ID,
          paymentTerm: 'FULL',
          lines: [{ productId: TEST_PRODUCT_ID, quantity: 1, unitPrice: '0.01' }],
          idempotencyKey: 'idem-' + TEST_ORDER_ID,
        },
      });

      await expect(orderController.create(req, makeRes())).rejects.toThrow();
      expect(orderModel.findByIdempotencyKey).not.toHaveBeenCalled();
    });
  });

  describe('approve', () => {
    it('approves a pending order', async () => {
      const req = makeReq({ params: { id: TEST_ORDER_ID } });
      const res = makeRes();
      vi.mocked(mockQuery).mockResolvedValue({ rows: [{ status: 'Pending' }] });
      vi.mocked(orderModel.transitionStatus).mockResolvedValue(undefined);

      await orderController.approve(req, res);

      expect(orderModel.transitionStatus).toHaveBeenCalledWith(
        TEST_ORDER_ID, 'Approved', 'Pending', 'seller', 'user-1', 'admin@example.com', null, TEST_BUYER_ID,
      );
      expect(res.json).toHaveBeenCalledWith({ id: TEST_ORDER_ID, status: 'Approved' });
    });
  });

  describe('process', () => {
    it('processes an approved order', async () => {
      const req = makeReq({ params: { id: TEST_ORDER_ID } });
      const res = makeRes();
      vi.mocked(orderModel.transitionStatus).mockResolvedValue(undefined);

      await orderController.process(req, res);

      expect(orderModel.transitionStatus).toHaveBeenCalledWith(
        TEST_ORDER_ID, 'Processing', 'Approved', 'seller', 'user-1', 'admin@example.com', null, TEST_BUYER_ID,
      );
    });
  });

  describe('receive', () => {
    it('receives a shipped order', async () => {
      const req = makeReq({ params: { id: TEST_ORDER_ID } });
      const res = makeRes();
      vi.mocked(orderModel.transitionStatus).mockResolvedValue(undefined);

      await orderController.receive(req, res);

      expect(orderModel.transitionStatus).toHaveBeenCalledWith(
        TEST_ORDER_ID, 'Received', 'Shipped', 'buyer', 'user-1', 'admin@example.com', null, TEST_BUYER_ID,
      );
    });
  });

  describe('complete', () => {
    it('completes a received order', async () => {
      const req = makeReq({ params: { id: TEST_ORDER_ID } });
      const res = makeRes();
      vi.mocked(orderModel.transitionStatus).mockResolvedValue(undefined);

      await orderController.complete(req, res);

      expect(orderModel.transitionStatus).toHaveBeenCalledWith(
        TEST_ORDER_ID, 'Completed', 'Received', 'system', 'user-1', 'admin@example.com', null, TEST_BUYER_ID,
      );
    });
  });

  describe('reopen', () => {
    it('reopens a cancelled order', async () => {
      const req = makeReq({ params: { id: TEST_ORDER_ID } });
      const res = makeRes();
      vi.mocked(orderModel.reopen).mockResolvedValue(undefined);

      await orderController.reopen(req, res);

      expect(orderModel.reopen).toHaveBeenCalledWith(
        TEST_ORDER_ID, 'seller', 'user-1', 'admin@example.com', null, TEST_BUYER_ID,
      );
      expect(res.json).toHaveBeenCalledWith({ id: TEST_ORDER_ID, status: 'Pending' });
    });
  });

  describe('createClaim', () => {
    it('creates a claim on an order', async () => {
      const req = makeReq({
        params: { orderId: TEST_ORDER_ID },
        body: { reason: 'Damaged goods', amount: '50.00' },
      });
      const res = makeRes();
      vi.mocked(orderModel.createClaim).mockResolvedValue({ id: 'claim-1' });

      await orderController.createClaim(req, res);

      expect(res.statusCalls).toContain(201);
      expect(res.json).toHaveBeenCalledWith({ id: 'claim-1' });
    });
  });

  describe('listClaims', () => {
    it('lists claims for an order', async () => {
      const req = makeReq({ params: { orderId: TEST_ORDER_ID } });
      const res = makeRes();
      vi.mocked(orderModel.listClaimsByOrder).mockResolvedValue([]);

      await orderController.listClaims(req, res);

      expect(res.json).toHaveBeenCalledWith([]);
    });
  });

  describe('createReturnFromOrder', () => {
    it('creates a return from an order', async () => {
      const req = makeReq({
        params: { orderId: TEST_ORDER_ID },
        body: { reason: 'Not as described' },
      });
      const res = makeRes();
      vi.mocked(orderModel.createReturn).mockResolvedValue({ id: 'return-1' });

      await orderController.createReturnFromOrder(req, res);

      expect(res.statusCalls).toContain(201);
    });
  });

  describe('createCreditNoteFromOrder', () => {
    it('creates a credit note from an order', async () => {
      const req = makeReq({
        params: { orderId: TEST_ORDER_ID },
        body: { amount: '100.00', reason: 'Overpayment' },
      });
      const res = makeRes();
      vi.mocked(orderModel.createCreditNote).mockResolvedValue({ id: 'cn-1' });

      await orderController.createCreditNoteFromOrder(req, res);

      expect(res.statusCalls).toContain(201);
    });
  });

  describe('listCreditNotesByOrder', () => {
    it('lists credit notes for an order', async () => {
      const req = makeReq({ params: { orderId: TEST_ORDER_ID } });
      const res = makeRes();
      vi.mocked(orderModel.listCreditNotesByOrder).mockResolvedValue([]);

      await orderController.listCreditNotesByOrder(req, res);

      expect(res.json).toHaveBeenCalledWith([]);
    });
  });

  describe('recordPayment', () => {
    it('records a payment', async () => {
      const req = makeReq({
        params: { orderId: TEST_ORDER_ID },
        body: { amount: '100.00', paymentMethod: 'FULL' },
      });
      const res = makeRes();
      vi.mocked(orderModel.createPayment).mockResolvedValue({ id: 'pay-1' });

      await orderController.recordPayment(req, res);

      expect(res.statusCalls).toContain(201);
    });
  });

  describe('listPayments', () => {
    it('lists payments for an order', async () => {
      const req = makeReq({ params: { orderId: TEST_ORDER_ID } });
      const res = makeRes();
      vi.mocked(orderModel.listPaymentsByOrder).mockResolvedValue([]);

      await orderController.listPayments(req, res);

      expect(orderModel.listPaymentsByOrder).toHaveBeenCalledWith(
        TEST_ORDER_ID, TEST_BUYER_ID, 'user-1', false,
      );
      expect(res.json).toHaveBeenCalledWith([]);
    });
  });

  describe('verifyPayment', () => {
    it('verifies a payment', async () => {
      const req = makeReq({ params: { orderId: TEST_ORDER_ID, paymentId: TEST_PAYMENT_ID } });
      const res = makeRes();
      vi.mocked(orderModel.verifyPayment).mockResolvedValue({ id: TEST_ORDER_ID, verified: true });

      await orderController.verifyPayment(req, res);

      expect(orderModel.verifyPayment).toHaveBeenCalledWith(
        TEST_PAYMENT_ID, TEST_ORDER_ID, TEST_BUYER_ID, false,
      );
      expect(res.json).toHaveBeenCalledWith({ id: TEST_ORDER_ID, verified: true });
    });
  });

  describe('listBySeller', () => {
    it('lists orders by seller', async () => {
      const req = makeReq({ query: { limit: '10', offset: '0' } });
      const res = makeRes();
      vi.mocked(orderModel.listOrdersBySeller).mockResolvedValue({ data: [], meta: { total: 0, page: 1, limit: 10 } });

      await orderController.listBySeller(req, res);

      expect(res.json).toHaveBeenCalled();
    });
  });

  describe('listByBuyer', () => {
    it('lists orders by buyer', async () => {
      const req = makeReq({ query: { limit: '10', offset: '0' } });
      const res = makeRes();
      vi.mocked(orderModel.listOrdersByBuyer).mockResolvedValue({ data: [], meta: { total: 0, page: 1, limit: 10 } });

      await orderController.listByBuyer(req, res);

      expect(res.json).toHaveBeenCalled();
    });
  });
});
