import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { pool } from '../db/postgres.js';
import { config } from '../config/index.js';
import { khalti } from '../services/khalti.service.js';
import { esewa } from '../services/esewa.service.js';
import { notifyOrg } from '../services/notify.service.js';
import { rupees } from '../utils/money.js';
import { logger } from '../utils/logger.js';
import { nepalToday } from '../utils/nepal-time.js';
import { RELEASED_TO_SELLER } from '../utils/order-visibility.js';

const fail = (status: number, message: string, code?: string) =>
  Object.assign(new Error(message), { statusCode: status, isOperational: true, ...(code ? { code } : {}) });

export type Kind = 'full' | 'advance' | 'balance';
export type Gateway = 'khalti' | 'esewa';

const lookup = (p: Pick<PaymentRow, 'channel' | 'pidx' | 'amount_paisa'>) =>
  p.channel === 'esewa' ? esewa.lookup(p.pidx!, Number(p.amount_paisa)) : khalti.lookup(p.pidx!);
const label = (channel: string) => (channel === 'khalti' ? 'Khalti' : channel === 'esewa' ? 'eSewa' : 'cash');

/** Orders keep rupees as text ("460.00"); payments are whole paisa. */
export const toPaisa = (rupeeText: string | number) => Math.round(Number(rupeeText) * 100);
/** The first half of a credit order. Rounds up so the two halves always add up to the total. */
export const advanceOf = (totalPaisa: number) => Math.ceil(totalPaisa / 2);

type OrderRow = {
  id: string; order_number: string; status: string; total: string; payment_method: string; payment_status: string;
  due_date: string | null;
  seller_organization_id: string; buyer_organization_id: string | null; created_by: string | null;
};
type PaymentRow = {
  id: string; order_id: string; kind: Kind; channel: string; amount_paisa: string;
  status: string; pidx: string | null; transaction_id: string | null; refunded_at: string | null;
};
type Actor = { id: string; organizationId?: string | null };

const isBuyer = (o: OrderRow, u: Actor) =>
  (!!u.organizationId && o.buyer_organization_id === u.organizationId) || o.created_by === u.id;
const isSeller = (o: OrderRow, u: Actor) => !!u.organizationId && o.seller_organization_id === u.organizationId;

async function loadOrder(client: Pick<PoolClient, 'query'>, id: string, lock = false): Promise<OrderRow> {
  const r = await client.query<OrderRow>(
    `SELECT id, order_number, status, total, payment_method, payment_status, due_date::text AS due_date,
            seller_organization_id, buyer_organization_id, created_by
     FROM orders WHERE id = $1 ${lock ? 'FOR UPDATE' : ''}`, [id]);
  if (!r.rows[0]) throw fail(404, 'Order not found');
  return r.rows[0];
}

const completedKinds = async (client: Pick<PoolClient, 'query'>, orderId: string) =>
  new Set((await client.query<{ kind: Kind }>(
    `SELECT kind FROM payments WHERE order_id = $1 AND status = 'completed'`, [orderId])).rows.map((r) => r.kind));

/** What the next payment of this kind would be, or why it is not allowed now. */
export async function planPayment(client: Pick<PoolClient, 'query'>, o: OrderRow, kind: Kind, channel: 'khalti' | 'cash') { // 'khalti' stands for any online gateway
  if (o.status === 'Cancelled' || o.status === 'Rejected') throw fail(409, 'This order is closed');
  const done = await completedKinds(client, o.id);
  if (done.has(kind)) throw fail(409, 'This payment has already been made', 'already_paid');
  const total = toPaisa(o.total);
  if (kind === 'full') {
    const ok = channel === 'khalti' ? o.payment_method === 'online' && o.payment_status === 'awaiting'
      : o.payment_method === 'cod' && o.payment_status === 'unpaid';
    if (!ok) throw fail(409, 'This order cannot be paid in full now');
    return { amount: total };
  }
  if (o.payment_method !== 'credit') throw fail(409, 'This is not a credit order');
  const advance = advanceOf(total);
  if (kind === 'advance') {
    // Khalti advance is paid while awaiting; a cash advance is received after the order is released unpaid.
    const ok = channel === 'khalti' ? o.payment_status === 'awaiting' : o.payment_status === 'unpaid';
    if (!ok) throw fail(409, 'The first payment cannot be made now');
    return { amount: advance };
  }
  if (o.payment_status !== 'partial') throw fail(409, 'Pay the first half before the balance');
  return { amount: total - advance };
}

/** Record a finished payment and move the order forward. Runs in the caller's transaction. */
async function settle(client: PoolClient, o: OrderRow, kind: Kind) {
  const next = kind === 'advance' ? 'partial' : 'paid';
  await client.query(`UPDATE orders SET payment_status = $2, updated_at = now() WHERE id = $1`, [o.id, next]);
  return next;
}

