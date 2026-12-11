// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { camelizeRows } from '../utils/camel.js';

export const returnModel = {
  /** List returns for an organization. */
  async list(orgId: string | null, _userKind: string) {
    let queryStr = `SELECT r.* FROM returns r JOIN orders o ON o.id = r.order_id WHERE 1=1`;
    const params: unknown[] = [];
    if (orgId) {
      queryStr += ` AND (r.organization_id = $${params.length + 1} OR o.seller_organization_id = $${params.length + 1})`;
      params.push(orgId);
    }
    queryStr += ` ORDER BY r.created_at DESC`;
    const result = await pool.query(queryStr, params);
    return camelizeRows(result.rows);
  },






  /** Decide on a return (approve/reject). */
  async decide(id: string, decision: 'approve' | 'reject', decidedBy: string, reason: string | null, orgId: string | null) {
    const status = decision === 'approve' ? 'approved' : 'rejected';
    // Only the seller of the order decides, and only while the return is pending.
    const result = await pool.query(
      `UPDATE returns r SET status = $1, decided_at = NOW(), decided_by = $2
       FROM orders o
       WHERE r.id = $3 AND o.id = r.order_id AND o.seller_organization_id = $4 AND r.status = 'pending'
       RETURNING r.id`,
      [status, decidedBy, id, orgId],
    );
    if (result.rowCount === 0) {
      throw Object.assign(new Error('Return not found or already decided'), { statusCode: 404, isOperational: true });
    }
    return { id, status, reason };
  },
};

