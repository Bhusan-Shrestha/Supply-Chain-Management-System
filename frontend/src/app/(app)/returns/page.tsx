'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { uuidSchema } from '@scms/schemas';
import { ArrowLeft, ClipboardList, RefreshCw, Search, Undo2, X } from 'lucide-react';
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
import { RecordDialog } from '@/features/orders/record-dialog';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan, useUser } from '@/providers/auth';
import { useOrderOptions } from '@/features/reference/use-options';
import { useLiveRefresh } from '@/providers/live';

const returnsResponseSchema = z.array(
  z.object({
    id: z.string(),
    orderId: z.string(),
    organizationId: z.string(),
    status: z.string(),
    reason: z.string(),
    pickupRequested: z.boolean(),
    createdAt: z.string(),
  }),
);

const createReturnSchema = z.object({
  orderId: uuidSchema.optional(),
  reason: z.string().min(2).max(500),
  pickupRequested: z.boolean().default(false),
});

type Return = z.infer<typeof returnsResponseSchema>[number];

type BadgeTone = 'neutral' | 'ok' | 'warn' | 'danger' | 'info' | 'signal';
const STATUS_BADGE: Record<string, BadgeTone> = {
  pending: 'neutral',
  approved: 'info',
  rejected: 'danger',
  completed: 'ok',
};

function ReturnsContent() {
  const [returns, setReturns] = useState<Return[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [selected, setSelected] = useState<Return | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const canRequest = useCan('return.request');
  const canView = useCan('return.view');
  const canDecide = useCan('return.decide');
  const { byId: orderById, label: orderLabel, afterSales } = useOrderOptions();
  const orderOptions = afterSales(useUser().organization?.id);

  const loadReturns = useCallback(async () => {
    setFailure(null);
    try {
      const returnsList = await api.get(
        `/returns?limit=100${search ? `&search=${encodeURIComponent(search)}` : ''}`,
        returnsResponseSchema,
      );
      setReturns(returnsList);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else throw err;
    } finally {
      setLoading(false);
    }
  }, [search]);
  useLiveRefresh(loadReturns);

  useEffect(() => {
    void loadReturns();
  }, [loadReturns]);

  const filtered = useMemo(() => {
    if (!search.trim()) return returns;
    const q = search.toLowerCase();
    return returns.filter((r) => {
      const order = orderById.get(r.orderId);
      return (
        (order?.orderNumber ?? '').toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q)
      );
    });
  }, [returns, orderById, search]);

  const onRequest = (values: z.infer<typeof createReturnSchema>) => {
    setFormError(null);
    const orderId = values.orderId;
    if (!orderId) return setFormError('Choose an order');
    void api
      .post(`/orders/${orderId}/returns`, values)
      .then(() => {
        setModalOpen(false);
        return loadReturns();
      })
      .catch((err) => {
        if (err instanceof ApiError) setFormError(err.userMessage);
        else setFormError('Unable to request return');
      });
  };

  const decide = async (id: string, decision: 'approve' | 'reject', reason: string) => {
    try {
      await api.post(`/returns/${id}/decide`, { returnId: id, decision, reason });
      await loadReturns();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to decide return');
    }
  };

  return (
    <div>
      <PageHeader
        title="Returns"
        description="Request returns for delivered orders and approve or reject them."
        actions={
          <div className="flex flex-wrap gap-2">
            {canRequest && (
              <Button onClick={() => setModalOpen(true)}>
                <Undo2 className="mr-1.5 size-4" /> Request return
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
            placeholder="Search by order ID or reason..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">
          Showing <span className="font-semibold text-ink">{filtered.length}</span> returns
        </p>
      </div>

      {loading ? (
        <ListSkeleton label="Loading returns..." />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Undo2}
          title={search ? 'No matching returns' : 'No returns yet'}
          action={
            canRequest && !search ? (
              <Button onClick={() => setModalOpen(true)}>Request your first return</Button>
            ) : undefined
          }
        >
          {search ? 'Try adjusting your search.' : 'Returns you request will appear here.'}
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-sm border border-rail bg-surface">
          <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">Return ID</th>
                  <th className="px-5 py-3.5">Order ID</th>
                  <th className="px-5 py-3.5">Reason</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Pickup</th>
                  <th className="px-5 py-3.5">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {filtered.map((r) => (
                  <tr key={r.id} onClick={() => setSelected(r)} className="cursor-pointer transition-colors hover:bg-sunken/40">
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs font-bold text-ink">
                      <button type="button" className="underline-offset-4 hover:underline">{r.id}</button>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-medium text-ink-soft">
                      {orderLabel(r.orderId)}
                    </td>
                    <td className="px-5 py-3.5 text-ink-soft line-clamp-1">{r.reason}</td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <Badge tone={STATUS_BADGE[r.status] ?? 'neutral'}>{r.status}</Badge>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">
                      {r.pickupRequested ? 'Requested' : '—'}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">
                      {formatDateTime(r.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
      )}

      {selected && (
        <RecordDialog
          title="Return"
          orderId={selected.orderId}
          onClose={() => setSelected(null)}
          rows={[
            ['Order', orderLabel(selected.orderId)],
            ['Status', <Badge key="status" tone={STATUS_BADGE[selected.status] ?? 'neutral'}>{selected.status}</Badge>],
            ['Reason', selected.reason],
            ['Pickup', selected.pickupRequested ? 'Requested' : '—'],
            ['Created', formatDateTime(selected.createdAt)],
            ['Return ID', selected.id],
          ]}
        >
          {selected.status === 'pending' && canDecide && (
            <>
              <Button size="sm" onClick={() => { void decide(selected.id, 'approve', ''); setSelected(null); }}>Approve</Button>
              <Button size="sm" variant="danger" onClick={() => { void decide(selected.id, 'reject', ''); setSelected(null); }}>Reject</Button>
            </>
          )}
        </RecordDialog>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[1px] sm:items-center sm:p-4">
          <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-2xl border border-rail-strong bg-surface shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-md">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>Request return</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  Ask to return goods from a delivered order.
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
                  onRequest({
                    orderId: fd.get('orderId') as string || undefined,
                    reason: fd.get('reason') as string,
                    pickupRequested: fd.get('pickupRequested') === 'on',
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
                <Field label="Reason">
                  {(c) => (
                    <Input {...c} placeholder="Why are you returning the goods?" name="reason" required />
                  )}
                </Field>
                <label className="flex items-center gap-2 text-sm text-ink-soft">
                  <input type="checkbox" name="pickupRequested" className="size-4 accent-[var(--signal)]" />
                  <span>Request pickup</span>
                </label>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit">Request return</Button>
                </SheetFooter>
              </form>
            </SheetBody>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ReturnsPage() {
  return (
    <RequirePermission anyOf={['return.view', 'return.request', 'return.decide']}>
      <ReturnsContent />
    </RequirePermission>
  );
}
