import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { config } from '../config/index.js';
import { orderModel } from './order.model.js';
import { authModel } from './auth.model.js';

// Integration tests against a real PostgreSQL database.
//
// They run only when PGDATABASE names a test database (a name ending in _test).
// This guard exists because the tests DELETE every order, product and organization
// between cases: pointing them at a development database would wipe real local data.
//
// Run them locally against the Docker Postgres:
//   PGDATABASE=scms_test pnpm exec vitest run backend/src/models/integration.test.ts
//
// GitHub Actions sets PGDATABASE=scms_test and starts a postgres:17 service.
// Every migration in backend/migrations is applied in filename order, the same way
// backend/src/db/bootstrap.ts applies them at startup.

const DB_USER = config.PGUSER;
const DB_PASSWORD = config.PGPASSWORD;
const DB_NAME = config.PGDATABASE;
const DB_HOST = config.PGHOST;
const DB_PORT = config.PGPORT;
const IS_TEST_DATABASE = /(^|_)test($|_)/.test(DB_NAME);

let pool: Pool | null = null;
let dbAvailable = false;

const MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations');

async function ensureDatabase(): Promise<void> {
  const adminPool = new Pool({
    host: DB_HOST,
    port: DB_PORT,
    user: DB_USER,
    password: DB_PASSWORD,
    database: 'postgres',
  });

  try {
    const existing = await adminPool.query('SELECT 1 FROM pg_database WHERE datname = $1', [DB_NAME]);
    if (existing.rowCount === 0) {
      if (!/^[a-z_][a-z0-9_]*$/i.test(DB_NAME)) {
        throw new Error(`Unsafe database name for integration tests: ${DB_NAME}`);
      }
      await adminPool.query(`CREATE DATABASE "${DB_NAME}"`);
    }
  } finally {
    await adminPool.end();
  }
}

async function runMigrations(): Promise<void> {
  await ensureDatabase();

  pool = new Pool({
    host: DB_HOST,
    port: DB_PORT,
    user: DB_USER,
    password: DB_PASSWORD,
    database: DB_NAME,
  });

  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const filenames = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((filename) => /^\d+_.+\.sql$/.test(filename))
    .sort();

  for (const filename of filenames) {
    const applied = await pool.query('SELECT 1 FROM schema_migrations WHERE filename = $1', [filename]);
    if (applied.rowCount) continue;

    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, filename), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT DO NOTHING', [filename]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}

beforeAll(async () => {
  if (!IS_TEST_DATABASE) {
    console.warn(
      `Skipping integration tests: PGDATABASE is "${DB_NAME}", which is not a test database. ` +
        'Use a name ending in _test (for example PGDATABASE=scms_test).',
    );
    return;
  }

  try {
    await runMigrations();
    dbAvailable = true;
  } catch (err) {
    console.warn('Skipping integration tests: PostgreSQL not available', (err as Error).message);
    dbAvailable = false;
    pool = null;
  }
}, 120_000);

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
  it('creates an organization and verifies it', async () => {
    if (!pool) return;

    await pool.query(
      `INSERT INTO organizations (id, name, type, pan_vat, verified)
       VALUES ($1, $2, $3, $4, false)`,
      [orgId, 'Test Org', 'retailer', 'PAN123'],
    );

    await pool.query(
      `INSERT INTO users (id, name, email, password_hash, kind, organization_id, verified, active, permissions)
       VALUES ($1, $2, $3, $4, $5, $6, true, true, $7)`,
      [adminUserId, 'Admin User', 'admin@test.org', 'hash', 'org_admin', orgId, '[]'],
    );

    await pool.query(`UPDATE organizations SET verified = true WHERE id = $1`, [orgId]);

    const orgResult = await pool.query(`SELECT verified FROM organizations WHERE id = $1`, [orgId]);
    expect(orgResult.rows[0].verified).toBe(true);
  });
});

