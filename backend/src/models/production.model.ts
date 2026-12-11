// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { randomUUID } from 'node:crypto';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';

export const productionModel = {
  /** List production runs for an organization. */
  async list(orgId: string | null, _userKind: string) {
    let queryStr = `SELECT * FROM production_runs WHERE 1=1`;
    const params: unknown[] = [];
    if (orgId) {
      queryStr += ` AND organization_id = $${params.length + 1}`;
      params.push(orgId);
    }
    queryStr += ` ORDER BY created_at DESC`;
    const result = await pool.query(queryStr, params);
    const rows = camelizeRows(result.rows);
    return { data: rows, items: rows, meta: { total: rows.length, page: 1, limit: rows.length } };
  },

  /** Get one production run by id. */
  async getById(id: string, orgId: string | null) {
    const result = await pool.query(
      `SELECT pr.*,
              bm.version AS bom_version,
              p.id AS finished_product_id,
              p.name AS finished_product_name,
              p.sku AS finished_product_sku,
              p.unit AS finished_product_unit,
              b.batch_number AS output_batch_number
       FROM production_runs pr
       LEFT JOIN boms bm ON bm.id = pr.bom_id
       LEFT JOIN products p ON p.id = bm.finished_product_id
       LEFT JOIN batches b ON b.id = pr.output_batch_id
       WHERE pr.id = $1 AND pr.organization_id IS NOT DISTINCT FROM $2`,
      [id, orgId],
    );
    return result.rows.length ? camelizeKeys(result.rows[0]) : null;
  },

  /** Run a production: consume inputs, create output batch, record wastage. */
  async runProduction(id: string, orgId: string | null, input: Record<string, unknown>) {
    const client = await pool.connect();
    let outputBatchId: string | undefined;
    let outputQuantity = 0;
    let wastage = 0;
    try {
      await client.query('BEGIN');

      const bomId = input.bomId;
      outputQuantity = Number(input.outputQuantity);
      wastage = Number(input.wastage ?? 0);

      // Get the BOM with its lines
      const bom = await client.query(`SELECT * FROM boms WHERE id = $1 AND organization_id = $2 AND active = true`, [bomId, orgId]);
      if (bom.rows.length === 0) throw Object.assign(new Error('BOM not found or inactive'), { statusCode: 404, isOperational: true });

      // `lines` is a JSONB column, so pg may hand back a parsed array or, if the column
      // is ever text, a JSON string. Accept both instead of calling JSON.parse on an array.
      const storedLines = bom.rows[0].lines;
      const bomLines = typeof storedLines === 'string'
        ? JSON.parse(storedLines)
        : storedLines ?? [];

      // Validate and reserve inputs from stock
      for (const line of bomLines) {
        const componentProductId = line.componentProductId;
        const requiredQuantity = Number(line.quantity) * outputQuantity;

        // Check stock balance
        const balance = await client.query(
          `SELECT on_hand, reserved, available FROM stock_balances WHERE product_id = $1 FOR UPDATE`,
          [componentProductId],
        );
        if (balance.rows.length === 0 || Number(balance.rows[0].available) < requiredQuantity) {
          throw Object.assign(new Error(`Insufficient stock for component ${componentProductId}`), {
            statusCode: 400, isOperational: true, code: 'insufficient_stock',
          });
        }

        // Consume from stock balance
        await client.query(`
          INSERT INTO stock_balances (product_id, on_hand, reserved, available, updated_at)
          VALUES ($1, $2, 0, $2, NOW())
          ON CONFLICT (product_id)
          DO UPDATE SET on_hand = stock_balances.on_hand - $2,
                          available = stock_balances.on_hand - $2 - stock_balances.reserved,
                          updated_at = NOW()
        `, [componentProductId, requiredQuantity]);

        // Record stock movement for consumption
        await client.query(
          `INSERT INTO stock_movements (id, organization_id, product_id, batch_id, type, quantity, reference, reason)
           VALUES ($1, $2, $3, NULL, 'OUT', $4, $5, $6)`,
          [randomUUID(), orgId, componentProductId, requiredQuantity, 'PRODUCTION_CONSUMPTION', 'Production input consumption'],
        );
      }

      // Record wastage as stock movement if > 0
      if (wastage > 0) {
        await client.query(
          `INSERT INTO stock_movements (id, organization_id, product_id, batch_id, type, quantity, reference, reason)
           VALUES ($1, $2, $3, NULL, 'OUT', $4, $5, $6)`,
          [randomUUID(), orgId, bom.rows[0].finished_product_id, wastage, 'PRODUCTION_WASTAGE', 'Production wastage'],
        );
      }

      // Create output batch
      outputBatchId = randomUUID();
      await client.query(
        `INSERT INTO batches (id, organization_id, product_id, batch_number, manufacturing_date, expiry_date, initial_quantity, current_quantity, created_at)
         SELECT $1, $2, p.id, $4, NOW(), p.expiry_date, $5, $5, NOW() FROM products p WHERE p.id = $3`,
        [outputBatchId, orgId, bom.rows[0].finished_product_id, `BATCH-${Date.now().toString(36).toUpperCase()}`, outputQuantity],
      );

      // Create stock movement for output
      await client.query(
        `INSERT INTO stock_movements (id, organization_id, product_id, batch_id, type, quantity, reference, reason)
         VALUES ($1, $2, $3, $4, 'IN', $5, $6, $7)`,
        [randomUUID(), orgId, bom.rows[0].finished_product_id, outputBatchId, outputQuantity, 'PRODUCTION_OUTPUT', 'Production output'],
      );

      // Update stock balance for output product
      await client.query(`
        INSERT INTO stock_balances (product_id, on_hand, reserved, available, updated_at)
        VALUES ($1, $2, 0, $2, NOW())
        ON CONFLICT (product_id)
        DO UPDATE SET on_hand = stock_balances.on_hand + $2,
                        available = stock_balances.on_hand + $2 - stock_balances.reserved,
                        updated_at = NOW()
      `, [bom.rows[0].finished_product_id, outputQuantity]);

      // Create production run record
      await client.query(
        `INSERT INTO production_runs (id, organization_id, bom_id, output_quantity, output_batch_id, wastage, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
        [id, orgId, bomId, outputQuantity, outputBatchId, wastage],
      );

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    return { id, outputBatchId, outputQuantity, wastage };
  },
};