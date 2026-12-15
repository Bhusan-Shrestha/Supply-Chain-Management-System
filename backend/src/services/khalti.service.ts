import { config } from '../config/index.js';

const fail = (status: number, message: string, code = 'khalti_error') =>
  Object.assign(new Error(message), { statusCode: status, isOperational: true, code });

async function call(path: string, body: unknown): Promise<Record<string, unknown>> {
  if (!config.KHALTI_SECRET_KEY) throw fail(503, 'Online payment is not configured', 'khalti_not_configured');
  const res = await fetch(`${config.KHALTI_HOST}${path}`, {
    method: 'POST',
    headers: { Authorization: `key ${config.KHALTI_SECRET_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => { throw fail(502, 'Khalti could not be reached. Try again.', 'khalti_unreachable'); });
  const data = await res.json().catch(() => ({})) as Record<string, unknown>;
  // Lookup answers 400 for expired or cancelled payments; the status inside still tells us what happened.
  if (!res.ok && typeof data.status !== 'string') {
    throw fail(502, typeof data.detail === 'string' ? data.detail : 'Khalti refused the request');
  }
  return data;
}

export const khalti = {
  async initiate(input: { amountPaisa: number; orderId: string; paymentId: string; name: string; returnUrl: string }) {
    const data = await call('/api/v2/epayment/initiate/', {
      return_url: input.returnUrl,
      website_url: config.FRONTEND_URL,
      amount: input.amountPaisa,
      // The payment id, not the order id: an order can have an advance and a balance payment.
      purchase_order_id: input.paymentId,
      purchase_order_name: input.name,
      merchant_order_id: input.orderId,
    });
    if (typeof data.pidx !== 'string' || typeof data.payment_url !== 'string') throw fail(502, 'Khalti did not return a payment link');
    return { pidx: data.pidx, paymentUrl: data.payment_url };
  },

  /** The only proof of payment: ask Khalti, never trust the browser's redirect. */
  async lookup(pidx: string) {
    const data = await call('/api/v2/epayment/lookup/', { pidx });
    return {
      status: String(data.status ?? ''),
      totalAmount: Number(data.total_amount ?? 0),
      transactionId: typeof data.transaction_id === 'string' ? data.transaction_id : null,
    };
  },

  async refund(transactionId: string) {
    await call(`/api/merchant-transaction/${encodeURIComponent(transactionId)}/refund/`, {});
  },
};
