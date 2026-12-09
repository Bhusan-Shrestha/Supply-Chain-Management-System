// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { getMongo } from '../db/mongo.js';
import { randomUUID } from 'node:crypto';
import { logger } from '../utils/logger.js';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';
import { tradeRuleModel } from './tradeRule.model.js';
import { orderStatusHistoryModel } from './orderStatusHistory.model.js';
import { outboxModel } from './outbox.model.js';

type OrderPriceRow = {
  id: string;
  sku: string;
  name: string;
  unit: string;
  vat_applicable: boolean;
  unit_price: string;
  quantity: number;
};

export const orderModel = {
  /** List orders with optional org scope, status filter, pagination. */
  async listOrders(userKind: string, orgId: string | null, userId: string, status: string | undefined,
    limit: number, offset: number) {
    const params: unknown[] = [];
    const conditions: string[] = [];
    if (userKind !== 'platform_admin') {
      if (orgId) {
        conditions.push(`(o.organization_id = $${params.length + 1} OR o.seller_organization_id = $${params.length + 1} OR o.buyer_organization_id = $${params.length + 1} OR o.created_by = $${params.length + 2})`);
        params.push(orgId, userId);
      } else {
        conditions.push(`o.created_by = $${params.length + 1}`);
        params.push(userId);
      }
    }
    if (status) {
      conditions.push(`o.status = $${params.length + 1}`);
      params.push(status);
    }
    const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';

    // Total count of all matching rows (not just the rows returned on this page).
    const countResult = await pool.query<{ total: string }>(`SELECT COUNT(*) AS total FROM orders o${where}`, params);
    const total = Number(countResult.rows[0]?.total ?? '0');

    const queryStr = `
      SELECT o.*,
        COALESCE((
          SELECT json_agg(json_build_object(
            'id', l.id, 'productId', l.product_id, 'sku', l.sku, 'name', l.name,
            'unit', l.unit, 'quantity', l.quantity, 'unitPrice', l.unit_price,
            'lineSubtotal', l.line_subtotal, 'vatApplicable', l.vat_applicable,
            'vatAmount', l.vat_amount, 'lineTotal', l.line_total
          ) ORDER BY l.created_at)
          FROM order_lines l WHERE l.order_id = o.id
        ), '[]'::json) AS lines
      FROM orders o${where}
      ORDER BY o.created_at DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `;
    params.push(limit, offset);
    const result = await pool.query(queryStr, params);
    return {
      data: camelizeRows(result.rows),
      meta: { total, page: Math.floor(offset / limit) + 1, limit },
    };
  },

  /** Get one order with lines. */
  async getOrder(id: string, userKind: string, orgId: string | null, userId: string) {
    const result = await pool.query(
      `SELECT * FROM orders
       WHERE id = $1 AND (
         $2::boolean OR
         ($3::uuid IS NOT NULL AND (
           organization_id = $3 OR seller_organization_id = $3 OR buyer_organization_id = $3
         )) OR created_by = $4
       )`,
      [id, userKind === 'platform_admin', orgId, userId],
    );
    if (result.rows.length === 0) return null;
    const order = camelizeKeys(result.rows[0]);
    const linesResult = await pool.query(`SELECT * FROM order_lines WHERE order_id = $1`, [id]);
    order.lines = camelizeRows(linesResult.rows);
    const history = await orderStatusHistoryModel.listForOrder(id);
    order.statusHistory = history;
    return order;
  },

  /** Get tracking data for an order: status trail, shipment, and items.
   * Only accessible to the buyer, the seller, or a platform admin. */
  async getTracking(id: string, userKind: string, orgId: string | null, userId: string) {
    const orderResult = await pool.query(
      `SELECT * FROM orders WHERE id = $1 AND (
        $2::boolean OR
        ($3::uuid IS NOT NULL AND (
          organization_id = $3 OR seller_organization_id = $3 OR buyer_organization_id = $3
        )) OR created_by = $4
      )`,
      [id, userKind === 'platform_admin', orgId, userId],
    );
    if (orderResult.rows.length === 0) return null;
    const o = orderResult.rows[0];

    const history = await orderStatusHistoryModel.listForOrder(id);

    const shipmentResult = await pool.query(`SELECT * FROM shipments WHERE order_id = $1`, [id]);
    const shipment = shipmentResult.rows.length ? camelizeKeys(shipmentResult.rows[0]) : null;

    const linesResult = await pool.query(`SELECT * FROM order_lines WHERE order_id = $1 ORDER BY created_at`, [id]);

    return {
      orderNumber: o.order_number,
      buyerId: o.organization_id,
      sellerId: o.seller_organization_id,
      sellerType: o.seller_organization_type,
      buyerType: o.buyer_organization_type,
      orderDate: o.created_at,
      total: o.total,
      paymentMethod: o.payment_term,
      status: o.status,
      statusTrail: history,
      shipment,
      items: camelizeRows(linesResult.rows),
    };
  },

  /** Check idempotency key. */
  async findByIdempotencyKey(idempotencyKey: string) {
    const result = await pool.query(`SELECT id FROM orders WHERE idempotency_key = $1`, [idempotencyKey]);
    return result.rows.length ? result.rows[0] : null;
  },

  /** Validate trade rules between seller and buyer organization types. */
  async validateTrade(sellerType: string, buyerType: string | null) {
    if (!buyerType) {
      // No buyer org type means customer sale - validate seller → customer
      const rule = await tradeRuleModel.check(sellerType, 'customer');
      if (!rule.allowed) {
        throw Object.assign(new Error(`Trade not allowed: ${rule.reason}`), {
          statusCode: 400, isOperational: true, code: 'trade_not_allowed',
        });
      }
      return;
    }
    const rule = await tradeRuleModel.check(sellerType, buyerType);
    if (!rule.allowed) {
      throw Object.assign(new Error(`Trade not allowed: ${rule.reason}`), {
        statusCode: 400, isOperational: true, code: 'trade_not_allowed',
      });
    }
  },

  /** Resolve order prices and product data from the seller's active catalog. */
  async priceOrderLines(sellerOrgId: string, requestedLines: Array<{ productId: string; quantity: number }>) {
    const result = await pool.query<OrderPriceRow>(
      `SELECT p.id, p.sku, p.name, p.unit, p.moq, p.vat_applicable,
              COALESCE(t.unit_price, p.price) AS unit_price, requested.quantity
       FROM unnest($1::uuid[], $2::integer[]) AS requested(product_id, quantity)
       JOIN products p ON p.id = requested.product_id
       LEFT JOIN LATERAL (
         SELECT unit_price FROM price_tiers
         WHERE product_id = p.id AND organization_id = p.organization_id
           AND active = true AND min_quantity <= requested.quantity
         ORDER BY min_quantity DESC LIMIT 1
       ) t ON true
       WHERE p.organization_id = $3 AND p.active = true AND requested.quantity >= p.moq`,
      [requestedLines.map((line) => line.productId), requestedLines.map((line) => line.quantity), sellerOrgId],
    );
    if (result.rows.length !== requestedLines.length) {
      throw Object.assign(new Error('One or more products are unavailable or below the minimum order quantity'), {
        statusCode: 400, isOperational: true, code: 'invalid_order_products',
      });
    }

    let subtotalCents = 0;
    let vatCents = 0;
    const lines = result.rows.map((row) => {
      const unitPriceCents = Math.round(Number(row.unit_price) * 100);
      if (!Number.isSafeInteger(unitPriceCents) || unitPriceCents < 0) {
        throw Object.assign(new Error('Product has an invalid catalog price'), {
          statusCode: 500, isOperational: true,
        });
      }
      const lineSubtotalCents = unitPriceCents * Number(row.quantity);
      if (!Number.isSafeInteger(lineSubtotalCents)) {
        throw Object.assign(new Error('Order line total exceeds the supported amount'), {
          statusCode: 400, isOperational: true,
        });
      }
      const lineVatCents = row.vat_applicable ? Math.round(lineSubtotalCents * 0.13) : 0;
      subtotalCents += lineSubtotalCents;
      vatCents += lineVatCents;
      if (!Number.isSafeInteger(subtotalCents) || !Number.isSafeInteger(vatCents)) {
        throw Object.assign(new Error('Order total exceeds the supported amount'), {
          statusCode: 400, isOperational: true,
        });
      }
      return {
        productId: row.id,
        sku: row.sku,
        name: row.name,
        unit: row.unit,
        quantity: Number(row.quantity),
        unitPrice: (unitPriceCents / 100).toFixed(2),
        lineSubtotal: (lineSubtotalCents / 100).toFixed(2),
        vatApplicable: row.vat_applicable,
        vatAmount: (lineVatCents / 100).toFixed(2),
        lineTotal: ((lineSubtotalCents + lineVatCents) / 100).toFixed(2),
      };
    });

    return {
      lines,
      subtotal: (subtotalCents / 100).toFixed(2),
      vatAmount: (vatCents / 100).toFixed(2),
      total: ((subtotalCents + vatCents) / 100).toFixed(2),
    };
  },

  /** Create an order. */
  async createOrder(input: {
    id: string; orderNumber: string; orgId: string; createdBy: string;
    sellerOrgId: string; sellerOrgType: string; buyerOrgId: string | null;
    buyerOrgType: string | null; subtotal: string;
    vatAmount: string; total: string; idempotencyKey: string; paymentTerm?: string;
  }) {
    await pool.query(
      `INSERT INTO orders (id, order_number, organization_id, seller_organization_id, seller_organization_type,
        buyer_organization_id, buyer_organization_type, created_by, status,
        subtotal, vat_amount, total, idempotency_key, payment_term)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Pending', $9, $10, $11, $12, $13)`,
      [input.id, input.orderNumber, input.orgId, input.sellerOrgId, input.sellerOrgType,
        input.buyerOrgId, input.buyerOrgType, input.createdBy, input.subtotal,
        input.vatAmount, input.total, input.idempotencyKey, input.paymentTerm ?? 'FULL'],
    );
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
   * Locks stock at the seller's warehouses so two buyers cannot take the same units. */
  async reserveOrderStock(orderId: string, sellerOrgId: string) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const lines = await client.query<{ product_id: string; quantity: number }>(
        `SELECT product_id, quantity FROM order_lines WHERE order_id = $1 ORDER BY product_id`,
        [orderId],
      );

      for (const line of lines.rows) {
        const balance = await client.query<{ warehouse_id: string; available: number }>(
          `SELECT sb.warehouse_id, sb.available
           FROM stock_balances sb
           JOIN warehouses w ON w.id = sb.warehouse_id
           WHERE sb.product_id = $1 AND w.organization_id = $2 AND sb.available > 0
           ORDER BY sb.warehouse_id
           FOR UPDATE OF sb`,
          [line.product_id, sellerOrgId],
        );
        const available = balance.rows.reduce(
          (total: number, row: { available: number }) => total + Number(row.available), 0,
        );
        if (available < line.quantity) {
          throw Object.assign(new Error(`Insufficient stock for product ${line.product_id}: requested ${line.quantity}, available ${available}`), {
            statusCode: 409, isOperational: true, code: 'insufficient_stock',
          });
        }
        let remaining = Number(line.quantity);
        for (const row of balance.rows) {
          if (remaining <= 0) break;
          const reservedQuantity = Math.min(Number(row.available), remaining);
          await client.query(
            `INSERT INTO stock_reservations
               (id, organization_id, product_id, warehouse_id, order_id, quantity, status)
             VALUES ($1, $2, $3, $4, $5, $6, 'active')`,
            [randomUUID(), sellerOrgId, line.product_id, row.warehouse_id, orderId, reservedQuantity],
          );
          await client.query(
            `UPDATE stock_balances
             SET reserved = reserved + $1, available = available - $1, updated_at = NOW()
             WHERE product_id = $2 AND warehouse_id = $3`,
            [reservedQuantity, line.product_id, row.warehouse_id],
          );
          remaining -= reservedQuantity;
        }
      }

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

      // Validate current state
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

      // When receiving, check for discrepancies (received < shipped).
      // Per scms-trade-rules.md line 149: partial delivery leaves order in Shipped.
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
          // Record discrepancy on the order but do NOT transition to Received
          await client.query(
            `UPDATE orders SET discrepancy_reported = true, updated_at = NOW() WHERE id = $1`,
            [id],
          );
          await client.query(
            `INSERT INTO order_status_history (id, order_id, from_status, to_status, actor, actor_id, actor_name, reason)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [randomUUID(), id, fromStatus, 'Shipped', actor, actorId, actorName, 'Partial receipt - discrepancy reported, order remains in Shipped'],
          );
          return { id, status: 'Shipped', discrepancy: true };
        }
      }

      // Update order status with atomic conditional check (prevents concurrent double-transitions)
      const updateResult = await client.query(
        `UPDATE orders SET status = $1, updated_at = NOW() WHERE id = $2 AND status = $3`,
        [status, id, fromStatus],
      );
      const updatedRows = updateResult.rowCount ?? 1; // Default to 1 for test mocks
      if (updatedRows === 0) {
        // Another transaction already changed the status
        const recheck = await client.query<{ status: string }>(
          `SELECT status FROM orders WHERE id = $1`, [id],
        );
        const currentStatus = recheck.rows[0]?.status;
        if (!currentStatus) throw Object.assign(new Error('Order not found'), { statusCode: 404, isOperational: true });
        throw Object.assign(new Error(`Order is in ${currentStatus} status, expected ${fromStatus}`), {
          statusCode: 409, isOperational: true, code: 'invalid_transition',
        });
      }

      // Record status history
      await client.query(
        `INSERT INTO order_status_history (id, order_id, from_status, to_status, actor, actor_id, actor_name, reason)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [randomUUID(), id, fromStatus, status, actor, actorId, actorName, reason],
      );

      // Stock was already reserved at order creation (Pending). No reservation needed on Processing.
      // Stock release on Cancelled or Rejected still applies below.

      // Record shipped quantity on order lines when order moves to Shipped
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

      // Release reservations on Cancelled or Rejected
      if (status === 'Cancelled' || status === 'Rejected') {
        const reservations = await client.query<{
          id: string;
          product_id: string;
          warehouse_id: string;
          quantity: number;
        }>(
          `SELECT id, product_id, warehouse_id, quantity
           FROM stock_reservations
           WHERE order_id = $1 AND status = 'active'
           ORDER BY product_id, warehouse_id
           FOR UPDATE`,
          [id],
        );
        for (const reservation of reservations.rows) {
          await client.query(
            `UPDATE stock_reservations SET status = 'released', updated_at = NOW()
             WHERE id = $1 AND status = 'active'`,
            [reservation.id],
          );
          const balance = await client.query<{ product_id: string }>(
            `UPDATE stock_balances
             SET reserved = reserved - $1, available = available + $1, updated_at = NOW()
             WHERE product_id = $2 AND warehouse_id = $3 AND reserved >= $1
             RETURNING product_id`,
            [reservation.quantity, reservation.product_id, reservation.warehouse_id],
          );
          if (!balance.rows.length) {
            throw Object.assign(new Error('Stock reservation no longer matches its balance'), {
              statusCode: 409, isOperational: true, code: 'reservation_balance_mismatch',
            });
          }
        }
      }

      // Credit buyer's inventory on Received: move reserved stock from seller to buyer
      if (status === 'Received') {
        const buyerOrgId = currentOrder.buyer_organization_id;
        const sellerOrgId = currentOrder.seller_organization_id;

        if (buyerOrgId) {
          // Find buyer's default warehouse (first active one)
          const buyerWarehouse = await client.query<{ id: string }>(
            `SELECT id FROM warehouses WHERE organization_id = $1 AND active = true ORDER BY created_at ASC LIMIT 1`,
            [buyerOrgId],
          );

          if (buyerWarehouse.rows.length > 0) {
            const buyerWarehouseId = buyerWarehouse.rows[0]!.id;

            // Determine received quantities per product
            let receivedByProduct: Map<string, number>;
            if (receivedQuantities) {
              receivedByProduct = new Map(receivedQuantities.map((rq) => [rq.productId, rq.quantity]));
            } else {
              // Backward compatible: use all reservation quantities
              const reservations = await client.query<{ product_id: string; quantity: number }>(
                `SELECT product_id, SUM(quantity) as quantity
                 FROM stock_reservations
                 WHERE order_id = $1 AND status = 'active'
                 GROUP BY product_id`,
                [id],
              );
              receivedByProduct = new Map(reservations.rows.map((r) => [r.product_id, r.quantity]));
            }

            // Get order lines to know shipped quantities
            const lines = await client.query<{ product_id: string; quantity: number; shipped_quantity: number }>(
              `SELECT product_id, quantity, COALESCE(shipped_quantity, 0) as shipped_quantity
               FROM order_lines WHERE order_id = $1`,
              [id],
            );

            // Get active reservations for this order
            const reservations = await client.query<{
              id: string;
              product_id: string;
              warehouse_id: string;
              quantity: number;
            }>(
              `SELECT id, product_id, warehouse_id, quantity
               FROM stock_reservations
               WHERE order_id = $1 AND status = 'active'
               ORDER BY product_id, warehouse_id
               FOR UPDATE`,
              [id],
            );

            // Group reservations by product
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

              // Get reservations for this product
              const productReservations = reservationsByProduct.get(line.product_id) ?? [];
              let remainingToReceive = receivedQty;

              for (const reservation of productReservations) {
                if (remainingToReceive <= 0) break;
                const receiveFromThis = Math.min(remainingToReceive, reservation.quantity);

                // Mark reservation as consumed
                await client.query(
                  `UPDATE stock_reservations SET status = 'consumed', updated_at = NOW()
                   WHERE id = $1 AND status = 'active'`,
                  [reservation.id],
                );

                // Reduce seller's reserved balance
                await client.query(
                  `UPDATE stock_balances
                   SET reserved = reserved - $1, updated_at = NOW()
                   WHERE product_id = $2 AND warehouse_id = $3 AND reserved >= $1`,
                  [receiveFromThis, reservation.product_id, reservation.warehouse_id],
                );

                // Stock movement OUT at seller's warehouse (only for received quantity)
                await client.query(
                  `INSERT INTO stock_movements (id, organization_id, product_id, warehouse_id, type, quantity, reference, reason)
                   VALUES ($1, $2, $3, $4, 'OUT', $5, $6, $7)`,
                  [randomUUID(), sellerOrgId, reservation.product_id, reservation.warehouse_id,
                   receiveFromThis, id, 'Order received by buyer - stock consumed from seller'],
                );

                // Stock movement IN at buyer's warehouse (only for received quantity)
                await client.query(
                  `INSERT INTO stock_movements (id, organization_id, product_id, warehouse_id, type, quantity, reference, reason)
                   VALUES ($1, $2, $3, $4, 'IN', $5, $6, $7)`,
                  [randomUUID(), buyerOrgId, reservation.product_id, buyerWarehouseId,
                   receiveFromThis, id, 'Order received by buyer - stock added to buyer inventory'],
                );

                // Update buyer's stock balance
                await client.query(`
                  INSERT INTO stock_balances (product_id, warehouse_id, on_hand, reserved, available, updated_at)
                  VALUES ($1, $2, $3, 0, $3, NOW())
                  ON CONFLICT (product_id, warehouse_id)
                  DO UPDATE SET on_hand = stock_balances.on_hand + $3,
                                  available = stock_balances.on_hand + $3 - stock_balances.reserved,
                                  updated_at = NOW()
                `, [reservation.product_id, buyerWarehouseId, receiveFromThis]);

                remainingToReceive -= receiveFromThis;
              }

              // Record discrepancy if received < shipped
              if (discrepancyQty > 0) {
                await client.query(
                  `UPDATE order_lines
                   SET discrepancy_quantity = $1, discrepancy_reason = $2
                   WHERE order_id = $3 AND product_id = $4`,
                  [discrepancyQty, reason ?? null, id, line.product_id],
                );

                // Stock movement for discrepancy (damaged/missing goods - not added to buyer)
                await client.query(
                  `INSERT INTO stock_movements (id, organization_id, product_id, warehouse_id, type, quantity, reference, reason)
                   VALUES ($1, $2, $3, $4, 'OUT', $5, $6, $7)`,
                  [randomUUID(), sellerOrgId, line.product_id, null,
                   discrepancyQty, id, `Discrepancy: ${reason ?? 'shortage or damaged goods'}`],
                );

                // Mark order as having discrepancy
                await client.query(
                  `UPDATE orders SET discrepancy_reported = true, discrepancy_note = $1 WHERE id = $2`,
                  [reason ?? null, id],
                );
              }

              // Update order_lines received_quantity
              await client.query(
                `UPDATE order_lines SET received_quantity = received_quantity + $1
                 WHERE order_id = $2 AND product_id = $3`,
                [receivedQty, id, line.product_id],
              );
            }
          }
        }
      }

      // Emit outbox events for order status transitions (transactional outbox pattern)
      const orderDetail = await client.query<{
        order_number: string;
        organization_id: string;
        seller_organization_id: string;
        buyer_organization_id: string | null;
        buyer_email: string | null;
        buyer_name: string | null;
      }>(
        `SELECT o.order_number, o.organization_id, o.seller_organization_id, o.buyer_organization_id,
                u.email AS buyer_email, u.name AS buyer_name
         FROM orders o
         LEFT JOIN users u ON o.buyer_organization_id IS NOT NULL AND u.organization_id = o.buyer_organization_id
         WHERE o.id = $1`,
        [id],
      );
      const orderDetailRows = orderDetail?.rows ?? [];
      const detailOrder = orderDetailRows[0];
      if (detailOrder) {
        const eventMap: Record<string, { eventType: string; emailJobType: string | null }> = {
          Approved: { eventType: 'order.approved', emailJobType: 'order_confirmation' },
          Rejected: { eventType: 'order.rejected', emailJobType: 'order_rejected' },
          Processing: { eventType: 'order.processing', emailJobType: null },
          Shipped: { eventType: 'order.shipped', emailJobType: 'order_shipped' },
          Received: { eventType: 'order.received', emailJobType: 'order_delivered' },
          Completed: { eventType: 'order.completed', emailJobType: null },
          Cancelled: { eventType: 'order.cancelled', emailJobType: 'order_cancelled' },
        };
        const mapping = eventMap[status];
        if (mapping) {
          await outboxModel.create(client, {
            aggregateType: 'order',
            aggregateId: id,
            eventType: mapping.eventType,
            payload: {
              orderId: id,
              orderNumber: detailOrder.order_number,
              buyerEmail: detailOrder.buyer_email ?? null,
              buyerName: detailOrder.buyer_name ?? null,
              organizationId: detailOrder.organization_id,
              reason: reason ?? null,
              emailJobType: mapping.emailJobType,
            },
          });
        }
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    // Send in-app notifications after successful transaction (best-effort, never fails the transition)
    try {
      const db = getMongo();
      const orderNumber = currentOrder.order_number;

      const notifications: Array<{ orgId: string | null; title: string; message: string }> = [];

      if (status === 'Approved' && currentOrder.buyer_organization_id) {
        notifications.push({
          orgId: currentOrder.buyer_organization_id,
          title: 'Order Approved',
          message: `Your order ${orderNumber} has been approved by the seller.`,
        });
      }
      if (status === 'Rejected' && currentOrder.buyer_organization_id) {
        notifications.push({
          orgId: currentOrder.buyer_organization_id,
          title: 'Order Rejected',
          message: `Your order ${orderNumber} has been rejected${reason ? `. Reason: ${reason}` : ''}.`,
        });
      }
      if (status === 'Processing' && currentOrder.buyer_organization_id) {
        notifications.push({
          orgId: currentOrder.buyer_organization_id,
          title: 'Order Processing',
          message: `Your order ${orderNumber} is being prepared and packed.`,
        });
      }
      if (status === 'Shipped' && currentOrder.buyer_organization_id) {
        notifications.push({
          orgId: currentOrder.buyer_organization_id,
          title: 'Order Shipped',
          message: `Your order ${orderNumber} has been shipped.`,
        });
      }
      if (status === 'Cancelled' && currentOrder.seller_organization_id) {
        notifications.push({
          orgId: currentOrder.seller_organization_id,
          title: 'Order Cancelled',
          message: `Order ${orderNumber} has been cancelled${reason ? `. Reason: ${reason}` : ''}.`,
        });
      }
      if (status === 'Received' && currentOrder.seller_organization_id) {
        notifications.push({
          orgId: currentOrder.seller_organization_id,
          title: 'Order Received',
          message: `Order ${orderNumber} has been received by the buyer.`,
        });
      }
      if (status === 'Completed') {
        if (currentOrder.buyer_organization_id) {
          notifications.push({
            orgId: currentOrder.buyer_organization_id,
            title: 'Order Completed',
            message: `Order ${orderNumber} has been completed and payment settled.`,
          });
        }
        if (currentOrder.seller_organization_id) {
          notifications.push({
            orgId: currentOrder.seller_organization_id,
            title: 'Order Completed',
            message: `Order ${orderNumber} has been completed and payment settled.`,
          });
        }
      }

      for (const n of notifications) {
        if (n.orgId) {
          await db.collection('notifications').insertOne({
            id: randomUUID(),
            organizationId: n.orgId,
            userId: null,
            title: n.title,
            message: n.message,
            read: false,
            createdAt: new Date(),
          });
        }
      }
    } catch (notifyErr) {
      logger.warn({ event: 'order.notification_failed', orderId: id, status, error: String(notifyErr) });
    }

    return { id, status };
  },

  /** Search orders and batches for tracking. Returns matching orders and batches
   * scoped to the caller's organization (unless platform admin). */
  async trackingSearch(q: string, userKind: string, orgId: string | null, userId: string) {
    const searchTerm = `%${q}%`;
    const orders: Array<{ type: string; id: string; number: string; status: string; orgId: string | null; sellerOrgId: string; buyerOrgId: string | null; createdAt: Date }> = [];
    const batches: Array<{ type: string; id: string; batchNumber: string; productId: string; orgId: string; currentQuantity: number; expiryDate: Date | null }> = [];

    // Search orders
    if (userKind === 'platform_admin') {
      const orderResult = await pool.query(
        `SELECT id, order_number, status, organization_id, seller_organization_id, buyer_organization_id, created_at
         FROM orders WHERE order_number ILIKE $1 ORDER BY created_at DESC LIMIT 20`,
        [searchTerm],
      );
      for (const row of orderResult.rows) {
        orders.push({ type: 'order', id: row.id, number: row.order_number, status: row.status, orgId: row.organization_id, sellerOrgId: row.seller_organization_id, buyerOrgId: row.buyer_organization_id, createdAt: row.created_at });
      }
    } else {
      const orderResult = await pool.query(
        `SELECT id, order_number, status, organization_id, seller_organization_id, buyer_organization_id, created_at
         FROM orders WHERE order_number ILIKE $1 AND (
           organization_id = $2 OR seller_organization_id = $2 OR buyer_organization_id = $2 OR created_by = $3
         ) ORDER BY created_at DESC LIMIT 20`,
        [searchTerm, orgId, userId],
      );
      for (const row of orderResult.rows) {
        orders.push({ type: 'order', id: row.id, number: row.order_number, status: row.status, orgId: row.organization_id, sellerOrgId: row.seller_organization_id, buyerOrgId: row.buyer_organization_id, createdAt: row.created_at });
      }
    }

    // Search batches
    if (userKind === 'platform_admin') {
      const batchResult = await pool.query(
        `SELECT b.id, b.batch_number, b.product_id, b.organization_id, b.current_quantity, b.expiry_date
         FROM batches b WHERE b.batch_number ILIKE $1 ORDER BY b.created_at DESC LIMIT 20`,
        [searchTerm],
      );
      for (const row of batchResult.rows) {
        batches.push({ type: 'batch', id: row.id, batchNumber: row.batch_number, productId: row.product_id, orgId: row.organization_id, currentQuantity: row.current_quantity, expiryDate: row.expiry_date });
      }
    } else {
      const batchResult = await pool.query(
        `SELECT b.id, b.batch_number, b.product_id, b.organization_id, b.current_quantity, b.expiry_date
         FROM batches b JOIN products p ON b.product_id = p.id
         WHERE b.batch_number ILIKE $1 AND p.organization_id = $2 ORDER BY b.created_at DESC LIMIT 20`,
        [searchTerm, orgId],
      );
      for (const row of batchResult.rows) {
        batches.push({ type: 'batch', id: row.id, batchNumber: row.batch_number, productId: row.product_id, orgId: row.organization_id, currentQuantity: row.current_quantity, expiryDate: row.expiry_date });
      }
    }

    return { query: q, orders, batches };
  },

  /** Reopen a cancelled order (Cancelled → Pending). */
  async reopen(id: string, actor: string, actorId: string, actorName: string, reason: string | null,
    orgId: string | null) {
    return this.transitionStatus(id, 'Pending', 'Cancelled', actor, actorId, actorName, reason, orgId);
  },

  /** Get cart for org. */
  async getCart(orgId: string | null) {
    const result = await pool.query(
      `SELECT * FROM carts WHERE organization_id = $1 ORDER BY updated_at DESC LIMIT 1`,
      [orgId],
    );
    if (result.rows.length === 0) return { id: null, organizationId: null, lines: [], updatedAt: null };
    const cart = camelizeKeys(result.rows[0]);
    const lines = Array.isArray(cart.lines) ? cart.lines : [];
    const enriched: unknown[] = [];
    for (const line of lines) {
      const product = await pool.query(`SELECT name, unit, price FROM products WHERE id = $1`, [line.productId]);
      const p = product.rows[0];
      const quantity = Number(line.quantity ?? 1);
      const unitPrice = (p?.price ?? '0.00').toString();
      enriched.push({
        id: String(line.productId),
        productId: line.productId,
        productName: p?.name ?? '',
        quantity,
        unitPrice,
        lineTotal: (Number(unitPrice) * quantity).toFixed(2),
      });
    }
    return { ...cart, lines: enriched };
  },

  /** Create a cart. */
  async createCart(id: string, orgId: string | null, lines: unknown[]) {
    await pool.query(
      `INSERT INTO carts (id, organization_id, lines, updated_at) VALUES ($1, $2, $3, NOW())`,
      [id, orgId, JSON.stringify(lines)],
    );
    return { id, lines };
  },

  /** Add/update a cart line. */
  async updateCartLine(cartId: string, productId: string, quantity: number) {
    const cart = await pool.query(`SELECT lines FROM carts WHERE id = $1`, [cartId]);
    const lines = cart.rows.length > 0 ? cart.rows[0].lines : [];
    const existing = lines.find((l: Record<string, unknown>) => l.productId === productId);
    if (existing) existing.quantity = Number(existing.quantity) + quantity;
    else lines.push({ productId, quantity });
    await pool.query(`UPDATE carts SET lines = $1, updated_at = NOW() WHERE id = $2`,
      [JSON.stringify(lines), cartId]);
    return { cartId, lines };
  },

  /** Remove a cart line by product. */
  async removeCartLine(orgId: string | null, productId: string) {
    const cart = await pool.query(
      `SELECT lines FROM carts WHERE organization_id = $1 ORDER BY updated_at DESC LIMIT 1`,
      [orgId],
    );
    if (cart.rows.length === 0) return;
    const lines = cart.rows[0].lines.filter((l: Record<string, unknown>) => l.productId !== productId);
    await pool.query(`UPDATE carts SET lines = $1, updated_at = NOW() WHERE organization_id = $2`,
      [JSON.stringify(lines), orgId]);
  },

  /** Clear cart. */
  async clearCart(orgId: string | null) {
    await pool.query(`DELETE FROM carts WHERE organization_id = $1`, [orgId]);
  },

  /** List orders by seller organization. */
  async listOrdersBySeller(orgId: string | null, platformAdmin: boolean, limit: number, offset: number) {
    const queryStr = `
      SELECT o.*,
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
      WHERE $1::boolean OR o.seller_organization_id = $2
      ORDER BY o.created_at DESC
      LIMIT $3 OFFSET $4
    `;
    const result = await pool.query(queryStr, [platformAdmin, orgId, limit, offset]);
    return { data: camelizeRows(result.rows), meta: { total: result.rows.length, page: Math.floor(offset / limit) + 1, limit } };
  },

  /** List orders by buyer organization. */
  async listOrdersByBuyer(orgId: string | null, userId: string, platformAdmin: boolean,
    limit: number, offset: number) {
    const queryStr = `
      SELECT o.*,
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
      WHERE $3::boolean OR
        ($1::uuid IS NOT NULL AND (o.buyer_organization_id = $1 OR o.organization_id = $1)) OR
        o.created_by = $2
      ORDER BY o.created_at DESC
      LIMIT $4 OFFSET $5
    `;
    const result = await pool.query(queryStr, [orgId, userId, platformAdmin, limit, offset]);
    return { data: camelizeRows(result.rows), meta: { total: result.rows.length, page: Math.floor(offset / limit) + 1, limit } };
  },

  /** Create a claim on an order. */
  async createClaim(orderId: string, orgId: string | null, claimantId: string, reason: string, amount: string | undefined) {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO order_claims (id, order_id, organization_id, claimant_id, reason, amount, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'open')`,
      [id, orderId, orgId, claimantId, reason, amount ?? null],
    );
    return { id, orderId, claimantId, reason, amount, status: 'open', createdAt: new Date().toISOString() };
  },

  /** List claims for an order. */
  async listClaimsByOrder(orderId: string) {
    const result = await pool.query(
      `SELECT * FROM order_claims WHERE order_id = $1 ORDER BY created_at DESC`,
      [orderId],
    );
    return camelizeRows(result.rows);
  },

  /** Create a return from an order. */
  async createReturn(orderId: string, orgId: string | null, reason: string) {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO order_returns (id, order_id, organization_id, reason, status)
       VALUES ($1, $2, $3, $4, 'requested')`,
      [id, orderId, orgId, reason],
    );
    return { id, orderId, reason, status: 'requested', createdAt: new Date().toISOString() };
  },

  /** Create a credit note from an order. */
  async createCreditNote(orderId: string, orgId: string | null, amount: string, reason: string) {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO order_credit_notes (id, order_id, organization_id, amount, reason, status)
       VALUES ($1, $2, $3, $4, $5, 'issued')`,
      [id, orderId, orgId, amount, reason],
    );
    return { id, orderId, amount, reason, status: 'issued', createdAt: new Date().toISOString() };
  },

  /** List credit notes for an order. */
  async listCreditNotesByOrder(orderId: string) {
    const result = await pool.query(
      `SELECT * FROM order_credit_notes WHERE order_id = $1 ORDER BY created_at DESC`,
      [orderId],
    );
    return camelizeRows(result.rows);
  },
};

