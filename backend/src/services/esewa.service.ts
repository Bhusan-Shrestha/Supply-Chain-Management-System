import { createHmac } from 'node:crypto';
import { config } from '../config/index.js';

const fail = (status: number, message: string, code = 'esewa_error') =>
  Object.assign(new Error(message), { statusCode: status, isOperational: true, code });

const rupeeText = (paisa: number) => (paisa / 100).toFixed(2);
const sign = (total: string, uuid: string) =>
  createHmac('sha256', config.ESEWA_SECRET_KEY).update(`total_amount=${total},transaction_uuid=${uuid},product_code=${config.ESEWA_PRODUCT_CODE}`).digest('base64');

export const esewa = {
  /** eSewa has no "create payment" call: the browser posts this signed form to eSewa. */
  async initiate(input: { amountPaisa: number; paymentId: string; orderId: string }) {
    // Any answer at all means it is up. Without this a buyer lands on "site can't be reached" with their cart already emptied.
    await fetch(config.ESEWA_FORM_URL, { method: 'HEAD', signal: AbortSignal.timeout(8_000) })
      .catch(() => { throw fail(502, 'eSewa could not be reached. Try again.', 'esewa_unreachable'); });
    const total = rupeeText(input.amountPaisa);
    const page = `${config.FRONTEND_URL}/orders/${input.orderId}`;
    return {
      formUrl: config.ESEWA_FORM_URL,
      fields: {
        amount: total, tax_amount: '0', total_amount: total, product_service_charge: '0', product_delivery_charge: '0',
        transaction_uuid: input.paymentId, product_code: config.ESEWA_PRODUCT_CODE,
        success_url: page, failure_url: `${page}?pidx=${input.paymentId}&failed=1`,
        signed_field_names: 'total_amount,transaction_uuid,product_code', signature: sign(total, input.paymentId),
      },
    };
  },

  /** The only proof of payment: ask eSewa, never trust the browser's redirect. Same answer shape as Khalti's. */
  async lookup(transactionUuid: string, amountPaisa: number) {
    const query = new URLSearchParams({ product_code: config.ESEWA_PRODUCT_CODE, total_amount: rupeeText(amountPaisa), transaction_uuid: transactionUuid });
    const res = await fetch(`${config.ESEWA_STATUS_URL}/api/epay/transaction/status/?${query.toString()}`, { signal: AbortSignal.timeout(15_000) })
      .catch(() => { throw fail(502, 'eSewa could not be reached. Try again.', 'esewa_unreachable'); });
    const data = await res.json().catch(() => ({})) as Record<string, unknown>;
    if (!res.ok) throw fail(502, 'eSewa refused the request');
    const status = String(data.status ?? '');
    return {
      // NOT_FOUND can show up briefly after a real payment, so only an explicit CANCELED counts as failed; a buyer who walked away is handled by the failure link.
      status: status === 'COMPLETE' ? 'Completed' : status === 'CANCELED' ? 'User canceled' : 'Pending',
      totalAmount: Math.round(Number(data.total_amount ?? 0) * 100),
      transactionId: typeof data.ref_id === 'string' ? data.ref_id : null,
    };
  },
};
