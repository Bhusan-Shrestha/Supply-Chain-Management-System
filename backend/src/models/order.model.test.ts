import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { orderModel } from './order.model.js';
import { pool } from '../db/postgres.js';

const mockQuery = vi.hoisted(() => vi.fn());
const mockConnect = vi.hoisted(() => vi.fn());

vi.mock('../db/postgres.js', () => ({
  pool: {
    query: mockQuery,
    connect: mockConnect,
  },
}));

const mockClient = {
  query: mockQuery,
  release: vi.fn(),
};

beforeEach(() => {
  mockQuery.mockReset();
  mockConnect.mockClear();
  mockClient.release.mockClear();
  mockConnect.mockResolvedValue(mockClient);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('orderModel.priceOrderLines', () => {
  it('uses the seller catalog price and calculates VAT instead of client amounts', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{
        id: 'product-1',
        sku: 'SKU-1',
        name: 'Rice',
        unit: 'kg',
        quantity: 2,
        unit_price: '12.50',
        vat_applicable: true,
      }],
    });

    const result = await orderModel.priceOrderLines('seller-1', [{ productId: 'product-1', quantity: 2 }]);

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('FROM price_tiers'),
      [['product-1'], [2], 'seller-1'],
    );
    expect(result).toEqual({
      lines: [{
        productId: 'product-1',
        sku: 'SKU-1',
        name: 'Rice',
        unit: 'kg',
        quantity: 2,
        unitPrice: '12.50',
        lineSubtotal: '25.00',
        vatApplicable: true,
        vatAmount: '3.25',
        lineTotal: '28.25',
      }],
      subtotal: '25.00',
      vatAmount: '3.25',
      total: '28.25',
    });
  });

  it('rejects products not returned from the selected seller catalog', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    await expect(orderModel.priceOrderLines('seller-1', [{ productId: 'foreign-product', quantity: 1 }]))
      .rejects.toMatchObject({ statusCode: 400, code: 'invalid_order_products' });
  });
});

describe('orderModel.verifyPayment', () => {
  it('only verifies payments for orders sold by the caller organization', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    await expect(orderModel.verifyPayment('payment-1', 'order-1', 'org-1', false))
      .rejects.toMatchObject({ statusCode: 404 });

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('o.seller_organization_id = $3'),
      ['payment-1', 'order-1', 'org-1', false],
    );
  });
});

describe('orderModel order visibility', () => {
  it('scopes customer order lists to the authenticated creator', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    await orderModel.listOrders('customer', null, 'customer-1', undefined, 50, 0);

    expect(mockQuery.mock.calls[0][0]).toContain('o.created_by = $1');
    expect(mockQuery.mock.calls[0][1]).toEqual([ 'customer-1', 50, 0 ]);
  });

  it('does not return an order that belongs to another organization', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const result = await orderModel.getOrder('order-1', 'org_admin', 'org-1', 'user-1');

    expect(result).toBeNull();
    expect(mockQuery.mock.calls[0][0]).toContain('seller_organization_id = $3');
    expect(mockQuery.mock.calls[0][1]).toEqual(['order-1', false, 'org-1', 'user-1']);
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });
});

