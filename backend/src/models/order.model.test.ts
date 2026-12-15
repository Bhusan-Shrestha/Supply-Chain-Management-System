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

describe('orderModel order visibility', () => {
  it('scopes order lists with no organization to the authenticated creator', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ total: '0' }] }) // COUNT query
      .mockResolvedValueOnce({ rows: [] }); // data query

    await orderModel.listOrders('retailer', null, 'user-1', undefined, 50, 0);

    expect(mockQuery.mock.calls[0][0]).toContain('o.created_by = $1');
    expect(mockQuery.mock.calls[0][1]).toEqual([ 'user-1', 50, 0 ]);
  });

  it('does not return an order that belongs to another organization', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const result = await orderModel.getOrder('order-1', 'org-1', 'user-1');

    expect(result).toBeNull();
    expect(mockQuery.mock.calls[0][0]).toContain('seller_organization_id = $2');
    expect(mockQuery.mock.calls[0][1]).toEqual(['order-1', 'org-1', 'user-1']);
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
      `SELECT status, payment_status, order_number, seller_organization_id, buyer_organization_id, created_by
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
        buyer_organization_id: 'org-2', created_by: 'user-1',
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

  it('transitions to Processing without creating stock reservations (stock reserved at Pending)', async () => {
    mockQuery
      .mockResolvedValueOnce(undefined) // BEGIN
      .mockResolvedValueOnce({ rows: [{
        status: 'Approved', seller_organization_id: 'org-1',
        buyer_organization_id: 'org-2', created_by: 'u2',
      }] }) // current status and party check
      .mockResolvedValueOnce({ rowCount: 1 }) // UPDATE
      .mockResolvedValueOnce(undefined) // history insert
      .mockResolvedValueOnce({ rows: [{ order_number: 'ORD-001', organization_id: 'org-1', seller_organization_id: 'org-1', buyer_organization_id: null, buyer_email: 'buyer@example.com', buyer_name: 'Buyer User' }] }) // order detail for outbox
      .mockResolvedValueOnce(undefined); // COMMIT

    const result = await orderModel.transitionStatus(
      'order-1', 'Processing', 'Approved', 'seller', 'u1', 'Alice', 'x', 'org-1',
    );

    expect(result).toEqual({ id: 'order-1', status: 'Processing' });
    // No stock reservations should be created in transitionStatus (done at Pending via reserveOrderStock)
    const reservationCalls = mockQuery.mock.calls.filter((call: any[]) =>
      call[0].includes('INSERT INTO stock_reservations'),
    );
    expect(reservationCalls).toHaveLength(0);
  });

  it('does not cancel an order whose goods are already on the way', async () => {
    mockQuery
      .mockResolvedValueOnce(undefined) // BEGIN
      .mockResolvedValueOnce({ rows: [{
        status: 'Processing', seller_organization_id: 'org-1', buyer_organization_id: 'org-2', created_by: 'u1',
      }] })
      .mockResolvedValueOnce({ rows: [{}] }); // a dispatched shipment

    await expect(orderModel.transitionStatus(
      'order-1', 'Cancelled', 'Processing', 'buyer', 'u2', 'Bob', null, 'org-2',
    )).rejects.toMatchObject({ statusCode: 409, code: 'goods_in_transit' });
    expect(mockQuery).toHaveBeenCalledWith('ROLLBACK');
  });

  it('refuses an order below the minimum order quantity', async () => {
    mockQuery.mockResolvedValue({ rows: [{ id: 'p1', name: 'Flour', unit: 'kg', moq: 10, unit_price: '5.00', vat_applicable: false }] });

    await expect(orderModel.priceOrderLines('org-1', [{ productId: 'p1', quantity: 9 }]))
      .rejects.toMatchObject({ statusCode: 400, code: 'below_minimum_quantity' });
  });

  it('releases stock reservations when transitioning to Cancelled', async () => {
    mockQuery
      .mockResolvedValueOnce(undefined) // BEGIN
      .mockResolvedValueOnce({ rows: [{
        status: 'Processing', seller_organization_id: 'org-1',
        buyer_organization_id: 'org-2', created_by: 'u1',
      }] }) // current status and party check
      .mockResolvedValueOnce({ rows: [] }) // no shipment on the way
      .mockResolvedValueOnce({ rowCount: 1 }) // UPDATE
      .mockResolvedValueOnce(undefined) // history insert
      .mockResolvedValueOnce({ rows: [{
        id: 'reservation-1', product_id: 'p1', quantity: 2,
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



describe('orderModel.createOrderWithStock', () => {
  const order = {
    id: 'order-1',
    orderNumber: 'ORD-1',
    orgId: 'org-2',
    createdBy: 'u1',
    sellerOrgId: 'org-1',
    sellerOrgType: 'manufacturer',
    buyerOrgId: 'org-2',
    buyerOrgType: 'wholesaler',
    subtotal: '100.00',
    vatAmount: '13.00',
    total: '113.00',
    idempotencyKey: 'idem-1',
  };
  const lines = [{
    productId: 'p1', sku: 'SKU-1', name: 'Rice', unit: 'kg', quantity: 10,
    unitPrice: '10.00', lineSubtotal: '100.00', vatApplicable: true,
    vatAmount: '13.00', lineTotal: '113.00',
  }];

  it('saves the order, lines, reservations and history in one transaction', async () => {
    mockQuery
      .mockResolvedValueOnce(undefined) // BEGIN
      .mockResolvedValueOnce(undefined) // INSERT orders
      .mockResolvedValueOnce(undefined) // INSERT order line
      .mockResolvedValueOnce({ rows: [{ available: 50 }] }) // stock balance
      .mockResolvedValueOnce(undefined) // INSERT reservation
      .mockResolvedValueOnce(undefined) // UPDATE balance
      .mockResolvedValueOnce(undefined) // INSERT history
      .mockResolvedValueOnce(undefined); // COMMIT

    await orderModel.createOrderWithStock(order, lines, { actorId: 'u1', actorName: 'buyer@example.com' });

    const statements = mockQuery.mock.calls.map((call: any[]) => String(call[0]));
    expect(statements[0]).toBe('BEGIN');
    expect(statements).toContain('COMMIT');
    expect(statements.some((sql) => sql.includes('INSERT INTO stock_reservations'))).toBe(true);
    expect(statements.some((sql) => sql.includes('INSERT INTO order_status_history'))).toBe(true);
  });

  it('rolls back everything when stock is insufficient', async () => {
    mockQuery
      .mockResolvedValueOnce(undefined) // BEGIN
      .mockResolvedValueOnce(undefined) // INSERT orders
      .mockResolvedValueOnce(undefined) // INSERT order line
      .mockResolvedValueOnce({ rows: [] }) // no stock
      .mockResolvedValueOnce(undefined); // ROLLBACK

    await expect(
      orderModel.createOrderWithStock(order, lines, { actorId: 'u1', actorName: 'buyer@example.com' }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'insufficient_stock' });

    const statements = mockQuery.mock.calls.map((call: any[]) => String(call[0]));
    expect(statements).toContain('ROLLBACK');
    expect(statements).not.toContain('COMMIT');
    expect(statements.some((sql) => sql.includes('INSERT INTO stock_reservations'))).toBe(false);
  });
});