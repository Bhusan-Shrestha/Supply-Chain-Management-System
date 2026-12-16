'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { z } from 'zod';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { confirmAction } from '@/components/ui/confirm';
import { Sheet } from '@/components/ui/sheet';
import { api } from '@/lib/api';
import { formatDateOnly, formatDateTime, formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { GATEWAY_LABEL, payOnline, type Gateway } from './pay-online';
import { useUser } from '@/providers/auth';

const schema = z.object({
  payments: z.array(z.object({
    id: z.string(), kind: z.enum(['full', 'advance', 'balance']), channel: z.enum(['khalti', 'esewa', 'cash']),
    amountPaisa: z.number(), status: z.string(), completedAt: z.string().nullable(),
  })),
  balanceDuePaisa: z.number(),
});

export interface PayableOrder {
  id: string; status: string; total: string; sellerOrganizationId: string; buyerOrganizationId: string | null;
  paymentMethod: string; paymentStatus: string; dueDate?: string | null | undefined;
}

const METHOD = { online: 'Online (Khalti or eSewa)', credit: 'Credit', cod: 'Cash on delivery' } as const;
const STATUS = { awaiting: 'Waiting for payment', unpaid: 'Unpaid', partial: 'Half paid', paid: 'Paid' } as const;
const KIND = { full: 'Full payment', advance: 'First half', balance: 'Second half' } as const;
const tone = (s: string) => (s === 'paid' ? 'ok' : s === 'awaiting' ? 'warn' : 'neutral');
const paisa = (n: number) => formatNpr(n / 100);

const esewaId = (data: string | null) => {
  try { return data ? String(JSON.parse(atob(data)).transaction_uuid ?? '') || null : null; } catch { return null; }
};

/** How this order is paid: what was paid, what is due, and the buttons for the buyer and the seller. */
export function PaymentPanel({ order, onChanged }: { order: PayableOrder; onChanged: () => Promise<void> }) {
  const me = useUser();
  const router = useRouter();
  const params = useSearchParams();
  // Khalti returns ?pidx=…; eSewa returns ?data=<base64 json> on success and ?pidx=… on failure. Either way the server asks the gateway.
  const pidx = params.get('pidx') ?? esewaId(params.get('data'));
  const backedOut = params.get('failed') === '1'; // eSewa's failure page: still "pending" at eSewa, but the buyer left
  const [data, setData] = useState<z.infer<typeof schema> | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isSeller = order.sellerOrganizationId === me.organization?.id;
  const isBuyer = !isSeller;
  const closed = order.status === 'Cancelled' || order.status === 'Rejected';
  const error = (err: unknown) => (err instanceof ApiError ? err.userMessage : 'That did not work. Please try again.');

  const load = useCallback(async () => {
    try { setData(await api.get(`/orders/${order.id}/payments`, schema)); } catch (err) { setFailure(error(err)); }
  }, [order.id]);
  useEffect(() => { void load(); }, [load, order.paymentStatus]);

  // The gateway sends the buyer back here; ask the server whether it really was paid.
  useEffect(() => {
    if (!pidx) return;
    api.post('/payments/verify', { pidx }, z.object({ status: z.string() }))
      .then(async (r) => {
        // The buyer backed out at the gateway: nothing was paid, so the order is not kept either.
        if (r.status !== 'completed' && r.status !== 'refunded' && (r.status !== 'pending' || backedOut) && order.paymentStatus === 'awaiting') {
          await api.post(`/orders/${order.id}/cancel`, {}).catch(() => undefined);
          setNotice('The payment was not completed, so the order was cancelled. Add the items to your cart again to order.');
        } else setNotice(r.status === 'completed' ? 'Payment received. Thank you!' : r.status === 'refunded' ? 'This payment could not be used (already paid, or the order is closed), so it was refunded.' : r.status === 'pending' ? 'The payment is still being confirmed. Refresh in a moment.' : 'The payment was not completed.');
        await onChanged();
        await load();
      })
      .catch((err) => setFailure(error(err)))
      .finally(() => router.replace(`/orders/${order.id}`));
  }, [pidx]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key); setFailure(null); setNotice(null);
    try { await action(); await onChanged(); await load(); } catch (err) { setFailure(error(err)); } finally { setBusy(null); }
  };
  const payWith = (kind: 'full' | 'advance' | 'balance', gateway: Gateway) => run(`${gateway}-${kind}`, () => payOnline(order.id, kind, gateway));
  const cash = (kind: 'full' | 'advance' | 'balance') => run(`cash-${kind}`, async () => {
    await api.post(`/orders/${order.id}/payments/cash`, { kind });
  });
  const refund = async (id: string) => {
    if (!(await confirmAction({ title: 'Refund this payment?', message: 'The money goes back to the buyer. This cannot be undone.', action: 'Refund' }))) return;
    await run(`refund-${id}`, async () => { await api.post(`/payments/${id}/refund`, {}); });
  };

  const done = new Set((data?.payments ?? []).filter((p) => p.status === 'completed').map((p) => p.kind));
  const s = order.paymentStatus;
  const credit = order.paymentMethod === 'credit';
  const overdue = credit && s === 'partial' && !!order.dueDate && order.dueDate.slice(0, 10) < new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kathmandu' });
  const btn = (key: string, label: string, onClick: () => void, variant: 'primary' | 'secondary' = 'primary') => (
    <Button key={key} className="h-auto w-full whitespace-normal py-2 text-center" variant={variant} loading={busy === key} disabled={busy !== null} onClick={onClick}>{label}</Button>
  );

  const buyerButtons = () => {
    if (!isBuyer || closed) return null;
    if (credit && s === 'partial' && data && data.balanceDuePaisa > 0) {
      return (['khalti', 'esewa'] as const).map((g) =>
        btn(`${g}-balance`, `Pay ${paisa(data.balanceDuePaisa)} with ${GATEWAY_LABEL[g]}`, () => void payWith('balance', g), g === 'khalti' ? 'primary' : 'secondary'));
    }
    return null;
  };
  const sellerButtons = () => {
    if (!isSeller || closed) return null;
    if (order.paymentMethod === 'cod' && s === 'unpaid') return btn('cash-full', 'Cash received in full', () => void cash('full'), 'secondary');
    if (credit && s === 'unpaid') return btn('cash-advance', 'First half received in cash', () => void cash('advance'), 'secondary');
    if (credit && s === 'partial') return btn('cash-balance', 'Second half received in cash', () => void cash('balance'), 'secondary');
    return null;
  };

  return (
    <Sheet className="p-6">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-ink-soft">Payment</h2>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <Badge tone={tone(s)} dot>{STATUS[s as keyof typeof STATUS] ?? s}</Badge>
        <span className="text-ink-soft">{METHOD[order.paymentMethod as keyof typeof METHOD] ?? order.paymentMethod}</span>
      </div>
      {credit && order.dueDate && (
        <p className={`mb-3 text-sm ${overdue ? 'text-danger' : 'text-ink-soft'}`}>
          Second half due {formatDateOnly(order.dueDate)}{overdue ? ' (overdue)' : ''}.
        </p>
      )}
      {failure && <Alert tone="danger" className="mb-3">{failure}</Alert>}
      {notice && <Alert tone="success" className="mb-3">{notice}</Alert>}
      {s === 'awaiting' && isSeller && <p className="mb-3 text-sm text-ink-soft">The buyer has not finished the first payment.</p>}

      {data && data.payments.length > 0 && (
        <ul className="mb-3 divide-y divide-rail text-sm">
          {data.payments.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 py-2">
              <span className="text-ink">
                {KIND[p.kind]} · {p.channel === 'cash' ? 'Cash' : GATEWAY_LABEL[p.channel]}
                <span className="block text-xs text-ink-soft">
                  {p.status === 'completed' && p.completedAt ? formatDateTime(p.completedAt) : p.status}
                </span>
              </span>
              <span className="flex items-center gap-2">
                <span className="whitespace-nowrap font-mono text-xs">{paisa(p.amountPaisa)}</span>
                {isSeller && p.status === 'completed' && (
                  <Button size="sm" variant="danger" disabled={busy !== null} onClick={() => void refund(p.id)}>Refund</Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-2">{buyerButtons()}{sellerButtons()}</div>
      {done.size === 0 && s === 'unpaid' && order.paymentMethod === 'cod' && isBuyer && (
        <p className="text-sm text-ink-soft">Pay {formatNpr(order.total)} in cash when the order arrives.</p>
      )}
    </Sheet>
  );
}
