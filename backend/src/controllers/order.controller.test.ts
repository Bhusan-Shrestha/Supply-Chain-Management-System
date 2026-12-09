import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Request, Response } from 'express';
import { orderController } from './order.controller.js';
import { orderModel } from '../models/order.model.js';
import { pool } from '../db/postgres.js';

const mockListOrders = vi.hoisted(() => vi.fn());
const mockGetOrder = vi.hoisted(() => vi.fn());
const mockFindByIdempotencyKey = vi.hoisted(() => vi.fn());
const mockValidateTrade = vi.hoisted(() => vi.fn());
const mockPriceOrderLines = vi.hoisted(() => vi.fn());
const mockCreateOrder = vi.hoisted(() => vi.fn());
const mockCreateOrderLines = vi.hoisted(() => vi.fn());
const mockTransitionStatus = vi.hoisted(() => vi.fn());
const mockReopen = vi.hoisted(() => vi.fn());
const mockGetCart = vi.hoisted(() => vi.fn());
const mockCreateCart = vi.hoisted(() => vi.fn());
const mockUpdateCartLine = vi.hoisted(() => vi.fn());
const mockRemoveCartLine = vi.hoisted(() => vi.fn());
const mockClearCart = vi.hoisted(() => vi.fn());
const mockListOrdersBySeller = vi.hoisted(() => vi.fn());
const mockListOrdersByBuyer = vi.hoisted(() => vi.fn());
const mockCreateClaim = vi.hoisted(() => vi.fn());
const mockListClaimsByOrder = vi.hoisted(() => vi.fn());
const mockCreateReturn = vi.hoisted(() => vi.fn());
const mockCreateCreditNote = vi.hoisted(() => vi.fn());
const mockListCreditNotesByOrder = vi.hoisted(() => vi.fn());
const mockCreatePayment = vi.hoisted(() => vi.fn());
const mockListPaymentsByOrder = vi.hoisted(() => vi.fn());
const mockVerifyPayment = vi.hoisted(() => vi.fn());
const mockReserveOrderStock = vi.hoisted(() => vi.fn());

vi.mock('../models/order.model.js', () => ({
  orderModel: {
    listOrders: mockListOrders,
    getOrder: mockGetOrder,
    findByIdempotencyKey: mockFindByIdempotencyKey,
    validateTrade: mockValidateTrade,
    priceOrderLines: mockPriceOrderLines,
    createOrder: mockCreateOrder,
    createOrderLines: mockCreateOrderLines,
    transitionStatus: mockTransitionStatus,
    reopen: mockReopen,
    getCart: mockGetCart,
    createCart: mockCreateCart,
    updateCartLine: mockUpdateCartLine,
    removeCartLine: mockRemoveCartLine,
    clearCart: mockClearCart,
    listOrdersBySeller: mockListOrdersBySeller,
    listOrdersByBuyer: mockListOrdersByBuyer,
    createClaim: mockCreateClaim,
    listClaimsByOrder: mockListClaimsByOrder,
    createReturn: mockCreateReturn,
    createCreditNote: mockCreateCreditNote,
    listCreditNotesByOrder: mockListCreditNotesByOrder,
    createPayment: mockCreatePayment,
    listPaymentsByOrder: mockListPaymentsByOrder,
    verifyPayment: mockVerifyPayment,
    reserveOrderStock: mockReserveOrderStock,
  },
}));

vi.mock('../db/postgres.js', () => ({
  pool: { query: vi.fn() },
}));

const ORDER_ID = '11111111-1111-4111-8111-111111111111';
const PRODUCT_ID = '22222222-2222-4222-8222-222222222222';
const SELLER_ORG_ID = '33333333-3333-4333-8333-333333333333';
const BUYER_ORG_ID = '44444444-4444-4444-8444-444444444444';
const PAYMENT_ID = '55555555-5555-4555-8555-555555555555';
const CLAIM_ID = '66666666-6666-4666-8666-666666666666';
const RETURN_ID = '77777777-7777-4777-8777-777777777777';
const CREDIT_NOTE_ID = '88888888-8888-4888-8888-888888888888';
const IDEMPOTENCY_KEY = 'idem-key-12345';

