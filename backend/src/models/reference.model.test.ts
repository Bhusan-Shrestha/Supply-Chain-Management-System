import { describe, expect, it, vi } from 'vitest';
import { referenceModel } from './reference.model.js';

const mockQuery = vi.hoisted(() => vi.fn());

vi.mock('../db/postgres.js', () => ({
  pool: { query: mockQuery },
}));

describe('referenceModel.listDistricts', () => {
  it('filters by province name through the province reference table', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'district-id', province_id: 'province-id', name: 'Kathmandu' }] });

    const result = await referenceModel.listDistricts('Bagmati');

    expect(mockQuery).toHaveBeenCalledWith(
      `SELECT d.id, d.province_id AS province_id, d.name, d.code
                    FROM reference_districts d JOIN reference_provinces p ON p.id = d.province_id WHERE p.name = $1 ORDER BY d.name`,
      ['Bagmati'],
    );
    expect(result).toEqual([{ id: 'district-id', provinceId: 'province-id', name: 'Kathmandu' }]);
  });
});
