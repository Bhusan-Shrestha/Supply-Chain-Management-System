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

    const orderScope = `(o.organization_id = $1 OR o.seller_organization_id = $1 OR o.buyer_organization_id = $1)`;

    const [
      ordersResult,
      stockResult,
      countsResult,
      topProductsResult,
      recentOrdersResult,
      expiringResult,
      monthlyResult,
    ] = await Promise.all([
      pool.query(
        `SELECT o.status, COUNT(*)::int as count,
                COALESCE(SUM(o.total::numeric), 0)::text as total_amount
         FROM orders o WHERE ${orderScope} GROUP BY o.status`,
        [orgId],
      ),
      pool.query(
        `SELECT COALESCE(SUM(sb.on_hand), 0)::int as total_stock,
                COALESCE(SUM(sb.reserved), 0)::int as total_reserved,
                COALESCE(SUM(sb.available), 0)::int as total_available,
                COALESCE(SUM(sb.on_hand * p.price::numeric), 0)::text as stock_value,
                COUNT(*) FILTER (WHERE sb.available = 0)::int as out_of_stock,
                COUNT(*) FILTER (WHERE sb.available > 0 AND sb.available <= 10)::int as low_stock
         FROM stock_balances sb
         JOIN products p ON sb.product_id = p.id
         WHERE p.organization_id = $1 AND p.active = true`,
        [orgId],
      ),
      pool.query(
        `SELECT
           (SELECT COUNT(*)::int FROM products WHERE organization_id = $1 AND active = true) as product_count,
           (SELECT COUNT(*)::int FROM batches b JOIN products p ON p.id = b.product_id
              WHERE p.organization_id = $1 AND b.current_quantity > 0) as batch_count,
           (SELECT COUNT(*)::int FROM orders o WHERE ${orderScope}
              AND o.created_at >= date_trunc('month', NOW())) as orders_this_month,
           (SELECT COUNT(*)::int FROM orders o WHERE ${orderScope}
              AND o.status IN ('Pending', 'Approved', 'Processing')) as active_orders,
           (SELECT COUNT(*)::int FROM orders o WHERE ${orderScope}
              AND o.status IN ('Rejected', 'Cancelled')) as cancelled_orders`,
        [orgId],
      ),
      pool.query(
        `SELECT p.name, p.sku, SUM(ol.quantity)::int as quantity,
                COALESCE(SUM(ol.line_total::numeric), 0)::text as revenue
         FROM order_lines ol
         JOIN orders o ON o.id = ol.order_id
         JOIN products p ON p.id = ol.product_id
         WHERE o.seller_organization_id = $1
           AND o.status NOT IN ('Rejected', 'Cancelled')
           AND o.created_at >= NOW() - interval '90 days'
         GROUP BY p.id, p.name, p.sku
         ORDER BY quantity DESC
         LIMIT 5`,
        [orgId],
      ),
      pool.query(
        `SELECT o.id, o.order_number, o.status, o.total, o.created_at,
                seller.name AS seller_name, buyer.name AS buyer_name
         FROM orders o
         LEFT JOIN organizations seller ON seller.id = o.seller_organization_id
         LEFT JOIN organizations buyer ON buyer.id = o.buyer_organization_id
         WHERE ${orderScope}
         ORDER BY o.created_at DESC
         LIMIT 6`,
        [orgId],
      ),
      pool.query(
        `SELECT b.id, b.batch_number, b.expiry_date, b.current_quantity,
                p.name AS product_name
         FROM batches b
         JOIN products p ON p.id = b.product_id
         WHERE p.organization_id = $1 AND b.current_quantity > 0
           AND b.expiry_date IS NOT NULL
           AND b.expiry_date <= NOW() + interval '90 days'
         ORDER BY b.expiry_date ASC
         LIMIT 5`,
        [orgId],
      ),
      pool.query(
        `SELECT to_char(date_trunc('month', o.created_at), 'Mon') as month,
                date_trunc('month', o.created_at) as month_start,
                COUNT(*)::int as count,
                COALESCE(SUM(o.total::numeric), 0)::text as total
         FROM orders o
         WHERE ${orderScope}
           AND o.created_at >= date_trunc('month', NOW()) - interval '5 months'
         GROUP BY 1, 2
         ORDER BY 2`,
        [orgId],
      ),
    ]);

    const ordersByStatus: Record<string, { count: number; totalAmount: string }> = {};
    let totalOrderValue = 0;
    let activeOrders = 0;
    let completedOrders = 0;
    for (const row of ordersResult.rows as Array<{ status: string; count: number; total_amount: string }>) {
      ordersByStatus[row.status] = {
        count: Number(row.count),
        totalAmount: row.total_amount,
      };
      totalOrderValue += Number(row.total_amount);
      if (['Pending', 'Approved', 'Processing', 'Shipped'].includes(row.status)) {
        activeOrders += Number(row.count);
      }
      if (row.status === 'Completed') completedOrders += Number(row.count);
    }

    const stockRow = (stockResult.rows[0] ?? {}) as Record<string, unknown>;
    const countRow = (countsResult.rows[0] ?? {}) as Record<string, unknown>;
    const revenueRow = await pool.query<{ current_month: string; last_month: string }>(
      `SELECT
         COALESCE(SUM(CASE WHEN o.created_at >= date_trunc('month', NOW()) THEN o.total::numeric END), 0)::text as current_month,
         COALESCE(SUM(CASE WHEN o.created_at >= date_trunc('month', NOW()) - interval '1 month'
                            AND o.created_at < date_trunc('month', NOW()) THEN o.total::numeric END), 0)::text as last_month
        FROM orders o
        WHERE ${orderScope} AND o.status NOT IN ('Rejected', 'Cancelled')`,
      [orgId],
    );
    const currentMonth = Number(revenueRow.rows[0]?.current_month ?? '0');
    const lastMonth = Number(revenueRow.rows[0]?.last_month ?? '0');
    const growthPercent =
      lastMonth > 0 ? Number((((currentMonth - lastMonth) / lastMonth) * 100).toFixed(1)) : null;

    return {
      ordersByStatus,
      stock: {
        totalStock: Number(stockRow.total_stock ?? 0),
        totalReserved: Number(stockRow.total_reserved ?? 0),
        totalAvailable: Number(stockRow.total_available ?? 0),
        stockValue: String(stockRow.stock_value ?? '0.00'),
        lowStock: Number(stockRow.low_stock ?? 0),
        outOfStock: Number(stockRow.out_of_stock ?? 0),
      },
      counts: {
        productCount: Number(countRow.product_count ?? 0),
        batchCount: Number(countRow.batch_count ?? 0),
        ordersThisMonth: Number(countRow.orders_this_month ?? 0),
        activeOrders: Number(countRow.active_orders ?? 0),
        cancelledOrders: Number(countRow.cancelled_orders ?? 0),
        totalOrders: Object.values(ordersByStatus).reduce((sum, s) => sum + s.count, 0),
        completedOrders,
        activeOrderCount: activeOrders,
      },
      revenue: {
        totalOrderValue: totalOrderValue.toFixed(2),
        currentMonth: currentMonth.toFixed(2),
        lastMonth: lastMonth.toFixed(2),
        growthPercent,
      },
      topProducts: camelizeRows(topProductsResult.rows),
      recentOrders: camelizeRows(recentOrdersResult.rows),
      expiringBatches: camelizeRows(expiringResult.rows),
      monthlyOrders: camelizeRows(monthlyResult.rows).map((row) => ({
        month: row.month,
        count: row.count,
        total: row.total,
      })),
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