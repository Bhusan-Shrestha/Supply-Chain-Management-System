// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';

export const discountModel = {
  /** List discounts for an organization. */
  async list(orgId: string | null, userKind: string) {
    let queryStr = `SELECT * FROM discounts WHERE 1=1`;
    const params: unknown[] = [];
    if (userKind !== 'platform_admin' && orgId) {
      queryStr += ` AND organization_id = $${params.length + 1}`;
      params.push(orgId);
    }
    queryStr += ` ORDER BY created_at DESC`;
    const result = await pool.query(queryStr, params);
    return camelizeRows(result.rows);
  },

  /** Get one discount by id. */
  async getById(id: string) {
    const result = await pool.query(`SELECT * FROM discounts WHERE id = $1`, [id]);
    return result.rows.length ? camelizeKeys(result.rows[0]) : null;
  },

  /** Create a discount. */
  async create(id: string, orgId: string | null, input: Record<string, unknown>) {
    await pool.query(
      `INSERT INTO discounts (id, organization_id, name, type, value, applies_to, min_quantity, start_date, end_date, active, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true, NOW())`,
      [id, orgId, input.name, input.type, input.value, input.appliesTo ?? 'all',
        input.minQuantity ?? null, input.startDate ?? null, input.endDate ?? null],
    );
    return { id, ...input };
  },

  /** Update a discount. */
  async update(id: string, orgId: string | null, input: Record<string, unknown>) {
    const fields: string[] = [];
    const params: unknown[] = [];
    let i = 2;
    const mapping: Record<string, string> = {
      name: 'name', type: 'type', value: 'value', appliesTo: 'applies_to',
      minQuantity: 'min_quantity', startDate: 'start_date', endDate: 'end_date', active: 'active',
    };
    for (const [key, value] of Object.entries(input)) {
      const col = mapping[key] ?? key;
      fields.push(`${col} = $${i++}`);
      params.push(value);
    }
    if (fields.length === 0) return;
    params.push(id);
    await pool.query(`UPDATE discounts SET ${fields.join(', ')} WHERE id = $${i} AND organization_id = $${i + 1}`,
      [...params, orgId]);
  },

  /** Delete a discount. */
  async remove(id: string, orgId: string | null) {
    await pool.query(`DELETE FROM discounts WHERE id = $1 AND organization_id = $2`, [id, orgId]);
  },
};

