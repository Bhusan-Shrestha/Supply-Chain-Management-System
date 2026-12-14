'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { z } from 'zod';
import { Check, ExternalLink, PackageSearch, Search, Truck } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { ProductThumb } from '@/components/product-thumb';
import { OrderActions } from '@/features/orders/order-actions';
import { Alert } from '@/components/ui/alert';
import { ListSkeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Select } from '@/components/ui/select';
import { Sheet } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { api } from '@/lib/api';
import { formatDateTime, formatNpr, timeAgo } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useUser } from '@/providers/auth';

const STEPS = ['Pending', 'Approved', 'Processing', 'Shipped', 'Received', 'Completed'] as const;
const STEP_HELP: Record<string, string> = {
  Pending: 'Waiting for the supplier to accept',
  Approved: 'Accepted by the supplier',
  Processing: 'Being packed',
  Shipped: 'On its way',
  Received: 'Buyer confirmed receipt',
  Completed: 'Done',
};

const listSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      orderNumber: z.string(),
      status: z.string(),
      total: z.string(),
      createdAt: z.string(),
      sellerOrganizationId: z.string(),
      sellerOrganizationName: z.string().nullable().optional(),
      buyerOrganizationId: z.string().nullable(),
      buyerOrganizationName: z.string().nullable().optional(),
      lines: z.array(z.object({ name: z.string(), sku: z.string() })),
    }),
  ),
});
type OrderRow = z.infer<typeof listSchema>['data'][number];

const detailSchema = z.object({
  id: z.string(),
  orderNumber: z.string(),
  status: z.string(),
  total: z.string(),
  createdAt: z.string(),
  sellerOrganizationId: z.string(),
  buyerOrganizationId: z.string().nullable(),
  sellerOrganizationName: z.string().nullable().optional(),
  buyerOrganizationName: z.string().nullable().optional(),
  lines: z.array(
    z.object({
      id: z.string(),
      productId: z.string(),
      name: z.string(),
      sku: z.string(),
      unit: z.string(),
      quantity: z.number(),
      shippedQuantity: z.number().nullable().optional(),
      receivedQuantity: z.number().nullable().optional(),
    }),
  ),
  statusHistory: z
    .array(
      z.object({
        id: z.string(),
        toStatus: z.string(),
        actorName: z.string().nullable().optional(),
        reason: z.string().nullable().optional(),
        createdAt: z.string(),
      }),
    )
    .default([]),
  shipments: z
    .array(
      z.object({
        id: z.string(),
        status: z.string(),
        trackingNumber: z.string().nullable().optional(),
        carrier: z.string().nullable().optional(),
        dispatchedAt: z.string().nullable().optional(),
        deliveredAt: z.string().nullable().optional(),
      }),
    )
    .default([]),
});
type Detail = z.infer<typeof detailSchema>;

const tone = (status: string) =>
  status === 'Rejected' || status === 'Cancelled' ? 'danger' : status === 'Received' || status === 'Completed' ? 'ok' : status === 'Pending' ? 'neutral' : 'info';

function Progress({ status }: { status: string }) {
  const failed = status === 'Rejected' || status === 'Cancelled';
  const index = STEPS.indexOf(status as (typeof STEPS)[number]);
  if (failed) return <Alert tone="danger">This order was {status.toLowerCase()}. Any reserved stock was released.</Alert>;
  return (
    <ol className="grid grid-cols-3 gap-y-4 sm:grid-cols-6" aria-label="Order progress">
      {STEPS.map((step, i) => {
        const done = i < index || status === 'Completed';
        const current = i === index && status !== 'Completed';
        return (
          <li key={step} className="flex flex-col items-center gap-1.5 text-center" aria-current={current ? 'step' : undefined}>
            <span
              className={`grid size-8 place-items-center rounded-full border-2 text-xs font-semibold ${
                done ? 'border-signal bg-signal text-signal-ink' : current ? 'border-signal bg-signal-soft text-signal' : 'border-rail-strong text-ink-faint'
              }`}
            >
              {done ? <Check className="size-4" aria-hidden /> : i + 1}
            </span>
            <span className={`text-xs font-medium ${done || current ? 'text-ink' : 'text-ink-faint'}`}>{step}</span>
            {current && <span className="text-[11px] text-ink-soft">{STEP_HELP[step]}</span>}
          </li>
        );
      })}
    </ol>
  );
}

