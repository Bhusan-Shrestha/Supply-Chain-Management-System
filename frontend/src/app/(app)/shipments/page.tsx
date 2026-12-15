'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { z } from 'zod';
import { uuidSchema } from '@scms/schemas';
import { ClipboardList, Plus, Search, Truck, X } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { ListSkeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Sheet, SheetBody, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan, useUser } from '@/providers/auth';
import { useOrderOptions } from '@/features/reference/use-options';
import { useLiveRefresh } from '@/providers/live';

const shipmentsResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      orderId: z.string(),
      carrier: z.string().nullable().optional(),
      trackingNumber: z.string().nullable().optional(),
      status: z.string(),
      createdAt: z.string(),
    }),
  ),
  meta: z.object({ total: z.number(), page: z.number(), limit: z.number() }),
});

const createShipmentSchema = z.object({
  orderId: uuidSchema,
});

type Shipment = z.infer<typeof shipmentsResponseSchema>['data'][number];

type BadgeTone = 'neutral' | 'ok' | 'warn' | 'danger' | 'info' | 'signal';
const STATUS_BADGE: Record<string, BadgeTone> = {
  pending: 'neutral',
  dispatched: 'info',
  delivered: 'ok',
};

function ShipmentsContent() {
  const router = useRouter();
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const canCreate = useCan('shipment.create');
  const canView = useCan('shipment.view');
  const { orders, byId: orderById, label: orderLabel } = useOrderOptions();
  // Only the seller ships, and only an order that is being processed.
  const myOrganizationId = useUser().organization?.id;
  const orderOptions = orders.filter((o) => o.status === 'Processing' && o.buyerOrganizationId !== myOrganizationId);
  const loadShipments = useCallback(async () => {
    setFailure(null);
    try {
      const res = await api.get(
        `/shipments?limit=100${search ? `&search=${encodeURIComponent(search)}` : ''}`,
        shipmentsResponseSchema,
      );
      setShipments(res.data);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else throw err;
    } finally {
      setLoading(false);
    }
  }, [search]);
  useLiveRefresh(loadShipments);

  useEffect(() => {
    void loadShipments();
  }, [loadShipments]);

  const filtered = useMemo(() => {
    if (!search.trim()) return shipments;
    const q = search.toLowerCase();
    return shipments.filter((s) => {
      const order = orderById.get(s.orderId);
      return (
        (s.trackingNumber ?? '').toLowerCase().includes(q) ||
        (s.carrier ?? '').toLowerCase().includes(q) ||
        (order?.orderNumber ?? '').toLowerCase().includes(q)
      );
    });
  }, [shipments, orderById, search]);

  const onCreate = (values: z.infer<typeof createShipmentSchema>) => {
    setFormError(null);
    void api
      .post('/shipments', values)
      .then(() => {
        setModalOpen(false);
        return loadShipments();
      })
      .catch((err) => {
        if (err instanceof ApiError) setFormError(err.userMessage);
        else setFormError('Unable to create shipment');
      });
  };

  return (
    <div>
      <PageHeader
        title="Shipments"
        description="Create shipments from orders and track them from dispatch to delivery."
        actions={
          <div className="flex flex-wrap gap-2">
            {canCreate && (
              <Button onClick={() => setModalOpen(true)}>
                <Truck className="mr-1.5 size-4" /> New shipment
              </Button>
            )}
          </div>
        }
      />

      {failure && <Alert tone="danger" className="mb-6">{failure.userMessage}</Alert>}

      <div className="mb-6 flex items-center justify-between gap-4">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by tracking number, carrier or order ID..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">
          Showing <span className="font-semibold text-ink">{filtered.length}</span> shipments
        </p>
      </div>

      {loading ? (
        <ListSkeleton label="Loading shipments..." />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Truck}
          title={search ? 'No matching shipments' : 'No shipments yet'}
          action={
            canCreate && !search ? (
              <Button onClick={() => setModalOpen(true)}>Create your first shipment</Button>
            ) : undefined
          }
        >
          {search ? 'Try adjusting your search.' : 'Shipments you create will appear here.'}
        </EmptyState>
      ) : (
        <Sheet className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">Shipment</th>
                  <th className="px-5 py-3.5">Order</th>
                  <th className="px-5 py-3.5">Carrier</th>
                  <th className="px-5 py-3.5">Tracking #</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {filtered.map((s) => (
                  <tr key={s.id} onClick={() => router.push(`/shipments/${s.id}`)} className="cursor-pointer transition-colors hover:bg-sunken/40">
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs font-bold text-ink">
                      <Link href={`/shipments/${s.id}`} onClick={(e) => e.stopPropagation()} className="underline-offset-4 hover:underline">
                        {s.id.slice(0, 8)}
                      </Link>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-medium text-ink-soft">
                      {orderLabel(s.orderId)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">
                      {s.carrier || '—'}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs text-ink-soft">
                      {s.trackingNumber || '—'}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <Badge tone={STATUS_BADGE[s.status] ?? 'neutral'}><span className="capitalize">{s.status}</span></Badge>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">
                      {formatDateTime(s.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Sheet>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[1px] sm:items-center sm:p-4">
          <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-2xl border border-rail-strong bg-surface shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-md">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>Create shipment</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  Link an order that is in Processing status to a new shipment.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </SheetHeader>

            <SheetBody>
              {formError && <Alert tone="danger" className="mb-4">{formError}</Alert>}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const fd = new FormData(e.currentTarget);
                  onCreate({
                    orderId: fd.get('orderId') as string,
                  });
                }}
                noValidate
                className="space-y-4"
              >
                <Field label="Order">
                  {(c) => (
                    <select
                      {...c}
                      name="orderId"
                      required
                      className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink"
                    >
                      <option value="">Choose an order</option>
                      {orderOptions.map((order) => (
                        <option key={order.id} value={order.id}>
                          {order.orderNumber} · {order.status}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit">Create shipment</Button>
                </SheetFooter>
              </form>
            </SheetBody>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ShipmentsPage() {
  return (
    <RequirePermission anyOf={['shipment.view', 'shipment.create']}>
      <ShipmentsContent />
    </RequirePermission>
  );
}
