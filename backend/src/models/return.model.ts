// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { randomUUID } from 'node:crypto';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';
import { creditNoteModel } from './creditNote.model.js';

export const returnModel = {
  /** List returns for an organization. */
  async list(orgId: string | null, userKind: string) {
    let queryStr = `SELECT * FROM returns WHERE 1=1`;
    const params: unknown[] = [];
    if (userKind !== 'platform_admin' && orgId) {
      queryStr += ` AND organization_id = $${params.length + 1}`;
      params.push(orgId);
    }
    queryStr += ` ORDER BY created_at DESC`;
    const result = await pool.query(queryStr, params);
    return camelizeRows(result.rows);
  },

  /** Get one return by id. */
  async getById(id: string) {
    const result = await pool.query(`SELECT * FROM returns WHERE id = $1`, [id]);
    return result.rows.length ? camelizeKeys(result.rows[0]) : null;
  },

  /** Create a return request. */
  async create(id: string, orderId: string, orgId: string | null, reason: string) {
    await pool.query(
      `INSERT INTO returns (id, order_id, organization_id, reason, status, created_at)
       VALUES ($1, $2, $3, $4, 'pending', NOW())`,
      [id, orderId, orgId, reason],
    );
    return { id, orderId, reason, status: 'pending' };
  },

  /** Request pickup for an approved return. */
  async requestPickup(id: string, orgId: string | null) {
    await pool.query(
      `UPDATE returns SET pickup_requested = true WHERE id = $1 AND organization_id = $2 AND status = 'approved'`,
      [id, orgId],
    );
    return { id, pickupRequested: true };
  },

  /** Complete pickup for a return. */
  async completePickup(id: string, orgId: string | null) {
    await pool.query(
      `UPDATE returns SET pickup_completed = true WHERE id = $1 AND organization_id = $2 AND pickup_requested = true`,
      [id, orgId],
    );
    return { id, pickupCompleted: true };
  },

  /** Mark stock as returned for an approved return. */
  async returnStock(id: string, orgId: string | null) {
    await pool.query(
      `UPDATE returns SET stock_returned = true WHERE id = $1 AND organization_id = $2 AND status = 'approved'`,
      [id, orgId],
    );
    return { id, stockReturned: true };
  },

  /** Issue a credit note for an approved return. */
  async issueCreditNote(id: string, orgId: string | null, amount: string, reason: string) {
    const ret = await this.getById(id);
    if (!ret) throw Object.assign(new Error('Return not found'), { statusCode: 404, isOperational: true });
    if (ret.status !== 'approved') {
      throw Object.assign(new Error('Return must be approved before issuing credit note'), { statusCode: 400, isOperational: true });
    }
    const creditNoteId = randomUUID();
    await creditNoteModel.create(creditNoteId, ret.orderId, orgId, amount, reason);
    await pool.query(
      `UPDATE returns SET credit_note_issued = true WHERE id = $1`,
      [id],
    );
    return { id: creditNoteId, orderId: ret.orderId, amount, reason };
  },

  /** Decide on a return (approve/reject). */
  async decide(id: string, decision: 'approve' | 'reject', decidedBy: string, reason: string | null) {
    const status = decision === 'approve' ? 'approved' : 'rejected';
    await pool.query(
      `UPDATE returns SET status = $1, decided_at = NOW(), decided_by = $2 WHERE id = $3`,
      [status, decidedBy, id],
    );
    return { id, status, reason };
  },
};

