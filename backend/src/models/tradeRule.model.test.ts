import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { tradeRuleModel } from './tradeRule.model.js';

// Mock the postgres pool so tests run without a live DB.
const mockQuery = vi.hoisted(() => vi.fn());

vi.mock('../db/postgres.js', () => ({
  pool: { query: mockQuery },
}));

beforeEach(() => {
  mockQuery.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('tradeRuleModel.list', () => {
  it('returns camelized rows ordered by seller then buyer type', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        { seller_organization_type: 'manufacturer', buyer_organization_type: 'manufacturer', allowed: true },
      ],
    });

    const result = await tradeRuleModel.list();

    expect(mockQuery).toHaveBeenCalledWith(
      `SELECT * FROM trade_rules ORDER BY seller_organization_type, buyer_organization_type`,
    );
    expect(result[0]).toMatchObject({ sellerOrganizationType: 'manufacturer' });
  });
});
