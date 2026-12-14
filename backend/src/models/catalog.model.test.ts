import { beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogModel } from './catalog.model.js';

const mockQuery = vi.hoisted(() => vi.fn());

const mockClient = vi.hoisted(() => ({ query: vi.fn(), release: vi.fn() }));

vi.mock('../db/postgres.js', () => ({
  pool: { query: mockQuery, connect: vi.fn(async () => mockClient) },
}));

beforeEach(() => {
  mockQuery.mockReset();
  mockClient.query.mockReset();
});

describe('catalogModel tenant boundaries', () => {
  it('scopes batch reads to the caller organization', async () => {
    mockQuery.mockResolvedValue({ rows: [] });

    await catalogModel.listBatches('org_admin', null);

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('WHERE b.organization_id IS NOT DISTINCT FROM $1'),
      [null],
    );
    expect(mockQuery.mock.calls[0][0]).toContain('b.current_quantity AS remaining_quantity');
    expect(mockQuery.mock.calls[0][0]).toContain('p.name AS product_name');
  });

  it('scopes price-tier reads to the caller organization', async () => {
    mockQuery.mockResolvedValue({ rows: [] });

    await catalogModel.listPriceTiers('org_admin', 'org-1');

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('WHERE organization_id IS NOT DISTINCT FROM $1'),
      ['org-1'],
    );
  });

  it('does not create a batch for a product owned by another organization', async () => {
    mockClient.query.mockResolvedValue({ rowCount: 0, rows: [] });

    await expect(catalogModel.createBatch('batch-1', 'org-1', {
      productId: 'product-2',
      batchNumber: 'batch-1',
      initialQuantity: 10,
    })).rejects.toMatchObject({ statusCode: 404 });

    expect(mockClient.query.mock.calls[1][0]).toContain('p.organization_id IS NOT DISTINCT FROM $2');
    expect(mockClient.query).toHaveBeenCalledWith('ROLLBACK');
  });

  it('receives the batch quantity into stock in the same transaction', async () => {
    mockClient.query.mockResolvedValue({ rowCount: 1, rows: [] });

    await catalogModel.createBatch('batch-1', 'org-1', { productId: 'p-1', batchNumber: 'B1', initialQuantity: 10 });

    const sql = mockClient.query.mock.calls.map((call) => String(call[0]));
    expect(sql.some((q) => q.includes("INSERT INTO stock_movements"))).toBe(true);
    expect(sql.some((q) => q.includes('INSERT INTO stock_balances'))).toBe(true);
    expect(sql.at(-1)).toBe('COMMIT');
  });

  it('does not create a price tier for a product owned by another organization', async () => {
    mockQuery.mockResolvedValue({ rowCount: 0, rows: [] });

    await expect(catalogModel.createPriceTier('tier-1', 'org-1', {
      productId: 'product-2',
      minQuantity: 2,
      unitPrice: '9.00',
    })).rejects.toMatchObject({ statusCode: 404 });

    expect(mockQuery.mock.calls[1][0]).toContain('p.organization_id IS NOT DISTINCT FROM $2');
  });

  it('refuses a second price for the same quantity', async () => {
    mockQuery.mockResolvedValue({ rowCount: 1, rows: [{}] });

    await expect(catalogModel.createPriceTier('tier-2', 'org-1', {
      productId: 'product-1', minQuantity: 2, unitPrice: '8.00',
    })).rejects.toMatchObject({ statusCode: 409 });
  });
});
