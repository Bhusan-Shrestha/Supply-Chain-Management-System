// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { randomUUID } from 'node:crypto';
import { camelizeRows } from '../utils/camel.js';

export const inventoryModel = {
  /** List stock movements with the product name so the UI never shows raw UUIDs. */
  async listStockMovements(orgId: string | null, platformAdmin: boolean) {
    const result = await pool.query(
      `SELECT sm.*, p.name AS product_name, p.sku, p.unit
       FROM stock_movements sm
       LEFT JOIN products p ON p.id = sm.product_id
       WHERE $1::boolean OR sm.organization_id = $2
       ORDER BY sm.created_at DESC LIMIT 100`,
      [platformAdmin, orgId],
    );
    return camelizeRows(result.rows);
  },

  /** Get inventory summary. */
  async getInventorySummary(orgId: string | null, platformAdmin: boolean) {
    const balances = await pool.query<{
      product_count: string;
      total_on_hand: string;
      total_reserved: string;
      total_available: string;
    }>(`
      SELECT
        COUNT(*) as product_count,
        COALESCE(SUM(COALESCE(sb.on_hand, 0)), 0) as total_on_hand,
        COALESCE(SUM(COALESCE(sb.reserved, 0)), 0) as total_reserved,
        COALESCE(SUM(COALESCE(sb.available, 0)), 0) as total_available
      FROM products p
      LEFT JOIN stock_balances sb ON sb.product_id = p.id
      WHERE $1::boolean OR p.organization_id = $2
    `, [platformAdmin, orgId]);
    const row = balances.rows[0];
    if (!row) throw new Error('Inventory summary query returned no rows');
    return {
      productCount: Number(row.product_count),
      totalOnHand: Number(row.total_on_hand),
      totalReserved: Number(row.total_reserved),
      totalAvailable: Number(row.total_available),
    };
  },

  /**
   * List stock balances for every product in scope, including products that never had a
   * movement. Starting from `products` is what makes a newly created product show up in
   * Inventory with a zero balance instead of disappearing from the screen.
   */
  async listStockBalances(orgId: string | null, platformAdmin: boolean) {
    const result = await pool.query(
      `SELECT p.id AS product_id, p.name AS product_name, p.sku, p.unit,
              COALESCE(sb.on_hand, 0) AS on_hand,
              COALESCE(sb.reserved, 0) AS reserved,
              COALESCE(sb.available, 0) AS available,
              COALESCE(sb.updated_at, p.updated_at) AS updated_at
       FROM products p
       LEFT JOIN stock_balances sb ON sb.product_id = p.id
       WHERE $1::boolean OR p.organization_id = $2
       ORDER BY p.name`,
      [platformAdmin, orgId],
    );
    return camelizeRows(result.rows);
  },

  /** Create a stock movement and update balances/batch quantity atomically. */
  async createStockMovement(id: string, orgId: string | null, input: Record<string, unknown>) {
    if (!orgId) {
      throw Object.assign(new Error('Organization scope is required for stock movements'), {
        statusCode: 403, isOperational: true,
      });
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const quantity = Number(input.quantity);
      const movementDelta = input.type === 'IN' ? quantity : input.type === 'OUT' ? -quantity : 0;

      const ownership = await client.query(
        `SELECT p.id
         FROM products p
         WHERE p.id = $1 AND p.organization_id = $2
           AND ($3::uuid IS NULL OR EXISTS (
             SELECT 1 FROM batches b
             WHERE b.id = $3 AND b.product_id = p.id AND b.organization_id = $2
           ))`,
        [input.productId, orgId, input.batchId ?? null],
      );
      if (ownership.rows.length === 0) {
        throw Object.assign(new Error('Product or batch not found in this organization'), {
          statusCode: 404, isOperational: true,
        });
      }
      if (input.batchId) {
        const batch = await client.query<{ current_quantity: number }>(
          `SELECT current_quantity FROM batches
           WHERE id = $1 AND product_id = $2 AND organization_id = $3 FOR UPDATE`,
          [input.batchId, input.productId, orgId],
        );
        const batchRow = batch.rows[0];
        if (!batchRow) {
          throw Object.assign(new Error('Batch not found in this organization'), {
            statusCode: 404, isOperational: true,
          });
        }
        if (movementDelta < 0 && Number(batchRow.current_quantity) < quantity) {
          throw Object.assign(new Error('Insufficient batch stock for movement'), {
            statusCode: 409, isOperational: true, code: 'insufficient_stock',
          });
        }
      }
      if (movementDelta < 0) {
        const balance = await client.query<{ on_hand: number; reserved: number }>(
          `SELECT on_hand, reserved FROM stock_balances
           WHERE product_id = $1 FOR UPDATE`,
          [input.productId],
        );
        const stockBalance = balance.rows[0];
        const available = stockBalance
          ? Number(stockBalance.on_hand) - Number(stockBalance.reserved)
          : 0;
        if (available < quantity) {
          throw Object.assign(new Error('Insufficient available stock for movement'), {
            statusCode: 409, isOperational: true, code: 'insufficient_stock',
          });
        }
      }

      await client.query(
        `INSERT INTO stock_movements (id, organization_id, product_id, batch_id, type, quantity, reference, reason)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [id, orgId, input.productId, input.batchId ?? null, input.type,
          quantity, input.reference ?? null, input.reason],
      );

      // Update stock balance
      if (movementDelta !== 0) {
        await client.query(`
          INSERT INTO stock_balances (product_id, on_hand, reserved, available, updated_at)
          VALUES ($1, $2, 0, $2, NOW())
          ON CONFLICT (product_id)
          DO UPDATE SET on_hand = stock_balances.on_hand + $2,
                          available = stock_balances.on_hand + $2 - stock_balances.reserved,
                          updated_at = NOW()
        `, [input.productId, movementDelta]);
      }

      // Update batch current_quantity
      if (input.batchId && movementDelta !== 0) {
        await client.query(`
          UPDATE batches SET current_quantity = current_quantity + $1, updated_at = NOW()
          WHERE id = $2
        `, [movementDelta, input.batchId]);
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    return { id, productId: input.productId, type: input.type, quantity: Number(input.quantity), reason: input.reason };
  },

  /**
   * Create a stock reservation without asking the user for a warehouse.
   * The stock is taken from the organization's stock with available units.
   */
  async createStockReservation(id: string, orgId: string | null, input: Record<string, unknown>) {
    if (!orgId) {
      throw Object.assign(new Error('Organization scope is required for stock reservations'), {
        statusCode: 403, isOperational: true,
      });
    }
    const quantity = Number(input.quantity);
    const client = await pool.connect();
    const createdIds: string[] = [];
    try {
      await client.query('BEGIN');

      const product = await client.query<{ price: string }>(
        `SELECT price FROM products WHERE id = $1 AND organization_id = $2`,
        [input.productId, orgId],
      );
      const productRow = product.rows[0];
      if (!productRow) {
        throw Object.assign(new Error('Product not found in this organization'), {
          statusCode: 404, isOperational: true,
        });
      }
      const unitPrice =
        typeof input.unitPrice === 'string' && input.unitPrice.trim()
          ? input.unitPrice.trim()
          : productRow.price;

      const balances = await client.query<{ available: number }>(
        `SELECT available FROM stock_balances
         WHERE product_id = $1 AND available > 0
         FOR UPDATE`,
        [input.productId],
      );
      const available = balances.rows.reduce((sum, row) => sum + Number(row.available), 0);
      if (available < quantity) {
        throw Object.assign(
          new Error(`Insufficient available stock for reservation: requested ${quantity}, available ${available}`),
          { statusCode: 409, isOperational: true, code: 'insufficient_stock' },
        );
      }

      // Since we don't have warehouses, we just create one reservation row
      await client.query(
        `INSERT INTO stock_reservations
           (id, organization_id, product_id, quantity, unit_price, status)
         VALUES ($1, $2, $3, $4, $5, 'active')`,
        [id, orgId, input.productId, quantity, unitPrice],
      );
      await client.query(
        `UPDATE stock_balances
         SET reserved = reserved + $1, available = available - $1, updated_at = NOW()
         WHERE product_id = $2`,
        [quantity, input.productId],
      );
      createdIds.push(id);

      await client.query('COMMIT');
      return {
        id,
        ids: createdIds,
        productId: input.productId,
        quantity,
        unitPrice,
        total: (Number(unitPrice) * quantity).toFixed(2),
        status: 'active',
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  /** List active reservations with product names and their value. */
  async listReservations(orgId: string | null, platformAdmin: boolean) {
    const result = await pool.query(
      `SELECT r.*, p.name AS product_name, p.sku, p.unit,
              (r.quantity * r.unit_price::numeric) AS total_amount
       FROM stock_reservations r
       JOIN products p ON p.id = r.product_id
       WHERE r.status = 'active' AND ($1::boolean OR r.organization_id = $2)
       ORDER BY r.created_at DESC`,
      [platformAdmin, orgId],
    );
    return camelizeRows(result.rows);
  },

  /** List near-expiry batches. */
  async listNearExpiry(orgId: string | null, platformAdmin: boolean) {
    const result = await pool.query(
      `SELECT b.id, b.batch_number, b.expiry_date, b.current_quantity, p.name AS product_name
       FROM batches b JOIN products p ON b.product_id = p.id
       WHERE b.expiry_date < NOW() + interval '30 days' AND b.current_quantity > 0
         AND ($1::boolean OR p.organization_id = $2)
       ORDER BY b.expiry_date`,
      [platformAdmin, orgId],
    );
    return camelizeRows(result.rows);
  },

  /** FEFO allocation: allocate stock from nearest-expiry batches first. */
  async allocateFefo(orgId: string | null, input: Record<string, unknown>) {
    if (!orgId) {
      throw Object.assign(new Error('Organization scope is required for stock allocation'), {
        statusCode: 403, isOperational: true,
      });
    }
    const productId = input.productId;
    const quantityNeeded = Number(input.quantity);
    const client = await pool.connect();
    const allocations: Array<{ batchId: string; batchNumber: string; expiryDate: Date | null; quantity: number }> = [];
    try {
      await client.query('BEGIN');
      const balance = await client.query<{ available: number }>(
        `SELECT available FROM stock_balances
         WHERE product_id = $1 FOR UPDATE`,
        [productId],
      );
      const stockBalance = balance.rows[0];
      if (!stockBalance || Number(stockBalance.available) < quantityNeeded) {
        throw Object.assign(new Error('Insufficient available stock for allocation'), {
          statusCode: 409, isOperational: true, code: 'insufficient_stock',
        });
      }

      const batches = await client.query<{
        id: string;
        batch_number: string;
        expiry_date: Date | null;
        current_quantity: number;
      }>(
        `SELECT b.id, b.batch_number, b.expiry_date, b.current_quantity
         FROM batches b
         JOIN products p ON p.id = b.product_id AND p.organization_id = $2
         WHERE b.product_id = $1 AND b.current_quantity > 0
           AND b.organization_id = $2
         ORDER BY b.expiry_date ASC NULLS LAST, b.created_at ASC
         FOR UPDATE OF b`,
        [productId, orgId],
      );
      let remaining = quantityNeeded;
      for (const batch of batches.rows) {
        if (remaining <= 0) break;
        const available = Number(batch.current_quantity);
        const take = Math.min(available, remaining);
        allocations.push({
          batchId: batch.id,
          batchNumber: batch.batch_number,
          expiryDate: batch.expiry_date,
          quantity: take,
        });
        remaining -= take;
      }
      if (remaining > 0) {
        throw Object.assign(new Error(`Insufficient stock: only ${quantityNeeded - remaining} of ${quantityNeeded} available`), {
          statusCode: 409, isOperational: true, code: 'insufficient_stock',
        });
      }

      for (const alloc of allocations) {
        const movementId = randomUUID();
        await client.query(
          `INSERT INTO stock_movements (id, organization_id, product_id, batch_id, type, quantity, reference, reason)
           VALUES ($1, $2, $3, $4, 'OUT', $5, $6, $7)`,
          [movementId, orgId, productId, alloc.batchId, alloc.quantity,
            'FEFO_ALLOCATION', 'FEFO allocation'],
        );
        await client.query(
          `UPDATE stock_balances
           SET on_hand = on_hand - $1, available = available - $1, updated_at = NOW()
           WHERE product_id = $2`,
          [alloc.quantity, productId],
        );
        const batchUpdate = await client.query(
          `UPDATE batches SET current_quantity = current_quantity - $1, updated_at = NOW()
           WHERE id = $2 AND current_quantity >= $1 RETURNING id`,
          [alloc.quantity, alloc.batchId],
        );
        if (!batchUpdate.rows.length) {
          throw Object.assign(new Error('Insufficient batch stock for allocation'), {
            statusCode: 409, isOperational: true, code: 'insufficient_stock',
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

    return { allocations, totalAllocated: quantityNeeded };
  },

  /** Release a reservation. */
  async releaseReservation(reservationId: string, orgId: string | null) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const reservation = await client.query<{
        product_id: string;
        quantity: number;
      }>(
        `SELECT product_id, quantity FROM stock_reservations
         WHERE id = $1 AND organization_id = $2 AND status = 'active'
         FOR UPDATE`,
        [reservationId, orgId],
      );
      const row = reservation.rows[0];
      if (!row) {
        throw Object.assign(new Error('Reservation not found or already released'), {
          statusCode: 404, isOperational: true,
        });
      }
      await client.query(
        `UPDATE stock_reservations SET status = 'released', updated_at = NOW()
         WHERE id = $1 AND status = 'active'`,
        [reservationId],
      );
      await client.query(
        `UPDATE stock_balances
         SET reserved = reserved - $1, available = available + $1, updated_at = NOW()
         WHERE product_id = $2`,
        [row.quantity, row.product_id],
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    return { id: reservationId, status: 'released' };
  },
};