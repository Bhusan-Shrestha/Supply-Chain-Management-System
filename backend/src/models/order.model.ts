// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { PoolClient } from 'pg';
import { pool } from '../db/postgres.js';
import { getMongo } from '../db/mongo.js';
import { randomUUID } from 'node:crypto';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';
import { logger } from '../utils/logger.js';
import { notifyOrderSeller, notifyOrg, orderStatusNote } from '../services/notify.service.js';
import { RELEASED_TO_SELLER } from '../utils/order-visibility.js';

/** Nepal standard VAT. */
const VAT_RATE_PERCENT = 13;

type PricedOrderLine = {
  productId: string;
  sku: string;
  name: string;
  unit: string;
  quantity: number;
  unitPrice: string;
  lineSubtotal: string;
  vatApplicable: boolean;
  vatAmount: string;
  lineTotal: string;
};

/** Reserve stock for order lines inside an already open transaction.
 * Locks the seller's stock rows so two buyers cannot take the same units.
 * Every line is checked before anything is written, so a failure rolls the
 * whole order back instead of leaving a Pending order without stock. */
async function reserveOrderLines(
  client: PoolClient,
  orderId: string,
  sellerOrgId: string,
  lines: Array<{ productId: string; quantity: number; unitPrice: string }>,
) {
  // Same lock order for every caller, so concurrent orders cannot deadlock.
  const orderedLines = [...lines].sort((a, b) => a.productId.localeCompare(b.productId));

  for (const line of orderedLines) {
    const balance = await client.query<{ available: number }>(
      `SELECT sb.available
       FROM stock_balances sb
       JOIN products p ON p.id = sb.product_id
       WHERE sb.product_id = $1 AND p.organization_id = $2 AND sb.available > 0
       FOR UPDATE OF sb`,
      [line.productId, sellerOrgId],
    );
    const available = balance.rows.reduce(
      (total: number, row: { available: number }) => total + Number(row.available), 0,
    );
    if (available < line.quantity) {
      throw Object.assign(new Error(`Insufficient stock for product ${line.productId}: requested ${line.quantity}, available ${available}`), {
        statusCode: 409, isOperational: true, code: 'insufficient_stock',
      });
    }
    // Since we don't have warehouses, we just create one reservation row
    await client.query(
      `INSERT INTO stock_reservations
         (id, organization_id, product_id, order_id, quantity, unit_price, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'active')`,
      [randomUUID(), sellerOrgId, line.productId, orderId, line.quantity, line.unitPrice],
    );
    await client.query(
      `UPDATE stock_balances
       SET reserved = reserved + $1, available = available - $1, updated_at = NOW()
       WHERE product_id = $2`,
      [line.quantity, line.productId],
    );
  }
}

/** Find the buyer's own copy of a seller's product (same SKU), or create it. */
async function ensureBuyerProduct(client: PoolClient, sellerProductId: string, buyerOrgId: string): Promise<string> {
  const existing = await client.query<{ id: string }>(
    `SELECT b.id FROM products s
     JOIN products b ON b.organization_id = $2 AND b.sku = s.sku
     WHERE s.id = $1`,
    [sellerProductId, buyerOrgId],
  );
  if (existing.rows[0]) return existing.rows[0].id;
  const created = await client.query<{ id: string }>(
    `INSERT INTO products (id, organization_id, category_id, sku, name, description, unit, price,
        vat_applicable, moq, active, item_type, manufacturing_date, expiry_date)
     SELECT $3, $2, NULL, sku, name, description, unit, price,
        vat_applicable, 1, true, item_type, manufacturing_date, expiry_date
     FROM products WHERE id = $1
     RETURNING id`,
    [sellerProductId, buyerOrgId, randomUUID()],
  );
  // The copy keeps the seller's photos. Both rows point at the same stored file.
  await client.query(
    `INSERT INTO product_images (product_id, organization_id, object_name, image_url, alt_text, sort_order, is_primary)
     SELECT $2, $3, object_name, image_url, alt_text, sort_order, is_primary FROM product_images WHERE product_id = $1`,
    [sellerProductId, created.rows[0]!.id, buyerOrgId],
  );
  return created.rows[0]!.id;
}