async function tellSeller(o: OrderRow, previous: string, kind: Kind, amount: number, channel: string) {
  if (previous === 'awaiting') {
    await notifyOrg(o.seller_organization_id, {
      title: `New order ${o.order_number}`,
      message: `A buyer placed an order worth Rs ${rupees(o.total)}. Review it and accept or reject.`,
      link: `/orders/${o.id}`,
    });
  } else {
    await notifyOrg(o.seller_organization_id, {
      title: `Payment received for ${o.order_number}`,
      message: `Rs ${rupees(amount / 100)} (${kind}) paid by ${label(channel)}.`,
      link: `/orders/${o.id}`,
    });
  }
}

export const paymentModel = {
  async startOnline(orderId: string, user: Actor, kind: Kind, gateway: Gateway = 'khalti') {
    const o = await loadOrder(pool, orderId);
    if (!isBuyer(o, user)) throw fail(403, 'Only the buyer can pay online');
    const plan = await planPayment(pool, o, kind, 'khalti');
    if (gateway === 'khalti' && plan.amount < 1000) throw fail(400, 'Khalti needs at least Rs 10. Choose cash on delivery for this order.', 'amount_too_small');
    // eSewa's reference is our own payment id, so it goes in with the row: one query, not two.
    const paymentId = randomUUID();
    await pool.query(
      `INSERT INTO payments (id, order_id, kind, channel, amount_paisa, created_by, pidx)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [paymentId, o.id, kind, gateway, plan.amount, user.id, gateway === 'esewa' ? paymentId : null]);
    try {
      if (gateway === 'esewa') return await esewa.initiate({ amountPaisa: plan.amount, paymentId, orderId: o.id });
      const { pidx, paymentUrl } = await khalti.initiate({
        amountPaisa: plan.amount, orderId: o.id, paymentId, name: `Order ${o.order_number}`,
        returnUrl: `${config.FRONTEND_URL}/orders/${o.id}`,
      });
      await pool.query(`UPDATE payments SET pidx = $2 WHERE id = $1`, [paymentId, pidx]);
      return { paymentUrl };
    } catch (err) {
      await pool.query(`UPDATE payments SET status = 'failed' WHERE id = $1`, [paymentId]);
      throw err;
    }
  },

  /** Ask the gateway what happened to a payment. Safe to call many times: a payment is only counted once. */
  async verify(pidx: string, user: Actor) {
    const found = await pool.query<PaymentRow>(`SELECT * FROM payments WHERE pidx = $1`, [pidx]);
    const payment = found.rows[0];
    if (!payment) throw fail(404, 'Payment not found');
    const o = await loadOrder(pool, payment.order_id);
    if (!isBuyer(o, user) && !isSeller(o, user)) throw fail(404, 'Payment not found');
    if (payment.status !== 'initiated') return { status: payment.status, orderId: o.id };

    const result = await lookup(payment);
    if (result.status === 'Completed') {
      if (result.totalAmount !== Number(payment.amount_paisa)) throw fail(502, 'The gateway reported a different amount. Contact support.', 'amount_mismatch');
      const client = await pool.connect();
      let previous = '';
      let unusable = false;
      try {
        await client.query('BEGIN');
        const locked = await loadOrder(client, o.id, true);
        previous = locked.payment_status;
        // Paid twice (two links open), or paid after the order was closed: the money must go back.
        unusable = ['Cancelled', 'Rejected'].includes(locked.status) || (await completedKinds(client, o.id)).has(payment.kind);
        const claim = await client.query(
          `UPDATE payments SET status = $3, transaction_id = $2, completed_at = now()
           WHERE id = $1 AND status = 'initiated'`, [payment.id, result.transactionId, unusable ? 'failed' : 'completed']);
        if (claim.rowCount && !unusable) await settle(client, locked, payment.kind);
        await client.query('COMMIT');
        if (claim.rowCount && !unusable) await tellSeller(locked, previous, payment.kind, Number(payment.amount_paisa), 'khalti');
        if (!claim.rowCount) return { status: 'completed', orderId: o.id };
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
      if (unusable) {
        // eSewa has no refund call: the row stays 'failed' with its reference, for a refund by hand.
        if (payment.channel === 'esewa') throw fail(502, 'This payment could not be used and eSewa cannot refund it automatically. Contact support.');
        if (!result.transactionId) throw fail(502, 'Khalti did not give a transaction id to refund. Contact support.');
        try {
          await khalti.refund(result.transactionId);
          await pool.query(`UPDATE payments SET status = 'refunded', refunded_at = now() WHERE id = $1`, [payment.id]);
          return { status: 'refunded', orderId: o.id };
        } catch (err) {
          // The row stays 'failed' with its transaction id, so it can be found and refunded by hand.
          logger.error({ event: 'payment.auto_refund_failed', paymentId: payment.id, transactionId: result.transactionId, error: String(err) }, 'Could not refund an unusable payment');
          throw fail(502, 'This payment could not be used and the automatic refund failed. Contact support.');
        }
      }
      return { status: 'completed', orderId: o.id };
    }
    if (['Expired', 'User canceled'].includes(result.status)) {
      await pool.query(`UPDATE payments SET status = 'failed' WHERE id = $1 AND status = 'initiated'`, [payment.id]);
      return { status: 'failed', orderId: o.id };
    }
    return { status: 'pending', orderId: o.id };
  },

  /** The seller received cash: on delivery, or as the first or second half of a credit order. */
  async receiveCash(orderId: string, user: Actor, kind: Kind) {
    const client = await pool.connect();
    let o: OrderRow;
    let amount = 0;
    try {
      await client.query('BEGIN');
      o = await loadOrder(client, orderId, true);
      if (!isSeller(o, user)) throw fail(403, 'Only the seller can record cash');
      const plan = await planPayment(client, o, kind, 'cash');
      amount = plan.amount;
      await client.query(
        `INSERT INTO payments (order_id, kind, channel, amount_paisa, status, created_by, completed_at)
         VALUES ($1, $2, 'cash', $3, 'completed', $4, now())`,
        [o.id, kind, plan.amount, user.id]);
      await settle(client, o, kind);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    await notifyOrg(o.buyer_organization_id, {
      title: `Payment recorded for ${o.order_number}`,
      message: `The seller received Rs ${rupees(amount / 100)} in cash.`,
      link: `/orders/${o.id}`,
    });
    return { orderId: o.id };
  },

  /** Seller gives the money back: through Khalti when it came through Khalti; eSewa and cash are repaid by hand and just recorded. */
  async refund(paymentId: string, user: Actor) {
    const found = await pool.query<PaymentRow>(`SELECT * FROM payments WHERE id = $1`, [paymentId]);
    const payment = found.rows[0];
    if (!payment) throw fail(404, 'Payment not found');
    const o = await loadOrder(pool, payment.order_id);
    if (!isSeller(o, user)) throw fail(404, 'Payment not found');
    if (payment.status !== 'completed') throw fail(409, 'Only a finished payment can be refunded');
    if (payment.channel === 'khalti' && !payment.transaction_id) throw fail(409, 'This payment has no Khalti transaction');
    // refunded_at doubles as "refund started": only one click wins, so Khalti is never asked twice.
    // A marker older than 5 minutes means an earlier attempt died halfway; that one may be tried again.
    const retry = payment.refunded_at !== null;
    const claim = await pool.query(
      `UPDATE payments SET refunded_at = now() WHERE id = $1 AND status = 'completed'
         AND (refunded_at IS NULL OR refunded_at < now() - interval '5 minutes')`, [payment.id]);
    if (!claim.rowCount) throw fail(409, 'A refund for this payment is already under way');
    try {
      // On a retry Khalti may already have paid the money back; asking again would fail.
      const already = retry && payment.channel === 'khalti' && !!payment.pidx && (await lookup(payment)).status === 'Refunded';
      if (payment.channel === 'khalti' && !already) await khalti.refund(payment.transaction_id!);
    } catch (err) {
      await pool.query(`UPDATE payments SET refunded_at = NULL WHERE id = $1`, [payment.id]);
      throw err;
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await loadOrder(client, o.id, true);
      await client.query(`UPDATE payments SET status = 'refunded', refunded_at = now() WHERE id = $1`, [payment.id]);
      // The status follows the money still held, so refunding one half of a credit order leaves it half paid.
      const held = Number((await client.query<{ held: string }>(
        `SELECT COALESCE(SUM(amount_paisa), 0) AS held FROM payments WHERE order_id = $1 AND status = 'completed'`, [o.id])).rows[0]!.held);
      const next = held >= toPaisa(o.total) ? 'paid' : held > 0 ? 'partial' : 'unpaid';
      await client.query(`UPDATE orders SET payment_status = $2, updated_at = now() WHERE id = $1`, [o.id, next]);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    await notifyOrg(o.buyer_organization_id, {
      title: `Refund for ${o.order_number}`,
      message: `Rs ${rupees(Number(payment.amount_paisa) / 100)} was refunded.`,
      link: `/orders/${o.id}`,
    });
  },

  /** Payments of an order plus what is still to pay, for the order page. Only the two parties may ask. */
  async forOrder(orderId: string, user: Actor) {
    const o = await loadOrder(pool, orderId);
    if (!isBuyer(o, user) && !isSeller(o, user)) throw fail(404, 'Order not found');
    const payments = await pool.query(
      `SELECT id, kind, channel, amount_paisa::int AS "amountPaisa", status, created_at AS "createdAt", completed_at AS "completedAt"
       FROM payments WHERE order_id = $1 AND status <> 'failed' ORDER BY created_at`, [orderId]);
    let balanceDuePaisa = 0;
    if (o.payment_method === 'credit' && o.payment_status === 'partial') {
      const plan = await planPayment(pool, o, 'balance', 'khalti').catch(() => null);
      balanceDuePaisa = plan?.amount ?? 0;
    }
    return { payments: payments.rows, balanceDuePaisa };
  },
};

/** Credit is on for every seller until it turns it off: half now, the rest within this many days. */
export const DEFAULT_CREDIT_DAYS = 30;

/** A seller's credit setting: when on, every buyer may pay half now and the rest within dueDays. */
export const creditModel = {
  async termsFor(sellerId: string) {
    const r = await pool.query<{ due_days: number; active: boolean }>(
      `SELECT due_days, active FROM credit_terms WHERE seller_organization_id = $1`, [sellerId]);
    return r.rows[0] ? { dueDays: r.rows[0].due_days, active: r.rows[0].active } : { dueDays: DEFAULT_CREDIT_DAYS, active: true };
  },

  /** What a buyer sees at checkout: the seller's days to pay, or null when the seller gives no credit. */
  async offer(sellerId: string) {
    const terms = await creditModel.termsFor(sellerId);
    return terms?.active ? { dueDays: terms.dueDays } : null;
  },

  async setTerms(sellerId: string, input: { dueDays: number; active: boolean }) {
    await pool.query(
      `INSERT INTO credit_terms (seller_organization_id, due_days, active) VALUES ($1, $2, $3)
       ON CONFLICT (seller_organization_id) DO UPDATE SET due_days = $2, active = $3, updated_at = now()`,
      [sellerId, input.dueDays, input.active]);
  },

  /**
   * Both sides of an organization's credit: its own setting, what it owes suppliers (as buyer) and what buyers owe it
   * (as seller), with how reliably each paid. Built from the orders and payments, no extra table.
   */
  async overview(orgId: string) {
    const orders = await pool.query<{
      seller_organization_id: string; buyer_organization_id: string; seller_name: string; buyer_name: string;
      total: string; due_date: string | null; payment_status: string; paid: string | null; balance_at: string | null;
    }>(
      `SELECT o.seller_organization_id, o.buyer_organization_id, s.name AS seller_name, b.name AS buyer_name,
              o.total, o.due_date::text AS due_date, o.payment_status,
              (SELECT SUM(amount_paisa) FROM payments WHERE order_id = o.id AND status = 'completed') AS paid,
              (SELECT completed_at::date::text FROM payments WHERE order_id = o.id AND kind = 'balance' AND status = 'completed') AS balance_at
       FROM orders o
       JOIN organizations s ON s.id = o.seller_organization_id JOIN organizations b ON b.id = o.buyer_organization_id
       WHERE o.payment_method = 'credit' AND o.status NOT IN ('Cancelled', 'Rejected') AND o.${RELEASED_TO_SELLER}
         AND (o.seller_organization_id = $1 OR o.buyer_organization_id = $1)`, [orgId]);

    const today = nepalToday();
    const rows = new Map<string, { sellerId: string; buyerId: string; sellerName: string; buyerName: string;
      owedPaisa: number; orders: number; paidOnTime: number; paidLate: number; overdue: number }>();
    for (const o of orders.rows) {
      const k = `${o.seller_organization_id}:${o.buyer_organization_id}`;
      const row = rows.get(k) ?? {
        sellerId: o.seller_organization_id, buyerId: o.buyer_organization_id, sellerName: o.seller_name, buyerName: o.buyer_name,
        owedPaisa: 0, orders: 0, paidOnTime: 0, paidLate: 0, overdue: 0,
      };
      rows.set(k, row);
      row.orders += 1;
      row.owedPaisa += toPaisa(o.total) - Number(o.paid ?? 0);
      if (o.payment_status === 'paid' && o.balance_at && o.due_date) {
        if (o.balance_at <= o.due_date) row.paidOnTime += 1; else row.paidLate += 1;
      } else if (o.payment_status !== 'paid' && o.due_date && o.due_date < today) row.overdue += 1;
    }
    const all = [...rows.values()];
    return {
      mine: await creditModel.termsFor(orgId),
      asBuyer: all.filter((r) => r.buyerId === orgId),
      asSeller: all.filter((r) => r.sellerId === orgId),
    };
  },
};