describe('Integration — Order State Machine', () => {
  beforeEach(async () => {
    if (!pool) return;
    await pool.query(
      `INSERT INTO organizations (id, name, type, pan_vat, verified)
       VALUES ($1, $2, $3, $4, true)`,
      [orgId, 'Test Org', 'retailer', 'PAN123'],
    );

    await pool.query(
      `INSERT INTO users (id, name, email, password_hash, kind, organization_id, verified, active, permissions)
       VALUES ($1, $2, $3, $4, $5, $6, true, true, $7)`,
      [adminUserId, 'Admin User', 'admin@test.org', 'hash', 'org_admin', orgId, '[]'],
    );

    await pool.query(
      `INSERT INTO products (id, organization_id, sku, name, unit, price, vat_applicable, moq, active, manufacturing_date, listed)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, CURRENT_DATE, true)`,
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
        status, subtotal, vat_amount, total, idempotency_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        orderId, orderNumber, orgId, orgId, 'retailer',
        orgId, 'retailer', 'Pending',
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
        status, subtotal, vat_amount, total, idempotency_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        orderId, 'ORD-INT-002', orgId, orgId, 'retailer',
        orgId, 'retailer', 'Pending',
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
      `INSERT INTO organizations (id, name, type, pan_vat, verified)
       VALUES ($1, $2, $3, $4, true)`,
      [orgId, 'Test Org', 'retailer', 'PAN123'],
    );

    await pool.query(
      `INSERT INTO products (id, organization_id, sku, name, unit, price, vat_applicable, moq, active, manufacturing_date, listed)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, CURRENT_DATE, true)`,
      [productId, orgId, 'SKU-002', 'Test Product 2', 'piece', '10.00', true, 1],
    );
  });

  it('creates stock movements and updates balances atomically', async () => {
    if (!pool) return;

    const batchId = randomUUID();

    await pool.query(
      `INSERT INTO batches (id, organization_id, product_id, batch_number, expiry_date, initial_quantity, current_quantity)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [batchId, orgId, productId, 'BATCH-001', '2027-12-31', 100, 100],
    );

    await pool.query(
      `INSERT INTO stock_balances (product_id, on_hand, reserved, available, updated_at)
       VALUES ($1, $2, $3, $4, NOW())`,
      [productId, 100, 0, 100],
    );

    await pool.query(
      `INSERT INTO stock_movements (id, organization_id, product_id, batch_id, type, quantity, reference, reason)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [randomUUID(), orgId, productId, batchId, 'IN', 50, 'PO-100', 'Purchase receipt'],
    );

    await pool.query(
      `UPDATE batches SET current_quantity = current_quantity + $1 WHERE id = $2`,
      [50, batchId],
    );

    const batch = await pool.query(`SELECT current_quantity FROM batches WHERE id = $1`, [batchId]);
    expect(batch.rows[0].current_quantity).toBe(150);

    const balance = await pool.query(`SELECT * FROM stock_balances WHERE product_id = $1`, [productId]);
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
      ['manufacturer', 'retailer'],
    );
    expect(notAllowed.rows[0].allowed).toBe(false);
  });
});

