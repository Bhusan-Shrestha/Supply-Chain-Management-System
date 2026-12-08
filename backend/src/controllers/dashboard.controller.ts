// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { pool } from '../db/postgres.js';
import { dashboardModel } from '../models/dashboard.model.js';
import { exportService } from '../services/export.service.js';
import { z } from 'zod';
import { camelizeRows } from '../utils/camel.js';

const crypto = { randomUUID };

export const dashboardController = {
  /** Organization dashboard: aggregated metrics. */
  async getOrganizationDashboard(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    const data = await dashboardModel.getOrganizationDashboard(orgId);
    if (!data) throw Object.assign(new Error('Organization not found'), { statusCode: 404, isOperational: true });
    res.json(data);
  },

  /** Customer dashboard: the customer's own orders. */
  async getCustomerDashboard(req: Request, res: Response) {
    const userId = req.user?.id;
    if (!userId) throw Object.assign(new Error('Authentication required'), { statusCode: 401, isOperational: true });
    const data = await dashboardModel.getCustomerDashboard(userId);
    res.json(data);
  },

  /** Platform dashboard: org-wide metrics (platform admin only). */
  async getPlatformDashboard(_req: Request, res: Response) {
    const data = await dashboardModel.getPlatformDashboard();
    res.json(data);
  },

  /** List dashboard snapshots for org. */
  async listDashboards(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    const dashboards = await dashboardModel.listDashboards(orgId);
    res.json(dashboards);
  },

  /** Create a dashboard snapshot. */
  async createDashboard(req: Request, res: Response) {
    const { period, startDate, endDate, totalOrders, totalRevenue, totalProfit, totalCustomers, totalProducts } = z.object({
      period: z.enum(['daily', 'weekly', 'monthly']), startDate: z.string(), endDate: z.string(),
      totalOrders: z.number().int().min(0), totalRevenue: z.string().regex(/^\d+\.\d{2}$/),
      totalProfit: z.string().regex(/^\d+\.\d{2}$/), totalCustomers: z.number().int().min(0),
      totalProducts: z.number().int().min(0),
    }).parse(req.body);
    const id = crypto.randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const created = await dashboardModel.createDashboard(id, orgId, {
      period, startDate, endDate, totalOrders, totalRevenue, totalProfit, totalCustomers, totalProducts,
    });
    res.status(201).json(created);
  },

  /** List exports for org with cursor pagination. */
  async listExports(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    const limit = Math.min(Number(req.query.limit ?? 50), 100);
    const cursor = req.query.cursor as string | undefined;

    let queryStr = `SELECT * FROM exports WHERE organization_id = $1`;
    const params: unknown[] = [orgId];
    if (cursor) {
      queryStr += ` AND created_at < $${params.length + 1}`;
      params.push(cursor);
    }
    queryStr += ` ORDER BY created_at DESC LIMIT $${params.length + 1}`;
    params.push(limit);

    const result = await pool.query(queryStr, params);
    const hasMore = result.rows.length > limit;
    const rows = hasMore ? result.rows.slice(0, -1) : result.rows;
    const nextCursor = rows.length > 0 ? rows[rows.length - 1].created_at : undefined;

    res.json({
      items: camelizeRows(rows),
      meta: { total: rows.length, hasMore, nextCursor },
    });
  },

  /** Create an export job. */
  async createExport(req: Request, res: Response) {
    const { type, reportType } = z.object({
      type: z.enum(['pdf', 'excel']),
      reportType: z.enum(['orders', 'inventory', 'customers', 'payments']),
    }).parse(req.body);
    const id = crypto.randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const created = await dashboardModel.createExport(id, orgId, { type, reportType });
    res.status(201).json(created);
  },

  /** Get one export job by id. */
  async getExportById(req: Request, res: Response) {
    const exportJob = await dashboardModel.getExportById(req.params.id as string);
    if (!exportJob) throw Object.assign(new Error('Export not found'), { statusCode: 404, isOperational: true });
    res.json(exportJob);
  },

  /** Process an export job: generate PDF/Excel and get download URL. */
  async processExport(req: Request, res: Response) {
    const exportJob = await dashboardModel.getExportById(req.params.id as string);
    if (!exportJob) throw Object.assign(new Error('Export not found'), { statusCode: 404, isOperational: true });
    if (exportJob.status !== 'pending') {
      throw Object.assign(new Error(`Export already ${exportJob.status}`), { statusCode: 400, isOperational: true });
    }

    // Mark as processing
    await dashboardModel.updateExport(req.params.id as string, { status: 'processing' });

    try {
      const result = await exportService.generateExport(
        req.params.id as string,
        exportJob.organizationId,
        exportJob.type,
        exportJob.reportType,
      );

      await dashboardModel.updateExport(req.params.id as string, {
        status: 'completed',
        downloadUrl: result.downloadUrl,
        expiresAt: result.expiresAt,
        rowCount: result.rowCount,
        truncated: result.truncated,
        totalRows: result.totalRows,
      });

      res.json({
        id: req.params.id,
        status: 'completed',
        downloadUrl: result.downloadUrl,
        expiresAt: result.expiresAt,
        rowCount: result.rowCount,
        truncated: result.truncated,
        totalRows: result.totalRows,
      });
    } catch (err) {
      await dashboardModel.updateExport(req.params.id as string, {
        status: 'failed',
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  },

  /** List reviews. */
  async listReviews(_req: Request, res: Response) {
    const reviews = await dashboardModel.listReviews();
    res.json(reviews);
  },

  /** Create a review. */
  async createReview(req: Request, res: Response) {
    const { productId, orderId, rating, comment } = z.object({
      productId: z.string().uuid(), orderId: z.string().uuid().optional(),
      rating: z.number().int().min(1).max(5), comment: z.string().max(1000).optional(),
    }).parse(req.body);
    const id = crypto.randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const user = req.user;
    const created = await dashboardModel.createReview(id, orgId, {
      productId, orderId, rating, comment,
    }, user.id, user.email);
    res.status(201).json(created);
  },

  /** Reply to a review. */
  async replyReview(req: Request, res: Response) {
    const { comment } = z.object({ comment: z.string().min(1).max(1000) }).parse(req.body);
    const id = crypto.randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const user = req.user;
    const created = await dashboardModel.replyReview(id, req.params.id as string, orgId, comment, user.id, user.email);
    res.status(201).json(created);
  },

  /** List users. */
  async listUsers(_req: Request, res: Response) {
    const users = await dashboardModel.listUsers();
    res.json(users);
  },

  /** Create a user. */
  async createUser(req: Request, res: Response) {
    const { name, email, password, kind, organizationId } = z.object({
      name: z.string().min(1).max(120),
      email: z.string().email(),
      password: z.string().min(10).max(128),
      kind: z.enum(['customer', 'org_admin', 'member']),
      organizationId: z.string().uuid().optional(),
    }).parse(req.body);
    const id = crypto.randomUUID();
    const created = await dashboardModel.createUser(id, {
      name, email, password, kind, organizationId,
    }, organizationId ?? null);
    res.status(201).json(created);
  },

  /** List groups. */
  async listGroups(_req: Request, res: Response) {
    const groups = await dashboardModel.listGroups();
    res.json(groups);
  },

  /** Create a group. */
  async createGroup(req: Request, res: Response) {
    const { name, description, permissions } = z.object({
      name: z.string().min(1).max(80),
      description: z.string().optional(),
      permissions: z.array(z.string()).default([]),
    }).parse(req.body);
    const id = crypto.randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const created = await dashboardModel.createGroup(id, orgId, { name, description, permissions });
    res.status(201).json(created);
  },
};


