import { z } from 'zod';
import { api } from '@/lib/api';

export type Gateway = 'khalti' | 'esewa';
export const GATEWAY_LABEL: Record<Gateway, string> = { khalti: 'Khalti', esewa: 'eSewa' };

const answer = z.union([
  z.object({ paymentUrl: z.string().url() }),
  z.object({ formUrl: z.string().url(), fields: z.record(z.string(), z.string()) }),
]);

/** Start an online payment and send the browser to the gateway: Khalti by link, eSewa by a form post. */
export async function payOnline(orderId: string, kind: 'full' | 'advance' | 'balance', gateway: Gateway, beforeLeave?: () => Promise<unknown>) {
  const r = await api.post(`/orders/${orderId}/pay`, { kind, gateway }, answer);
  await beforeLeave?.();
  if ('paymentUrl' in r) return window.location.assign(r.paymentUrl);
  const form = Object.assign(document.createElement('form'), { method: 'POST', action: r.formUrl });
  for (const [name, value] of Object.entries(r.fields)) form.append(Object.assign(document.createElement('input'), { type: 'hidden', name, value }));
  document.body.append(form);
  form.submit();
}

/** eSewa's success redirect carries ?data=<base64 json>; only the reference is read, the server still asks eSewa. */
export const esewaId = (data: string | null) => {
  try { return data ? String(JSON.parse(atob(data)).transaction_uuid ?? '') || null : null; } catch { return null; }
};
