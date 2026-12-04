// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';

export const inventoryModel = {
  /** List warehouses. */
  async listWarehouses(orgId: string | null, platformAdmin: boolean) {
    const result = await pool.query(
      `SELECT * FROM warehouses WHERE $1::boolean OR organization_id = $2 ORDER BY name`,
      [platformAdmin, orgId],
    );
    return camelizeRows(result.rows);
  },

  /** Create a warehouse. */
  async createWarehouse(id: string, orgId: string | null, input: Record<string, unknown>) {
    if (!orgId) {
      throw Object.assign(new Error('Organization scope is required to create a warehouse'), {
        statusCode: 403, isOperational: true,
      });
    }
    await pool.query(
      `INSERT INTO warehouses (id, organization_id, name, code, location, capacity, active)
       VALUES ($1, $2, $3, $4, $5, $6, true)`,
      [id, orgId, input.name, input.code, input.location ?? null, input.capacity ?? null],
    );
    return { id, name: input.name, code: input.code, location: input.location,
      capacity: input.capacity, active: true };
  },

  /** Get one warehouse by id. */
  async getWarehouse(id: string, orgId: string | null, platformAdmin: boolean) {
    const result = await pool.query(
      `SELECT * FROM warehouses WHERE id = $1 AND ($2::boolean OR organization_id = $3)`,
      [id, platformAdmin, orgId],
    );
    return result.rows.length ? camelizeKeys(result.rows[0]) : null;
  },

  /** List stock movements. */
  async listStockMovements(orgId: string | null, platformAdmin: boolean) {
    const result = await pool.query(
      `SELECT * FROM stock_movements
       WHERE $1::boolean OR organization_id = $2
       ORDER BY created_at DESC LIMIT 100`,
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
        COUNT(DISTINCT sb.product_id) as product_count,
        COALESCE(SUM(sb.on_hand), 0) as total_on_hand,
        COALESCE(SUM(sb.reserved), 0) as total_reserved,
        COALESCE(SUM(sb.available), 0) as total_available
      FROM stock_balances sb
      JOIN warehouses w ON w.id = sb.warehouse_id
      WHERE $1::boolean OR w.organization_id = $2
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

  /** List stock balances. */
  async listStockBalances(orgId: string | null, platformAdmin: boolean) {
    const result = await pool.query(
      `SELECT sb.* FROM stock_balances sb
       JOIN warehouses w ON w.id = sb.warehouse_id
       WHERE $1::boolean OR w.organization_id = $2
       ORDER BY sb.product_id, sb.warehouse_id`,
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
         JOIN warehouses w ON w.id = $2 AND w.organization_id = $3
         WHERE p.id = $1 AND p.organization_id = $3
           AND ($4::uuid IS NULL OR EXISTS (
             SELECT 1 FROM batches b
             WHERE b.id = $4 AND b.product_id = p.id AND b.organization_id = $3
           ))`,
        [input.productId, input.warehouseId, orgId, input.batchId ?? null],
      );
      if (ownership.rows.length === 0) {
        throw Object.assign(new Error('Product, batch, or warehouse not found in this organization'), {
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
           WHERE product_id = $1 AND warehouse_id = $2 FOR UPDATE`,
          [input.productId, input.warehouseId],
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
        `INSERT INTO stock_movements (id, organization_id, product_id, warehouse_id, batch_id, type, quantity, reference, reason)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [id, orgId, input.productId, input.warehouseId, input.batchId ?? null, input.type,
          quantity, input.reference ?? null, input.reason],
      );

      // Update stock balance
      if (movementDelta !== 0) {
        await client.query(`
          INSERT INTO stock_balances (product_id, warehouse_id, on_hand, reserved, available, updated_at)
          VALUES ($1, $2, $3, 0, $3, NOW())
          ON CONFLICT (product_id, warehouse_id)
          DO UPDATE SET on_hand = stock_balances.on_hand + $3,
                          available = stock_balances.on_hand + $3 - stock_balances.reserved,
                          updated_at = NOW()
        `, [input.productId, input.warehouseId, movementDelta]);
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

    return { id, productId: input.productId, warehouseId: input.warehouseId,
      type: input.type, quantity: Number(input.quantity), reason: input.reason };
  },

  /** Create a stock reservation. */
  async createStockReservation(id: string, orgId: string | null, input: Record<string, unknown>) {
    if (!orgId) {
      throw Object.assign(new Error('Organization scope is required for stock reservations'), {
        statusCode: 403, isOperational: true,
      });
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const ownership = await client.query(
        `SELECT p.id FROM products p
         JOIN warehouses w ON w.id = $3 AND w.organization_id = $1
         WHERE p.id = $2 AND p.organization_id = $1`,
        [orgId, input.productId, input.warehouseId],
      );
      if (!ownership.rows.length) {
        throw Object.assign(new Error('Product or warehouse not found in this organization'), {
          statusCode: 404, isOperational: true,
        });
      }
      const balance = await client.query<{ available: number }>(
        `SELECT available FROM stock_balances
         WHERE product_id = $1 AND warehouse_id = $2 FOR UPDATE`,
        [input.productId, input.warehouseId],
      );
      const stockBalance = balance.rows[0];
      if (!stockBalance || Number(stockBalance.available) < Number(input.quantity)) {
        throw Object.assign(new Error('Insufficient available stock for reservation'), {
          statusCode: 409, isOperational: true, code: 'insufficient_stock',
        });
      }
      await client.query(
        `INSERT INTO stock_reservations (id, organization_id, product_id, warehouse_id, quantity, status)
         VALUES ($1, $2, $3, $4, $5, 'active')`,
        [id, orgId, input.productId, input.warehouseId, input.quantity],
      );
      await client.query(
        `UPDATE stock_balances
         SET reserved = reserved + $1, available = available - $1, updated_at = NOW()
         WHERE product_id = $2 AND warehouse_id = $3`,
        [input.quantity, input.productId, input.warehouseId],
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    return { id, productId: input.productId, quantity: input.quantity, status: 'active' };
  },

  /** List active reservations. */
  async listReservations(orgId: string | null, platformAdmin: boolean) {
    const result = await pool.query(
      `SELECT * FROM stock_reservations
       WHERE status = 'active' AND ($1::boolean OR organization_id = $2)
       ORDER BY created_at DESC`,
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

  /** Transfer stock between warehouses. */
  async transferStock(id: string, orgId: string | null, input: Record<string, unknown>) {
    const quantity = Number(input.quantity);
    if (!orgId) {
      throw Object.assign(new Error('Organization scope is required for stock transfers'), {
        statusCode: 403, isOperational: true,
      });
    }
    if (!Number.isSafeInteger(quantity) || quantity <= 0 || input.fromWarehouseId === input.toWarehouseId) {
      throw Object.assign(new Error('Invalid stock transfer'), { statusCode: 400, isOperational: true });
    }
    const inboundId = randomUUID();
    const reference = typeof input.reference === 'string' && input.reference ? input.reference : id;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const ownership = await client.query<{ id: string }>(
        `SELECT p.id
         FROM products p
         JOIN warehouses source ON source.id = $3 AND source.organization_id = $2
         JOIN warehouses destination ON destination.id = $4 AND destination.organization_id = $2
         WHERE p.id = $1 AND p.organization_id = $2 AND p.active = true
           AND ($5::uuid IS NULL OR EXISTS (
             SELECT 1 FROM batches b
             WHERE b.id = $5 AND b.product_id = p.id AND b.organization_id = $2
           ))`,
        [input.productId, orgId, input.fromWarehouseId, input.toWarehouseId, input.batchId ?? null],
      );
      if (ownership.rows.length === 0) {
        throw Object.assign(new Error('Product, batch, or warehouse not found in this organization'), {
          statusCode: 404, isOperational: true,
        });
      }

      const balance = await client.query<{ on_hand: number; reserved: number }>(
        `SELECT on_hand, reserved FROM stock_balances
         WHERE product_id = $1 AND warehouse_id = $2 FOR UPDATE`,
        [input.productId, input.fromWarehouseId],
      );
      const sourceBalance = balance.rows[0];
      const available = sourceBalance
        ? Number(sourceBalance.on_hand) - Number(sourceBalance.reserved)
        : 0;
      if (available < quantity) {
        throw Object.assign(new Error('Insufficient available stock for transfer'), {
          statusCode: 409, isOperational: true, code: 'insufficient_stock',
        });
      }

      // Create OUT movement at source warehouse
      await client.query(
        `INSERT INTO stock_movements (id, organization_id, product_id, warehouse_id, batch_id, type, quantity, reference, reason)
         VALUES ($1, $2, $3, $4, $5, 'OUT', $6, $7, $8)`,
        [id, orgId, input.productId, input.fromWarehouseId, input.batchId ?? null, quantity,
          reference, input.reason],
      );

      // Create IN movement at destination warehouse
      await client.query(
        `INSERT INTO stock_movements (id, organization_id, product_id, warehouse_id, batch_id, type, quantity, reference, reason)
         VALUES ($1, $2, $3, $4, $5, 'IN', $6, $7, $8)`,
        [inboundId, orgId, input.productId, input.toWarehouseId, input.batchId ?? null, quantity,
          reference, input.reason],
      );

      await client.query(
        `INSERT INTO stock_transfers (id, organization_id, outbound_movement_id, inbound_movement_id, reference)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, orgId, id, inboundId, reference],
      );

      // Update balances
      await client.query(`
        INSERT INTO stock_balances (product_id, warehouse_id, on_hand, reserved, available, updated_at)
        VALUES ($1, $2, $3, 0, $3, NOW())
        ON CONFLICT (product_id, warehouse_id)
        DO UPDATE SET on_hand = stock_balances.on_hand - $3,
                        available = stock_balances.on_hand - $3 - stock_balances.reserved,
                        updated_at = NOW()
      `, [input.productId, input.fromWarehouseId, quantity]);

      await client.query(`
        INSERT INTO stock_balances (product_id, warehouse_id, on_hand, reserved, available, updated_at)
        VALUES ($1, $2, $3, 0, $3, NOW())
        ON CONFLICT (product_id, warehouse_id)
        DO UPDATE SET on_hand = stock_balances.on_hand + $3,
                        available = stock_balances.on_hand + $3 - stock_balances.reserved,
                        updated_at = NOW()
      `, [input.productId, input.toWarehouseId, quantity]);

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    return {
      id,
      productId: input.productId,
      quantity,
      fromWarehouseId: input.fromWarehouseId,
      toWarehouseId: input.toWarehouseId,
      reference,
      outbound: { id },
      inbound: { id: inboundId },
    };
  },

  /** List recorded stock transfers for one organization. */
  async listStockTransfers(orgId: string | null, platformAdmin: boolean) {
    const result = await pool.query(
      `SELECT json_build_object('id', outbound_movement_id) AS outbound,
              json_build_object('id', inbound_movement_id) AS inbound,
              reference
       FROM stock_transfers
       WHERE $1::boolean OR organization_id = $2
       ORDER BY created_at DESC
       LIMIT 100`,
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
    const warehouseId = input.warehouseId;
    const quantityNeeded = Number(input.quantity);
    const client = await pool.connect();
    const allocations: Array<{ batchId: string; batchNumber: string; expiryDate: Date | null; quantity: number }> = [];
    try {
      await client.query('BEGIN');
      const balance = await client.query<{ available: number }>(
        `SELECT available FROM stock_balances
         WHERE product_id = $1 AND warehouse_id = $2 FOR UPDATE`,
        [productId, warehouseId],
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
         JOIN warehouses w ON w.id = $3 AND w.organization_id = $2
         WHERE b.product_id = $1 AND b.current_quantity > 0
           AND b.organization_id = $2
         ORDER BY b.expiry_date ASC NULLS LAST, b.created_at ASC
         FOR UPDATE OF b`,
        [productId, orgId, warehouseId],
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
          `INSERT INTO stock_movements (id, organization_id, product_id, warehouse_id, batch_id, type, quantity, reference, reason)
           VALUES ($1, $2, $3, $4, $5, 'OUT', $6, $7, $8)`,
          [movementId, orgId, productId, warehouseId, alloc.batchId, alloc.quantity,
            'FEFO_ALLOCATION', 'FEFO allocation'],
        );
        await client.query(
          `UPDATE stock_balances
           SET on_hand = on_hand - $1, available = available - $1, updated_at = NOW()
           WHERE product_id = $2 AND warehouse_id = $3`,
          [alloc.quantity, productId, warehouseId],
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
        warehouse_id: string | null;
        quantity: number;
      }>(
        `SELECT product_id, warehouse_id, quantity FROM stock_reservations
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
      if (row.warehouse_id) {
        await client.query(
          `UPDATE stock_balances
           SET reserved = reserved - $1, available = available + $1, updated_at = NOW()
           WHERE product_id = $2 AND warehouse_id = $3`,
          [row.quantity, row.product_id, row.warehouse_id],
        );
      }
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

import { randomUUID } from 'node:crypto';

