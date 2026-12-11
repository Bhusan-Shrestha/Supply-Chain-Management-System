// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { camelizeRows } from '../utils/camel.js';

export const bomModel = {
  /** List BOMs for an organization. */
  async list(orgId: string | null, _userKind: string) {
    let queryStr = `SELECT * FROM boms WHERE 1=1`;
    const params: unknown[] = [];
    if (orgId) {
      queryStr += ` AND organization_id = $${params.length + 1}`;
      params.push(orgId);
    }
    queryStr += ` ORDER BY created_at DESC`;
    const result = await pool.query(queryStr, params);
    const rows = camelizeRows(result.rows);
    return { data: rows, items: rows, meta: { total: rows.length, page: 1, limit: rows.length } };
  },


  /** Every product named in a BOM must belong to the organization. */
  async assertProductsOwned(orgId: string | null, productIds: string[]) {
    const unique = [...new Set(productIds)];
    const result = await pool.query(
      `SELECT COUNT(*)::int AS n FROM products WHERE id = ANY($1::uuid[]) AND organization_id IS NOT DISTINCT FROM $2`,
      [unique, orgId],
    );
    if (result.rows[0].n !== unique.length) {
      throw Object.assign(new Error('Every product in a BOM must belong to your organization'), { statusCode: 400, isOperational: true, code: 'invalid_product' });
    }
  },

  /** Create a BOM. */
  async create(id: string, orgId: string | null, input: Record<string, unknown>) {
    await pool.query(
      `INSERT INTO boms (id, organization_id, finished_product_id, version, lines, active, created_at)
       VALUES ($1, $2, $3, $4, $5, true, NOW())`,
      [id, orgId, input.finishedProductId, input.version, JSON.stringify(input.lines ?? [])],
    );
    return { id, ...input };
  },


  /** Delete a BOM. */
  async remove(id: string, orgId: string | null) {
    await pool.query(`DELETE FROM boms WHERE id = $1 AND organization_id = $2`, [id, orgId]);
  },
};

