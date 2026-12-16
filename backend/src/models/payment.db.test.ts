// Runs against a real Postgres: RUN_DB_TESTS=1 npx vitest run src/models/payment.db.test.ts
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { pool } from '../db/postgres.js';
import * as model from './payment.model.js';
import { orderModel } from './order.model.js';

const khaltiMock = vi.hoisted(() => ({
  initiate: vi.fn(), lookup: vi.fn(), refund: vi.fn(),
}));
vi.mock('../services/khalti.service.js', () => ({ khalti: khaltiMock }));
const esewaMock = vi.hoisted(() => ({ initiate: vi.fn(), lookup: vi.fn() }));
vi.mock('../services/esewa.service.js', () => ({ esewa: esewaMock }));
vi.mock('../services/notify.service.js', () => ({ notifyOrg: vi.fn(), notifyOrderSeller: vi.fn(), orderStatusNote: vi.fn(() => '') }));

const enabled = !!process.env.RUN_DB_TESTS;

describe.skipIf(!enabled)('payments against a real database', () => {
  const seller = randomUUID();
  const buyer = randomUUID();
  const sellerUser = { id: randomUUID(), organizationId: seller };
  const buyerUser = { id: randomUUID(), organizationId: buyer };
  const stranger = { id: randomUUID(), organizationId: randomUUID() };
  const creator = randomUUID();

  beforeAll(async () => {
    for (const [id, type] of [[seller, 'wholesaler'], [buyer, 'retailer']]) {
      await pool.query(`INSERT INTO organizations (id, name, type, pan_vat, verified) VALUES ($1, $2, $3, $4, true)`,
        [id, `T-${type}`, type, randomUUID().slice(0, 9)]);
    }
  });

  afterAll(async () => {
    await pool.query(`DELETE FROM payments WHERE order_id IN (SELECT id FROM orders WHERE seller_organization_id = $1)`, [seller]);
    await pool.query(`DELETE FROM order_status_history WHERE order_id IN (SELECT id FROM orders WHERE seller_organization_id = $1)`, [seller]);
    await pool.query(`DELETE FROM orders WHERE seller_organization_id = $1`, [seller]);
    await pool.query(`DELETE FROM credit_terms WHERE seller_organization_id = $1`, [seller]);
    await pool.query(`DELETE FROM users WHERE id = $1`, [creator]);
    await pool.query(`DELETE FROM organizations WHERE id = ANY($1::uuid[])`, [[seller, buyer]]);
    await pool.end();
  });

  async function order(method: string, status: string, total = '1000.00', dueOffset = 7) {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO orders (id, order_number, organization_id, seller_organization_id, seller_organization_type, buyer_organization_id,
        buyer_organization_type, created_by, status, subtotal, vat_amount, total, idempotency_key, payment_method, payment_status, due_date)
       VALUES ($1, $2, $3, $4, 'wholesaler', $3, 'retailer', $5::uuid, 'Pending', $6, '0.00', $6, $7, $8, $9, CURRENT_DATE + $10::int)`,
      [id, `T-${id.slice(0, 8)}`, buyer, seller, null, total, randomUUID(), method, status, dueOffset]);
    return id;
  }
  const paymentStatus = async (id: string) =>
    (await pool.query<{ payment_status: string }>(`SELECT payment_status FROM orders WHERE id = $1`, [id])).rows[0]!.payment_status;

  it('online order: pays once through Khalti even if the callback repeats', async () => {
    const id = await order('online', 'awaiting');
    khaltiMock.initiate.mockResolvedValueOnce({ pidx: `p-${id}`, paymentUrl: 'https://pay.test/x' });
    expect(await model.paymentModel.startOnline(id, buyerUser, 'full')).toEqual({ paymentUrl: 'https://pay.test/x' });

    khaltiMock.lookup.mockResolvedValue({ status: 'Completed', totalAmount: 100_000, transactionId: 'tx1' });
    await model.paymentModel.verify(`p-${id}`, buyerUser);
    await model.paymentModel.verify(`p-${id}`, buyerUser);
    expect(await paymentStatus(id)).toBe('paid');
    const rows = await pool.query(`SELECT 1 FROM payments WHERE order_id = $1 AND status = 'completed'`, [id]);
    expect(rows.rowCount).toBe(1);
    await expect(model.paymentModel.startOnline(id, buyerUser, 'full')).rejects.toMatchObject({ statusCode: 409 });
  });

  it('online order paid through eSewa: the payment id is the eSewa reference, and it settles once', async () => {
    const id = await order('online', 'awaiting');
    esewaMock.initiate.mockImplementation(({ paymentId }) => ({ formUrl: 'https://esewa.test/form', fields: { transaction_uuid: paymentId } }));
    const started = await model.paymentModel.startOnline(id, buyerUser, 'full', 'esewa') as { fields: { transaction_uuid: string } };
    const ref = started.fields.transaction_uuid;
    esewaMock.lookup.mockResolvedValue({ status: 'Completed', totalAmount: 100_000, transactionId: 'ref1' });
    await model.paymentModel.verify(ref, buyerUser);
    await model.paymentModel.verify(ref, buyerUser);
    expect(esewaMock.lookup).toHaveBeenCalledWith(ref, 100_000);
    expect(await paymentStatus(id)).toBe('paid');
    expect((await pool.query(`SELECT 1 FROM payments WHERE order_id = $1 AND status = 'completed' AND channel = 'esewa'`, [id])).rowCount).toBe(1);
  });

  it('credit order: first half through eSewa makes it half paid; an abandoned eSewa payment fails', async () => {
    const id = await order('credit', 'awaiting', '1000.00');
    esewaMock.initiate.mockImplementation(({ paymentId }) => ({ formUrl: 'u', fields: { transaction_uuid: paymentId } }));
    const { fields } = await model.paymentModel.startOnline(id, buyerUser, 'advance', 'esewa') as { fields: { transaction_uuid: string } };
    esewaMock.lookup.mockResolvedValue({ status: 'User canceled', totalAmount: 0, transactionId: null });
    expect(await model.paymentModel.verify(fields.transaction_uuid, buyerUser)).toMatchObject({ status: 'failed' });
    expect(await paymentStatus(id)).toBe('awaiting');
    const again = await model.paymentModel.startOnline(id, buyerUser, 'advance', 'esewa') as { fields: { transaction_uuid: string } };
    esewaMock.lookup.mockResolvedValue({ status: 'Completed', totalAmount: 50_000, transactionId: 'ref2' });
    await model.paymentModel.verify(again.fields.transaction_uuid, buyerUser);
    expect(await paymentStatus(id)).toBe('partial');
  });

  it('an eSewa payment that arrives twice is kept once and the extra is flagged for a manual refund', async () => {
    const id = await order('online', 'awaiting');
    esewaMock.initiate.mockImplementation(({ paymentId }) => ({ formUrl: 'u', fields: { transaction_uuid: paymentId } }));
    const a = await model.paymentModel.startOnline(id, buyerUser, 'full', 'esewa') as { fields: { transaction_uuid: string } };
    const b = await model.paymentModel.startOnline(id, buyerUser, 'full', 'esewa') as { fields: { transaction_uuid: string } };
    esewaMock.lookup.mockResolvedValue({ status: 'Completed', totalAmount: 100_000, transactionId: 'r' });
    await model.paymentModel.verify(a.fields.transaction_uuid, buyerUser);
    await expect(model.paymentModel.verify(b.fields.transaction_uuid, buyerUser)).rejects.toMatchObject({ statusCode: 502 });
    const rows = await pool.query(`SELECT status FROM payments WHERE order_id = $1 ORDER BY status`, [id]);
    expect(rows.rows.map((r) => r.status)).toEqual(['completed', 'failed']);
    expect(khaltiMock.refund).not.toHaveBeenCalledWith('r'); // eSewa cannot be refunded through Khalti
  });

  it('an eSewa amount that differs from what we asked for is refused', async () => {
    const id = await order('online', 'awaiting');
    esewaMock.initiate.mockImplementation(({ paymentId }) => ({ formUrl: 'u', fields: { transaction_uuid: paymentId } }));
    const { fields } = await model.paymentModel.startOnline(id, buyerUser, 'full', 'esewa') as { fields: { transaction_uuid: string } };
    esewaMock.lookup.mockResolvedValue({ status: 'Completed', totalAmount: 100, transactionId: 'r' });
    await expect(model.paymentModel.verify(fields.transaction_uuid, buyerUser)).rejects.toMatchObject({ code: 'amount_mismatch' });
    expect(await paymentStatus(id)).toBe('awaiting');
  });

  it('refunding an eSewa payment is only recorded: Khalti is not called', async () => {
    const id = await order('online', 'awaiting');
    esewaMock.initiate.mockImplementation(({ paymentId }) => ({ formUrl: 'u', fields: { transaction_uuid: paymentId } }));
    const { fields } = await model.paymentModel.startOnline(id, buyerUser, 'full', 'esewa') as { fields: { transaction_uuid: string } };
    esewaMock.lookup.mockResolvedValue({ status: 'Completed', totalAmount: 100_000, transactionId: 'r3' });
    await model.paymentModel.verify(fields.transaction_uuid, buyerUser);
    khaltiMock.refund.mockClear();
    await model.paymentModel.refund(fields.transaction_uuid, sellerUser);
    expect(khaltiMock.refund).not.toHaveBeenCalled();
    expect(await paymentStatus(id)).toBe('unpaid');
  });

  it('refuses a Khalti amount that differs from what we asked for, and strangers', async () => {
    const id = await order('online', 'awaiting');
    khaltiMock.initiate.mockResolvedValueOnce({ pidx: `p-${id}`, paymentUrl: 'u' });
    await model.paymentModel.startOnline(id, buyerUser, 'full');
    khaltiMock.lookup.mockResolvedValue({ status: 'Completed', totalAmount: 100, transactionId: 'tx' });
    await expect(model.paymentModel.verify(`p-${id}`, buyerUser)).rejects.toMatchObject({ code: 'amount_mismatch' });
    await expect(model.paymentModel.verify(`p-${id}`, stranger)).rejects.toMatchObject({ statusCode: 404 });
    await expect(model.paymentModel.startOnline(id, stranger, 'full')).rejects.toMatchObject({ statusCode: 403 });
    expect(await paymentStatus(id)).toBe('awaiting');
  });

  it('a cancelled payment leaves the order awaiting', async () => {
    const id = await order('online', 'awaiting');
    khaltiMock.initiate.mockResolvedValueOnce({ pidx: `p-${id}`, paymentUrl: 'u' });
    await model.paymentModel.startOnline(id, buyerUser, 'full');
    khaltiMock.lookup.mockResolvedValue({ status: 'User canceled', totalAmount: 0, transactionId: null });
    expect((await model.paymentModel.verify(`p-${id}`, buyerUser)).status).toBe('failed');
    expect(await paymentStatus(id)).toBe('awaiting');
  });

  it('credit order: half by Khalti, then the other half in cash', async () => {
    const id = await order('credit', 'awaiting', '1000.00', -10); // due 10 days ago
    await expect(model.paymentModel.startOnline(id, buyerUser, 'balance')).rejects.toMatchObject({ statusCode: 409 });
    khaltiMock.initiate.mockResolvedValueOnce({ pidx: `p-${id}`, paymentUrl: 'u' });
    await model.paymentModel.startOnline(id, buyerUser, 'advance');
    khaltiMock.lookup.mockResolvedValue({ status: 'Completed', totalAmount: 50_000, transactionId: 'tx2' });
    await model.paymentModel.verify(`p-${id}`, buyerUser);
    expect(await paymentStatus(id)).toBe('partial');

    const due = await model.paymentModel.forOrder(id, buyerUser);
    expect(due.balanceDuePaisa).toBe(50_000);
    await expect(model.paymentModel.receiveCash(id, buyerUser, 'balance')).rejects.toMatchObject({ statusCode: 403 });
    await model.paymentModel.receiveCash(id, sellerUser, 'balance');
    expect(await paymentStatus(id)).toBe('paid');
  });

  it('cash on delivery and a cash advance are recorded by the seller only', async () => {
    const cod = await order('cod', 'unpaid');
    await model.paymentModel.receiveCash(cod, sellerUser, 'full');
    expect(await paymentStatus(cod)).toBe('paid');
    const credit = await order('credit', 'unpaid');
    await model.paymentModel.receiveCash(credit, sellerUser, 'advance');
    expect(await paymentStatus(credit)).toBe('partial');
  });

  it('refund: Khalti payment goes back through Khalti and the order reopens for payment', async () => {
    const id = await order('online', 'awaiting');
    khaltiMock.initiate.mockResolvedValueOnce({ pidx: `p-${id}`, paymentUrl: 'u' });
    await model.paymentModel.startOnline(id, buyerUser, 'full');
    khaltiMock.lookup.mockResolvedValue({ status: 'Completed', totalAmount: 100_000, transactionId: 'tx9' });
    await model.paymentModel.verify(`p-${id}`, buyerUser);
    const payment = (await pool.query<{ id: string }>(`SELECT id FROM payments WHERE order_id = $1 AND status = 'completed'`, [id])).rows[0]!;
    await expect(model.paymentModel.refund(payment.id, buyerUser)).rejects.toMatchObject({ statusCode: 404 });
    await model.paymentModel.refund(payment.id, sellerUser);
    expect(khaltiMock.refund).toHaveBeenCalledWith('tx9');
    expect(await paymentStatus(id)).toBe('unpaid');
  });

  it('a second payment of the same kind, or a payment after cancelling, is refunded at once', async () => {
    const id = await order('online', 'awaiting');
    khaltiMock.initiate.mockResolvedValueOnce({ pidx: `a-${id}`, paymentUrl: 'u' }).mockResolvedValueOnce({ pidx: `b-${id}`, paymentUrl: 'u' });
    await model.paymentModel.startOnline(id, buyerUser, 'full');
    await model.paymentModel.startOnline(id, buyerUser, 'full'); // a second link, opened before the first was paid
    khaltiMock.lookup.mockImplementation((pidx: string) => ({ status: 'Completed', totalAmount: 100_000, transactionId: `tx-${pidx}` }));
    khaltiMock.refund.mockClear();
    expect((await model.paymentModel.verify(`a-${id}`, buyerUser)).status).toBe('completed');
    expect((await model.paymentModel.verify(`b-${id}`, buyerUser)).status).toBe('refunded');
    expect(khaltiMock.refund).toHaveBeenCalledWith(`tx-b-${id}`);
    expect(await paymentStatus(id)).toBe('paid');

    const closed = await order('online', 'awaiting');
    khaltiMock.initiate.mockResolvedValueOnce({ pidx: `c-${closed}`, paymentUrl: 'u' });
    await model.paymentModel.startOnline(closed, buyerUser, 'full');
    await pool.query(`UPDATE orders SET status = 'Cancelled' WHERE id = $1`, [closed]);
    expect((await model.paymentModel.verify(`c-${closed}`, buyerUser)).status).toBe('refunded');
    expect(await paymentStatus(closed)).toBe('awaiting');
  });

  it('two quick refund clicks ask Khalti once; a failed Khalti refund can be retried', async () => {
    const id = await order('online', 'awaiting');
    khaltiMock.initiate.mockResolvedValueOnce({ pidx: `r-${id}`, paymentUrl: 'u' });
    await model.paymentModel.startOnline(id, buyerUser, 'full');
    khaltiMock.lookup.mockImplementation(() => ({ status: 'Completed', totalAmount: 100_000, transactionId: 'txr' }));
    await model.paymentModel.verify(`r-${id}`, buyerUser);
    const payment = (await pool.query<{ id: string }>(`SELECT id FROM payments WHERE order_id = $1 AND status = 'completed'`, [id])).rows[0]!;

    khaltiMock.refund.mockReset().mockRejectedValueOnce(new Error('khalti down'));
    await expect(model.paymentModel.refund(payment.id, sellerUser)).rejects.toThrow('khalti down');
    khaltiMock.refund.mockResolvedValue(undefined);
    await Promise.allSettled([model.paymentModel.refund(payment.id, sellerUser), model.paymentModel.refund(payment.id, sellerUser)]);
    expect(khaltiMock.refund).toHaveBeenCalledTimes(2); // one failed try, one success; never two successes
  });

  it('unpaid online orders are cancelled after an hour; paid and fresh ones stay', async () => {
    const stale = await order('online', 'awaiting');
    const fresh = await order('online', 'awaiting');
    const paid = await order('online', 'awaiting');
    // Real orders always have a creator (the cancel step looks them up for the history).
    await pool.query(`INSERT INTO users (id, name, email, password_hash, organization_id) VALUES ($1, 'T user', $2, 'x', $3)`, [creator, `${creator}@test.invalid`, buyer]);
    await pool.query(`UPDATE orders SET created_by = $2 WHERE id = ANY($1::uuid[])`, [[stale, fresh, paid], creator]);
    await pool.query(`UPDATE orders SET created_at = now() - interval '2 hours' WHERE id = ANY($1::uuid[])`, [[stale, paid]]);
    await pool.query(`INSERT INTO payments (order_id, kind, channel, amount_paisa, status, completed_at) VALUES ($1, 'full', 'khalti', 100000, 'completed', now())`, [paid]);
    expect(await orderModel.expireUnpaidOrders(60)).toBeGreaterThanOrEqual(1);
    const status = async (id: string) => (await pool.query<{ status: string }>(`SELECT status FROM orders WHERE id = $1`, [id])).rows[0]!.status;
    expect(await status(stale)).toBe('Cancelled');
    expect(await status(fresh)).toBe('Pending');
    expect(await status(paid)).toBe('Pending');
    // and the seller never saw the unpaid one
    expect((await pool.query(`SELECT 1 FROM order_status_history WHERE order_id = $1 AND to_status = 'Cancelled'`, [stale])).rowCount).toBe(1);
  });

  it('a refund that died halfway can be finished after 5 minutes, without asking Khalti twice', async () => {
    const id = await order('online', 'awaiting');
    khaltiMock.initiate.mockResolvedValueOnce({ pidx: `z-${id}`, paymentUrl: 'u' });
    await model.paymentModel.startOnline(id, buyerUser, 'full');
    khaltiMock.lookup.mockImplementation(() => ({ status: 'Completed', totalAmount: 100_000, transactionId: 'txz' }));
    await model.paymentModel.verify(`z-${id}`, buyerUser);
    const payment = (await pool.query<{ id: string }>(`SELECT id FROM payments WHERE order_id = $1 AND status = 'completed'`, [id])).rows[0]!;
    await pool.query(`UPDATE payments SET refunded_at = now() WHERE id = $1`, [payment.id]);
    await expect(model.paymentModel.refund(payment.id, sellerUser)).rejects.toMatchObject({ statusCode: 409 }); // still fresh
    await pool.query(`UPDATE payments SET refunded_at = now() - interval '10 minutes' WHERE id = $1`, [payment.id]);
    khaltiMock.refund.mockClear();
    khaltiMock.lookup.mockImplementation(() => ({ status: 'Refunded', totalAmount: 100_000, transactionId: 'txz' }));
    await model.paymentModel.refund(payment.id, sellerUser);
    expect(khaltiMock.refund).not.toHaveBeenCalled();
    expect((await pool.query(`SELECT status FROM payments WHERE id = $1`, [payment.id])).rows[0]!.status).toBe('refunded');
  });

  it('a seller turns credit on for everyone, and the buyer overview shows the record', async () => {
    expect(await model.creditModel.offer(seller)).toEqual({ dueDays: 30 }); // on until the seller turns it off
    await model.creditModel.setTerms(seller, { dueDays: 7, active: true });
    expect(await model.creditModel.offer(seller)).toEqual({ dueDays: 7 });
    await model.creditModel.setTerms(seller, { dueDays: 14, active: false });
    expect(await model.creditModel.offer(seller)).toBeNull(); // off means no credit at checkout
    const overview = await model.creditModel.overview(buyer);
    const row = overview.asBuyer.find((r) => r.sellerId === seller)!;
    expect(row.paidLate).toBe(1);
    expect(row.overdue).toBe(0);
    const sellerView = await model.creditModel.overview(seller);
    expect(sellerView.asSeller).toHaveLength(1);
    expect(sellerView.mine).toEqual({ dueDays: 14, active: false });
  });
});
