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

describe('inventoryModel.allocateFefo', () => {
  it('allocates from nearest-expiry batch first', async () => {
    // Batches ordered by expiry: nearest first
    const batches = [
      { id: 'batch-near', batch_number: 'BATCH-001', expiry_date: '2027-01-15', current_quantity: 10 },
      { id: 'batch-far', batch_number: 'BATCH-002', expiry_date: '2027-06-01', current_quantity: 20 },
    ];
    queueFefoRead(batches);
    queueFefoWrites(['batch-near']);

    const result = await inventoryModel.allocateFefo('org-1', {
      productId: 'prod-1',
      warehouseId: 'wh-1',
      quantity: 8,
    });

    // SQL should order by expiry_date ASC (FEFO)
    const sql = mockQuery.mock.calls[2][0];
    expect(sql).toContain('ORDER BY b.expiry_date ASC NULLS LAST');
    expect(sql).toContain('FOR UPDATE OF b');
    const params = mockQuery.mock.calls[2][1];
    expect(params[0]).toBe('prod-1');
    expect(params[1]).toBe('org-1');
    expect(params[2]).toBe('wh-1');

    // Should take all 8 from the nearest-expiry batch
    expect(result.allocations).toHaveLength(1);
    expect(result.allocations[0].batchId).toBe('batch-near');
    expect(result.allocations[0].quantity).toBe(8);
    expect(result.totalAllocated).toBe(8);
  });

  it('allocates across multiple batches when first batch is insufficient', async () => {
    queueFefoRead([
      { id: 'batch-near', batch_number: 'BATCH-001', expiry_date: '2027-01-15', current_quantity: 3 },
      { id: 'batch-far', batch_number: 'BATCH-002', expiry_date: '2027-06-01', current_quantity: 10 },
    ]);
    queueFefoWrites(['batch-near', 'batch-far']);

    const result = await inventoryModel.allocateFefo('org-1', {
      productId: 'prod-1',
      warehouseId: 'wh-1',
      quantity: 8,
    });

    expect(result.allocations).toHaveLength(2);
    expect(result.allocations[0].batchId).toBe('batch-near');
    expect(result.allocations[0].quantity).toBe(3);
    expect(result.allocations[1].batchId).toBe('batch-far');
    expect(result.allocations[1].quantity).toBe(5);
    expect(result.totalAllocated).toBe(8);
  });

  it('throws insufficient stock when total available is less than needed', async () => {
    queueFefoRead([
      { id: 'batch-1', batch_number: 'BATCH-001', expiry_date: '2027-01-15', current_quantity: 3 },
      { id: 'batch-2', batch_number: 'BATCH-002', expiry_date: '2027-06-01', current_quantity: 2 },
    ]);

    await expect(inventoryModel.allocateFefo('org-1', {
      productId: 'prod-1',
      warehouseId: 'wh-1',
      quantity: 10,
    })).rejects.toMatchObject({
      statusCode: 409,
      code: 'insufficient_stock',
      message: expect.stringContaining('Insufficient stock'),
    });
  });

  it('throws insufficient stock when no batches exist', async () => {
    queueFefoRead([]);

    await expect(inventoryModel.allocateFefo('org-1', {
      productId: 'prod-1',
      warehouseId: 'wh-1',
      quantity: 5,
    })).rejects.toMatchObject({
      statusCode: 409,
      code: 'insufficient_stock',
    });
  });

  it('skips batches with zero current_quantity', async () => {
    queueFefoRead([
      { id: 'batch-good', batch_number: 'BATCH-GOOD', expiry_date: '2027-06-01', current_quantity: 10 },
    ]);
    queueFefoWrites(['batch-good']);

    const result = await inventoryModel.allocateFefo('org-1', {
      productId: 'prod-1',
      warehouseId: 'wh-1',
      quantity: 5,
    });

    // SQL filters current_quantity > 0
    const sql = mockQuery.mock.calls[2][0];
    expect(sql).toContain('b.current_quantity > 0');

    expect(result.allocations).toHaveLength(1);
    expect(result.allocations[0].batchId).toBe('batch-good');
    expect(result.allocations[0].quantity).toBe(5);
  });

  it('creates OUT movements and updates balances/batches in a transaction', async () => {
    queueFefoRead([
      { id: 'batch-1', batch_number: 'BATCH-001', expiry_date: '2027-01-15', current_quantity: 5 },
    ]);
    queueFefoWrites(['batch-1']);

    await inventoryModel.allocateFefo('org-1', {
      productId: 'prod-1',
      warehouseId: 'wh-1',
      quantity: 5,
    });

    // Should use a transaction client
    expect(mockConnect).toHaveBeenCalledTimes(1);

    const sqlCalls = mockQuery.mock.calls.map((c: any[]) => c[0]);
    // Should have BEGIN, locked stock/batch reads, movement, balance/batch updates, COMMIT
    expect(sqlCalls.some((s: string) => s === 'BEGIN')).toBe(true);
    expect(sqlCalls.some((s: string) => s.includes('INSERT INTO stock_movements'))).toBe(true);
    expect(sqlCalls.some((s: string) => s.includes('UPDATE stock_balances'))).toBe(true);
    expect(sqlCalls.some((s: string) => s.includes('UPDATE batches SET current_quantity'))).toBe(true);
    expect(sqlCalls.some((s: string) => s === 'COMMIT')).toBe(true);
  });
});

