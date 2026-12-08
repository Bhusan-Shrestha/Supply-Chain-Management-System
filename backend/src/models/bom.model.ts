// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';

export const bomModel = {
  /** List BOMs for an organization. */
  async list(orgId: string | null, userKind: string) {
    let queryStr = `SELECT * FROM boms WHERE 1=1`;
    const params: unknown[] = [];
    if (userKind !== 'platform_admin' && orgId) {
      queryStr += ` AND organization_id = $${params.length + 1}`;
      params.push(orgId);
    }
    queryStr += ` ORDER BY created_at DESC`;
    const result = await pool.query(queryStr, params);
    const rows = camelizeRows(result.rows);
    return { data: rows, items: rows, meta: { total: rows.length, page: 1, limit: rows.length } };
  },

  /** Get one BOM by id. */
  async getById(id: string) {
    const result = await pool.query(`SELECT * FROM boms WHERE id = $1`, [id]);
    return result.rows.length ? camelizeKeys(result.rows[0]) : null;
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

  /** Update a BOM. */
  async update(id: string, orgId: string | null, input: Record<string, unknown>) {
    const fields: string[] = [];
    const params: unknown[] = [];
    let i = 2;
    const mapping: Record<string, string> = {
      finishedProductId: 'finished_product_id',
      version: 'version',
      lines: 'lines',
      active: 'active',
    };
    for (const [key, value] of Object.entries(input)) {
      const col = mapping[key] ?? key;
      fields.push(`${col} = $${i++}`);
      params.push(col === 'lines' ? JSON.stringify(value) : value);
    }
    if (fields.length === 0) return;
    params.push(id, orgId);
    await pool.query(`UPDATE boms SET ${fields.join(', ')} WHERE id = $${i - 1} AND organization_id = $${i}`, params);
  },

  /** Delete a BOM. */
  async remove(id: string, orgId: string | null) {
    await pool.query(`DELETE FROM boms WHERE id = $1 AND organization_id = $2`, [id, orgId]);
  },
};

