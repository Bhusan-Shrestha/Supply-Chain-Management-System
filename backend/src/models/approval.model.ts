// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';

export const approvalModel = {
  /** List approval rules. */
  async listRules() {
    const result = await pool.query(`SELECT * FROM approval_rules ORDER BY created_at DESC`);
    return camelizeRows(result.rows);
  },

  /** Create an approval rule. */
  async createRule(id: string, input: Record<string, unknown>) {
    await pool.query(
      `INSERT INTO approval_rules (id, organization_id, rule_name, rule_type, conditions, actions, active, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, true, NOW())`,
      [id, input.organizationId, input.ruleName, input.ruleType, JSON.stringify(input.conditions ?? {}), JSON.stringify(input.actions ?? [])],
    );
    return { id, ...input };
  },

  /** List approval requests. */
  async listRequests(orgId: string | null, userKind: string) {
    let queryStr = `SELECT * FROM approval_requests WHERE 1=1`;
    const params: unknown[] = [];
    if (userKind !== 'platform_admin' && orgId) {
      queryStr += ` AND organization_id = $${params.length + 1}`;
      params.push(orgId);
    }
    queryStr += ` ORDER BY created_at DESC`;
    const result = await pool.query(queryStr, params);
    return camelizeRows(result.rows);
  },

  /** Get one approval request by id. */
  async getById(id: string) {
    const result = await pool.query(`SELECT * FROM approval_requests WHERE id = $1`, [id]);
    return result.rows.length ? camelizeKeys(result.rows[0]) : null;
  },

  /** Create an approval request. */
  async createRequest(id: string, orgId: string | null, input: Record<string, unknown>, requesterId: string, requesterName: string) {
    await pool.query(
      `INSERT INTO approval_requests (id, organization_id, request_type, requester_id, requester_name, reason, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'pending', NOW())`,
      [id, orgId, input.requestType, requesterId, requesterName, input.reason ?? null],
    );
    return { id, ...input };
  },

  /** Decide on an approval request. */
  async decide(id: string, decision: 'approve' | 'reject', decidedBy: string, reason: string | null) {
    const status = decision === 'approve' ? 'approved' : 'rejected';
    await pool.query(
      `UPDATE approval_requests SET status = $1, decided_at = NOW(), decided_by = $2 WHERE id = $3`,
      [status, decidedBy, id],
    );
    return { id, status, reason };
  },
};

