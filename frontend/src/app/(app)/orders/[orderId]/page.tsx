'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { z } from 'zod';
import { ArrowLeft, CheckCircle2, Clock3, FileText, RefreshCw, Truck } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { ListSkeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { api } from '@/lib/api';
import { formatDateTime, formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useUser } from '@/providers/auth';

const orderSchema = z.object({
  id: z.string(),
  orderNumber: z.string(),
  organizationId: z.string(),
  sellerOrganizationId: z.string(),
  sellerOrganizationType: z.string(),
  sellerOrganizationName: z.string().nullable().optional(),
  buyerOrganizationId: z.string().nullable(),
  buyerOrganizationType: z.string().nullable().optional(),
  buyerOrganizationName: z.string().nullable().optional(),
  createdByName: z.string().nullable().optional(),
  status: z.enum([
    'Pending',
    'Approved',
    'Processing',
    'Shipped',
    'Received',
    'Completed',
    'Rejected',
    'Cancelled',
  ]),
  lines: z.array(
    z.object({
      id: z.string(),
      productId: z.string(),
      sku: z.string(),
      name: z.string(),
      unit: z.string(),
      quantity: z.number(),
      unitPrice: z.string(),
      lineSubtotal: z.string(),
      vatApplicable: z.boolean(),
      vatAmount: z.string(),
      lineTotal: z.string(),
    }),
  ),
  statusHistory: z
    .array(
      z.object({
        id: z.string(),
        fromStatus: z.string().nullable().optional(),
        toStatus: z.string(),
        actor: z.string(),
        actorName: z.string().nullable().optional(),
        reason: z.string().nullable().optional(),
        createdAt: z.string(),
      }),
    )
    .optional(),
  subtotal: z.string(),
  vatAmount: z.string(),
  total: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

type Order = z.infer<typeof orderSchema>;
type BadgeTone = 'neutral' | 'ok' | 'warn' | 'danger' | 'info' | 'signal';

const STATUS_STEPS = ['Pending', 'Approved', 'Processing', 'Shipped', 'Received', 'Completed'] as const;

const STATUS_BADGE: Record<Order['status'], BadgeTone> = {
  Pending: 'neutral',
  Approved: 'info',
  Processing: 'info',
  Shipped: 'info',
  Received: 'ok',
  Completed: 'ok',
  Rejected: 'danger',
  Cancelled: 'danger',
};

const TYPE_LABEL: Record<string, string> = {
  manufacturer: 'Manufacturer',
  wholesaler: 'Wholesaler',
  retailer: 'Retailer',
};

function OrderDetailContent() {
  const { orderId } = useParams<{ orderId: string }>();
  const me = useUser();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);

  const loadOrder = useCallback(async () => {
    try {
      const res = await api.get(`/orders/${orderId}`, orderSchema);
      setOrder(res);
    } catch (err) {
      if (err instanceof ApiError) setErrorMsg(err.userMessage);
      else setErrorMsg(err instanceof Error ? err.message : 'Failed to load order');
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  const transition = async (
    action: 'approve' | 'reject' | 'cancel' | 'process' | 'ship' | 'receive' | 'complete' | 'reopen',
    body?: unknown,
  ) => {
    setWorking(action);
    setFailure(null);
    try {
      await api.post(`/orders/${orderId}/${action}`, body ?? {});
      await loadOrder();
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else setErrorMsg(err instanceof Error ? err.message : `Failed to ${action} order`);
    } finally {
      setWorking(null);
    }
  };

  if (loading) return <ListSkeleton label="Loading order..." />;
  if (errorMsg || !order) return <Alert tone="danger">{errorMsg || 'Failed to load order'}</Alert>;

  const currentStepIndex = STATUS_STEPS.indexOf(order.status as (typeof STATUS_STEPS)[number]);
  const isCancelled = order.status === 'Rejected' || order.status === 'Cancelled';

  return (
    <div>
      <PageHeader
        title={`Order ${order.orderNumber}`}
        description={`${order.sellerOrganizationName ?? 'Unknown seller'} → ${order.buyerOrganizationName ?? 'Unknown buyer'} · ${formatNpr(order.total)}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/orders">
              <Button variant="secondary">
                <ArrowLeft className="mr-1.5 size-4" /> Back to orders
              </Button>
            </Link>
            <Button variant="secondary" onClick={() => void loadOrder()} loading={loading}>
              <RefreshCw className="mr-1.5 size-4" /> Refresh
            </Button>
          </div>
        }
      />

      {failure && <Alert tone="danger" className="mb-6">{failure.userMessage}</Alert>}

      <Sheet className="mb-6 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={STATUS_BADGE[order.status]} dot>
            {order.status}
          </Badge>
          <span className="text-sm text-ink-soft">Current status</span>
          {!isCancelled && (
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {STATUS_STEPS.map((step, index) => (
                <div key={step} className="flex items-center gap-2">
                  <span
                    className={
                      index <= currentStepIndex
                        ? 'rounded-sm bg-signal-soft px-2 py-1 text-xs font-medium text-ink'
                        : 'rounded-sm bg-sunken px-2 py-1 text-xs text-ink-soft'
                    }
                  >
                    {step}
                  </span>
                  {index < STATUS_STEPS.length - 1 && <span className="text-ink-faint">→</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      </Sheet>

      <div className="grid gap-6 lg:grid-cols-4">
        <div className="space-y-6 lg:col-span-3">
          <Sheet className="p-6">
            <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-ink-soft">Parties</h2>
            <dl className="grid gap-4 sm:grid-cols-2">
              <Detail
                label="Seller (supplier)"
                value={order.sellerOrganizationName ?? 'Unknown seller'}
                note={TYPE_LABEL[order.sellerOrganizationType] ?? order.sellerOrganizationType}
              />
              <Detail
                label="Buyer"
                value={order.buyerOrganizationName ?? 'Unknown buyer'}
                note={
                  order.buyerOrganizationType
                    ? (TYPE_LABEL[order.buyerOrganizationType] ?? order.buyerOrganizationType)
                    : 'No buyer recorded'
                }
              />
              <Detail label="Order number" value={order.orderNumber} mono />
              <Detail label="Created by" value={order.createdByName ?? 'System'} />
              <Detail label="Created" value={formatDateTime(order.createdAt)} />
              <Detail label="Last updated" value={formatDateTime(order.updatedAt)} />
            </dl>
          </Sheet>

          <Sheet className="overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-rail px-5 py-4">
              <div>
                <h2 className="font-display text-xl text-ink">Line items</h2>
                <p className="text-xs text-ink-soft">{order.lines.length} products in this order</p>
              </div>
              <FileText className="size-5 text-ink-soft" aria-hidden />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                  <tr>
                    <th className="px-5 py-3">Product</th>
                    <th className="px-5 py-3 text-right">Qty</th>
                    <th className="px-5 py-3 text-right">Unit price</th>
                    <th className="px-5 py-3 text-right">VAT</th>
                    <th className="px-5 py-3 text-right">Line total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rail">
                  {order.lines.map((line) => (
                    <tr key={line.id} className="transition-colors hover:bg-sunken/20">
                      <td className="px-5 py-3">
                        <div className="font-medium text-ink">{line.name}</div>
                        <div className="font-mono text-xs text-ink-soft">{line.sku}</div>
                      </td>
                      <td className="px-5 py-3 text-right text-ink">
                        {line.quantity.toLocaleString()} {line.unit}
                      </td>
                      <td className="px-5 py-3 text-right text-ink-soft">{formatNpr(line.unitPrice)}</td>
                      <td className="px-5 py-3 text-right text-ink-soft">
                        {line.vatApplicable ? formatNpr(line.vatAmount) : 'Exempt'}
                      </td>
                      <td className="px-5 py-3 text-right font-medium text-ink">
                        {formatNpr(line.lineTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-rail px-5 py-4">
              <dl className="ml-auto max-w-xs space-y-1 text-sm">
                <div className="flex justify-between text-ink-soft">
                  <dt>Subtotal</dt>
                  <dd>{formatNpr(order.subtotal)}</dd>
                </div>
                <div className="flex justify-between text-ink-soft">
                  <dt>VAT</dt>
                  <dd>{formatNpr(order.vatAmount)}</dd>
                </div>
                <div className="flex justify-between border-t border-rail pt-2 text-base font-semibold text-ink">
                  <dt>Total</dt>
                  <dd>{formatNpr(order.total)}</dd>
                </div>
              </dl>
            </div>
          </Sheet>

          {order.statusHistory && order.statusHistory.length > 0 && (
            <Sheet className="p-6">
              <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-ink-soft">History</h2>
              <ol className="space-y-3">
                {order.statusHistory.map((entry) => (
                  <li key={entry.id} className="flex items-start gap-3">
                    <span className="mt-1 flex size-6 shrink-0 items-center justify-center rounded-full bg-signal-soft text-signal">
                      <CheckCircle2 className="size-3.5" aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm text-ink">
                        <span className="font-medium">
                          {entry.fromStatus ? `${entry.fromStatus} → ` : 'Created → '}
                          {entry.toStatus}
                        </span>
                        <span className="text-ink-soft"> · {entry.actorName ?? entry.actor}</span>
                      </p>
                      <p className="text-xs text-ink-soft">
                        {formatDateTime(entry.createdAt)}
                        {entry.reason ? ` · ${entry.reason}` : ''}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </Sheet>
          )}
        </div>

        <div className="space-y-6">
          <Sheet className="p-6">
            <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-ink-soft">Actions</h2>
            <div className="space-y-2">
              {(() => {
                const isSeller = order.sellerOrganizationId === me.organization?.id;
                const isBuyer = order.buyerOrganizationId === me.organization?.id;
                const busy = working !== null;
                const act = (action: Parameters<typeof transition>[0], label: string, variant: 'primary' | 'secondary' = 'primary') => (
                  <Button key={action} className="w-full" variant={variant} onClick={() => void transition(action)} loading={working === action} disabled={busy}>
                    {label}
                  </Button>
                );
                const hint = (text: string) => <p className="text-sm text-ink-soft">{text}</p>;
                const buyerName = order.buyerOrganizationName ?? 'The buyer';
                const sellerName = order.sellerOrganizationName ?? 'the supplier';
                switch (order.status) {
                  case 'Pending':
                    return isSeller
                      ? <>{hint(`${buyerName} wants these goods. Accept the order to start, or reject it.`)}{act('approve', 'Accept order')}{act('reject', 'Reject order', 'secondary')}</>
                      : <>{hint(`Waiting for ${sellerName} to accept your order.`)}{isBuyer && act('cancel', 'Cancel order', 'secondary')}</>;
                  case 'Approved':
                    return isSeller
                      ? <>{hint('Accepted. Start packing when you are ready.')}{act('process', 'Start processing')}{act('reject', 'Reject order', 'secondary')}</>
                      : <>{hint(`${sellerName} accepted your order and will pack it soon.`)}{isBuyer && act('cancel', 'Cancel order', 'secondary')}</>;
                  case 'Processing':
                    return isSeller
                      ? <>{hint('Pack the goods, then mark the order as shipped. Create a shipment on the Shipments page to add a carrier and tracking number.')}{act('ship', 'Mark as shipped')}{act('reject', 'Reject order', 'secondary')}</>
                      : <>{hint(`${sellerName} is packing your order.`)}{isBuyer && act('cancel', 'Cancel order', 'secondary')}</>;
                  case 'Shipped':
                    return isBuyer
                      ? <>{hint('Your goods are on the way. Confirm when they arrive: the stock is added to your inventory.')}{act('receive', 'Confirm goods received')}</>
                      : hint(`Shipped. ${buyerName} will confirm when the goods arrive.`);
                  case 'Received':
                    return isSeller
                      ? <>{hint('The buyer received the goods. Close the order.')}{act('complete', 'Complete order')}</>
                      : hint('You received the goods. The supplier will close the order.');
                  case 'Cancelled':
                    return isBuyer
                      ? <>{hint('You cancelled this order. You can reopen it if the stock is still available.')}{act('reopen', 'Reopen order', 'secondary')}</>
                      : hint('The buyer cancelled this order.');
                  case 'Completed':
                    return <p className="flex items-center gap-2 text-sm text-ok"><CheckCircle2 className="size-4" aria-hidden /> This order is complete.</p>;
                  default:
                    return <p className="flex items-center gap-2 text-sm text-danger"><Clock3 className="size-4" aria-hidden /> This order was rejected.</p>;
                }
              })()}
            </div>
          </Sheet>

          <Sheet className="p-6">
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-ink-soft">Delivery</h2>
            <p className="flex items-center gap-2 text-sm text-ink-soft">
              <Truck className="size-4" aria-hidden />
              Shipments appear here once the seller dispatches this order.
            </p>
            <Link href={`/shipments?orderId=${order.id}`} className="mt-3 inline-block text-sm text-signal underline underline-offset-4">
              View shipments
            </Link>
          </Sheet>
        </div>
      </div>
    </div>
  );
}

function Detail({
  label,
  value,
  note,
  mono,
}: {
  label: string;
  value: string;
  note?: string;
  mono?: boolean;
}) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-ink-soft">{label}</dt>
      <dd className={mono ? 'mt-1 break-all font-mono text-sm text-ink' : 'mt-1 text-sm text-ink'}>
        {value}
        {note && <span className="block text-xs text-ink-soft">{note}</span>}
      </dd>
    </div>
  );
}

export default function OrderDetailPage() {
  return (
    <RequirePermission anyOf={['order.view']}>
      <OrderDetailContent />
    </RequirePermission>
  );
}
