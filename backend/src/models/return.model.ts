// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { camelizeRows } from '../utils/camel.js';
import { notifyOrg } from '../services/notify.service.js';

export const returnModel = {
  /** List returns for an organization. */
  async list(orgId: string | null, _userKind: string) {
    const params: unknown[] = [orgId];
    const queryStr = `SELECT r.* FROM returns r JOIN orders o ON o.id = r.order_id
      WHERE (r.organization_id = $1 OR o.seller_organization_id = $1)
      ORDER BY r.created_at DESC`;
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
       RETURNING r.organization_id, o.order_number`,
      [status, decidedBy, id, orgId],
    );
    if (result.rowCount === 0) {
      throw Object.assign(new Error('Return not found or already decided'), { statusCode: 404, isOperational: true });
    }
    const { organization_id, order_number } = result.rows[0] as { organization_id: string; order_number: string };
    await notifyOrg(organization_id, { title: `Your return request was ${status}`, message: `Order ${order_number}${reason ? `: ${reason}` : ''}`, link: '/returns' });
    return { id, status, reason };
  },
};

