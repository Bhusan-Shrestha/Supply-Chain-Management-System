// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';

export const creditNoteModel = {
  /** List credit notes for an order or organization. */
  async list(orderId: string | null, orgId: string | null, userKind: string) {
    let queryStr = `SELECT * FROM credit_notes WHERE 1=1`;
    const params: unknown[] = [];
    if (orderId) {
      queryStr += ` AND order_id = $${params.length + 1}`;
      params.push(orderId);
    }
    if (userKind !== 'platform_admin' && orgId) {
      queryStr += ` AND organization_id = $${params.length + 1}`;
      params.push(orgId);
    }
    queryStr += ` ORDER BY created_at DESC`;
    const result = await pool.query(queryStr, params);
    return camelizeRows(result.rows);
  },

  /** Get one credit note by id. */
  async getById(id: string) {
    const result = await pool.query(`SELECT * FROM credit_notes WHERE id = $1`, [id]);
    return result.rows.length ? camelizeKeys(result.rows[0]) : null;
  },

  /** Create a credit note. */
  async create(id: string, orderId: string, orgId: string | null, amount: string, reason: string) {
    await pool.query(
      `INSERT INTO credit_notes (id, order_id, organization_id, amount, reason, created_at)
       VALUES ($1, $2, $3, $4, $5, NOW())`,
      [id, orderId, orgId, amount, reason],
    );
    return { id, orderId, amount, reason };
  },
};

