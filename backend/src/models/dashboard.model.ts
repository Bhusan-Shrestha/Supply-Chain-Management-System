// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { notifyOrg } from '../services/notify.service.js';
import { pool } from '../db/postgres.js';
import { camelizeRows } from '../utils/camel.js';
import { RELEASED_TO_SELLER } from '../utils/order-visibility.js';

export const dashboardModel = {
  /** Organization dashboard: aggregated metrics for a single org. */
  async getOrganizationDashboard(orgId: string | null) {
    if (!orgId) return null;

    const orderScope = `(o.organization_id = $1 OR (o.seller_organization_id = $1 AND o.${RELEASED_TO_SELLER}) OR o.buyer_organization_id = $1)`;

    const [
      ordersResult,
      stockResult,
      countsResult,
      topProductsResult,
      recentOrdersResult,
      expiringResult,
      dailyResult,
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
        `SELECT p.id as product_id, p.name, p.sku, SUM(ol.quantity)::int as quantity,
                COALESCE(SUM(ol.line_total::numeric), 0)::text as revenue
         FROM order_lines ol
         JOIN orders o ON o.id = ol.order_id
         JOIN products p ON p.id = ol.product_id
         WHERE o.seller_organization_id = $1 AND o.${RELEASED_TO_SELLER}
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
        `SELECT b.id, b.product_id, b.batch_number, b.expiry_date, b.current_quantity,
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
        `SELECT to_char(d, 'FMDD Mon') as day,
                COUNT(o.id)::int as count,
                COALESCE(SUM(o.total::numeric), 0)::text as total
         FROM generate_series(date_trunc('day', NOW()) - interval '9 days', date_trunc('day', NOW()), interval '1 day') d
         LEFT JOIN orders o ON o.created_at >= d AND o.created_at < d + interval '1 day' AND ${orderScope}
         GROUP BY d
         ORDER BY d`,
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
      dailyOrders: camelizeRows(dailyResult.rows).map((row) => ({
        day: row.day,
        count: row.count,
        total: row.total,
      })),
    };
  },

  /** List reviews. */
  async listReviews(orgId: string | null) {
    // Reviews written by this organization, or about its products.
    const result = await pool.query(
      `SELECT r.*, p.name AS product_name, rr.comment AS reply, p.organization_id = $1 AS own_product
       FROM reviews r JOIN products p ON p.id = r.product_id
       LEFT JOIN LATERAL (
         SELECT comment FROM review_replies WHERE review_id = r.id ORDER BY created_at DESC LIMIT 1
       ) rr ON true
       WHERE r.organization_id IS NOT DISTINCT FROM $1 OR p.organization_id IS NOT DISTINCT FROM $1
       ORDER BY r.created_at DESC`,
      [orgId],
    );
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
    const owner = await pool.query<{ organization_id: string; name: string }>('SELECT organization_id, name FROM products WHERE id = $1', [input.productId]);
    const product = owner.rows[0];
    if (product && product.organization_id !== orgId) {
      await notifyOrg(product.organization_id, { title: 'New review', message: `${product.name} was rated ${String(input.rating)} of 5.`, link: '/reviews' });
    }
    return { id, productId: input.productId, rating: input.rating, comment: input.comment };
  },

  /** Reply to a review. */
  async replyReview(id: string, reviewId: string, orgId: string | null, comment: string, userId: string, userEmail: string) {
    // Only the owner of the reviewed product may reply.
    const result = await pool.query(
      `INSERT INTO review_replies (id, review_id, organization_id, reviewer_id, reviewer_name, comment, created_at)
       SELECT $1, r.id, $3, $4, $5, $6, NOW()
       FROM reviews r JOIN products p ON p.id = r.product_id
       WHERE r.id = $2 AND p.organization_id = $3
       RETURNING (SELECT organization_id FROM reviews WHERE id = $2) AS author_organization_id`,
      [id, reviewId, orgId, userId, userEmail, comment],
    );
    if (result.rowCount === 0) {
      throw Object.assign(new Error('Review not found'), { statusCode: 404, isOperational: true });
    }
    await notifyOrg(result.rows[0]?.author_organization_id ?? null, { title: 'Reply to your review', message: comment, link: '/reviews' });
    return { id, reviewId, comment };
  },
};