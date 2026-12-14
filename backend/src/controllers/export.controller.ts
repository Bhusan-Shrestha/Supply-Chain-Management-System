import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { pool } from '../db/postgres.js';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';
import { getStorage, uploadObject } from '../utils/objectStorage.js';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';
import { parsePagination } from '../utils/pagination.js';
import { buildReport } from '../services/report.service.js';

const PUBLIC_COLUMNS = `id, organization_id, type, report_type, status, file_name, error, created_at`;

function requireOrg(req: Request): string {
  const orgId = req.user?.organizationId;
  if (!orgId) throw Object.assign(new Error('Organization scope is required'), { statusCode: 403, isOperational: true });
  return orgId;
}

export const exportController = {
  async list(req: Request, res: Response) {
    const orgId = requireOrg(req);
    const { limit } = parsePagination(req.query, 50, 100);
    const { search, cursor } = z.object({
      search: z.string().trim().max(60).optional(),
      cursor: z.string().datetime().optional(),
    }).parse(req.query);

    const params: unknown[] = [orgId];
    let where = 'organization_id = $1';
    if (search) { params.push(`%${search}%`); where += ` AND (report_type ILIKE $${params.length} OR status ILIKE $${params.length} OR type ILIKE $${params.length})`; }
    if (cursor) { params.push(cursor); where += ` AND created_at < $${params.length}`; }
    params.push(limit + 1);
    const result = await pool.query(
      `SELECT ${PUBLIC_COLUMNS} FROM exports WHERE ${where} ORDER BY created_at DESC LIMIT $${params.length}`,
      params,
    );
    const hasMore = result.rows.length > limit;
    const rows = camelizeRows(hasMore ? result.rows.slice(0, -1) : result.rows);
    const last = rows[rows.length - 1] as { createdAt?: Date } | undefined;
    res.json({
      items: rows,
      meta: { total: rows.length, hasMore, nextCursor: hasMore && last?.createdAt ? new Date(last.createdAt).toISOString() : null },
    });
  },

  /** Build the file right away (reports are small) and keep it in object storage. */
  async create(req: Request, res: Response) {
    const orgId = requireOrg(req);
    const { type, reportType } = z.object({
      type: z.enum(['pdf', 'excel']),
      reportType: z.enum(['orders', 'inventory']),
    }).parse(req.body);

    const id = randomUUID();
    await pool.query(
      `INSERT INTO exports (id, organization_id, type, report_type, status) VALUES ($1, $2, $3, $4, 'processing')`,
      [id, orgId, type, reportType],
    );
    try {
      const report = await buildReport(reportType, type, orgId);
      const fileName = `${reportType}-report-${new Date().toISOString().slice(0, 10)}.${report.extension}`;
      const objectName = `exports/${orgId}/${id}.${report.extension}`;
      await uploadObject(objectName, report.buffer, report.contentType);
      await pool.query(
        `UPDATE exports SET status = 'completed', file_name = $2, object_name = $3 WHERE id = $1`,
        [id, fileName, objectName],
      );
    } catch (err) {
      logger.error({ event: 'export.failed', exportId: id, error: String(err) }, 'Export generation failed');
      await pool.query(`UPDATE exports SET status = 'failed', error = $2 WHERE id = $1`, [id, 'Report could not be generated']);
    }
    const created = await pool.query(`SELECT ${PUBLIC_COLUMNS} FROM exports WHERE id = $1`, [id]);
    res.status(201).json(camelizeKeys(created.rows[0]));
  },


  async download(req: Request, res: Response) {
    const orgId = requireOrg(req);
    const result = await pool.query<{ object_name: string | null; file_name: string | null; type: string }>(
      `SELECT object_name, file_name, type FROM exports WHERE id = $1 AND organization_id = $2 AND status = 'completed'`,
      [z.string().uuid().parse(req.params.id), orgId],
    );
    const row = result.rows[0];
    if (!row?.object_name) throw Object.assign(new Error('Export file not found'), { statusCode: 404, isOperational: true });
    const stream = await getStorage().getObject(config.OBJECT_STORAGE_BUCKET, row.object_name);
    res.setHeader('Content-Type', row.type === 'excel'
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      : 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${row.file_name ?? 'report'}"`);
    stream.on('error', () => { if (!res.headersSent) res.status(404).end(); else res.destroy(); });
    stream.pipe(res);
  },

  async remove(req: Request, res: Response) {
    const orgId = requireOrg(req);
    const result = await pool.query<{ object_name: string | null }>(
      `DELETE FROM exports WHERE id = $1 AND organization_id = $2 RETURNING object_name`,
      [z.string().uuid().parse(req.params.id), orgId],
    );
    if (!result.rows[0]) throw Object.assign(new Error('Export not found'), { statusCode: 404, isOperational: true });
    if (result.rows[0].object_name) {
      await getStorage().removeObject(config.OBJECT_STORAGE_BUCKET, result.rows[0].object_name).catch(() => undefined);
    }
    res.status(204).end();
  },
};
