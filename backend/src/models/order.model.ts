// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { PoolClient } from 'pg';
import { pool } from '../db/postgres.js';
import { getMongo } from '../db/mongo.js';
import { randomUUID } from 'node:crypto';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';
import { logger } from '../utils/logger.js';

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

export const orderModel = {
  /** List orders with optional org scope, status filter, pagination. */
  async listOrders(_userKind: string, orgId: string | null, userId: string, status: string | undefined,
    limit: number, offset: number) {
    const params: unknown[] = [];
    const conditions: string[] = [];
    if (orgId) {
      conditions.push(`(o.organization_id = $${params.length + 1} OR o.seller_organization_id = $${params.length + 1} OR o.buyer_organization_id = $${params.length + 1} OR o.created_by = $${params.length + 2})`);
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
      conditions.push(`(o.organization_id = $2 OR o.seller_organization_id = $2 OR o.buyer_organization_id = $2 OR o.created_by = $2)`);
      params.push(orgId);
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
        ), '[]'::json) AS lines
      FROM orders o
      LEFT JOIN organizations seller ON seller.id = o.seller_organization_id
      LEFT JOIN organizations buyer ON buyer.id = o.buyer_organization_id
      ${where}
    `;
    const result = await pool.query(queryStr, params);
    return result.rows.length ? camelizeKeys(result.rows[0]) : null;
  },

  /** Create order lines. */
  async createOrderLines(orderId: string, lines: Array<Record<string, unknown>>) {
    for (const line of lines) {
      await pool.query(
        `INSERT INTO order_lines (id, order_id, product_id, sku, name, unit, quantity, unit_price,
          line_subtotal, vat_applicable, vat_amount, line_total)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [randomUUID(), orderId, line.productId, line.sku, line.name, line.unit,
          line.quantity, line.unitPrice, line.lineSubtotal, line.vatApplicable,
          line.vatAmount, line.lineTotal],
      );
    }
  },

  /** Reserve stock for a newly created Pending order.
   * Locks stock at the seller's organization so two buyers cannot take the same units. */
  async reserveOrderStock(orderId: string, sellerOrgId: string) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const lines = await client.query<{ product_id: string; quantity: number; unit_price: string }>(
        `SELECT product_id, quantity, unit_price FROM order_lines WHERE order_id = $1 ORDER BY product_id`,
        [orderId],
      );

      await reserveOrderLines(
        client,
        orderId,
        sellerOrgId,
        lines.rows.map((line) => ({
          productId: line.product_id,
          quantity: Number(line.quantity),
          unitPrice: line.unit_price,
        })),
      );

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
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
          subtotal, vat_amount, total, idempotency_key)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Pending', $9, $10, $11, $12)`,
        [order.id, order.orderNumber, order.orgId, order.sellerOrgId, order.sellerOrgType,
          order.buyerOrgId, order.buyerOrgType, order.createdBy, order.subtotal,
          order.vatAmount, order.total, order.idempotencyKey],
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

  /** Transition order status with history and validation. */
  async transitionStatus(id: string, status: string, fromStatus: string,
    actor: string, actorId: string, actorName: string, reason: string | null, orgId: string | null,
    receivedQuantities?: Array<{ productId: string; quantity: number }>) {
    const client = await pool.connect();
    let currentOrder: { status: string; order_number: string; seller_organization_id: string; buyer_organization_id: string | null; created_by: string | null } | null = null;
    try {
      await client.query('BEGIN');

      const current = await client.query<{
        status: string;
        order_number: string;
        seller_organization_id: string;
        buyer_organization_id: string | null;
        created_by: string | null;
      }>(
        `SELECT status, order_number, seller_organization_id, buyer_organization_id, created_by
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
          return { id, status: 'Shipped', discrepancy: true };
        }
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

              await client.query(
                `UPDATE stock_balances
                 SET reserved = reserved - $1, updated_at = NOW()
                 WHERE product_id = $2 AND reserved >= $1`,
                [receiveFromThis, reservation.product_id],
              );

              await client.query(
                `INSERT INTO stock_movements (id, organization_id, product_id, type, quantity, reference, reason)
                 VALUES ($1, $2, $3, 'OUT', $4, $5, $6)`,
                [randomUUID(), sellerOrgId, reservation.product_id, receiveFromThis, id, 'Order received by buyer - stock consumed from seller'],
              );

              await client.query(
                `INSERT INTO stock_movements (id, organization_id, product_id, type, quantity, reference, reason)
                 VALUES ($1, $2, $3, 'IN', $4, $5, $6)`,
                [randomUUID(), buyerOrgId, reservation.product_id, receiveFromThis, id, 'Order received by buyer - stock added to buyer inventory'],
              );

              await client.query(`
                INSERT INTO stock_balances (product_id, on_hand, reserved, available, updated_at)
                VALUES ($1, $2, 0, $2, NOW())
                ON CONFLICT (product_id)
                DO UPDATE SET on_hand = stock_balances.on_hand + $2,
                                available = stock_balances.on_hand + $2 - stock_balances.reserved,
                                updated_at = NOW()
              `, [reservation.product_id, receiveFromThis]);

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

    try {
      const outboxPayload = {
        orderId: id,
        orderNumber: currentOrder!.order_number,
        status,
        actor,
        actorId,
        actorName,
        reason,
      };
      await pool.query(
        `INSERT INTO outbox (aggregate_type, aggregate_id, event_type, payload)
         VALUES ('order', $1, 'order.status.changed', $2)`,
        [id, JSON.stringify(outboxPayload)],
      );
    } catch (outboxErr) {
      logger.warn({ err: outboxErr, orderId: id }, 'Failed to write outbox event');
    }

    return { id, status };
  },

  /** Get order tracking details. */
  async getTracking(id: string, _userKind: string, orgId: string | null, userId: string) {
    const params: unknown[] = [id];
    const conditions: string[] = ['o.id = $1'];
    if (orgId) {
      conditions.push(`(o.organization_id = $2 OR o.seller_organization_id = $2 OR o.buyer_organization_id = $2 OR o.created_by = $2)`);
      params.push(orgId);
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

  /** Search orders by number or scanned code. */
  async trackingSearch(q: string, _userKind: string, orgId: string | null, userId: string) {
    const params: unknown[] = [`%${q}%`];
    const conditions: string[] = ['o.order_number ILIKE $1'];
    if (orgId) {
      conditions.push(`(o.organization_id = $2 OR o.seller_organization_id = $2 OR o.buyer_organization_id = $2 OR o.created_by = $2)`);
      params.push(orgId);
    } else {
      conditions.push(`o.created_by = $2`);
      params.push(userId);
    }
    const where = ` WHERE ${conditions.join(' AND ')}`;

    const queryStr = `
      SELECT o.id, o.order_number, o.status, o.total, o.created_at,
        seller.name AS seller_name, buyer.name AS buyer_name
      FROM orders o
      LEFT JOIN organizations seller ON seller.id = o.seller_organization_id
      LEFT JOIN organizations buyer ON buyer.id = o.buyer_organization_id
      ${where}
      ORDER BY o.created_at DESC
      LIMIT 20
    `;
    const result = await pool.query(queryStr, params);
    return camelizeRows(result.rows);
  },

  /** Find order by idempotency key. */
  async findByIdempotencyKey(key: string) {
    const result = await pool.query(`SELECT * FROM orders WHERE idempotency_key = $1`, [key]);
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

  /** Price order lines using seller's catalog. */
  async priceOrderLines(sellerOrgId: string, lines: Array<{ productId: string; quantity: number }>) {
    const productIds = lines.map((l) => l.productId);
    const quantities = lines.map((l) => l.quantity);

    const result = await pool.query(
      `SELECT p.id, p.sku, p.name, p.unit, p.vat_applicable,
              COALESCE(
                (SELECT pt.unit_price
                 FROM price_tiers pt
                 WHERE pt.product_id = p.id AND pt.min_quantity <= l.quantity
                 ORDER BY pt.min_quantity DESC
                 LIMIT 1),
                p.price
              ) as unit_price
       FROM products p
       JOIN LATERAL (SELECT quantity FROM unnest($2::uuid[], $3::int[]) WITH ORDINALITY AS t(productId, quantity, ord) WHERE t.productId = p.id) l ON true
       WHERE p.id = ANY($1) AND p.organization_id = $4 AND p.active = true`,
      // $1 feeds ANY(), $2/$3 feed unnest(uuid[], int[]), $4 scopes the seller catalog.
      [productIds, productIds, quantities, sellerOrgId],
    );

    const pricedLines = result.rows.map((row) => {
      const line = lines.find((l) => l.productId === row.id);
      const quantity = line?.quantity ?? 0;
      const unitPrice = row.unit_price;
      const lineSubtotal = (Number(unitPrice) * quantity).toFixed(2);
      const vatAmount = row.vat_applicable ? (Number(lineSubtotal) * 0.13).toFixed(2) : '0.00';
      const lineTotal = (Number(lineSubtotal) + Number(vatAmount)).toFixed(2);
      return {
        productId: row.id,
        sku: row.sku,
        name: row.name,
        unit: row.unit,
        quantity,
        unitPrice,
        lineSubtotal,
        vatApplicable: row.vat_applicable,
        vatAmount,
        lineTotal,
      };
    });

    const subtotal = pricedLines.reduce((sum, l) => sum + Number(l.lineSubtotal), 0).toFixed(2);
    const vatAmount = pricedLines.reduce((sum, l) => sum + Number(l.vatAmount), 0).toFixed(2);
    const total = (Number(subtotal) + Number(vatAmount)).toFixed(2);

    return { lines: pricedLines, subtotal, vatAmount, total };
  },

  /** Reopen a cancelled order. */
  async reopen(id: string, actor: string, actorId: string, actorName: string, reason: string | null, orgId: string | null) {
    return this.transitionStatus(id, 'Pending', 'Cancelled', actor, actorId, actorName, reason ?? 'Customer request', orgId);
  },

  /** Cart methods */
  async getCart(orgId: string | null) {
    const result = await pool.query(`SELECT * FROM carts WHERE organization_id = $1`, [orgId]);
    return result.rows.length ? camelizeKeys(result.rows[0]) : { id: null, lines: [], updatedAt: null };
  },

  async createCart(id: string, orgId: string | null, lines: Array<{ productId: string; quantity: number }>) {
    await pool.query(
      `INSERT INTO carts (id, organization_id, lines) VALUES ($1, $2, $3)
       ON CONFLICT (organization_id) DO UPDATE SET lines = EXCLUDED.lines, updated_at = NOW()`,
      [id, orgId, JSON.stringify(lines)],
    );
    return { id, organizationId: orgId, lines, updatedAt: new Date() };
  },

  async updateCartLine(cartId: string, productId: string, quantity: number) {
    const cart = await this.getCart(null);
    if (!cart.id || cart.id !== cartId) {
      throw Object.assign(new Error('Cart not found'), { statusCode: 404, isOperational: true });
    }
    const updatedLines = cart.lines.map((line: any) =>
      line.productId === productId ? { ...line, quantity } : line
    );
    await pool.query(`UPDATE carts SET lines = $1, updated_at = NOW() WHERE id = $2`, [JSON.stringify(updatedLines), cartId]);
    return { id: cartId, lines: updatedLines, updatedAt: new Date() };
  },

  async removeCartLine(cartId: string, productId: string) {
    const cart = await this.getCart(null);
    if (!cart.id || cart.id !== cartId) {
      throw Object.assign(new Error('Cart not found'), { statusCode: 404, isOperational: true });
    }
    const updatedLines = cart.lines.filter((line: any) => line.productId !== productId);
    await pool.query(`UPDATE carts SET lines = $1, updated_at = NOW() WHERE id = $2`, [JSON.stringify(updatedLines), cartId]);
    return { id: cartId, lines: updatedLines, updatedAt: new Date() };
  },

  async clearCart(cartId: string) {
    await pool.query(`UPDATE carts SET lines = '[]', updated_at = NOW() WHERE id = $1`, [cartId]);
    return { id: cartId, lines: [], updatedAt: new Date() };
  },

  /** List orders by seller. */
  async listOrdersBySeller(_userKind: string, orgId: string | null, userId: string, status: string | undefined, limit: number, offset: number) {
    return this.listOrders(_userKind, orgId, userId, status, limit, offset);
  },

  /** List orders by buyer. */
  async listOrdersByBuyer(_userKind: string, orgId: string | null, userId: string, status: string | undefined, limit: number, offset: number) {
    return this.listOrders(_userKind, orgId, userId, status, limit, offset);
  },

  /** Claims methods */
  async createClaim(id: string, orderId: string, orgId: string | null, input: Record<string, unknown>) {
    await pool.query(
      `INSERT INTO claims (id, order_id, organization_id, status, reason, created_at)
       VALUES ($1, $2, $3, 'pending', $4, NOW())`,
      [id, orderId, orgId, input.reason],
    );
    return { id, orderId, status: 'pending', reason: input.reason, createdAt: new Date() };
  },

  async listClaimsByOrder(orderId: string) {
    const result = await pool.query(`SELECT * FROM claims WHERE order_id = $1 ORDER BY created_at DESC`, [orderId]);
    return camelizeRows(result.rows);
  },

  /** Returns methods */
  async createReturn(id: string, orderId: string, orgId: string | null, input: Record<string, unknown>) {
    await pool.query(
      `INSERT INTO returns (id, order_id, organization_id, status, reason, created_at)
       VALUES ($1, $2, $3, 'pending', $4, NOW())`,
      [id, orderId, orgId, input.reason],
    );
    return { id, orderId, status: 'pending', reason: input.reason, createdAt: new Date() };
  },

  /** Credit notes methods */
  async createCreditNote(id: string, orderId: string, orgId: string | null, input: Record<string, unknown>) {
    await pool.query(
      `INSERT INTO credit_notes (id, order_id, organization_id, amount, reason, created_at)
       VALUES ($1, $2, $3, $4, $5, NOW())`,
      [id, orderId, orgId, input.amount, input.reason],
    );
    return { id, orderId, amount: input.amount, reason: input.reason, createdAt: new Date() };
  },

  async listCreditNotesByOrder(orderId: string) {
    const result = await pool.query(`SELECT * FROM credit_notes WHERE order_id = $1 ORDER BY created_at DESC`, [orderId]);
    return camelizeRows(result.rows);
  },
};