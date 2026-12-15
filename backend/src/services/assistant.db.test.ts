// Runs against a real Postgres: RUN_DB_TESTS=1 npx vitest run src/services/assistant.db.test.ts
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { pool } from '../db/postgres.js';
import { assistantTools } from './assistant.service.js';

vi.mock('../db/mongo.js', () => ({ getMongo: vi.fn() }));
vi.mock('./notify.service.js', () => ({ notifyOrg: vi.fn() }));

describe.skipIf(!process.env.RUN_DB_TESTS)('assistant tools stay inside the signed-in organization', () => {
  const a = randomUUID();
  const b = randomUUID();
  const orderNumberB = `SECRET-${randomUUID().slice(0, 8)}`;
  const run = async (org: string, name: string, input: object) => {
    const tools = assistantTools({ id: randomUUID(), email: 'x@example.com', organizationId: org });
    return await tools[name]!.execute!(input, { toolCallId: 't', messages: [] }) as unknown;
  };

  beforeAll(async () => {
    for (const id of [a, b]) {
      await pool.query(`INSERT INTO organizations (id, name, type, pan_vat, verified) VALUES ($1, $2, 'wholesaler', $3, true)`, [id, `Org-${id.slice(0, 4)}`, id.slice(0, 9)]);
      await pool.query(
        `INSERT INTO products (organization_id, sku, name, manufacturing_date) VALUES ($1, $2, $3, CURRENT_DATE)`,
        [id, `SKU-${id.slice(0, 6)}`, id === a ? 'Alpha rice' : 'Beta secret rice']);
    }
    await pool.query(
      `INSERT INTO orders (id, order_number, organization_id, seller_organization_id, seller_organization_type, buyer_organization_id,
        buyer_organization_type, status, subtotal, vat_amount, total, idempotency_key)
       VALUES ($1, $2, $3, $3, 'wholesaler', $3, 'retailer', 'Pending', '5.00', '0.00', '5.00', $4)`,
      [randomUUID(), orderNumberB, b, randomUUID()]);
  });

  afterAll(async () => {
    await pool.query(`DELETE FROM orders WHERE organization_id = ANY($1::uuid[])`, [[a, b]]);
    await pool.query(`DELETE FROM products WHERE organization_id = ANY($1::uuid[])`, [[a, b]]);
    await pool.query(`DELETE FROM organizations WHERE id = ANY($1::uuid[])`, [[a, b]]);
    await pool.end();
  });

  it('lists only its own products, even when the model searches for another organization\'s', async () => {
    expect(JSON.stringify(await run(a, 'listMyProducts', {}))).not.toContain('Beta');
    expect(JSON.stringify(await run(a, 'listMyProducts', { search: 'Beta' }))).toBe('[]');
    expect(JSON.stringify(await run(b, 'listMyProducts', {}))).toContain('Beta secret rice');
  });

  it('cannot read or list another organization\'s order', async () => {
    expect(await run(a, 'getOrder', { orderNumber: orderNumberB })).toHaveProperty('error');
    expect(JSON.stringify(await run(a, 'listOrders', {}))).not.toContain(orderNumberB);
    expect(JSON.stringify(await run(b, 'listOrders', {}))).toContain(orderNumberB);
  });

  it('filters orders by payment status, separately from order status', async () => {
    const none = await run(b, 'listOrders', { paymentStatus: 'refunded' }) as { totalMatching: number; orders: unknown[] };
    expect(none.orders).toEqual([]);
    expect(none.totalMatching).toBe(0);
    expect(((await run(b, 'listOrders', {})) as { totalMatching: number }).totalMatching).toBe(1);
  });

  it('counts only its own orders, with ready-made totals', async () => {
    const mine = await run(a, 'orderCounts', {}) as { total: number; byStatus: Record<string, number>; byPaymentStatus: Record<string, number> };
    const theirs = await run(b, 'orderCounts', {}) as { total: number; byStatus: Record<string, number>; byPaymentStatus: Record<string, number> };
    expect(mine.total).toBe(0);
    expect(theirs.total).toBe(1);
    expect(Object.values(theirs.byStatus).reduce((x, y) => x + y, 0)).toBe(1);
    expect(Object.values(theirs.byPaymentStatus).reduce((x, y) => x + y, 0)).toBe(1);
    expect(Object.values((theirs as unknown as { byStatusAndPaymentStatus: Record<string, number> }).byStatusAndPaymentStatus)).toEqual([1]);
  });

  it('ranks only its own partners, and filters low stock without leaking', async () => {
    const mine = await run(a, 'topPartners', {}) as { topSuppliers: unknown[]; topBuyers: unknown[] };
    expect(mine.topSuppliers).toEqual([]);
    expect(mine.topBuyers).toEqual([]);
    expect(JSON.stringify(await run(a, 'listMyProducts', { maxAvailable: 0 }))).not.toContain('Beta');
    expect(JSON.stringify(await run(b, 'listMyProducts', { maxAvailable: 100000 }))).toContain('Beta secret rice');
  });

  it('exposes no tool that takes an organization id', () => {
    const tools = assistantTools({ id: 'u', email: 'x', organizationId: a });
    expect(Object.keys(tools).sort()).toEqual(['getOrder', 'listMyProducts', 'listOrders', 'myCredit', 'orderCounts', 'topPartners']);
    for (const t of Object.values(tools)) expect(JSON.stringify(t.inputSchema)).not.toMatch(/organization|orgId/i);
  });
});