describe('inventoryModel.transferStock', () => {
  it('rejects warehouses or products outside the caller organization', async () => {
    mockQuery.mockReset();
    mockConnect.mockResolvedValue(mockClient);
    mockQuery.mockResolvedValueOnce(undefined).mockResolvedValueOnce({ rows: [] });

    await expect(inventoryModel.transferStock('transfer-id', 'org-1', {
      productId: 'product-id',
      fromWarehouseId: 'foreign-from-id',
      toWarehouseId: 'to-id',
      quantity: 3,
      reason: 'Rebalance',
    })).rejects.toMatchObject({ statusCode: 404 });

    expect(mockQuery.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO stock_movements'))).toBe(false);
    expect(mockQuery).toHaveBeenCalledWith('ROLLBACK');
  });

  it('rejects transfers that exceed available source stock', async () => {
    mockQuery.mockReset();
    mockConnect.mockResolvedValue(mockClient);
    mockQuery
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ rows: [{ id: 'product-id' }] })
      .mockResolvedValueOnce({ rows: [{ on_hand: 3, reserved: 1 }] });

    await expect(inventoryModel.transferStock('transfer-id', 'org-1', {
      productId: 'product-id',
      fromWarehouseId: 'from-id',
      toWarehouseId: 'to-id',
      quantity: 3,
      reason: 'Rebalance',
    })).rejects.toMatchObject({ statusCode: 409, code: 'insufficient_stock' });

    expect(mockQuery.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO stock_movements'))).toBe(false);
  });

  it('records the outbound and inbound movements as one transfer', async () => {
    mockQuery.mockReset();
    mockConnect.mockResolvedValue(mockClient);
    mockQuery
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ rows: [{ id: 'product-id' }] })
      .mockResolvedValueOnce({ rows: [{ on_hand: 5, reserved: 1 }] });

    await inventoryModel.transferStock('transfer-id', 'org-1', {
      productId: 'product-id',
      fromWarehouseId: 'from-id',
      toWarehouseId: 'to-id',
      quantity: 3,
      reference: 'TR-3',
      reason: 'Rebalance',
    });

    const transferInsert = mockQuery.mock.calls.find(([sql]) =>
      String(sql).includes('INSERT INTO stock_transfers'),
    );
    expect(transferInsert?.[1]).toEqual([
      'transfer-id',
      'org-1',
      'transfer-id',
      expect.any(String),
      'TR-3',
    ]);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("VALUES ($1, $2, $3, $4, $5, 'IN', $6, $7, $8)"),
      [transferInsert?.[1][3], 'org-1', 'product-id', 'to-id', null, 3, 'TR-3', 'Rebalance'],
    );
  });
});

describe('inventoryModel.listStockTransfers', () => {
  it('limits results to the current organization', async () => {
    mockQuery.mockReset();
    mockQuery.mockResolvedValueOnce({ rows: [] });

    await inventoryModel.listStockTransfers('org-1', false);

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('WHERE $1::boolean OR organization_id = $2'),
      [false, 'org-1'],
    );
  });
});

describe('inventoryModel tenant-scoped reads', () => {
  it('filters stock balances and reservations to the caller organization', async () => {
    mockQuery.mockReset();
    mockQuery.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] });

    await inventoryModel.listStockBalances('org-1', false);
    await inventoryModel.listReservations('org-1', false);

    expect(mockQuery.mock.calls[0][0]).toContain('w.organization_id = $2');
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
      warehouseId: 'wh-1',
      batchId: 'batch-1',
      type: 'IN',
      quantity: 50,
      reference: 'PO-100',
      reason: 'Purchase order receipt',
    });

    expect(result).toMatchObject({
      id: 'mov-1',
      productId: 'prod-1',
      warehouseId: 'wh-1',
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
      warehouseId: 'wh-1',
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
      warehouseId: 'wh-1',
      type: 'OUT',
      quantity: 4,
    })).rejects.toMatchObject({ statusCode: 409, code: 'insufficient_stock' });

    expect(mockQuery.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO stock_movements'))).toBe(false);
    expect(mockQuery).toHaveBeenCalledWith('ROLLBACK');
  });
});

describe('inventoryModel.createStockReservation', () => {
  it('reserves available stock atomically within the caller organization', async () => {
    mockQuery
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ rows: [{ id: 'prod-1' }] })
      .mockResolvedValueOnce({ rows: [{ available: 10 }] })
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined);

    await inventoryModel.createStockReservation('reservation-1', 'org-1', {
      productId: 'prod-1', warehouseId: 'wh-1', quantity: 4,
    });

    expect(mockQuery.mock.calls[1][0]).toContain('w.organization_id = $1');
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
        product_id: 'prod-1', warehouse_id: 'wh-1', quantity: 4,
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