describe('orderModel.transitionStatus', () => {
  it('transitions Pending → Approved and records history', async () => {
    mockQuery
      .mockResolvedValueOnce(undefined) // BEGIN
      .mockResolvedValueOnce({ rows: [{
        status: 'Pending', seller_organization_id: 'org-1',
        buyer_organization_id: 'org-2', created_by: 'u2',
      }] }) // current status and party check
      .mockResolvedValueOnce({ rowCount: 1 }) // UPDATE orders
      .mockResolvedValueOnce(undefined) // INSERT history
      .mockResolvedValueOnce({ rows: [{ order_number: 'ORD-001', organization_id: 'org-1', seller_organization_id: 'org-1', buyer_organization_id: null, buyer_email: 'buyer@example.com', buyer_name: 'Buyer User' }] }); // order detail for outbox

    const result = await orderModel.transitionStatus(
      'order-1', 'Approved', 'Pending', 'seller', 'u1', 'Alice', 'Approved by seller', 'org-1',
    );

    expect(mockConnect).toHaveBeenCalledTimes(1);
    expect(mockQuery).toHaveBeenCalledWith('BEGIN');
    expect(mockQuery).toHaveBeenCalledWith(
      `SELECT status, seller_organization_id, buyer_organization_id, created_by
         FROM orders WHERE id = $1 FOR UPDATE`,
      ['order-1'],
    );
    expect(mockQuery).toHaveBeenCalledWith(
      `UPDATE orders SET status = $1, updated_at = NOW() WHERE id = $2 AND status = $3`,
      ['Approved', 'order-1', 'Pending'],
    );
    // Check the INSERT history call was made (matching by SQL substring)
    const insertCalls = mockQuery.mock.calls.filter((call: any[]) =>
      typeof call[0] === 'string' && call[0].includes('INSERT INTO order_status_history'),
    );
    expect(insertCalls).toHaveLength(1);
    const params = insertCalls[0][1];
    expect(params).toContain('order-1');
    expect(params).toContain('Pending');
    expect(params).toContain('Approved');
    expect(params).toContain('seller');
    expect(params).toContain('u1');
    expect(params).toContain('Alice');
    expect(params).toContain('Approved by seller');
    expect(result).toEqual({ id: 'order-1', status: 'Approved' });
  });

  it('throws 409 when current status does not match fromStatus', async () => {
    mockQuery
      .mockResolvedValueOnce(undefined) // BEGIN
      .mockResolvedValueOnce({ rows: [{
        status: 'Processing', seller_organization_id: 'org-1',
        buyer_organization_id: 'org-2', created_by: 'u2',
      }] }); // current status and party check

    await expect(orderModel.transitionStatus(
      'order-1', 'Approved', 'Pending', 'seller', 'u1', 'Alice', 'x', 'org-1',
    )).rejects.toMatchObject({
      statusCode: 409,
      code: 'invalid_transition',
      message: expect.stringContaining('expected Pending'),
    });

    // Should rollback
    expect(mockQuery).toHaveBeenCalledWith('ROLLBACK');
  });

  it('throws 404 when order not found', async () => {
    mockQuery
      .mockResolvedValueOnce(undefined) // BEGIN
      .mockResolvedValueOnce({ rows: [] }); // current status check

    await expect(orderModel.transitionStatus(
      'order-1', 'Approved', 'Pending', 'seller', 'u1', 'Alice', 'x', 'org-1',
    )).rejects.toMatchObject({
      statusCode: 404,
    });

    expect(mockQuery).toHaveBeenCalledWith('ROLLBACK');
  });

  it('blocks a seller from another organization from changing an order', async () => {
    mockQuery
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ rows: [{
        status: 'Pending', seller_organization_id: 'org-1',
        buyer_organization_id: 'org-2', created_by: 'customer-1',
      }] });

    await expect(orderModel.transitionStatus(
      'order-1', 'Approved', 'Pending', 'seller', 'user-3', 'Eve', null, 'org-3',
    )).rejects.toMatchObject({ statusCode: 404 });

    expect(mockQuery).toHaveBeenCalledWith('ROLLBACK');
    expect(mockQuery).not.toHaveBeenCalledWith(
      expect.stringContaining('UPDATE orders SET status'),
      expect.anything(),
    );
  });

  it('creates stock reservations when transitioning to Processing', async () => {
    mockQuery
      .mockResolvedValueOnce(undefined) // BEGIN
      .mockResolvedValueOnce({ rows: [{
        status: 'Approved', seller_organization_id: 'org-1',
        buyer_organization_id: 'org-2', created_by: 'u2',
      }] }) // current status and party check
      .mockResolvedValueOnce({ rowCount: 1 }) // UPDATE
      .mockResolvedValueOnce(undefined) // history insert
      .mockResolvedValueOnce({ rows: [{ seller_organization_id: 'org-1' }] }) // seller org lookup
      .mockResolvedValueOnce({ rows: [{ product_id: 'p1', quantity: 5 }, { product_id: 'p2', quantity: 3 }] }) // stock lines
      .mockResolvedValueOnce({ rows: [{ warehouse_id: 'wh-1', available: 100 }] }) // stock balances for p1
      .mockResolvedValueOnce(undefined) // INSERT stock reservation p1
      .mockResolvedValueOnce(undefined) // UPDATE stock balance p1
      .mockResolvedValueOnce({ rows: [{ warehouse_id: 'wh-1', available: 100 }] }) // stock balances for p2
      .mockResolvedValueOnce(undefined) // INSERT stock reservation p2
      .mockResolvedValueOnce(undefined) // UPDATE stock balance p2
      .mockResolvedValueOnce({ rows: [{ order_number: 'ORD-001', organization_id: 'org-1', seller_organization_id: 'org-1', buyer_organization_id: null, buyer_email: 'buyer@example.com', buyer_name: 'Buyer User' }] }) // order detail for outbox
      .mockResolvedValueOnce(undefined); // COMMIT

    await orderModel.transitionStatus(
      'order-1', 'Processing', 'Approved', 'seller', 'u1', 'Alice', 'x', 'org-1',
    );

    const reservationCalls = mockQuery.mock.calls.filter((call: any[]) =>
      call[0].includes('INSERT INTO stock_reservations'),
    );
    expect(reservationCalls).toHaveLength(2);
    expect(reservationCalls[0][0]).toContain('order_id');
    const reservationSql = reservationCalls.map((call: any[]) => call[0]);
    expect(reservationSql.every((sql: string) => sql.includes('INSERT INTO stock_reservations'))).toBe(true);
  });

  it('releases stock reservations when transitioning to Cancelled', async () => {
    mockQuery
      .mockResolvedValueOnce(undefined) // BEGIN
      .mockResolvedValueOnce({ rows: [{
        status: 'Processing', seller_organization_id: 'org-1',
        buyer_organization_id: 'org-2', created_by: 'u1',
      }] }) // current status and party check
      .mockResolvedValueOnce({ rowCount: 1 }) // UPDATE
      .mockResolvedValueOnce(undefined) // history insert
      .mockResolvedValueOnce({ rows: [{
        id: 'reservation-1', product_id: 'p1', warehouse_id: 'wh-1', quantity: 2,
      }] }) // reservations belonging to the order
      .mockResolvedValueOnce(undefined) // mark reservation released
      .mockResolvedValueOnce({ rows: [{ product_id: 'p1' }] }) // restore stock balance
      .mockResolvedValueOnce({ rows: [{ order_number: 'ORD-001', organization_id: 'org-1', seller_organization_id: 'org-1', buyer_organization_id: null, buyer_email: 'buyer@example.com', buyer_name: 'Buyer User' }] }) // order detail for outbox
      .mockResolvedValueOnce(undefined); // COMMIT

    await orderModel.transitionStatus(
      'order-1', 'Cancelled', 'Processing', 'buyer', 'u2', 'Bob', 'Cancelled by buyer', 'org-2',
    );

    const releaseCalls = mockQuery.mock.calls.filter((call: any[]) =>
      call[0].includes("UPDATE stock_reservations SET status = 'released'"),
    );
    expect(releaseCalls).toHaveLength(1);
    expect(mockQuery.mock.calls.some((call: any[]) =>
      typeof call[0] === 'string' && call[0].includes('WHERE order_id = $1 AND status ='),
    )).toBe(true);
  });
});

describe('orderModel.reopen', () => {
  it('calls transitionStatus with Cancelled → Pending', async () => {
    const spy = vi.spyOn(orderModel, 'transitionStatus');
    mockQuery
      .mockResolvedValueOnce(undefined) // BEGIN
      .mockResolvedValueOnce({ rows: [{
        status: 'Cancelled', seller_organization_id: 'org-1',
        buyer_organization_id: 'org-2', created_by: 'u2',
      }] }) // current status and party check
      .mockResolvedValueOnce({ rowCount: 1 }) // UPDATE
      .mockResolvedValueOnce(undefined) // history insert
      .mockResolvedValueOnce({ rows: [{ order_number: 'ORD-001', organization_id: 'org-1', seller_organization_id: 'org-1', buyer_organization_id: null, buyer_email: 'buyer@example.com', buyer_name: 'Buyer User' }] }); // order detail for outbox

    await orderModel.reopen('order-1', 'seller', 'u1', 'Alice', 'Customer request', 'org-1');

    expect(spy).toHaveBeenCalledWith('order-1', 'Pending', 'Cancelled', 'seller', 'u1', 'Alice', 'Customer request', 'org-1');
  });
});
