'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { uuidSchema } from '@scms/schemas';
import { Plus, Search, Undo2, X } from 'lucide-react';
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
import { formatDateTime, formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan, useUser } from '@/providers/auth';
import { useOrderOptions } from '@/features/reference/use-options';
import { useLiveRefresh } from '@/providers/live';

const claimsResponseSchema = z.array(
  z.object({
    id: z.string(),
    orderId: z.string(),
    organizationId: z.string(),
    claimantId: z.string().nullable().optional(),
    reason: z.string(),
    amount: z.string().nullable().optional(),
    status: z.string(),
    decidedBy: z.string().nullable().optional(),
    decidedAt: z.string().nullable().optional(),
    createdAt: z.string(),
  }),
);

type Claim = z.infer<typeof claimsResponseSchema>[number];

const createClaimSchema = z.object({
  orderId: uuidSchema,
  reason: z.string().min(2).max(500),
  amount: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
});

type CreateClaimInput = z.input<typeof createClaimSchema>;

const STATUS_BADGE: Record<string, 'neutral' | 'ok' | 'warn' | 'danger' | 'info' | 'signal'> = {
  pending: 'neutral',
  approved: 'ok',
  rejected: 'danger',
};

function ClaimsContent() {
  const [claims, setClaims] = useState<Claim[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [selected, setSelected] = useState<Claim | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const canRequest = useCan('return.request');
  const canView = useCan('return.view');
  const canDecide = useCan('return.decide');
  const { byId: orderById, label: orderLabel, afterSales } = useOrderOptions();
  const orderOptions = afterSales(useUser().organization?.id);

  const loadClaims = useCallback(async () => {
    setFailure(null);
    try {
      const res = await api.get(`/claims?limit=100${search ? `&search=${encodeURIComponent(search)}` : ''}`, claimsResponseSchema);
      setClaims(res);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    } finally {
      setLoading(false);
    }
  }, [search]);
  useLiveRefresh(loadClaims);

  useEffect(() => {
    void loadClaims();
  }, [loadClaims]);

  const filtered = useMemo(() => {
    if (!search.trim()) return claims;
    const q = search.toLowerCase();
    return claims.filter((c) => {
      const order = orderById.get(c.orderId);
      return (
        (order?.orderNumber ?? '').toLowerCase().includes(q) ||
        c.reason.toLowerCase().includes(q)
      );
    });
  }, [claims, orderById, search]);

  const onRequest = async (values: z.infer<typeof createClaimSchema>) => {
    setFormError(null);
    try {
      await api.post('/claims', values);
      setModalOpen(false);
      await loadClaims();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to create claim');
    }
  };

  const decide = async (id: string, decision: 'approve' | 'reject', reason: string) => {
    try {
      await api.post(`/claims/${id}/decide`, { decision, reason });
      await loadClaims();
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    }
  };

  return (
    <div>
      <PageHeader
        title="Claims"
        description="File claims for order issues and approve or reject them."
        actions={
          canRequest ? (
            <Button onClick={() => setModalOpen(true)}>
              <Plus className="mr-1.5 size-4" /> New claim
            </Button>
          ) : undefined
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
        <p className="text-xs text-ink-soft">{filtered.length} claim{filtered.length !== 1 ? 's' : ''}</p>
      </div>

      {loading ? (
        <ListSkeleton label="Loading claims..." />
      ) : filtered.length === 0 ? (
        <EmptyState icon={Undo2} title="No claims">
          File your first claim.
        </EmptyState>
      ) : (
        <div className="rounded-sm border border-rail bg-surface divide-y divide-rail">
          {filtered.map((c) => (
            <button key={c.id} type="button" onClick={() => setSelected(c)} className="block w-full p-4 text-left transition-colors hover:bg-sunken/40">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-ink">{orderLabel(c.orderId)}</span>
                    <Badge tone={STATUS_BADGE[c.status] ?? 'neutral'} className="text-xs">
                      {c.status}
                    </Badge>
                  </div>
                  <p className="text-sm text-ink-soft">{c.reason}</p>
                  {c.amount && <p className="text-xs text-ink-soft">Amount: {formatNpr(c.amount)}</p>}
                  <p className="text-xs text-ink-soft">Filed {formatDateTime(c.createdAt)}</p>
            </button>
          ))}
        </div>
      )}

      {selected && (
        <RecordDialog
          title="Claim"
          orderId={selected.orderId}
          onClose={() => setSelected(null)}
          rows={[
            ['Order', orderLabel(selected.orderId)],
            ['Status', <Badge key="status" tone={STATUS_BADGE[selected.status] ?? 'neutral'}>{selected.status}</Badge>],
            ['Reason', selected.reason],
            ['Amount', selected.amount ? formatNpr(selected.amount) : '—'],
            ['Filed', formatDateTime(selected.createdAt)],
            ['Decided', selected.decidedAt ? formatDateTime(selected.decidedAt) : '—'],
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
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-2xl border border-rail-strong bg-surface shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-md">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>New Claim</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">File a claim against an order.</p>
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
                  void onRequest({
                    orderId: (fd.get('orderId') as string) ?? '',
                    reason: (fd.get('reason') as string) ?? '',
                    amount: (fd.get('amount') as string | null) || undefined,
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
                <Field label="Reason">
                  {(c) => <Input {...c} placeholder="Why are you filing this claim?" name="reason" required />}
                </Field>
                <Field label="Claim amount (optional)">
                  {(c) => <Input {...c} type="number" step="0.01" placeholder="0.00" name="amount" />}
                </Field>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit">File claim</Button>
                </SheetFooter>
              </form>
            </SheetBody>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ClaimsPage() {
  return (
    <RequirePermission anyOf={['return.view', 'return.request', 'return.decide']}>
      <ClaimsContent />
    </RequirePermission>
  );
}
