// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';
import { hashPassword } from '../utils/crypto.js';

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

    const [ordersResult, stockResult, customersResult] = await Promise.all([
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
      pool.query(
        `SELECT COUNT(*) as customer_count FROM users WHERE organization_id = $1 AND kind = 'customer'`,
        [orgId],
      ),
    ]);

    const ordersByStatus: Record<string, { count: number; total_amount: string }> = {};
    for (const row of ordersResult.rows) {
      ordersByStatus[row.status] = { count: Number(row.count), total_amount: row.total_amount };
    }

    return {
      ordersByStatus,
      stock: stockResult.rows[0] ?? { total_stock: 0, total_reserved: 0, total_available: 0 },
      customers: customersResult.rows[0] ?? { customer_count: 0 },
    };
  },

  /** Customer dashboard: the customer's own orders. */
  async getCustomerDashboard(userId: string) {
    const [ordersResult, receivedResult, returnedResult] = await Promise.all([
      pool.query(
        `SELECT o.*,
          COALESCE((
            SELECT json_agg(json_build_object(
              'id', l.id, 'productId', l.product_id, 'sku', l.sku, 'name', l.name,
              'unit', l.unit, 'quantity', l.quantity, 'unitPrice', l.unit_price,
              'lineSubtotal', l.line_subtotal, 'vatApplicable', l.vat_applicable,
              'vatAmount', l.vat_amount, 'lineTotal', l.line_total
            ) ORDER BY l.created_at)
            FROM order_lines l WHERE l.order_id = o.id
          ), '[]'::json) AS lines
         FROM orders o
         WHERE o.created_by = $1
         ORDER BY o.created_at DESC
         LIMIT 50`,
        [userId],
      ),
      pool.query(
        `SELECT COALESCE(SUM(l.quantity), 0) as total_received
         FROM orders o
         JOIN order_lines l ON l.order_id = o.id
         WHERE o.created_by = $1 AND o.status IN ('Received', 'Completed', 'Delivered')`,
        [userId],
      ),
      pool.query(
        `SELECT COUNT(*) as total_returned
         FROM returns r
         JOIN orders o ON o.id = r.order_id
         WHERE o.created_by = $1`,
        [userId],
      ),
    ]);

    const ordersByStatus: Record<string, { count: number; total_amount: string }> = {};
    let totalSpent = 0;
    for (const row of ordersResult.rows) {
      const status = String(row.status ?? '');
      const existing = ordersByStatus[status] ?? { count: 0, total_amount: '0.00' };
      existing.count += 1;
      existing.total_amount = (Number(existing.total_amount) + Number(row.total ?? 0)).toFixed(2);
      ordersByStatus[status] = existing;
      totalSpent += Number(row.total ?? 0);
    }

    return {
      ordersByStatus,
      orders: camelizeRows(ordersResult.rows),
      totalSpent: totalSpent.toFixed(2),
      totalOrders: ordersResult.rows.length,
      totalReceived: Number(receivedResult.rows[0]?.total_received ?? 0),
      totalReturned: Number(returnedResult.rows[0]?.total_returned ?? 0),
    };
  },

  /** Platform dashboard: org-wide metrics for platform admin. */
  async getPlatformDashboard() {
    const [orgsResult, ordersResult, usersResult, productsResult] = await Promise.all([
      pool.query(
        `SELECT type, status, COUNT(*) as count FROM organizations GROUP BY type, status`,
      ),
      pool.query(
        `SELECT status, COUNT(*) as count, COALESCE(SUM(total::numeric), 0) as total_amount
         FROM orders GROUP BY status`,
      ),
      pool.query(
        `SELECT kind, COUNT(*) as count FROM users GROUP BY kind`,
      ),
      pool.query(
        `SELECT COUNT(*) as product_count FROM products WHERE active = true`,
      ),
    ]);

    return {
      organizations: orgsResult.rows,
      ordersByStatus: ordersResult.rows,
      usersByKind: usersResult.rows,
      products: productsResult.rows[0] ?? { product_count: 0 },
    };
  },

  /** List exports for org. */
  async listExports(orgId: string | null) {
    const result = await pool.query(
      `SELECT * FROM exports WHERE organization_id = $1 ORDER BY created_at DESC`,
      [orgId],
    );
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

  /** List users. */
  async listUsers() {
    const result = await pool.query(
      `SELECT id, name, email, kind, organization_id, approved, verified, active, created_at FROM users ORDER BY created_at DESC`,
    );
    return camelizeRows(result.rows);
  },

  /** Create a user. */
  async createUser(id: string, input: { name: string; email: string; password: string; kind: string; organizationId?: string }, orgId: string | null) {
    const passwordHash = await hashPassword(input.password);
    await pool.query(
      `INSERT INTO users (id, name, email, password_hash, kind, organization_id, approved, verified, active, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, true, true, true, NOW())`,
      [id, input.name, input.email.toLowerCase(), passwordHash, input.kind, orgId],
    );
    return { id, name: input.name, email: input.email, kind: input.kind };
  },

  /** List groups. */
  async listGroups() {
    const result = await pool.query(`SELECT * FROM groups ORDER BY name`);
    return camelizeRows(result.rows);
  },

  /** Create a group. */
  async createGroup(id: string, orgId: string | null, input: Record<string, unknown>) {
    await pool.query(
      `INSERT INTO groups (id, organization_id, name, description, permissions, created_at)
       VALUES ($1, $2, $3, $4, $5, NOW())`,
      [id, orgId, input.name, input.description ?? null, JSON.stringify(input.permissions ?? [])],
    );
    return { id, name: input.name, description: input.description, permissions: input.permissions ?? [] };
  },
};

