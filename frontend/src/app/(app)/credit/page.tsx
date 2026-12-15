'use client';

import { useCallback, useEffect, useState } from 'react';
import { z } from 'zod';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ListSkeleton } from '@/components/ui/skeleton';
import { Sheet } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { api } from '@/lib/api';
import { formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useUser } from '@/providers/auth';

const row = z.object({
  sellerId: z.string(), buyerId: z.string(), sellerName: z.string(), buyerName: z.string(),
  owedPaisa: z.number(), orders: z.number(), paidOnTime: z.number(), paidLate: z.number(), overdue: z.number(),
});
const overview = z.object({ mine: z.object({ dueDays: z.number(), active: z.boolean() }).nullable(), asBuyer: z.array(row), asSeller: z.array(row) });
type Row = z.infer<typeof row>;

const field = 'h-10 w-32 rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink focus:border-signal focus:outline-none';

function Record({ r }: { r: Row }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      <Badge tone="ok">{r.paidOnTime} on time</Badge>
      <Badge tone={r.paidLate ? 'warn' : 'neutral'}>{r.paidLate} late</Badge>
      <Badge tone={r.overdue ? 'danger' : 'neutral'}>{r.overdue} overdue</Badge>
    </span>
  );
}

function History({ title, empty, rows, who }: { title: string; empty: string; rows: Row[]; who: (r: Row) => string }) {
  return (
    <Sheet className="mb-6 overflow-hidden">
      <h2 className="border-b border-rail px-5 py-3 font-display text-lg text-ink">{title}</h2>
      {rows.length === 0 ? <p className="p-5 text-sm text-ink-soft">{empty}</p> : (
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
            <tr><th className="px-5 py-3">Company</th><th className="px-5 py-3 text-right">Still to pay</th><th className="px-5 py-3">Payment record</th></tr>
          </thead>
          <tbody className="divide-y divide-rail">{rows.map((r) => (
            <tr key={`${r.sellerId}:${r.buyerId}`}>
              <td className="px-5 py-3 font-medium text-ink">{who(r)}</td>
              <td className="px-5 py-3 text-right">{formatNpr(r.owedPaisa / 100)}</td>
              <td className="px-5 py-3"><Record r={r} /></td>
            </tr>))}
          </tbody>
        </table></div>
      )}
    </Sheet>
  );
}

function CreditContent() {
  const me = useUser();
  const [data, setData] = useState<z.infer<typeof overview> | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [days, setDays] = useState('30');
  const sells = me.organization?.type !== 'retailer';
  const canOffer = me.permissions.includes('order.approve');

  const load = useCallback(async () => {
    try {
      const d = await api.get('/credit', overview);
      setData(d);
      if (d.mine) setDays(String(d.mine.dueDays));
    } catch (err) { setFailure(err instanceof ApiError ? err.userMessage : 'Unable to load credit'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const save = async (active: boolean) => {
    setSaving(true); setFailure(null); setNotice(null);
    try {
      await api.put('/credit/terms', { dueDays: Number(days), active });
      setNotice(active ? 'Credit is on. Your buyers can choose it at checkout.' : 'Credit is off.');
      await load();
    } catch (err) {
      setFailure(err instanceof ApiError ? err.userMessage : 'Could not save');
    } finally { setSaving(false); }
  };

  if (!data) return failure ? <Alert tone="danger">{failure}</Alert> : <ListSkeleton label="Loading credit…" />;

  return (
    <div>
      <PageHeader title="Credit" description="Buyers pay half when they order and the rest later. Here is who owes what, and who paid on time." />
      {failure && <Alert tone="danger" className="mb-4">{failure}</Alert>}
      {notice && <Alert tone="success" className="mb-4">{notice}</Alert>}

      {sells && (
        <Sheet className="mb-6 p-5">
          <h2 className="font-display text-lg text-ink">Give credit to your buyers</h2>
          <p className="mt-1 text-sm text-ink-soft">
            {data.mine?.active ? `Credit is on: buyers pay half now and the rest within ${data.mine.dueDays} days.` : 'Credit is off. Buyers can only pay online or in cash.'}
          </p>
          {canOffer ? (
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <label className="text-sm text-ink">Days to pay the second half
                <input className={`${field} mt-1 block`} type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} />
              </label>
              <Button loading={saving} onClick={() => void save(true)}>{data.mine?.active ? 'Save' : 'Turn on credit'}</Button>
              {data.mine?.active && <Button variant="danger" disabled={saving} onClick={() => void save(false)}>Turn off</Button>}
            </div>
          ) : <p className="mt-3 text-sm text-ink-soft">You do not have permission to change this.</p>}
        </Sheet>
      )}

      <History title="What you owe suppliers" empty="You have no credit orders yet. Credit shows up at checkout when a supplier gives it." rows={data.asBuyer} who={(r) => r.sellerName} />
      {sells && <History title="What buyers owe you" empty="No buyer has ordered on credit yet." rows={data.asSeller} who={(r) => r.buyerName} />}
    </div>
  );
}

export default function CreditPage() {
  return (
    <RequirePermission anyOf={['order.view']}>
      <CreditContent />
    </RequirePermission>
  );
}
