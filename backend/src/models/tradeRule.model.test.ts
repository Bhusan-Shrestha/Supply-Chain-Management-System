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

describe('tradeRuleModel.check', () => {
  it('returns allowed true when a rule exists and allows the pair', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ allowed: true, reason: 'Manufacturer can sell to wholesaler' }] });

    const result = await tradeRuleModel.check('manufacturer', 'wholesaler');

    expect(mockQuery).toHaveBeenCalledWith(
      `SELECT allowed, reason FROM trade_rules WHERE seller_organization_type = $1 AND buyer_organization_type = $2`,
      ['manufacturer', 'wholesaler'],
    );
    expect(result).toEqual({ allowed: true, reason: 'Manufacturer can sell to wholesaler' });
  });

  it('returns allowed false when a rule exists and denies the pair', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ allowed: false, reason: 'Retailers cannot buy directly from manufacturers' }] });

    const result = await tradeRuleModel.check('manufacturer', 'retailer');

    expect(result).toEqual({ allowed: false, reason: 'Retailers cannot buy directly from manufacturers' });
  });

  it('returns not allowed when no rule is defined for the pair', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const result = await tradeRuleModel.check('customer', 'manufacturer');

    expect(result).toEqual({
      allowed: false,
      reason: 'No trade rule defined for this organization type pair',
    });
  });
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

describe('tradeRuleModel.create', () => {
  it('inserts a new trade rule and returns it', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const result = await tradeRuleModel.create('some-id', {
      sellerOrganizationType: 'wholesaler',
      buyerOrganizationType: 'retailer',
      allowed: true,
      reason: 'Wholesaler can sell to retailer',
    });

    expect(mockQuery).toHaveBeenCalledWith(
      `INSERT INTO trade_rules (id, seller_organization_type, buyer_organization_type, allowed, reason)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        'some-id',
        'wholesaler',
        'retailer',
        true,
        'Wholesaler can sell to retailer',
      ],
    );
    expect(result).toMatchObject({
      id: 'some-id',
      sellerOrganizationType: 'wholesaler',
      buyerOrganizationType: 'retailer',
    });
  });

  describe('tradeRuleModel.update', () => {
    it('updates and returns the selected trade rule', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ id: 'rule-id', seller_organization_type: 'manufacturer', allowed: false }],
      });

      const result = await tradeRuleModel.update('rule-id', false);

      expect(mockQuery).toHaveBeenCalledWith(
        `UPDATE trade_rules SET allowed = $2 WHERE id = $1 RETURNING *`,
        ['rule-id', false],
      );
      expect(result).toMatchObject({ id: 'rule-id', sellerOrganizationType: 'manufacturer', allowed: false });
    });
  });
});
