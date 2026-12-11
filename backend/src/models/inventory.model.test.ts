import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { inventoryModel } from './inventory.model.js';

// Use vi.hoisted so variables are initialized before vi.mock is hoisted.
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
  mockConnect.mockResolvedValue(mockClient);
});

afterEach(() => {
  vi.restoreAllMocks();
});

function queueFefoRead(
  batches: Array<Record<string, unknown>>,
  available = 100,
) {
  mockQuery
    .mockResolvedValueOnce(undefined)
    .mockResolvedValueOnce({ rows: [{ available }] })
    .mockResolvedValueOnce({ rows: batches });
}

function queueFefoWrites(batchIds: string[]) {
  for (const batchId of batchIds) {
    mockQuery
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ rows: [{ id: batchId }] });
  }
  mockQuery.mockResolvedValueOnce(undefined);
}

describe('inventoryModel tenant-scoped reads', () => {
  it('filters stock balances and reservations to the caller organization', async () => {
    mockQuery.mockReset();
    mockQuery.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] });

    await inventoryModel.listStockBalances('org-1', false);
    await inventoryModel.listReservations('org-1', false);

    expect(mockQuery.mock.calls[0][0]).toContain('p.organization_id = $2');
    expect(mockQuery.mock.calls[0][1]).toEqual([false, 'org-1']);
    expect(mockQuery.mock.calls[1][0]).toContain('organization_id = $2');
    expect(mockQuery.mock.calls[1][1]).toEqual([false, 'org-1']);
  });
});

describe('inventoryModel.createStockMovement', () => {
  it('creates movement and updates balance atomically', async () => {
    mockQuery.mockResolvedValueOnce(undefined); // BEGIN
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'prod-1' }] }); // ownership
    mockQuery.mockResolvedValueOnce({ rows: [{ current_quantity: 100 }] }); // locked batch
    mockQuery.mockResolvedValueOnce(undefined); // INSERT movement
    mockQuery.mockResolvedValueOnce(undefined); // UPSERT balance
    mockQuery.mockResolvedValueOnce(undefined); // UPDATE batch
    mockQuery.mockResolvedValueOnce(undefined); // COMMIT

    const result = await inventoryModel.createStockMovement('mov-1', 'org-1', {
      productId: 'prod-1',
      batchId: 'batch-1',
      type: 'IN',
      quantity: 50,
      reference: 'PO-100',
      reason: 'Purchase order receipt',
    });

    expect(result).toMatchObject({
      id: 'mov-1',
      productId: 'prod-1',
      type: 'IN',
      quantity: 50,
      reason: 'Purchase order receipt',
    });
  });

  it('rolls back on error', async () => {
    mockQuery.mockResolvedValueOnce(undefined); // BEGIN
    mockQuery.mockRejectedValueOnce(new Error('DB error')); // ownership check fails

    await expect(inventoryModel.createStockMovement('mov-1', 'org-1', {
      productId: 'prod-1',
      type: 'IN',
      quantity: 50,
    })).rejects.toThrow('DB error');

    expect(mockQuery).toHaveBeenCalledWith('ROLLBACK');
  });

  it('rejects an OUT movement that exceeds unreserved stock', async () => {
    mockQuery.mockReset();
    mockConnect.mockResolvedValue(mockClient);
    mockQuery
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ rows: [{ id: 'prod-1' }] })
      .mockResolvedValueOnce({ rows: [{ on_hand: 5, reserved: 2 }] });

    await expect(inventoryModel.createStockMovement('mov-1', 'org-1', {
      productId: 'prod-1',
      type: 'OUT',
      quantity: 4,
    })).rejects.toMatchObject({ statusCode: 409, code: 'insufficient_stock' });

    expect(mockQuery.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO stock_movements'))).toBe(false);
    expect(mockQuery).toHaveBeenCalledWith('ROLLBACK');
  });
});

describe('inventoryModel.createStockReservation', () => {
  it('reserves available stock atomically', async () => {
    mockQuery
      .mockResolvedValueOnce(undefined) // BEGIN
      .mockResolvedValueOnce({ rows: [{ price: '100.00' }] }) // product + price
      .mockResolvedValueOnce({ rows: [{ available: 10 }] }) // balances
      .mockResolvedValueOnce(undefined) // INSERT reservation
      .mockResolvedValueOnce(undefined) // UPDATE balance
      .mockResolvedValueOnce(undefined); // COMMIT

    await inventoryModel.createStockReservation('reservation-1', 'org-1', {
      productId: 'prod-1', quantity: 4, unitPrice: '100.00',
    });

    expect(mockQuery.mock.calls[2][0]).toContain('product_id = $1 AND available > 0');
    expect(mockQuery.mock.calls[3][0]).toContain('INSERT INTO stock_reservations');
    expect(mockQuery.mock.calls[4][0]).toContain('reserved = reserved + $1');
    expect(mockQuery).toHaveBeenCalledWith('COMMIT');
  });
});

describe('inventoryModel.releaseReservation', () => {
  it('releases the organization reservation and restores available stock atomically', async () => {
    mockQuery
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ rows: [{
        product_id: 'prod-1', quantity: 4,
      }] })
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined);

    await inventoryModel.releaseReservation('reservation-1', 'org-1');

    expect(mockQuery.mock.calls[1][0]).toContain('organization_id = $2');
    expect(mockQuery.mock.calls[3][0]).toContain('available = available + $1');
    expect(mockQuery).toHaveBeenCalledWith('COMMIT');
  });
});

describe('inventoryModel.listStockMovements', () => {
  it('lists movements for the organization', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    await inventoryModel.listStockMovements('org-1', false);

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('WHERE $1::boolean OR sm.organization_id = $2'),
      [false, 'org-1'],
    );
  });
});