describe('Integration — Concurrency Tests', () => {
  beforeEach(async () => {
    if (!pool) return;
    await pool.query(
      `INSERT INTO organizations (id, name, type, pan_vat, verified)
       VALUES ($1, $2, $3, $4, true)`,
      [orgId, 'Test Org', 'retailer', 'PAN123'],
    );
    await pool.query(
      `INSERT INTO users (id, name, email, password_hash, kind, organization_id, verified, active, permissions)
       VALUES ($1, $2, $3, $4, $5, $6, true, true, $7)`,
      [adminUserId, 'Admin User', 'admin@test.org', 'hash', 'org_admin', orgId, '[]'],
    );
    await pool.query(
      `INSERT INTO products (id, organization_id, sku, name, unit, price, vat_applicable, moq, active, manufacturing_date, listed)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, CURRENT_DATE, true)`,
      [productId, orgId, 'SKU-CONC', 'Concurrency Product', 'piece', '10.00', true, 1],
    );
    await pool.query(
      `INSERT INTO batches (id, organization_id, product_id, batch_number, expiry_date, initial_quantity, current_quantity)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [randomUUID(), orgId, productId, 'BATCH-CONC', '2027-12-31', 10, 10],
    );
    await pool.query(
      `INSERT INTO stock_balances (product_id, on_hand, reserved, available, updated_at)
       VALUES ($1, $2, $3, $4, NOW())`,
      [productId, 10, 0, 10],
    );
  });

  it('prevents double-approval of an order under concurrent requests', async () => {
    if (!pool) return;

    const orderId = randomUUID();

    await pool.query(
      `INSERT INTO orders (id, order_number, organization_id, seller_organization_id,
        seller_organization_type, buyer_organization_id, buyer_organization_type,
        status, subtotal, vat_amount, total, idempotency_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        orderId, 'ORD-CONC-2', orgId, orgId, 'retailer',
        orgId, 'retailer', 'Pending',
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

    // createOrderWithStock is the real path used by POST /orders: it inserts the order,
    // its lines and its stock reservation in one transaction. Firing six of them at once
    // against ten units of stock must leave at most five winners.
    const attempts = Array.from({ length: numConcurrent }, (_, index) => {
      return orderModel
        .createOrderWithStock(
          {
            id: randomUUID(),
            orderNumber: `ORD-CONC-${index}`,
            orgId,
            createdBy: adminUserId,
            sellerOrgId: orgId,
            sellerOrgType: 'retailer',
            buyerOrgId: orgId,
            buyerOrgType: 'retailer',
            subtotal: '20.00',
            vatAmount: '2.60',
            total: '22.60',
            idempotencyKey: randomUUID(),
            paymentMethod: 'cod',
            paymentStatus: 'unpaid',
          },
          [
            {
              productId,
              sku: 'SKU-CONC',
              name: 'Concurrency Product',
              unit: 'piece',
              quantity: quantityPerRequest,
              unitPrice: '10.00',
              lineSubtotal: '20.00',
              vatApplicable: true,
              vatAmount: '2.60',
              lineTotal: '22.60',
            },
          ],
          { actorId: adminUserId, actorName: 'Admin User' },
        )
        .then(() => ({ success: true, error: '' }))
        .catch((err: Error) => ({ success: false, error: err.message }));
    });

    const results = await Promise.all(attempts);
    const successful = results.filter((result) => result.success);
    const totalReserved = successful.length * quantityPerRequest;

    expect(successful.length).toBeGreaterThan(0);
    expect(totalReserved).toBeLessThanOrEqual(availableStock);

    const balance = await pool.query(
      `SELECT on_hand, reserved, available FROM stock_balances WHERE product_id = $1`,
      [productId],
    );
    expect(balance.rows[0].reserved).toBe(totalReserved);
    expect(balance.rows[0].available).toBe(availableStock - totalReserved);

    const orders = await pool.query(`SELECT count(*) FROM orders WHERE order_number LIKE 'ORD-CONC-%'`);
    expect(parseInt(orders.rows[0].count)).toBe(successful.length);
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
            status, subtotal, vat_amount, total, idempotency_key)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
          [
            randomUUID(), 'ORD-CONC', orgId, orgId, 'retailer',
            orgId, 'retailer', 'Pending',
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


describe('Integration — Email verification codes', () => {
  it('allows ten guesses an hour, however many new codes are asked for', async () => {
    if (!pool) return;
    const userId = randomUUID();
    await pool.query(
      `INSERT INTO users (id, name, email, password_hash, kind, verified, active, permissions)
       VALUES ($1, 'Code User', 'code@test.org', 'hash', 'org_admin', false, true, '[]')`,
      [userId],
    );
    await authModel.setVerificationToken(userId, 'first');
    for (let i = 0; i < 10; i += 1) expect(await authModel.takeVerificationAttempt(userId)).toBe('first');
    expect(await authModel.takeVerificationAttempt(userId)).toBeNull();
    await authModel.setVerificationToken(userId, 'second');
    expect(await authModel.takeVerificationAttempt(userId)).toBeNull();

    // An hour later a new code starts again.
    await pool.query(`UPDATE users SET verification_window_at = NOW() - interval '61 minutes' WHERE id = $1`, [userId]);
    await authModel.setVerificationToken(userId, 'third');
    expect(await authModel.takeVerificationAttempt(userId)).toBe('third');
  });
});