function TrackingContent() {
  const me = useUser();
  const params = useSearchParams();
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [show, setShow] = useState<'all' | 'buying' | 'selling' | 'active'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(params.get('order'));
  const [detail, setDetail] = useState<Detail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadOrders = useCallback(async () => {
    try {
      setOrders((await api.get('/orders?limit=100', listSchema)).data);
    } catch (err) {
      setFailure(err instanceof ApiError ? err.userMessage : 'Unable to load your orders');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const mine = me.organization?.id;
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (show === 'buying' && o.buyerOrganizationId !== mine) return false;
      if (show === 'selling' && o.sellerOrganizationId !== mine) return false;
      if (show === 'active' && !['Pending', 'Approved', 'Processing', 'Shipped'].includes(o.status)) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        (o.sellerOrganizationName ?? '').toLowerCase().includes(q) ||
        (o.buyerOrganizationName ?? '').toLowerCase().includes(q) ||
        o.lines.some((l) => l.name.toLowerCase().includes(q) || l.sku.toLowerCase().includes(q))
      );
    });
  }, [orders, search, show, mine]);

  const open = useCallback(async (id: string) => {
    setSelectedId(id);
    setDetailLoading(true);
    setFailure(null);
    try {
      const [order, tracking] = await Promise.all([
        api.get(`/orders/${id}`, detailSchema),
        api.get(`/orders/${id}/tracking`, detailSchema.pick({ shipments: true })),
      ]);
      setDetail({ ...order, shipments: tracking.shipments });
    } catch (err) {
      setDetail(null);
      setFailure(err instanceof ApiError ? err.userMessage : 'Unable to load tracking');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedId) void open(selectedId);
    // Only load once for the id that came from the address bar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div>
      <PageHeader title="Order tracking" description="Pick an order to see where it is, who has it and what happened so far." />
      {failure && <Alert tone="danger" className="mb-4">{failure}</Alert>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <div>
          <div className="mb-3 space-y-3">
            <Select value={show} onValueChange={(v) => setShow(v as typeof show)} aria-label="Which orders to see">
              <option value="all">All my orders</option>
              <option value="active">Orders still on the way</option>
              {me.organization?.type !== 'retailer' && (
                <>
                  <option value="buying">Orders I am buying</option>
                  <option value="selling">Orders I am selling</option>
                </>
              )}
            </Select>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search order number, company or product…"
                aria-label="Search orders"
                className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
              />
            </div>
            <p className="text-xs text-ink-soft">{shown.length} order{shown.length === 1 ? '' : 's'}</p>
          </div>

          {loading ? (
            <div className="py-8 text-center text-sm text-ink-soft">Loading orders…</div>
          ) : shown.length === 0 ? (
            <EmptyState icon={PackageSearch} title="No orders here">
              Change the filter above, or clear the search.
            </EmptyState>
          ) : (
            <ul className="space-y-2 lg:max-h-[70dvh] lg:overflow-y-auto lg:pr-1">
              {shown.map((o) => {
                const selling = o.sellerOrganizationId === mine;
                return (
                  <li key={o.id}>
                    <button
                      type="button"
                      onClick={() => void open(o.id)}
                      aria-pressed={selectedId === o.id}
                      className={`w-full rounded-md border p-3 text-left transition-colors ${
                        selectedId === o.id ? 'border-signal bg-signal-soft' : 'border-rail bg-surface hover:bg-sunken'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-semibold text-ink">{o.orderNumber}</span>
                        <Badge tone={tone(o.status)}>{o.status}</Badge>
                      </div>
                      <p className="mt-1 truncate text-sm text-ink-soft">
                        {selling ? `To ${o.buyerOrganizationName ?? 'buyer'}` : `From ${o.sellerOrganizationName ?? 'supplier'}`}
                      </p>
                      <p className="mt-0.5 flex justify-between text-xs text-ink-faint">
                        <span>{formatNpr(o.total)}</span>
                        <span>{timeAgo(o.createdAt)}</span>
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div>
          {detailLoading ? (
            <ListSkeleton label="Loading tracking…" />
          ) : !detail ? (
            <Sheet>
              <EmptyState icon={Truck} title="Choose an order">
                Select an order on the left to see its progress, shipment and history.
              </EmptyState>
            </Sheet>
          ) : (
            <Sheet className="space-y-6 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl">{detail.orderNumber}</h2>
                  <p className="text-sm text-ink-soft">
                    {detail.sellerOrganizationName} → {detail.buyerOrganizationName} · {formatNpr(detail.total)}
                  </p>
                </div>
                <Button size="sm" variant="secondary" asChild>
                  <Link href={`/orders/${detail.id}`}>
                    <ExternalLink className="mr-1 size-3.5" /> Open full order
                  </Link>
                </Button>
              </div>

              <Progress status={detail.status} />

              <OrderActions key={detail.id} order={detail} onChanged={async () => { await Promise.all([loadOrders(), open(detail.id)]); }} />

              {detail.shipments.length > 0 && (
                <div>
                  <h3 className="mb-2 text-sm font-semibold text-ink">Shipment</h3>
                  {detail.shipments.map((s) => (
                    <div key={s.id} className="grid gap-3 rounded-md border border-rail p-3 text-sm sm:grid-cols-4">
                      <div><p className="text-xs text-ink-soft">Status</p><Badge tone={tone(s.status === 'delivered' ? 'Received' : 'Shipped')}>{s.status}</Badge></div>
                      <div><p className="text-xs text-ink-soft">Carrier</p><p>{s.carrier ?? '—'}</p></div>
                      <div><p className="text-xs text-ink-soft">Tracking number</p><p className="font-mono">{s.trackingNumber ?? '—'}</p></div>
                      <div><p className="text-xs text-ink-soft">{s.deliveredAt ? 'Delivered' : 'Dispatched'}</p><p>{s.deliveredAt || s.dispatchedAt ? formatDateTime((s.deliveredAt ?? s.dispatchedAt) as string) : '—'}</p></div>
                    </div>
                  ))}
                </div>
              )}

              <div>
                <h3 className="mb-2 text-sm font-semibold text-ink">Items</h3>
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-rail text-xs uppercase tracking-wider text-ink-soft">
                    <tr><th className="py-2">Product</th><th className="py-2 text-right">Ordered</th><th className="py-2 text-right">Shipped</th><th className="py-2 text-right">Received</th></tr>
                  </thead>
                  <tbody className="divide-y divide-rail">
                    {detail.lines.map((l) => (
                      <tr key={l.id}>
                        <td className="py-2"><div className="flex items-center gap-3"><ProductThumb productId={l.productId} /><div><div className="font-medium text-ink">{l.name}</div><div className="font-mono text-xs text-ink-soft">{l.sku}</div></div></div></td>
                        <td className="py-2 text-right">{l.quantity} {l.unit}</td>
                        <td className="py-2 text-right">{l.shippedQuantity ?? 0}</td>
                        <td className="py-2 text-right">{l.receivedQuantity ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <h3 className="mb-3 text-sm font-semibold text-ink">History</h3>
                <ol className="space-y-3 border-l-2 border-rail pl-4">
                  {[...detail.statusHistory].reverse().map((h) => (
                    <li key={h.id} className="relative">
                      <span className="absolute -left-[1.4rem] top-1.5 size-2.5 rounded-full bg-signal" aria-hidden />
                      <p className="text-sm font-medium text-ink">{h.toStatus}</p>
                      <p className="text-xs text-ink-soft">
                        {h.actorName ?? 'System'} · {formatDateTime(h.createdAt)}
                        {h.reason ? ` · ${h.reason}` : ''}
                      </p>
                    </li>
                  ))}
                </ol>
              </div>
            </Sheet>
          )}
        </div>
      </div>
    </div>
  );
}

export default function TrackingPage() {
  return (
    <RequirePermission anyOf={['order.view']}>
      <TrackingContent />
    </RequirePermission>
  );
}
