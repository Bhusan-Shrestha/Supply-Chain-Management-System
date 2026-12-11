'use client';

import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import { FileText, Plus, X } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Sheet, SheetBody, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { api } from '@/lib/api';
import { formatDateTime, formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';
import { useOrderOptions } from '@/features/reference/use-options';

const creditNoteSchema = z.object({
  id: z.string(),
  orderId: z.string(),
  organizationId: z.string(),
  amount: z.string(),
  reason: z.string(),
  createdAt: z.string(),
});

type CreditNote = z.infer<typeof creditNoteSchema>;

const createCreditNoteSchema = z.object({
  orderId: z.string().uuid(),
  amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
  reason: z.string().min(2).max(500),
});

type CreateCreditNoteInput = z.input<typeof createCreditNoteSchema>;

export default function CreditNotesPage() {
  const [notes, setNotes] = useState<CreditNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const canCreate = useCan('credit.manage');
  const { orders: orderOptions, label: orderLabel } = useOrderOptions();
  const creditNoteForm = useForm<CreateCreditNoteInput>({
    resolver: zodResolver(createCreditNoteSchema),
    defaultValues: { orderId: '', amount: '', reason: '' },
    mode: 'onTouched',
  });

  const { register, handleSubmit, reset, formState } = creditNoteForm;
  const { errors, isSubmitting } = formState;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<CreditNote[]>('/credit-notes', z.array(creditNoteSchema));
      setNotes(res);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onCreate = handleSubmit(async (values) => {
    setFormError(null);
    setCreating(true);
    try {
      await api.post(`/orders/${values.orderId}/credit-notes`, {
        amount: values.amount,
        reason: values.reason,
      });
      reset();
      setModalOpen(false);
      await load();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to create credit note');
    } finally {
      setCreating(false);
    }
  });

  if (loading) return <div className="py-12 text-center text-sm text-ink-soft">Loading credit notes...</div>;

  return (
    <div>
      <PageHeader
        title="Credit Notes"
        description="Credit notes issued for approved returns and overpayments."
        actions={
          canCreate && (
            <Button onClick={() => setModalOpen(true)}>
              <Plus className="mr-1.5 size-4" /> Create Credit Note
            </Button>
          )
        }
      />

      {failure && <Alert tone="danger">{failure.title}</Alert>}

      {notes.length === 0 ? (
        <EmptyState icon={FileText} title="No credit notes">
          Credit notes appear here when returns are approved or overpayments are identified.
        </EmptyState>
      ) : (
        <div className="rounded-sm border border-rail bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
              <tr>
                <th className="px-5 py-3.5">Order</th>
                <th className="px-5 py-3.5">Amount</th>
                <th className="px-5 py-3.5">Reason</th>
                <th className="px-5 py-3.5">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rail">
              {notes.map((note) => (
                <tr key={note.id}>
                  <td className="px-5 py-3.5 font-medium text-ink">{orderLabel(note.orderId)}</td>
                  <td className="px-5 py-3.5 font-mono text-ink">{formatNpr(note.amount)}</td>
                  <td className="px-5 py-3.5 text-ink">{note.reason}</td>
                  <td className="px-5 py-3.5 text-xs text-ink-soft">{formatDateTime(note.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-sm border border-rail-strong bg-surface shadow-xl">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>Create Credit Note</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  Issue a credit note against a delivered order.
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
              <form onSubmit={onCreate} noValidate className="space-y-4">
                <Field label="Order" error={errors.orderId?.message}>
                  {(c) => (
                    <select
                      {...c}
                      {...register('orderId')}
                      className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink"
                    >
                      <option value="">Choose an order</option>
                      {orderOptions.map((order) => (
                        <option key={order.id} value={order.id}>
                          {order.orderNumber} · {order.status} · {formatNpr(order.total)}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label="Amount (NPR)">
                  {(c) => (
                    <Input {...c} type="number" step="0.01" {...register('amount')} required />
                  )}
                </Field>
                <Field label="Reason">
                  {(c) => (
                    <Input {...c} placeholder="Reason for credit note" {...register('reason')} required />
                  )}
                </Field>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={isSubmitting || creating}>
                    Create credit note
                  </Button>
                </SheetFooter>
              </form>
            </SheetBody>
          </div>
        </div>
      )}
    </div>
  );
}