function makeReq(overrides: any = {}): Request & { user?: any; params?: any; query?: any; body?: any } {
  return {
    params: {},
    query: {},
    body: {},
    user: { id: 'user-1', kind: 'org_admin', organizationId: BUYER_ORG_ID },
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
  res.end = vi.fn(() => res);
  res.statusCode = 200;
  return res;
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('orderController.list', () => {
  it('lists orders with pagination', async () => {
    mockListOrders.mockResolvedValue({ data: [], meta: { total: 0, page: 1, limit: 50 } });
    const res = makeRes();
    await orderController.list(makeReq(), res);
    expect(mockListOrders).toHaveBeenCalledWith('org_admin', BUYER_ORG_ID, 'user-1', undefined, 50, 0);
    expect(res.json).toHaveBeenCalledWith({ data: [], meta: { total: 0, page: 1, limit: 50 } });
  });
});

describe('orderController.getById', () => {
  it('returns an order by id', async () => {
    mockGetOrder.mockResolvedValue({ id: ORDER_ID, status: 'Pending' });
    const res = makeRes();
    await orderController.getById(makeReq({ params: { id: ORDER_ID } }), res);
    expect(res.json).toHaveBeenCalledWith({ id: ORDER_ID, status: 'Pending' });
  });

  it('throws 404 when order not found', async () => {
    mockGetOrder.mockResolvedValue(null);
    await expect(
      orderController.getById(makeReq({ params: { id: ORDER_ID } }), makeRes()),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('orderController.create', () => {
  it('creates an order', async () => {
    mockFindByIdempotencyKey.mockResolvedValue(null);
    mockValidateTrade.mockResolvedValue(undefined);
    mockPriceOrderLines.mockResolvedValue({
      lines: [{ productId: PRODUCT_ID, quantity: 2, unitPrice: '10.00', lineSubtotal: '20.00', vatAmount: '2.60', lineTotal: '22.60' }],
      subtotal: '20.00', vatAmount: '2.60', total: '22.60',
    });
    mockCreateOrder.mockResolvedValue(undefined);
    mockCreateOrderLines.mockResolvedValue(undefined);
    mockReserveOrderStock.mockResolvedValue(undefined);
    vi.mocked(pool.query).mockResolvedValue({ rows: [
      { id: SELLER_ORG_ID, type: 'manufacturer', status: 'approved' },
      { id: BUYER_ORG_ID, type: 'retailer', status: 'approved' },
    ] });

    const res = makeRes();
    await orderController.create(
      makeReq({
        body: {
          sellerOrganizationId: SELLER_ORG_ID,
          buyerOrganizationId: null,
          paymentTerm: 'FULL',
          idempotencyKey: IDEMPOTENCY_KEY,
          lines: [{ productId: PRODUCT_ID, quantity: 2 }],
        },
        user: { id: 'user-1', kind: 'org_admin', organizationId: BUYER_ORG_ID },
      }),
      res,
    );

    expect(res.statusCalls).toContain(201);
    expect(mockCreateOrder).toHaveBeenCalled();
    expect(mockCreateOrderLines).toHaveBeenCalled();
  });

  it('rejects when seller and buyer are the same org', async () => {
    await expect(
      orderController.create(
        makeReq({
          body: {
            sellerOrganizationId: BUYER_ORG_ID,
            buyerOrganizationId: BUYER_ORG_ID,
            paymentTerm: 'FULL',
            idempotencyKey: IDEMPOTENCY_KEY,
            lines: [{ productId: PRODUCT_ID, quantity: 2 }],
          },
          user: { id: 'user-1', kind: 'org_admin', organizationId: BUYER_ORG_ID },
        }),
        makeRes(),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('returns existing order for idempotency key', async () => {
    mockFindByIdempotencyKey.mockResolvedValue({ id: ORDER_ID });
    const res = makeRes();
    await orderController.create(
      makeReq({
        body: { sellerOrganizationId: SELLER_ORG_ID, paymentTerm: 'FULL', idempotencyKey: IDEMPOTENCY_KEY, lines: [{ productId: PRODUCT_ID, quantity: 1 }] },
        user: { id: 'user-1', kind: 'org_admin', organizationId: BUYER_ORG_ID },
      }),
      res,
    );
    expect(res.json).toHaveBeenCalledWith({ id: ORDER_ID });
    expect(mockCreateOrder).not.toHaveBeenCalled();
  });
});

describe('orderController.transitionStatus', () => {
  it('approves an order', async () => {
    mockTransitionStatus.mockResolvedValue({ id: ORDER_ID, status: 'Approved' });
    const res = makeRes();
    await orderController.approve(
      makeReq({ params: { id: ORDER_ID } }),
      res,
    );
    expect(res.json).toHaveBeenCalledWith({ id: ORDER_ID, status: 'Approved' });
  });

  it('rejects an order', async () => {
    mockTransitionStatus.mockResolvedValue({ id: ORDER_ID, status: 'Rejected' });
    vi.mocked(pool.query).mockResolvedValue({ rows: [{ status: 'Pending' }] });
    const res = makeRes();
    await orderController.reject(
      makeReq({ params: { id: ORDER_ID }, body: { reason: 'Invalid items' } }),
      res,
    );
    expect(res.json).toHaveBeenCalledWith({ id: ORDER_ID, status: 'Rejected' });
  });

  it('throws 404 when order not found on reject', async () => {
    vi.mocked(pool.query).mockResolvedValue({ rows: [] });
    await expect(
      orderController.reject(makeReq({ params: { id: ORDER_ID } }), makeRes()),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('orderController.cart', () => {
  it('gets the cart', async () => {
    mockGetCart.mockResolvedValue({ id: null, organizationId: BUYER_ORG_ID, lines: [], updatedAt: null });
    const res = makeRes();
    await orderController.getCart(makeReq(), res);
    expect(res.json).toHaveBeenCalledWith({ id: null, organizationId: BUYER_ORG_ID, lines: [], updatedAt: null });
  });

  it('creates a cart', async () => {
    mockCreateCart.mockResolvedValue({ id: 'cart-1', lines: [] });
    const res = makeRes();
    await orderController.createCart(
      makeReq({ body: { lines: [{ productId: PRODUCT_ID, quantity: 2 }] } }),
      res,
    );
    expect(res.statusCalls).toContain(201);
    expect(mockCreateCart).toHaveBeenCalledWith(expect.any(String), BUYER_ORG_ID, [{ productId: PRODUCT_ID, quantity: 2 }]);
  });

  it('adds a cart line', async () => {
    mockUpdateCartLine.mockResolvedValue({ cartId: 'cart-1', lines: [] });
    const res = makeRes();
    await orderController.addCartLine(
      makeReq({ body: { cartId: ORDER_ID, productId: PRODUCT_ID, quantity: 2 } }),
      res,
    );
    expect(mockUpdateCartLine).toHaveBeenCalledWith(ORDER_ID, PRODUCT_ID, 2);
  });

  it('removes a cart line', async () => {
    mockRemoveCartLine.mockResolvedValue(undefined);
    const res = makeRes();
    await orderController.removeCartLine(
      makeReq({ params: { productId: PRODUCT_ID } }),
      res,
    );
    expect(res.statusCalls).toContain(204);
  });

  it('clears the cart', async () => {
    mockClearCart.mockResolvedValue(undefined);
    const res = makeRes();
    await orderController.clearCart(makeReq(), res);
    expect(res.statusCalls).toContain(204);
  });
});

describe('orderController.payments', () => {
  it('records a payment', async () => {
    mockCreatePayment.mockResolvedValue({ id: PAYMENT_ID });
    const res = makeRes();
    await orderController.recordPayment(
      makeReq({ params: { orderId: ORDER_ID }, body: { amount: '100.00', paymentMethod: 'FULL' } }),
      res,
    );
    expect(res.statusCalls).toContain(201);
    expect(mockCreatePayment).toHaveBeenCalledWith(ORDER_ID, BUYER_ORG_ID, '100.00', 'FULL');
  });

  it('verifies a payment', async () => {
    mockVerifyPayment.mockResolvedValue({ id: PAYMENT_ID, status: 'verified' });
    const res = makeRes();
    await orderController.verifyPayment(
      makeReq({ params: { orderId: ORDER_ID, paymentId: PAYMENT_ID } }),
      res,
    );
    expect(mockVerifyPayment).toHaveBeenCalledWith(PAYMENT_ID, ORDER_ID, BUYER_ORG_ID, false);
  });
});

describe('orderController.claims and returns', () => {
  it('creates a claim', async () => {
    mockCreateClaim.mockResolvedValue({ id: CLAIM_ID, status: 'open' });
    const res = makeRes();
    await orderController.createClaim(
      makeReq({ params: { orderId: ORDER_ID }, body: { reason: 'Damaged goods', amount: '50.00' } }),
      res,
    );
    expect(res.statusCalls).toContain(201);
    expect(res.json).toHaveBeenCalledWith({ id: CLAIM_ID, status: 'open' });
  });

  it('creates a return', async () => {
    mockCreateReturn.mockResolvedValue({ id: RETURN_ID, status: 'requested' });
    const res = makeRes();
    await orderController.createReturnFromOrder(
      makeReq({ params: { orderId: ORDER_ID }, body: { reason: 'Not as described' } }),
      res,
    );
    expect(res.statusCalls).toContain(201);
  });

  it('creates a credit note', async () => {
    mockCreateCreditNote.mockResolvedValue({ id: CREDIT_NOTE_ID, status: 'issued' });
    const res = makeRes();
    await orderController.createCreditNoteFromOrder(
      makeReq({ params: { orderId: ORDER_ID }, body: { amount: '50.00', reason: 'Overcharged' } }),
      res,
    );
    expect(res.statusCalls).toContain(201);
  });
});
