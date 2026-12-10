// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';

export const dashboardModel = {
  /** List dashboards for org. */
  async listDashboards(orgId: string | null) {
    const result = await pool.query(
      `SELECT * FROM dashboards WHERE organization_id = $1 ORDER BY created_at DESC`,
      [orgId],
    );
    return camelizeRows(result.rows);
  },

  /** Create a dashboard snapshot. */
  async createDashboard(id: string, orgId: string | null, input: Record<string, unknown>) {
    await pool.query(
      `INSERT INTO dashboards (id, organization_id, period, start_date, end_date, total_orders,
        total_revenue, total_profit, total_customers, total_products, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())`,
      [id, orgId, input.period, input.startDate, input.endDate, input.totalOrders,
        input.totalRevenue, input.totalProfit, input.totalCustomers, input.totalProducts],
    );
    return { id, period: input.period, startDate: input.startDate, endDate: input.endDate };
  },

  /** Organization dashboard: aggregated metrics for a single org. */
  async getOrganizationDashboard(orgId: string | null) {
    if (!orgId) return null;

    const [ordersResult, stockResult] = await Promise.all([
      pool.query(
        `SELECT status, COUNT(*) as count, COALESCE(SUM(total::numeric), 0) as total_amount
         FROM orders WHERE organization_id = $1 GROUP BY status`,
        [orgId],
      ),
      pool.query(
        `SELECT SUM(on_hand) as total_stock, SUM(reserved) as total_reserved, SUM(available) as total_available
         FROM stock_balances sb
         JOIN products p ON sb.product_id = p.id
         WHERE p.organization_id = $1`,
        [orgId],
      ),
    ]);

    const ordersByStatus: Record<string, { count: number; total_amount: string }> = {};
    for (const row of ordersResult.rows) {
      ordersByStatus[row.status] = { count: Number(row.count), total_amount: row.total_amount };
    }

    const stockRow = stockResult.rows[0];
    return {
      ordersByStatus,
      stock: {
        total_stock: Number(stockRow?.total_stock ?? 0),
        total_reserved: Number(stockRow?.total_reserved ?? 0),
        total_available: Number(stockRow?.total_available ?? 0),
      },
    };
  },

  /** List exports for org. */
  async listExports(orgId: string | null) {
    const result = await pool.query(`SELECT * FROM exports WHERE organization_id = $1 ORDER BY created_at DESC`, [orgId]);
    return camelizeRows(result.rows);
  },

  /** Create an export job. */
  async createExport(id: string, orgId: string | null, input: Record<string, unknown>) {
    await pool.query(
      `INSERT INTO exports (id, organization_id, type, report_type, status, created_at)
       VALUES ($1, $2, $3, $4, 'pending', NOW())`,
      [id, orgId, input.type, input.reportType],
    );
    return { id, type: input.type, reportType: input.reportType, status: 'pending' };
  },

  /** Get one export job by id. */
  async getExportById(id: string) {
    const result = await pool.query(`SELECT * FROM exports WHERE id = $1`, [id]);
    return result.rows.length ? camelizeKeys(result.rows[0]) : null;
  },

  /** Update export job status and result. */
  async updateExport(id: string, updates: Record<string, unknown>) {
    const fields: string[] = [];
    const params: unknown[] = [];
    let i = 2;
    for (const [key, value] of Object.entries(updates)) {
      fields.push(`${key} = $${i++}`);
      params.push(value);
    }
    params.push(id);
    await pool.query(`UPDATE exports SET ${fields.join(', ')} WHERE id = $${i}`, params);
  },

  /** List reviews. */
  async listReviews() {
    const result = await pool.query(`SELECT * FROM reviews ORDER BY created_at DESC`);
    const rows = camelizeRows(result.rows);
    return { data: rows, items: rows, meta: { total: rows.length, page: 1, limit: rows.length } };
  },

  /** Create a review. */
  async createReview(id: string, orgId: string | null, input: Record<string, unknown>, userId: string, userEmail: string) {
    await pool.query(
      `INSERT INTO reviews (id, organization_id, product_id, order_id, reviewer_id, reviewer_name, rating, comment, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())`,
      [id, orgId, input.productId, input.orderId ?? null, userId, userEmail, input.rating, input.comment ?? null],
    );
    return { id, productId: input.productId, rating: input.rating, comment: input.comment };
  },

  /** Reply to a review. */
  async replyReview(id: string, reviewId: string, orgId: string | null, comment: string, userId: string, userEmail: string) {
    await pool.query(
      `INSERT INTO review_replies (id, review_id, organization_id, reviewer_id, reviewer_name, comment, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
      [id, reviewId, orgId, userId, userEmail, comment],
    );
    return { id, reviewId, comment };
  },
};
