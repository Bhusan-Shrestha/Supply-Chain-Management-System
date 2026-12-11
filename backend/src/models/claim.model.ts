// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { camelizeRows } from '../utils/camel.js';

export const claimModel = {
  /** List claims for an order or organization. */
  async list(orderId: string | null, orgId: string | null, _userKind: string) {
    let queryStr = `SELECT * FROM claims WHERE 1=1`;
    const params: unknown[] = [];
    if (orderId) {
      queryStr += ` AND order_id = $${params.length + 1}`;
      params.push(orderId);
    }
    if (orgId) {
      queryStr += ` AND organization_id = $${params.length + 1}`;
      params.push(orgId);
    }
    queryStr += ` ORDER BY created_at DESC`;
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
    await pool.query(
      `INSERT INTO claims (id, order_id, organization_id, claimant_id, reason, amount, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'pending', NOW())`,
      [id, orderId, orgId, claimantId, reason, amount],
    );
    return { id, orderId, claimantId, reason, amount, status: 'pending' };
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

