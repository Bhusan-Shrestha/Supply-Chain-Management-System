// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';

export const auditModel = {
  /** List audit events with search, filters, and cursor pagination. */
  async list(orgId: string | null, userKind: string, opts: {
    action?: string; resourceType?: string; resourceId?: string;
    actorId?: string; startDate?: string; endDate?: string;
    cursor?: string; limit?: number;
  }) {
    let queryStr = `SELECT * FROM audit_events WHERE 1=1`;
    const params: unknown[] = [];

    if (userKind !== 'platform_admin' && orgId) {
      queryStr += ` AND organization_id = $${params.length + 1}`;
      params.push(orgId);
    }
    if (opts.action) {
      queryStr += ` AND action ILIKE $${params.length + 1}`;
      params.push(`%${opts.action}%`);
    }
    if (opts.resourceType) {
      queryStr += ` AND resource_type ILIKE $${params.length + 1}`;
      params.push(`%${opts.resourceType}%`);
    }
    if (opts.resourceId) {
      queryStr += ` AND resource_id = $${params.length + 1}`;
      params.push(opts.resourceId);
    }
    if (opts.actorId) {
      queryStr += ` AND actor_id = $${params.length + 1}`;
      params.push(opts.actorId);
    }
    if (opts.startDate) {
      queryStr += ` AND created_at >= $${params.length + 1}`;
      params.push(opts.startDate);
    }
    if (opts.endDate) {
      queryStr += ` AND created_at <= $${params.length + 1}`;
      params.push(opts.endDate);
    }
    if (opts.cursor) {
      queryStr += ` AND created_at < $${params.length + 1}`;
      params.push(opts.cursor);
    }

    queryStr += ` ORDER BY created_at DESC LIMIT $${params.length + 1}`;
    params.push(opts.limit ?? 100);

    const result = await pool.query(queryStr, params);
    const hasMore = result.rows.length > (opts.limit ?? 100);
    const rows = hasMore ? result.rows.slice(0, -1) : result.rows;
    const nextCursor = rows.length > 0 ? rows[rows.length - 1].created_at : undefined;

    return { data: camelizeRows(rows), items: camelizeRows(rows), meta: { total: rows.length, hasMore, nextCursor } };
  },

  /** Get one audit event by id. */
  async getById(id: string) {
    const result = await pool.query(`SELECT * FROM audit_events WHERE id = $1`, [id]);
    return result.rows.length ? camelizeKeys(result.rows[0]) : null;
  },

  /** Create an audit event. */
  async create(id: string, input: {
    organizationId: string | null; actorId: string | null; actorName: string;
    action: string; resourceType: string; resourceId: string | null;
    oldValue: string | null; newValue: string | null; ipAddress: string | null;
  }) {
    await pool.query(
      `INSERT INTO audit_events (id, organization_id, actor_id, actor_name, action,
        resource_type, resource_id, old_value, new_value, ip_address, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())`,
      [id, input.organizationId, input.actorId, input.actorName, input.action,
        input.resourceType, input.resourceId, input.oldValue, input.newValue, input.ipAddress],
    );
    return { id, action: input.action, resourceType: input.resourceType, createdAt: new Date() };
  },

  /** Get audit summary statistics. */
  async getStats(orgId: string | null, userKind: string) {
    let where = 'WHERE 1=1';
    const params: unknown[] = [];
    if (userKind !== 'platform_admin' && orgId) {
      where += ` AND organization_id = $${params.length + 1}`;
      params.push(orgId);
    }

    const [byAction, byResourceType, byDate] = await Promise.all([
      pool.query(
        `SELECT action, COUNT(*) as count FROM audit_events ${where} GROUP BY action ORDER BY count DESC LIMIT 20`,
        params,
      ),
      pool.query(
        `SELECT resource_type, COUNT(*) as count FROM audit_events ${where} GROUP BY resource_type ORDER BY count DESC LIMIT 20`,
        params,
      ),
      pool.query(
        `SELECT DATE(created_at) as date, COUNT(*) as count FROM audit_events ${where}
         AND created_at >= NOW() - interval '30 days'
         GROUP BY DATE(created_at) ORDER BY date ASC`,
        params,
      ),
    ]);

    return {
      byAction: camelizeRows(byAction.rows),
      byResourceType: camelizeRows(byResourceType.rows),
      byDate: camelizeRows(byDate.rows),
    };
  },
};

