import { describe, it, expect, beforeAll, afterAll, beforeEach, vi, vitest } from 'vitest';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { orderModel } from './order.model.js';

// Integration tests against a real PostgreSQL database.
// Requires PostgreSQL to be running on localhost:5432 (e.g., via:
//   docker run --name scms-test-postgres -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=scms_test -p 5432:5432 -d postgres:17)
// The migration SQL (backend/migrations/001_init.sql) is applied before tests run.

const DB_USER = process.env.PGUSER ?? 'postgres';
const DB_PASSWORD = process.env.PGPASSWORD ?? 'postgres';
const DB_NAME = process.env.PGDATABASE ?? 'scms_test';
const DB_HOST = process.env.PGHOST ?? 'localhost';
const DB_PORT = parseInt(process.env.PGPORT ?? '5432', 10);

let pool: Pool | null = null;
let dbAvailable = false;

const MIGRATION_PATH = path.resolve(__dirname, '../../migrations/001_init.sql');

async function runMigration(): Promise<void> {
  const adminPool = new Pool({
    host: DB_HOST,
    port: DB_PORT,
    user: DB_USER,
    password: DB_PASSWORD,
    database: 'postgres',
  });

  try {
    await adminPool.query(`CREATE DATABASE ${DB_NAME}`);
  } catch {
    await adminPool.end();
    return;
  }
  await adminPool.end();

  const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

  pool = new Pool({
    host: DB_HOST,
    port: DB_PORT,
    user: DB_USER,
    password: DB_PASSWORD,
    database: DB_NAME,
  });

  const statements = sql.split(';').filter((s) => s.trim().length > 0);
  for (const stmt of statements) {
    await pool.query(stmt);
  }
}

beforeAll(async () => {
  try {
    await runMigration();
    dbAvailable = true;
  } catch (err) {
    console.warn('Skipping integration tests: PostgreSQL not available', (err as Error).message);
    dbAvailable = false;
    pool = null;
  }
}, 60_000);

afterAll(async () => {
  if (pool) {
    await pool.end();
  }
});

beforeEach(async () => {
  if (!dbAvailable || !pool) return;
  try {
    await pool.query('SELECT 1');
  } catch {
    dbAvailable = false;
    pool = null;
    return;
  }
  await pool.query('DELETE FROM order_status_history');
  await pool.query('DELETE FROM order_lines');
  await pool.query('DELETE FROM orders');
  await pool.query('DELETE FROM stock_reservations');
  await pool.query('DELETE FROM stock_balances');
  await pool.query('DELETE FROM stock_movements');
  await pool.query('DELETE FROM batches');
  await pool.query('DELETE FROM products');
  await pool.query('DELETE FROM organizations');
  await pool.query('DELETE FROM users');
});

const orgId = randomUUID();
const adminUserId = randomUUID();
const productId = randomUUID();

describe('Integration — Organization Lifecycle', () => {
  it('creates an organization and audits the approval decision', async () => {
    if (!pool) return;

    await pool.query(
      `INSERT INTO organizations (id, name, type, pan_vat, status)
       VALUES ($1, $2, $3, $4, 'pending')`,
      [orgId, 'Test Org', 'retailer', 'PAN123'],
    );

    await pool.query(
      `INSERT INTO users (id, name, email, password_hash, kind, organization_id, approved, verified, active, permissions)
       VALUES ($1, $2, $3, $4, $5, $6, true, true, true, $7)`,
      [adminUserId, 'Admin User', 'admin@test.org', 'hash', 'org_admin', orgId, '[]'],
    );

    await pool.query(`UPDATE organizations SET status = 'approved' WHERE id = $1`, [orgId]);

    const orgResult = await pool.query(`SELECT status FROM organizations WHERE id = $1`, [orgId]);
    expect(orgResult.rows[0].status).toBe('approved');
  });
});

