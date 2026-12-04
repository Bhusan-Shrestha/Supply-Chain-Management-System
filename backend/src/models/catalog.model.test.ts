import { beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogModel } from './catalog.model.js';

const mockQuery = vi.hoisted(() => vi.fn());

vi.mock('../db/postgres.js', () => ({
  pool: { query: mockQuery },
}));

beforeEach(() => mockQuery.mockReset());

describe('catalogModel tenant boundaries', () => {
  it('scopes batch reads to the caller organization, including a null organization', async () => {
    mockQuery.mockResolvedValue({ rows: [] });

    await catalogModel.listBatches('customer', null);

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('WHERE b.organization_id IS NOT DISTINCT FROM $1'),
      [null],
    );
    expect(mockQuery.mock.calls[0][0]).toContain('b.current_quantity AS remaining_quantity');
    expect(mockQuery.mock.calls[0][0]).toContain('p.name AS product_name');
  });

  it('scopes price-tier reads to the caller organization', async () => {
    mockQuery.mockResolvedValue({ rows: [] });

    await catalogModel.listPriceTiers('member', 'org-1');

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('WHERE organization_id IS NOT DISTINCT FROM $1'),
      ['org-1'],
    );
  });

  it('lets platform admins list all batches without applying tenant scope', async () => {
    mockQuery.mockResolvedValue({ rows: [] });

    await catalogModel.listBatches('platform_admin', null);

    expect(mockQuery).toHaveBeenCalledWith(
      expect.not.stringContaining('WHERE b.organization_id'),
      [],
    );
  });

  it('does not create a batch for a product owned by another organization', async () => {
    mockQuery.mockResolvedValue({ rowCount: 0, rows: [] });

    await expect(catalogModel.createBatch('batch-1', 'org-1', {
      productId: 'product-2',
      batchNumber: 'batch-1',
      initialQuantity: 10,
    })).rejects.toMatchObject({ statusCode: 404 });

    expect(mockQuery.mock.calls[0][0]).toContain('p.organization_id IS NOT DISTINCT FROM $2');
  });

  it('does not create a price tier for a product owned by another organization', async () => {
    mockQuery.mockResolvedValue({ rowCount: 0, rows: [] });

    await expect(catalogModel.createPriceTier('tier-1', 'org-1', {
      productId: 'product-2',
      minQuantity: 2,
      unitPrice: '9.00',
    })).rejects.toMatchObject({ statusCode: 404 });

    expect(mockQuery.mock.calls[0][0]).toContain('p.organization_id IS NOT DISTINCT FROM $2');
  });

  it('uses only the product organization price tiers for quantity pricing', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ id: 'product-1', organization_id: 'org-1', price: '12.50' }] })
      .mockResolvedValueOnce({ rows: [] });

    await catalogModel.priceForQuantity('org-1', 'product-1', 3);

    expect(mockQuery.mock.calls[1][0]).toContain('organization_id = $2');
    expect(mockQuery.mock.calls[1][1]).toEqual(['product-1', 'org-1']);
  });
});
