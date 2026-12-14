// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';

export const claimModel = {
  /** List claims for an order or organization. */
  async list(orderId: string | null, orgId: string | null, _userKind: string) {
    const params: unknown[] = [orgId];
    let queryStr = `SELECT c.* FROM claims c JOIN orders o ON o.id = c.order_id
      WHERE (c.organization_id = $1 OR o.seller_organization_id = $1)`;
    if (orderId) {
      queryStr += ` AND c.order_id = $2`;
      params.push(orderId);
    }
    queryStr += ` ORDER BY c.created_at DESC`;
    const result = await pool.query(queryStr, params);
    return camelizeRows(result.rows);
  },


  /** Create a claim. */
  async create(
    id: string,
    orderId: string,
    orgId: string | null,
    reason: string,
    claimantId: string | null = null,
    amount: string | null = null,
  ) {
    const result = await pool.query(
      `INSERT INTO claims (id, order_id, organization_id, claimant_id, reason, amount, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'pending', NOW())
       RETURNING *`,
      [id, orderId, orgId, claimantId, reason, amount],
    );
    return camelizeKeys(result.rows[0]);
  },

  /** Decide on a claim (approve/reject). */
  async decide(id: string, decision: 'approve' | 'reject', decidedBy: string, reason: string | null, orgId: string | null) {
    const status = decision === 'approve' ? 'approved' : 'rejected';
    // Only the seller of the order decides, and only while the claim is pending.
    const result = await pool.query(
      `UPDATE claims c SET status = $1, decided_at = NOW(), decided_by = $2
       FROM orders o
       WHERE c.id = $3 AND o.id = c.order_id AND o.seller_organization_id = $4 AND c.status = 'pending'
       RETURNING c.id`,
      [status, decidedBy, id, orgId],
    );
    if (result.rowCount === 0) {
      throw Object.assign(new Error('Claim not found or already decided'), { statusCode: 404, isOperational: true });
    }
    return { id, status, reason };
  },
};