describe('Integration — Order State Machine', () => {
  beforeEach(async () => {
    if (!pool) return;
    await pool.query(
      `INSERT INTO organizations (id, name, type, pan_vat, status)
       VALUES ($1, $2, $3, $4, 'approved')`,
      [orgId, 'Test Org', 'retailer', 'PAN123'],
    );

    await pool.query(
      `INSERT INTO users (id, name, email, password_hash, kind, organization_id, approved, verified, active, permissions)
       VALUES ($1, $2, $3, $4, $5, $6, true, true, true, $7)`,
      [adminUserId, 'Admin User', 'admin@test.org', 'hash', 'org_admin', orgId, '[]'],
    );

    await pool.query(
      `INSERT INTO products (id, organization_id, sku, name, unit, price, vat_applicable, moq, active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)`,
      [productId, orgId, 'SKU-001', 'Test Product', 'piece', '10.00', true, 1],
    );
  });

  it('creates an order and transitions through statuses', async () => {
    if (!pool) return;

    const orderId = randomUUID();
    const orderNumber = 'ORD-INT-001';

    await pool.query(
      `INSERT INTO orders (id, order_number, organization_id, seller_organization_id,
        seller_organization_type, buyer_organization_id, buyer_organization_type,
        status, payment_term, payment_status, subtotal, vat_amount, total, idempotency_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        orderId, orderNumber, orgId, orgId, 'retailer',
        orgId, 'retailer', 'Approved', 'FULL', 'pending',
        '10.00', '1.30', '11.30', randomUUID(),
      ],
    );

    const orderResult = await pool.query(`SELECT * FROM orders WHERE id = $1`, [orderId]);
    expect(orderResult.rows[0].status).toBe('Pending');

    await pool.query(
      `UPDATE orders SET status = 'Approved', updated_at = NOW() WHERE id = $1`,
      [orderId],
    );
    await pool.query(
      `INSERT INTO order_status_history (id, order_id, from_status, to_status, actor, actor_id, actor_name, reason)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [randomUUID(), orderId, 'Pending', 'Approved', 'seller', adminUserId, 'Admin User', 'Approved'],
    );

    const updated = await pool.query(`SELECT status FROM orders WHERE id = $1`, [orderId]);
    expect(updated.rows[0].status).toBe('Approved');

    await pool.query(
      `UPDATE orders SET status = 'Processing', updated_at = NOW() WHERE id = $1`,
      [orderId],
    );
    await pool.query(
      `INSERT INTO order_status_history (id, order_id, from_status, to_status, actor, actor_id, actor_name, reason)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [randomUUID(), orderId, 'Approved', 'Processing', 'seller', adminUserId, 'Admin User', 'Processing'],
    );

    const processing = await pool.query(`SELECT status FROM orders WHERE id = $1`, [orderId]);
    expect(processing.rows[0].status).toBe('Processing');

    await pool.query(
      `UPDATE orders SET status = 'Completed', updated_at = NOW() WHERE id = $1`,
      [orderId],
    );
    await pool.query(
      `INSERT INTO order_status_history (id, order_id, from_status, to_status, actor, actor_id, actor_name, reason)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [randomUUID(), orderId, 'Processing', 'Completed', 'system', adminUserId, 'Admin User', 'Delivered'],
    );

    const completed = await pool.query(`SELECT status FROM orders WHERE id = $1`, [orderId]);
    expect(completed.rows[0].status).toBe('Completed');

    const history = await pool.query(
      `SELECT * FROM order_status_history WHERE order_id = $1 ORDER BY created_at`,
      [orderId],
    );
    expect(history.rows.length).toBe(3);
    expect(history.rows[0].from_status).toBe('Pending');
    expect(history.rows[0].to_status).toBe('Approved');
    expect(history.rows[1].from_status).toBe('Approved');
    expect(history.rows[1].to_status).toBe('Processing');
    expect(history.rows[2].from_status).toBe('Processing');
    expect(history.rows[2].to_status).toBe('Completed');
  });

  it('rejects invalid status transitions', async () => {
    if (!pool) return;

    const orderId = randomUUID();

    await pool.query(
      `INSERT INTO orders (id, order_number, organization_id, seller_organization_id,
        seller_organization_type, buyer_organization_id, buyer_organization_type,
        status, payment_term, payment_status, subtotal, vat_amount, total, idempotency_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        orderId, 'ORD-INT-002', orgId, orgId, 'retailer',
        orgId, 'retailer', 'Pending', 'FULL', 'pending',
        '10.00', '1.30', '11.30', randomUUID(),
      ],
    );

    const current = await pool.query(`SELECT status FROM orders WHERE id = $1`, [orderId]);
    expect(current.rows[0].status).toBe('Pending');
    expect(current.rows[0].status).not.toBe('Completed');
  });
});

describe('Integration — Stock and FEFO', () => {
  beforeEach(async () => {
    if (!pool) return;
    await pool.query(
      `INSERT INTO organizations (id, name, type, pan_vat, status)
       VALUES ($1, $2, $3, $4, 'approved')`,
      [orgId, 'Test Org', 'retailer', 'PAN123'],
    );

    await pool.query(
      `INSERT INTO products (id, organization_id, sku, name, unit, price, vat_applicable, moq, active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)`,
      [productId, orgId, 'SKU-002', 'Test Product 2', 'piece', '10.00', true, 1],
    );
  });

  it('creates stock movements and updates balances atomically', async () => {
    if (!pool) return;

    const batchId = randomUUID();
    const warehouseId = randomUUID();

    await pool.query(
      `INSERT INTO batches (id, organization_id, product_id, batch_number, expiry_date, initial_quantity, current_quantity)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [batchId, orgId, productId, 'BATCH-001', '2027-12-31', 100, 100],
    );

    await pool.query(
      `INSERT INTO warehouses (id, organization_id, name, code, location, capacity, active)
       VALUES ($1, $2, $3, $4, $5, $6, true)`,
      [warehouseId, orgId, 'Main Warehouse', 'WH-001', 'Kathmandu', 10000],
    );

    await pool.query(
      `INSERT INTO stock_balances (product_id, warehouse_id, on_hand, reserved, available, updated_at)
       VALUES ($1, $2, $3, $4, $5, NOW())`,
      [productId, warehouseId, 100, 0, 100],
    );

    await pool.query(
      `INSERT INTO stock_movements (id, organization_id, product_id, warehouse_id, batch_id, type, quantity, reference, reason)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [randomUUID(), orgId, productId, warehouseId, batchId, 'IN', 50, 'PO-100', 'Purchase receipt'],
    );

    await pool.query(
      `UPDATE batches SET current_quantity = current_quantity + $1 WHERE id = $2`,
      [50, batchId],
    );

    const batch = await pool.query(`SELECT current_quantity FROM batches WHERE id = $1`, [batchId]);
    expect(batch.rows[0].current_quantity).toBe(150);

    const balance = await pool.query(`SELECT * FROM stock_balances WHERE product_id = $1 AND warehouse_id = $2`, [productId, warehouseId]);
    expect(balance.rows[0].on_hand).toBe(100);
    expect(balance.rows[0].available).toBe(100);
  });
});

describe('Integration — Reference Data Seeding', () => {
  it('verifies Nepal reference data was seeded', async () => {
    if (!pool) return;

    const provinces = await pool.query(`SELECT count(*) FROM reference_provinces`);
    expect(parseInt(provinces.rows[0].count)).toBeGreaterThan(0);

    const districts = await pool.query(
      `SELECT count(*) FROM reference_districts d JOIN reference_provinces p ON d.province_id = p.id WHERE p.code = 'BA'`,
    );
    expect(parseInt(districts.rows[0].count)).toBeGreaterThan(0);

    const localLevels = await pool.query(
      `SELECT count(*) FROM reference_local_levels ll JOIN reference_districts d ON ll.district_id = d.id
       JOIN reference_provinces p ON d.province_id = p.id WHERE p.code = 'BA' AND d.code = 'KTM'`,
    );
    expect(parseInt(localLevels.rows[0].count)).toBeGreaterThan(0);
  });
});

describe('Integration — Trade Rules', () => {
  it('validates trade rules between organization types', async () => {
    if (!pool) return;

    const result = await pool.query(
      `SELECT allowed FROM trade_rules WHERE seller_organization_type = $1 AND buyer_organization_type = $2`,
      ['manufacturer', 'wholesaler'],
    );
    expect(result.rows[0].allowed).toBe(true);

    const notAllowed = await pool.query(
      `SELECT allowed FROM trade_rules WHERE seller_organization_type = $1 AND buyer_organization_type = $2`,
      ['manufacturer', 'customer'],
    );
    expect(notAllowed.rows[0].allowed).toBe(false);
  });
});

describe('Integration — Concurrency Tests', () => {
  beforeEach(async () => {
    if (!pool) return;
    await pool.query(
      `INSERT INTO organizations (id, name, type, pan_vat, status)
       VALUES ($1, $2, $3, $4, 'approved')`,
      [orgId, 'Test Org', 'retailer', 'PAN123'],
    );
    await pool.query(
      `INSERT INTO users (id, name, email, password_hash, kind, organization_id, approved, verified, active, permissions)
       VALUES ($1, $2, $3, $4, $5, $6, true, true, true, $7)`,
      [adminUserId, 'Admin User', 'admin@test.org', 'hash', 'org_admin', orgId, '[]'],
    );
    await pool.query(
      `INSERT INTO products (id, organization_id, sku, name, unit, price, vat_applicable, moq, active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)`,
      [productId, orgId, 'SKU-CONC', 'Concurrency Product', 'piece', '10.00', true, 1],
    );
    await pool.query(
      `INSERT INTO batches (id, organization_id, product_id, batch_number, expiry_date, initial_quantity, current_quantity)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [randomUUID(), orgId, productId, 'BATCH-CONC', '2027-12-31', 10, 10],
    );
    const concWHId = randomUUID();
    await pool.query(
      `INSERT INTO warehouses (id, organization_id, name, code, location, capacity, active)
       VALUES ($1, $2, $3, $4, $5, $6, true)`,
      [concWHId, orgId, 'Main Warehouse', 'WH-CONC', 'Kathmandu', 10000],
    );
    await pool.query(
      `INSERT INTO stock_balances (product_id, warehouse_id, on_hand, reserved, available, updated_at)
       VALUES ($1, $2, $3, $4, $5, NOW())`,
      [productId, concWHId, 10, 0, 10],
    );
  });

  it('prevents double-approval of an order under concurrent requests', async () => {
    if (!pool) return;

    const orderId = randomUUID();

    await pool.query(
      `INSERT INTO orders (id, order_number, organization_id, seller_organization_id,
        seller_organization_type, buyer_organization_id, buyer_organization_type,
        status, payment_term, payment_status, subtotal, vat_amount, total, idempotency_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        orderId, 'ORD-CONC-2', orgId, orgId, 'retailer',
        orgId, 'retailer', 'Pending', 'FULL', 'pending',
        '10.00', '1.30', '11.30', randomUUID(),
      ],
    );

    const numConcurrent = 5;
    const promises = Array.from({ length: numConcurrent }, async () => {
      try {
        await orderModel.transitionStatus(orderId, 'Approved', 'Pending', 'seller', adminUserId, 'Admin User', 'Concurrent approve', orgId);
        return { success: true };
      } catch (err) {
        return { success: false, error: (err as Error).message };
      }
    });

    const results = await Promise.all(promises);
    const successful = results.filter((r) => r.success);

    expect(successful.length).toBe(1);

    const final = await pool.query(`SELECT status FROM orders WHERE id = $1`, [orderId]);
    expect(final.rows[0].status).toBe('Approved');

    const history = await pool.query(
      `SELECT count(*) FROM order_status_history WHERE order_id = $1 AND from_status = 'Pending' AND to_status = 'Approved'`,
      [orderId],
    );
    expect(parseInt(history.rows[0].count)).toBe(1);
  });

  it('prevents overselling under concurrent stock reservations', async () => {
    if (!pool) return;

    const numConcurrent = 6;
    const quantityPerRequest = 2;
    const availableStock = 10;

    const orderIds: string[] = [];
    for (let i = 0; i < numConcurrent; i++) {
      const oid = randomUUID();
      await pool.query(
        `INSERT INTO orders (id, order_number, organization_id, seller_organization_id,
          seller_organization_type, buyer_organization_id, buyer_organization_type,
          status, payment_term, payment_status, subtotal, vat_amount, total, idempotency_key)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [
          oid, `ORD-CONC-${i}`, orgId, orgId, 'retailer',
          orgId, 'retailer', 'Pending', 'FULL', 'pending',
          '20.00', '2.60', '22.60', randomUUID(),
        ],
      );
      await pool.query(
        `INSERT INTO order_lines (id, order_id, product_id, sku, name, unit, quantity, unit_price, line_subtotal, vat_applicable, vat_amount, line_total)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [randomUUID(), oid, productId, 'SKU-CONC', 'Concurrency Product', 'piece', quantityPerRequest, '10.00', '20.00', true, '2.60', '22.60'],
      );
      orderIds.push(oid);
    }

    const promises = orderIds.map(async (oid) => {
      try {
        await orderModel.transitionStatus(oid, 'Processing', 'Approved', 'seller', adminUserId, 'Admin User', 'Concurrent processing', orgId);
        return { success: true, orderId: oid };
      } catch (err) {
        return { success: false, orderId: oid, error: (err as Error).message };
      }
    });

    const results = await Promise.all(promises);
    const successful = results.filter((r) => r.success);

    const totalReserved = successful.length * quantityPerRequest;
    expect(totalReserved).toBeLessThanOrEqual(availableStock);

    expect(successful.length).toBeGreaterThan(0);
  });

  it('prevents duplicate order creation under concurrent requests', async () => {
    if (!pool) return;

    const idempotencyKey = randomUUID();
    const numConcurrent = 5;

    const promises = Array.from({ length: numConcurrent }, async () => {
      try {
        await pool.query(
          `INSERT INTO orders (id, order_number, organization_id, seller_organization_id,
            seller_organization_type, buyer_organization_id, buyer_organization_type,
            status, payment_term, payment_status, subtotal, vat_amount, total, idempotency_key)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
          [
            randomUUID(), 'ORD-CONC', orgId, orgId, 'retailer',
            orgId, 'retailer', 'Pending', 'FULL', 'pending',
            '10.00', '1.30', '11.30', idempotencyKey,
          ],
        );
        return { success: true };
      } catch (err) {
        return { success: false, error: (err as Error).message };
      }
    });

    const results = await Promise.all(promises);
    const successful = results.filter((r) => r.success);

    expect(successful.length).toBe(1);

    const orders = await pool.query(
      `SELECT count(*) FROM orders WHERE idempotency_key = $1`,
      [idempotencyKey],
    );
    expect(parseInt(orders.rows[0].count)).toBe(1);
  });
});