export const orderModel = {
  /** List orders with optional org scope, status filter, pagination. */
  async listOrders(_userKind: string, orgId: string | null, userId: string, status: string | undefined,
    limit: number, offset: number) {
    const params: unknown[] = [];
    const conditions: string[] = [];
    if (orgId) {
      // A seller sees an order only once the buyer has finished the first payment step.
      conditions.push(`(o.organization_id = $${params.length + 1} OR (o.seller_organization_id = $${params.length + 1} AND o.${RELEASED_TO_SELLER}) OR o.buyer_organization_id = $${params.length + 1} OR o.created_by = $${params.length + 2})`);
      params.push(orgId, userId);
    } else {
      conditions.push(`o.created_by = $${params.length + 1}`);
      params.push(userId);
    }
    if (status) {
      conditions.push(`o.status = $${params.length + 1}`);
      params.push(status);
    }
    const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';

    const countResult = await pool.query<{ total: string }>(`SELECT COUNT(*) AS total FROM orders o${where}`, params);
    const total = Number(countResult.rows[0]?.total ?? '0');

    const queryStr = `
      SELECT o.*,
        seller.name AS seller_organization_name,
        buyer.name AS buyer_organization_name,
        COALESCE((
          SELECT json_agg(json_build_object(
            'id', l.id, 'productId', l.product_id, 'sku', l.sku, 'name', l.name,
            'unit', l.unit, 'quantity', l.quantity, 'unitPrice', l.unit_price,
            'lineSubtotal', l.line_subtotal, 'vatApplicable', l.vat_applicable,
            'vatAmount', l.vat_amount, 'lineTotal', l.line_total,
            'shippedQuantity', l.shipped_quantity, 'receivedQuantity', l.received_quantity,
            'discrepancyQuantity', l.discrepancy_quantity, 'discrepancyReason', l.discrepancy_reason
          ) ORDER BY l.created_at)
          FROM order_lines l WHERE l.order_id = o.id
        ), '[]'::json) AS lines
      FROM orders o
      LEFT JOIN organizations seller ON seller.id = o.seller_organization_id
      LEFT JOIN organizations buyer ON buyer.id = o.buyer_organization_id
      ${where}
      ORDER BY o.created_at DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `;
    params.push(limit, offset);
    const result = await pool.query(queryStr, params);
    return {
      data: camelizeRows(result.rows),
      meta: { total, limit, offset, page: Math.floor(offset / Math.max(limit, 1)) + 1 },
    };
  },

  /** Get a single order by id with all lines. */
  async getOrder(id: string, orgId: string | null, userId: string) {
    const params: unknown[] = [id];
    const conditions: string[] = ['o.id = $1'];
    if (orgId) {
      conditions.push(`(o.organization_id = $2 OR (o.seller_organization_id = $2 AND o.${RELEASED_TO_SELLER}) OR o.buyer_organization_id = $2 OR o.created_by = $3)`);
      params.push(orgId, userId);
    } else {
      conditions.push(`o.created_by = $2`);
      params.push(userId);
    }
    const where = ` WHERE ${conditions.join(' AND ')}`;

    const queryStr = `
      SELECT o.*,
        creator.name AS created_by_name,
        seller.name AS seller_organization_name,
        buyer.name AS buyer_organization_name,
        COALESCE((
          SELECT json_agg(json_build_object(
            'id', l.id, 'productId', l.product_id, 'sku', l.sku, 'name', l.name,
            'unit', l.unit, 'quantity', l.quantity, 'unitPrice', l.unit_price,
            'lineSubtotal', l.line_subtotal, 'vatApplicable', l.vat_applicable,
            'vatAmount', l.vat_amount, 'lineTotal', l.line_total,
            'shippedQuantity', l.shipped_quantity, 'receivedQuantity', l.received_quantity,
            'discrepancyQuantity', l.discrepancy_quantity, 'discrepancyReason', l.discrepancy_reason
          ) ORDER BY l.created_at)
          FROM order_lines l WHERE l.order_id = o.id
        ), '[]'::json) AS lines,
        COALESCE((
          SELECT json_agg(json_build_object(
            'id', h.id, 'fromStatus', h.from_status, 'toStatus', h.to_status, 'actor', h.actor,
            'actorName', h.actor_name, 'reason', h.reason, 'createdAt', h.created_at
          ) ORDER BY h.created_at)
          FROM order_status_history h WHERE h.order_id = o.id
        ), '[]'::json) AS status_history
      FROM orders o
      LEFT JOIN users creator ON creator.id = o.created_by
      LEFT JOIN organizations seller ON seller.id = o.seller_organization_id
      LEFT JOIN organizations buyer ON buyer.id = o.buyer_organization_id
      ${where}
    `;
    const result = await pool.query(queryStr, params);
    return result.rows.length ? camelizeKeys(result.rows[0]) : null;
  },



  /** A copy of where the goods go, taken when the order is placed: the chosen address, or the newest one. */
  async deliveryAddress(orgId: string, addressId: string | undefined) {
    const result = await pool.query<{ name: string; address: Record<string, unknown>; district: string | null }>(
      `SELECT a.name, a.address, d.name AS district
       FROM addresses a LEFT JOIN reference_districts d ON d.id::text = a.address->>'districtId'
       WHERE a.organization_id = $1 AND ($2::uuid IS NULL OR a.id = $2)
       ORDER BY a.created_at DESC LIMIT 1`,
      [orgId, addressId ?? null],
    );
    const row = result.rows[0];
    return row ? { ...row.address, name: row.name, district: row.district } : null;
  },

  /** Create an order, its lines, its stock reservations and its first history
   * row in one transaction. If any step fails (for example not enough stock),
   * nothing is saved, so a failed request never leaves a phantom order. */
  async createOrderWithStock(
    order: {
      id: string; orderNumber: string; orgId: string; createdBy: string;
      sellerOrgId: string; sellerOrgType: string; buyerOrgId: string | null;
      buyerOrgType: string | null; subtotal: string;
      vatAmount: string; total: string; idempotencyKey: string;
      deliveryAddress?: unknown;
      paymentMethod: string; paymentStatus: string;
      /** Days the second half of a credit order may wait; null for any other payment method. */
      creditDueDays: number | null;
    },
    lines: PricedOrderLine[],
    history: { actorId: string; actorName: string },
  ) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      await client.query(
        `INSERT INTO orders (id, order_number, organization_id, seller_organization_id, seller_organization_type,
          buyer_organization_id, buyer_organization_type, created_by, status,
          subtotal, vat_amount, total, idempotency_key, delivery_address,
          payment_method, payment_status, due_date)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Pending', $9, $10, $11, $12, $13,
          $14, $15, CASE WHEN $16::int IS NULL THEN NULL ELSE (now() AT TIME ZONE 'Asia/Kathmandu')::date + $16::int END)`,
        [order.id, order.orderNumber, order.orgId, order.sellerOrgId, order.sellerOrgType,
          order.buyerOrgId, order.buyerOrgType, order.createdBy, order.subtotal,
          order.vatAmount, order.total, order.idempotencyKey,
          order.deliveryAddress ? JSON.stringify(order.deliveryAddress) : null,
          order.paymentMethod, order.paymentStatus,
          order.creditDueDays],
      );

      for (const line of lines) {
        await client.query(
          `INSERT INTO order_lines (id, order_id, product_id, sku, name, unit, quantity, unit_price,
            line_subtotal, vat_applicable, vat_amount, line_total)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
          [randomUUID(), order.id, line.productId, line.sku, line.name, line.unit,
            line.quantity, line.unitPrice, line.lineSubtotal, line.vatApplicable,
            line.vatAmount, line.lineTotal],
        );
      }

      await reserveOrderLines(client, order.id, order.sellerOrgId, lines);

      await client.query(
        `INSERT INTO order_status_history (id, order_id, from_status, to_status, actor, actor_id, actor_name, reason)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [randomUUID(), order.id, null, 'Pending', 'system', history.actorId, history.actorName, 'Order created'],
      );

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  /**
   * Cancel orders whose buyer never finished the first payment (the Khalti link lasts about an hour). This
   * releases the reserved stock and the credit they hold. A payment that still arrives later is refunded
   * by the payment code. Safe to run in several processes: the status change locks the row and re-checks.
   */
  async expireUnpaidOrders(olderThanMinutes = 60): Promise<number> {
    const stale = await pool.query<{ id: string; buyer_organization_id: string | null; created_by: string | null }>(
      `SELECT id, buyer_organization_id, created_by FROM orders
       WHERE status = 'Pending' AND payment_status = 'awaiting' AND created_at < now() - make_interval(mins => $1)
         AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = orders.id AND p.status = 'completed')
       LIMIT 50`, [olderThanMinutes]);
    let cancelled = 0;
    for (const o of stale.rows) {
      try {
        await orderModel.transitionStatus(o.id, 'Cancelled', 'Pending', 'buyer', o.created_by ?? 'system', 'system',
          'Payment was not completed in time', o.buyer_organization_id);
        cancelled += 1;
      } catch (err) {
        // Paid, cancelled or changed by someone else in the meantime: nothing to do.
        if ((err as { statusCode?: number }).statusCode !== 409 && (err as { statusCode?: number }).statusCode !== 404) logger.warn({ event: 'order.expire_failed', orderId: o.id, error: String(err) }, 'Could not expire an unpaid order');
      }
    }
    return cancelled;
  },

  /** Transition order status with history and validation. */
  async transitionStatus(id: string, status: string, fromStatus: string,
    actor: string, actorId: string, actorName: string, reason: string | null, orgId: string | null,
    receivedQuantities?: Array<{ productId: string; quantity: number }>) {
    const client = await pool.connect();
    let currentOrder: { status: string; order_number: string; seller_organization_id: string; buyer_organization_id: string | null; created_by: string | null } | null = null;
    try {
      await client.query('BEGIN');

      const current = await client.query<{
        payment_status: string;
        status: string;
        order_number: string;
        seller_organization_id: string;
        buyer_organization_id: string | null;
        created_by: string | null;
      }>(
        `SELECT status, payment_status, order_number, seller_organization_id, buyer_organization_id, created_by
         FROM orders WHERE id = $1 FOR UPDATE`,
        [id],
      );
      const currentOrderFromQuery = current.rows[0];
      if (!currentOrderFromQuery) throw Object.assign(new Error('Order not found'), { statusCode: 404, isOperational: true });
      currentOrder = currentOrderFromQuery;

      const isOrderParty = actor === 'seller'
        ? orgId !== null && currentOrder.seller_organization_id === orgId
        : actor === 'buyer'
          ? (orgId !== null && currentOrder.buyer_organization_id === orgId) || currentOrder.created_by === actorId
          : (orgId !== null && (
            currentOrder.seller_organization_id === orgId || currentOrder.buyer_organization_id === orgId
          )) || currentOrder.created_by === actorId;
      if (!isOrderParty) throw Object.assign(new Error('Order not found'), { statusCode: 404, isOperational: true });
      // The seller cannot see, so cannot act on, an order still waiting for the buyer's first payment.
      if (actor === 'seller' && current.rows[0]!.payment_status === 'awaiting') {
        throw Object.assign(new Error('Order not found'), { statusCode: 404, isOperational: true });
      }
      if (currentOrder.status !== fromStatus) {
        throw Object.assign(new Error(`Order is in ${currentOrder.status} status, expected ${fromStatus}`), {
          statusCode: 409, isOperational: true, code: 'invalid_transition',
        });
      }

      const allowedTransitions: Record<string, string[]> = {
        Pending: ['Approved', 'Rejected', 'Cancelled'],
        Approved: ['Processing', 'Rejected', 'Cancelled'],
        Processing: ['Shipped', 'Rejected', 'Cancelled'],
        Shipped: ['Received'],
        Received: ['Completed'],
        Cancelled: ['Pending'],
      };
      if (!allowedTransitions[fromStatus]?.includes(status)) {
        throw Object.assign(new Error(`Transition from ${fromStatus} to ${status} is not allowed`), {
          statusCode: 409, isOperational: true, code: 'invalid_transition',
        });
      }

      if (status === 'Received' && receivedQuantities) {
        const lines = await client.query<{ product_id: string; quantity: number; shipped_quantity: number }>(
          `SELECT product_id, quantity, COALESCE(shipped_quantity, 0) as shipped_quantity
           FROM order_lines WHERE order_id = $1`,
          [id],
        );
        if (lines.rows.some((line) => (receivedQuantities.find((rq) => rq.productId === line.product_id)?.quantity ?? 0) > line.shipped_quantity)) {
          throw Object.assign(new Error('Received quantity cannot be more than was shipped'), {
            statusCode: 400, isOperational: true, code: 'over_received',
          });
        }
        let hasDiscrepancy = false;
        for (const line of lines.rows) {
          const received = receivedQuantities.find((rq) => rq.productId === line.product_id)?.quantity ?? 0;
          if (received < line.shipped_quantity) {
            hasDiscrepancy = true;
            break;
          }
        }
        if (hasDiscrepancy) {
          await client.query(
            `UPDATE orders SET discrepancy_reported = true, updated_at = NOW() WHERE id = $1`,
            [id],
          );
          await client.query(
            `INSERT INTO order_status_history (id, order_id, from_status, to_status, actor, actor_id, actor_name, reason)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [randomUUID(), id, fromStatus, 'Shipped', actor, actorId, actorName, 'Partial receipt - discrepancy reported, order remains in Shipped'],
          );
          await client.query('COMMIT');
          await notifyOrg(currentOrder.seller_organization_id, {
            title: `Order ${currentOrder.order_number} received short`,
            message: reason ?? 'The buyer reported missing or damaged goods.',
            link: `/orders/${id}`,
          });
          return { id, status: 'Shipped', discrepancy: true };
        }
      }

      if (status === 'Cancelled' || status === 'Rejected') {
        const moving = await client.query(
          `SELECT 1 FROM shipments WHERE order_id = $1 AND status IN ('dispatched', 'delivered')`, [id],
        );
        if (moving.rows.length) {
          throw Object.assign(new Error('The goods are already on the way, so this order cannot be cancelled'), {
            statusCode: 409, isOperational: true, code: 'goods_in_transit',
          });
        }
      }

      // A cancelled order gave its stock back. Reopening must take it again, or fail if it is gone.
      if (status === 'Pending' && fromStatus === 'Cancelled') {
        const reopenLines = await client.query<{ product_id: string; quantity: number; unit_price: string }>(
          `SELECT product_id, quantity, unit_price FROM order_lines WHERE order_id = $1`,
          [id],
        );
        await reserveOrderLines(client, id, currentOrder.seller_organization_id, reopenLines.rows.map((line) => ({
          productId: line.product_id, quantity: Number(line.quantity), unitPrice: line.unit_price,
        })));
      }

      const updateResult = await client.query(
        `UPDATE orders SET status = $1, updated_at = NOW() WHERE id = $2 AND status = $3`,
        [status, id, fromStatus],
      );
      const updatedRows = updateResult.rowCount ?? 1;
      if (updatedRows === 0) {
        const recheck = await client.query<{ status: string }>(
          `SELECT status FROM orders WHERE id = $1`, [id],
        );
        const currentStatus = recheck.rows[0]?.status;
        if (!currentStatus) throw Object.assign(new Error('Order not found'), { statusCode: 404, isOperational: true });
        throw Object.assign(new Error(`Order is in ${currentStatus} status, expected ${fromStatus}`), {
          statusCode: 409, isOperational: true, code: 'invalid_transition',
        });
      }

      await client.query(
        `INSERT INTO order_status_history (id, order_id, from_status, to_status, actor, actor_id, actor_name, reason)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [randomUUID(), id, fromStatus, status, actor, actorId, actorName, reason],
      );

      if (status === 'Shipped') {
        const lines = await client.query<{ product_id: string; quantity: number }>(
          `SELECT product_id, quantity FROM order_lines WHERE order_id = $1`,
          [id],
        );
        for (const line of lines.rows) {
          await client.query(
            `UPDATE order_lines SET shipped_quantity = $1 WHERE order_id = $2 AND product_id = $3`,
            [line.quantity, id, line.product_id],
          );
        }
      }

      if (status === 'Cancelled' || status === 'Rejected') {
        const reservations = await client.query<{
          id: string; product_id: string; quantity: number;
        }>(
          `SELECT id, product_id, quantity
           FROM stock_reservations
           WHERE order_id = $1 AND status = 'active'
           ORDER BY product_id
           FOR UPDATE`,
          [id],
        );
        for (const reservation of reservations.rows) {
          await client.query(
            `UPDATE stock_reservations SET status = 'released', updated_at = NOW()
             WHERE id = $1 AND status = 'active'`,
            [reservation.id],
          );
          await client.query(
            `UPDATE stock_balances
             SET reserved = reserved - $1, available = available + $1, updated_at = NOW()
             WHERE product_id = $2 AND reserved >= $1
             RETURNING product_id`,
            [reservation.quantity, reservation.product_id],
          );
          const balance = await client.query<{ product_id: string }>(
            `SELECT product_id FROM stock_balances WHERE product_id = $1`,
            [reservation.product_id],
          );
          if (!balance.rows.length) {
            throw Object.assign(new Error('Stock reservation no longer matches its balance'), {
              statusCode: 409, isOperational: true, code: 'reservation_balance_mismatch',
            });
          }
        }
      }

      if (status === 'Received') {
        const buyerOrgId = currentOrder.buyer_organization_id;
        const sellerOrgId = currentOrder.seller_organization_id;

        if (buyerOrgId) {
          let receivedByProduct: Map<string, number>;
          if (receivedQuantities) {
            receivedByProduct = new Map(receivedQuantities.map((rq) => [rq.productId, rq.quantity]));
          } else {
            const reservations = await client.query<{ product_id: string; quantity: number }>(
              `SELECT product_id, SUM(quantity) as quantity
               FROM stock_reservations
               WHERE order_id = $1 AND status = 'active'
               GROUP BY product_id`,
              [id],
            );
            receivedByProduct = new Map(reservations.rows.map((r) => [r.product_id, r.quantity]));
          }

          const lines = await client.query<{ product_id: string; quantity: number; shipped_quantity: number }>(
            `SELECT product_id, quantity, COALESCE(shipped_quantity, 0) as shipped_quantity
             FROM order_lines WHERE order_id = $1`,
            [id],
          );

          const reservations = await client.query<{
            id: string; product_id: string; quantity: number;
          }>(
            `SELECT id, product_id, quantity
             FROM stock_reservations
             WHERE order_id = $1 AND status = 'active'
             ORDER BY product_id
             FOR UPDATE`,
            [id],
          );

          const reservationsByProduct = new Map<string, Array<typeof reservations.rows[0]>>();
          for (const reservation of reservations.rows) {
            const existing = reservationsByProduct.get(reservation.product_id) ?? [];
            existing.push(reservation);
            reservationsByProduct.set(reservation.product_id, existing);
          }

          for (const line of lines.rows) {
            const receivedQty = receivedByProduct.get(line.product_id) ?? 0;
            const shippedQty = line.shipped_quantity;
            const discrepancyQty = Math.max(0, shippedQty - receivedQty);

            const productReservations = reservationsByProduct.get(line.product_id) ?? [];
            let remainingToReceive = receivedQty;

            for (const reservation of productReservations) {
              if (remainingToReceive <= 0) break;
              const receiveFromThis = Math.min(remainingToReceive, reservation.quantity);

              await client.query(
                `UPDATE stock_reservations SET status = 'consumed', updated_at = NOW()
                 WHERE id = $1 AND status = 'active'`,
                [reservation.id],
              );

              // Seller gives the units up: they leave on_hand and the reservation.
              await client.query(
                `UPDATE stock_balances
                 SET reserved = reserved - $1, on_hand = on_hand - $1, updated_at = NOW()
                 WHERE product_id = $2 AND reserved >= $1 AND on_hand >= $1`,
                [receiveFromThis, reservation.product_id],
              );

              await client.query(
                `INSERT INTO stock_movements (id, organization_id, product_id, type, quantity, reference, reason)
                 VALUES ($1, $2, $3, 'OUT', $4, $5, $6)`,
                [randomUUID(), sellerOrgId, reservation.product_id, receiveFromThis, id, 'Order received by buyer - stock consumed from seller'],
              );

              // Buyer receives them on its own copy of the product.
              const buyerProductId = await ensureBuyerProduct(client, reservation.product_id, buyerOrgId);
              await client.query(
                `INSERT INTO stock_movements (id, organization_id, product_id, type, quantity, reference, reason)
                 VALUES ($1, $2, $3, 'IN', $4, $5, $6)`,
                [randomUUID(), buyerOrgId, buyerProductId, receiveFromThis, id, 'Order received by buyer - stock added to buyer inventory'],
              );
              await client.query(
                `INSERT INTO stock_balances (product_id, on_hand, reserved, available, updated_at)
                 VALUES ($1, $2, 0, $2, NOW())
                 ON CONFLICT (product_id)
                 DO UPDATE SET on_hand = stock_balances.on_hand + $2,
                               available = stock_balances.available + $2,
                               updated_at = NOW()`,
                [buyerProductId, receiveFromThis],
              );

              remainingToReceive -= receiveFromThis;
            }

            if (discrepancyQty > 0) {
              await client.query(
                `UPDATE order_lines
                 SET discrepancy_quantity = $1, discrepancy_reason = $2
                 WHERE order_id = $3 AND product_id = $4`,
                [discrepancyQty, reason ?? null, id, line.product_id],
              );

              await client.query(
                `INSERT INTO stock_movements (id, organization_id, product_id, type, quantity, reference, reason)
                 VALUES ($1, $2, $3, 'OUT', $4, $5, $6)`,
                [randomUUID(), sellerOrgId, line.product_id, discrepancyQty, id, `Discrepancy: ${reason ?? 'shortage or damaged goods'}`],
              );

              await client.query(
                `UPDATE orders SET discrepancy_reported = true, discrepancy_note = $1 WHERE id = $2`,
                [reason ?? null, id],
              );
            }

            await client.query(
              `UPDATE order_lines SET received_quantity = received_quantity + $1
               WHERE order_id = $2 AND product_id = $3`,
              [receivedQty, id, line.product_id],
            );
          }
        }
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    try {
      const db = getMongo();
      const orderNumber = currentOrder!.order_number;
      await db.collection('order_events').insertOne({
        orderId: id,
        orderNumber,
        status,
        actor,
        actorId,
        actorName,
        reason,
        receivedQuantities: receivedQuantities ?? null,
        timestamp: new Date(),
      });
    } catch (mongoErr) {
      logger.warn({ err: mongoErr, orderId: id }, 'Failed to write order event to MongoDB');
    }

    // Tell the other side. The acting organization is one party, so the other one is told.
    const note = orderStatusNote(status, currentOrder!.order_number, reason);
    if (note) {
      const other = orgId === currentOrder!.seller_organization_id
        ? currentOrder!.buyer_organization_id
        : currentOrder!.seller_organization_id;
      await notifyOrg(other, { ...note, link: `/orders/${id}` });
    }

    return { id, status };
  },

  /** Get order tracking details. */
  async getTracking(id: string, _userKind: string, orgId: string | null, userId: string) {
    const params: unknown[] = [id];
    const conditions: string[] = ['o.id = $1'];
    if (orgId) {
      conditions.push(`(o.organization_id = $2 OR (o.seller_organization_id = $2 AND o.${RELEASED_TO_SELLER}) OR o.buyer_organization_id = $2 OR o.created_by = $3)`);
      params.push(orgId, userId);
    } else {
      conditions.push(`o.created_by = $2`);
      params.push(userId);
    }
    const where = ` WHERE ${conditions.join(' AND ')}`;

    const queryStr = `
      SELECT o.*,
        seller.name AS seller_organization_name,
        buyer.name AS buyer_organization_name,
        COALESCE((
          SELECT json_agg(json_build_object(
            'id', l.id, 'productId', l.product_id, 'sku', l.sku, 'name', l.name,
            'unit', l.unit, 'quantity', l.quantity, 'unitPrice', l.unit_price,
            'lineSubtotal', l.line_subtotal, 'vatApplicable', l.vat_applicable,
            'vatAmount', l.vat_amount, 'lineTotal', l.line_total,
            'shippedQuantity', l.shipped_quantity, 'receivedQuantity', l.received_quantity,
            'discrepancyQuantity', l.discrepancy_quantity, 'discrepancyReason', l.discrepancy_reason
          ) ORDER BY l.created_at)
          FROM order_lines l WHERE l.order_id = o.id
        ), '[]'::json) AS lines,
        COALESCE((
          SELECT json_agg(json_build_object(
            'id', h.id, 'fromStatus', h.from_status, 'toStatus', h.to_status, 'actor', h.actor,
            'actorName', h.actor_name, 'reason', h.reason, 'createdAt', h.created_at
          ) ORDER BY h.created_at)
          FROM order_status_history h WHERE h.order_id = o.id
        ), '[]'::json) AS status_history,
        COALESCE((
          SELECT json_agg(json_build_object(
            'id', s.id, 'status', s.status, 'trackingNumber', s.tracking_number,
            'carrier', s.carrier, 'assignedAt', s.assigned_at, 'dispatchedAt', s.dispatched_at,
            'deliveredAt', s.delivered_at, 'expectedDate', s.expected_date
          ) ORDER BY s.created_at)
          FROM shipments s WHERE s.order_id = o.id
        ), '[]'::json) AS shipments
      FROM orders o
      LEFT JOIN organizations seller ON seller.id = o.seller_organization_id
      LEFT JOIN organizations buyer ON buyer.id = o.buyer_organization_id
      ${where}
    `;
    const result = await pool.query(queryStr, params);
    return result.rows.length ? camelizeKeys(result.rows[0]) : null;
  },

  /** Next human-readable order number, from a database sequence so it can never collide. */
  async nextOrderNumber() {
    const result = await pool.query<{ n: string }>(`SELECT nextval('order_number_seq') AS n`);
    return `ORD-${result.rows[0]!.n.padStart(6, '0')}`;
  },

  /** Throw 404 unless the user's organization (or the user) is a party to this order. */
  async assertOrderParty(orderId: string, orgId: string | null, userId: string) {
    const result = await pool.query(
      `SELECT 1 FROM orders o
       WHERE o.id = $1 AND (
         ($2::uuid IS NOT NULL AND (o.seller_organization_id = $2 OR o.buyer_organization_id = $2))
         OR o.created_by = $3)`,
      [orderId, orgId, userId],
    );
    if (result.rowCount === 0) throw Object.assign(new Error('Order not found'), { statusCode: 404, isOperational: true });
  },

  /** Claims and returns are the buyer's to open; the seller decides them. */
  async assertOrderBuyer(orderId: string, orgId: string | null) {
    const result = await pool.query<{ status: string }>(`SELECT status FROM orders WHERE id = $1 AND buyer_organization_id = $2`, [orderId, orgId]);
    const order = result.rows[0];
    if (!order) {
      throw Object.assign(new Error('Order not found, or you are not its buyer'), { statusCode: 404, isOperational: true });
    }
    if (!['Shipped', 'Received', 'Completed'].includes(order.status)) {
      throw Object.assign(new Error('You can open a claim or return only after the order has been shipped'), {
        statusCode: 409, isOperational: true, code: 'order_not_shipped',
      });
    }
  },

  /** Find order by idempotency key. */
  async findByIdempotencyKey(key: string, userId: string) {
    const result = await pool.query(
      `SELECT * FROM orders WHERE idempotency_key = $1 AND created_by = $2`,
      [key, userId],
    );
    return result.rows.length ? camelizeKeys(result.rows[0]) : null;
  },

  /** Validate trade between organization types. */
  async validateTrade(sellerType: string, buyerType: string) {
    const result = await pool.query(
      `SELECT allowed FROM trade_rules WHERE seller_organization_type = $1 AND buyer_organization_type = $2`,
      [sellerType, buyerType],
    );
    if (result.rows.length === 0 || !result.rows[0].allowed) {
      throw Object.assign(new Error(`Trade from ${sellerType} to ${buyerType} is not allowed`), {
        statusCode: 403, isOperational: true, code: 'trade_not_allowed',
      });
    }
  },

  /** Price order lines using seller's catalog. Money is added up in integer paisa, never floats. */
  async priceOrderLines(sellerOrgId: string, lines: Array<{ productId: string; quantity: number }>) {
    const productIds = lines.map((l) => l.productId);
    const quantities = lines.map((l) => l.quantity);

    const result = await pool.query(
      `SELECT p.id, p.sku, p.name, p.unit, p.vat_applicable, p.moq,
              COALESCE(
                (SELECT pt.unit_price
                 FROM price_tiers pt
                 WHERE pt.product_id = p.id AND pt.active AND pt.min_quantity <= l.quantity
                 ORDER BY pt.min_quantity DESC
                 LIMIT 1),
                p.price
              ) as unit_price
       FROM products p
       JOIN LATERAL (SELECT quantity FROM unnest($2::uuid[], $3::int[]) WITH ORDINALITY AS t(productId, quantity, ord) WHERE t.productId = p.id LIMIT 1) l ON true
       WHERE p.id = ANY($1) AND p.organization_id = $4 AND p.active AND p.listed`,
      // $1 feeds ANY(), $2/$3 feed unnest(uuid[], int[]), $4 scopes the seller catalog.
      [productIds, productIds, quantities, sellerOrgId],
    );

    // Every requested product must be sold by this seller and be active.
    const found = new Set(result.rows.map((row) => row.id as string));
    const missing = productIds.filter((id) => !found.has(id));
    if (missing.length > 0) {
      throw Object.assign(new Error(`Product not available from this seller: ${missing.join(', ')}`), {
        statusCode: 400, isOperational: true, code: 'invalid_product',
      });
    }

    const small = result.rows.find((row) => (lines.find((l) => l.productId === row.id)?.quantity ?? 0) < Number(row.moq));
    if (small) {
      throw Object.assign(new Error(`The minimum order for ${String(small.name)} is ${String(small.moq)} ${String(small.unit)}`), {
        statusCode: 400, isOperational: true, code: 'below_minimum_quantity',
      });
    }

    const toPaisa = (value: string) => Math.round(Number(value) * 100);
    const fromPaisa = (paisa: number) => (paisa / 100).toFixed(2);

    let subtotalPaisa = 0;
    let vatPaisa = 0;
    const pricedLines = result.rows.map((row) => {
      const quantity = lines.find((l) => l.productId === row.id)?.quantity ?? 0;
      const linePaisa = toPaisa(row.unit_price as string) * quantity;
      const vat = row.vat_applicable ? Math.round((linePaisa * VAT_RATE_PERCENT) / 100) : 0;
      subtotalPaisa += linePaisa;
      vatPaisa += vat;
      return {
        productId: row.id as string,
        sku: row.sku as string,
        name: row.name as string,
        unit: row.unit as string,
        quantity,
        unitPrice: row.unit_price as string,
        lineSubtotal: fromPaisa(linePaisa),
        vatApplicable: row.vat_applicable as boolean,
        vatAmount: fromPaisa(vat),
        lineTotal: fromPaisa(linePaisa + vat),
      };
    });

    return {
      lines: pricedLines,
      subtotal: fromPaisa(subtotalPaisa),
      vatAmount: fromPaisa(vatPaisa),
      total: fromPaisa(subtotalPaisa + vatPaisa),
    };
  },

  /** Reopen a cancelled order. */
  async reopen(id: string, actor: string, actorId: string, actorName: string, reason: string | null, orgId: string | null) {
    return this.transitionStatus(id, 'Pending', 'Cancelled', actor, actorId, actorName, reason ?? 'Buyer request', orgId);
  },

  /** Cart methods. A cart belongs to one organization, and every change is scoped to it. */
  async getCart(orgId: string | null) {
    const result = await pool.query(`SELECT * FROM carts WHERE organization_id IS NOT DISTINCT FROM $1`, [orgId]);
    return result.rows.length ? camelizeKeys(result.rows[0]) : { id: null, lines: [], updatedAt: null };
  },

  async createCart(id: string, orgId: string | null, lines: Array<{ productId: string; quantity: number }>) {
    // An organization has one cart: replacing it keeps the existing cart id, so return that one.
    const result = await pool.query<{ id: string }>(
      `INSERT INTO carts (id, organization_id, lines) VALUES ($1, $2, $3)
       ON CONFLICT (organization_id) DO UPDATE SET lines = EXCLUDED.lines, updated_at = NOW()
       RETURNING id`,
      [id, orgId, JSON.stringify(lines)],
    );
    return { id: result.rows[0]?.id ?? id, organizationId: orgId, lines, updatedAt: new Date() };
  },

  /** Set a line's quantity, or add the line when the product is not in the cart yet. */
  async updateCartLine(orgId: string | null, cartId: string, productId: string, quantity: number) {
    const cart = await this.getCart(orgId);
    if (!cart.id || cart.id !== cartId) {
      throw Object.assign(new Error('Cart not found'), { statusCode: 404, isOperational: true });
    }
    const lines: Array<{ productId: string; quantity: number }> = cart.lines ?? [];
    const updatedLines = lines.some((line) => line.productId === productId)
      ? lines.map((line) => (line.productId === productId ? { ...line, quantity } : line))
      : [...lines, { productId, quantity }];
    await pool.query(`UPDATE carts SET lines = $1, updated_at = NOW() WHERE id = $2 AND organization_id IS NOT DISTINCT FROM $3`, [JSON.stringify(updatedLines), cartId, orgId]);
    return { id: cartId, lines: updatedLines, updatedAt: new Date() };
  },

  async removeCartLine(orgId: string | null, cartId: string, productId: string) {
    const cart = await this.getCart(orgId);
    if (!cart.id || cart.id !== cartId) {
      throw Object.assign(new Error('Cart not found'), { statusCode: 404, isOperational: true });
    }
    const updatedLines = (cart.lines ?? []).filter((line: any) => line.productId !== productId);
    await pool.query(`UPDATE carts SET lines = $1, updated_at = NOW() WHERE id = $2 AND organization_id IS NOT DISTINCT FROM $3`, [JSON.stringify(updatedLines), cartId, orgId]);
    return { id: cartId, lines: updatedLines, updatedAt: new Date() };
  },




  /** Claims methods */
  async listClaimsByOrder(orderId: string) {
    const result = await pool.query(`SELECT * FROM claims WHERE order_id = $1 ORDER BY created_at DESC`, [orderId]);
    return camelizeRows(result.rows);
  },

  /** Returns methods */
  async createReturn(id: string, orderId: string, orgId: string | null, input: Record<string, unknown>) {
    await pool.query(
      `INSERT INTO returns (id, order_id, organization_id, status, reason, pickup_requested, created_at)
       VALUES ($1, $2, $3, 'pending', $4, $5, NOW())`,
      [id, orderId, orgId, input.reason, input.pickupRequested === true],
    );
    await notifyOrderSeller(orderId, {
      title: input.pickupRequested === true ? 'Return requested, with pickup' : 'Return requested',
      message: String(input.reason),
      link: '/returns',
    });
    return { id, orderId, status: 'pending', reason: input.reason, pickupRequested: input.pickupRequested === true, createdAt: new Date() };
  },
};
