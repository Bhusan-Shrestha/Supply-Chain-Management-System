'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { ArrowUpRight, CreditCard, Receipt, Search, X } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Sheet, SheetBody, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { api } from '@/lib/api';
import { formatDateTime, formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';

const paymentsResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      orderId: z.string(),
      organizationId: z.string(),
      amount: z.string(),
      paymentMethod: z.string(),
      proofSubmitted: z.boolean(),
      proofVerified: z.boolean(),
      createdAt: z.string(),
    }),
  ),
});

const createPaymentSchema = z.object({
  orderId: z.string().uuid(),
  amount: z.string().regex(/^\d+\.\d{2}$/),
  paymentMethod: z.enum(['FULL', 'ADVANCE', 'QR', 'CASH', 'CREDIT']),
});

type Payment = z.infer<typeof paymentsResponseSchema>['data'][number];

const METHOD_LABEL: Record<string, string> = {
  FULL: 'Full payment',
  ADVANCE: 'Advance',
  QR: 'QR payment',
  CASH: 'Cash',
  CREDIT: 'Credit',
};

function PaymentsContent() {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [orderId, setOrderId] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const canRecord = useCan('payment.record');
  const canView = useCan('payment.view');

  const loadPayments = useCallback(async () => {
    if (!orderId) {
      setPayments([]);
      return;
    }
    setLoading(true);
    setFailure(null);
    try {
      const res = await api.get(`/orders/${orderId}/payments?limit=100`, paymentsResponseSchema);
      setPayments(res.data);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else setFailure(new ApiError({ status: 0, code: 'unknown', title: 'Unable to load payments' }));
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  const filtered = useMemo(() => {
    if (!search.trim()) return payments;
    const q = search.toLowerCase();
    return payments.filter((p) => p.orderId.toLowerCase().includes(q));
  }, [payments, search]);

  const onRecord = (values: z.infer<typeof createPaymentSchema>) => {
    setFormError(null);
    void api
      .post(`/orders/${values.orderId}/payments`, values)
      .then(() => {
        setModalOpen(false);
        void loadPayments();
      })
      .catch((err) => {
        if (err instanceof ApiError) setFormError(err.userMessage);
        else setFormError('Unable to record payment');
      });
  };

  return (
    <div>
      <PageHeader
        title="Payments"
        description="Record and track payments against orders."
        actions={
          <div className="flex flex-wrap gap-2">
            {canRecord && (
              <Button onClick={() => setModalOpen(true)}>
                <CreditCard className="mr-1.5 size-4" /> Record payment
              </Button>
            )}
          </div>
        }
      />

      {failure && <Alert tone="danger" className="mb-6">{failure.userMessage}</Alert>}

      {/* Order selector */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="relative w-full max-w-md">
          <Field label="Order ID">
            {(c) => (
              <Input
                {...c}
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                placeholder="Enter order UUID to view its payments"
                className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-3 pr-3 text-sm text-ink hover:border-ink-faint focus:border-signal focus:outline-none"
              />
            )}
          </Field>
        </div>
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter payments..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">
          Showing <span className="font-semibold text-ink">{filtered.length}</span> payments
        </p>
      </div>

      {!orderId && (
        <EmptyState
          icon={CreditCard}
          title="Select an order to view payments"
        >
          Enter an Order ID above to see all payments recorded for that order.
        </EmptyState>
      )}

      {orderId && loading ? (
        <div className="py-12 text-center text-sm text-ink-soft">Loading payments...</div>
      ) : orderId && filtered.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title={search ? 'No matching payments' : 'No payments recorded'}
          action={
            canRecord && !search ? (
              <Button onClick={() => setModalOpen(true)}>Record your first payment</Button>
            ) : undefined
          }
        >
          {search ? 'Try adjusting your search.' : 'Payments for this order will appear here once recorded.'}
        </EmptyState>
      ) : (
        <Sheet className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">Payment ID</th>
                  <th className="px-5 py-3.5 text-right">Amount</th>
                  <th className="px-5 py-3.5">Method</th>
                  <th className="px-5 py-3.5">Proof</th>
                  <th className="px-5 py-3.5">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {filtered.map((p) => (
                  <tr key={p.id} className="transition-colors hover:bg-sunken/20">
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs text-ink-soft">
                      {p.id}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right font-medium text-ink">
                      {formatNpr(p.amount)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">
                      {METHOD_LABEL[p.paymentMethod] ?? p.paymentMethod}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      {p.proofVerified ? (
                        <Badge tone="ok">Verified</Badge>
                      ) : p.proofSubmitted ? (
                        <Badge tone="neutral">Submitted</Badge>
                      ) : (
                        <Badge tone="danger">None</Badge>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">
                      {formatDateTime(p.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Sheet>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg rounded-sm border border-rail-strong bg-surface shadow-xl">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>Record payment</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  Record a payment received against order <span className="font-mono text-xs">{orderId || '—'}</span>.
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
                  const orderIdValue = fd.get('orderId') as string || orderId;
                  onRecord({
                    orderId: orderIdValue,
                    amount: fd.get('amount') as string,
                    paymentMethod: fd.get('paymentMethod') as any,
                  });
                }}
                noValidate
                className="space-y-4"
              >
                <Field label="Order ID" error={!orderId ? 'Enter an order ID first' : undefined}>
                  {(c) => (
                    <Input
                      {...c}
                      placeholder="Order UUID"
                      defaultValue={orderId}
                      name="orderId"
                      disabled={Boolean(orderId)}
                    />
                  )}
                </Field>
                <Field label="Amount (NPR)">
                  {(c) => <Input {...c} type="number" step="0.01" name="amount" required />}
                </Field>
                <Field label="Payment method">
                  {(c) => (
                    <select {...c} name="paymentMethod" required className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink">
                      <option value="FULL">Full payment</option>
                      <option value="ADVANCE">Advance</option>
                      <option value="QR">QR payment</option>
                      <option value="CASH">Cash</option>
                      <option value="CREDIT">Credit</option>
                    </select>
                  )}
                </Field>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit">Record payment</Button>
                </SheetFooter>
              </form>
            </SheetBody>
          </div>
        </div>
      )}
    </div>
  );
}

export default function PaymentsPage() {
  return (
    <RequirePermission anyOf={['payment.view', 'payment.record']}>
      <PaymentsContent />
    </RequirePermission>
  );
}
