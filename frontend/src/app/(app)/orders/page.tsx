'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import { ClipboardList, Plus, Search, X } from 'lucide-react';
import {
  ORDER_STATUSES,
  createOrderSchema,
  type Order,
} from '@scms/schemas';
import Link from 'next/link';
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

const ordersResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      orderNumber: z.string(),
      organizationId: z.string(),
      sellerOrganizationId: z.string(),
      sellerOrganizationType: z.string(),
      buyerOrganizationId: z.string().nullable(),
      buyerOrganizationType: z.string().optional(),
      status: z.enum(ORDER_STATUSES),
      paymentTerm: z.string(),
      paymentStatus: z.string(),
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
      subtotal: z.string(),
      vatAmount: z.string(),
      total: z.string(),
      idempotencyKey: z.string(),
      createdAt: z.string(),
      updatedAt: z.string(),
    }),
  ),
  meta: z.object({ total: z.number(), page: z.number(), limit: z.number() }),
});

type FormInput = z.infer<typeof createOrderSchema>;
type OrderItem = z.infer<typeof ordersResponseSchema>['data'][number];

type BadgeTone = 'neutral' | 'ok' | 'warn' | 'danger' | 'info' | 'signal';
const STATUS_BADGE: Record<Order['status'], BadgeTone> = {
  Pending: 'neutral',
  Approved: 'info',
  Rejected: 'danger',
  Cancelled: 'danger',
  Processing: 'info',
  Shipped: 'info',
  Received: 'ok',
  Completed: 'ok',
};

const createOrderDefaults = (): FormInput => ({
  sellerOrganizationId: '',
  buyerOrganizationId: '',
  paymentTerm: 'FULL',
  lines: [{ productId: '', quantity: 1 }],
  idempotencyKey: globalThis.crypto.randomUUID(),
});

function OrdersContent() {
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [page, setPage] = useState(1);
  const [totalOrders, setTotalOrders] = useState(0);
  const LIMIT = 50;
  const [modalOpen, setModalOpen] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const canCreate = useCan('order.create');

  const form = useForm<FormInput>({
    resolver: zodResolver(createOrderSchema),
    defaultValues: createOrderDefaults(),
    mode: 'onTouched',
  });

  const { register, handleSubmit, reset, formState, setValue, getValues } = form;
  const { isSubmitting } = formState;

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const offset = (page - 1) * LIMIT;
      const res = await api.get(
        `/orders?limit=${LIMIT}&offset=${offset}${statusFilter ? `&status=${statusFilter}` : ''}`,
        ordersResponseSchema,
      );
      setOrders(res.data);
      setTotalOrders(res.meta.total);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else throw err;
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, LIMIT]);

  // Reset to page 1 when the search or status filter changes.
  useEffect(() => {
    setPage(1);
  }, [search, statusFilter]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const filtered = useMemo(() => {
    let result = orders;
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (o) =>
          o.orderNumber.toLowerCase().includes(q) ||
          o.lines.some((line) => line.name.toLowerCase().includes(q) || line.sku.toLowerCase().includes(q)),
      );
    }
    if (statusFilter) result = result.filter((o) => o.status === statusFilter);
    return result;
  }, [orders, search, statusFilter]);

  const addLine = () => {
    const lines = getValues('lines');
    lines.push({ productId: '', quantity: 1 });
    setValue('lines', lines);
  };

  const removeLine = (index: number) => {
    const lines = getValues('lines');
    if (lines.length > 1) {
      lines.splice(index, 1);
      setValue('lines', lines);
    }
  };

  const onCreateOrder = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api.post('/orders', {
        ...values,
        buyerOrganizationId: values.buyerOrganizationId || null,
        lines: values.lines.map(({ productId, quantity }) => ({ productId, quantity })),
      });
      reset(createOrderDefaults());
      setModalOpen(false);
      await loadOrders();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to create order');
    }
  });

  return (
    <div>
      <PageHeader
        title="Orders"
        description="Create orders along the supply chain and move them through approval, dispatch and delivery."
        actions={
          <div className="flex flex-wrap gap-2">
            {canCreate && (
              <Button onClick={() => setModalOpen(true)}>
                <Plus className="mr-1.5 size-4" /> New order
              </Button>
            )}
          </div>
        }
      />

      {failure && <Alert tone="danger" className="mb-6">{failure.userMessage}</Alert>}

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by order number or product..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <div className="flex gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink focus:border-signal focus:outline-none"
          >
            <option value="">All statuses</option>
            {ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <p className="text-xs text-ink-soft">
          Showing{' '}
          <span className="font-semibold text-ink">
            {Math.min((page - 1) * LIMIT + 1, totalOrders)} –{' '}
            {Math.min(page * LIMIT, totalOrders)}
          </span>{' '}
          of <span className="font-semibold text-ink">{totalOrders}</span> orders
        </p>
      </div>

      <div className="flex items-center justify-between gap-4">
        <Button
          variant="secondary"
          size="sm"
          disabled={page === 1 || loading}
          onClick={() => setPage((p) => p - 1)}
        >
          Prev
        </Button>
        <span className="text-xs text-ink-soft">
          Page <span className="font-semibold text-ink">{page}</span> of{' '}
          <span className="font-semibold text-ink">
            {Math.ceil(totalOrders / LIMIT) || 1}
          </span>
        </span>
        <Button
          variant="secondary"
          size="sm"
          disabled={page * LIMIT >= totalOrders || loading}
          onClick={() => setPage((p) => p + 1)}
        >
          Next
        </Button>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-soft">Loading orders...</div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={search || statusFilter ? 'No matching orders' : 'No orders yet'}
          action={
            canCreate && !search && !statusFilter ? (
              <Button onClick={() => setModalOpen(true)}>Create your first order</Button>
            ) : undefined
          }
        >
          {search || statusFilter ? 'Try adjusting your search or status filter.' : 'Orders you create will appear here.'}
        </EmptyState>
      ) : (
        <Sheet className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">Order #</th>
                  <th className="px-5 py-3.5">Buyer</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Total</th>
                  <th className="px-5 py-3.5 text-right">Payment</th>
                  <th className="px-5 py-3.5">Created</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {filtered.map((o) => (
                  <tr key={o.id} className="transition-colors hover:bg-sunken/20">
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs font-bold text-ink">
                      {o.orderNumber}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-ink">{o.buyerOrganizationType ?? 'Customer'}</div>
                      <div className="text-xs text-ink-soft">{o.buyerOrganizationId ?? '—'}</div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <Badge tone={STATUS_BADGE[o.status]}>{o.status}</Badge>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right font-medium text-ink">
                      {formatNpr(o.total)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right text-ink-soft">
                      {o.paymentStatus}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">
                      {formatDateTime(o.createdAt)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right">
                      <Link href={`/orders/${o.id}`}>
                        <Button size="sm" variant="secondary">
                          View
                        </Button>
                      </Link>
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
          <div className="w-full max-w-2xl rounded-sm border border-rail-strong bg-surface shadow-xl">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>Create order</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  Set the seller, products and quantities. Prices and tax are calculated from catalog data.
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
              <form onSubmit={onCreateOrder} noValidate className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Seller organization ID">
                    {(c) => (
                      <Input {...c} placeholder="Seller UUID" {...register('sellerOrganizationId')} />
                    )}
                  </Field>
                  <Field label="Payment term">
                    {(c) => (
                      <select {...c} {...register('paymentTerm')} className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink">
                        <option value="FULL">Full</option>
                        <option value="ADVANCE">Advance</option>
                        <option value="CREDIT">Credit</option>
                      </select>
                    )}
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-1">
                  <Field label="Buyer organization ID">
                    {(c) => (
                      <Input {...c} placeholder="Buyer UUID (optional)" {...register('buyerOrganizationId')} />
                    )}
                  </Field>
                </div>

                <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-ink-soft">
                  Line items
                </h3>
                {getValues('lines').map((_, idx) => (
                  <div key={idx} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] border border-rail p-4 rounded-sm bg-sunken/30">
                    <Field label="Product ID">
                      {(c) => (
                        <Input {...c} placeholder="Product UUID" {...register(`lines.${idx}.productId`)} />
                      )}
                    </Field>
                    <Field label="Qty">
                      {(c) => (
                        <Input {...c} type="number" min={1} {...register(`lines.${idx}.quantity`, { valueAsNumber: true })} />
                      )}
                    </Field>
                    <button
                      type="button"
                      onClick={() => removeLine(idx)}
                      disabled={getValues('lines').length <= 1}
                      className="self-end p-2 text-ink-soft hover:bg-sunken"
                      aria-label="Remove line"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                ))}
                <button type="button" onClick={addLine} className="text-sm text-signal underline underline-offset-4 hover:text-signal">
                  + Add line item
                </button>

                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={isSubmitting}>
                    Create order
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

export default function OrdersPage() {
  return (
    <RequirePermission anyOf={['order.view', 'order.create']}>
      <OrdersContent />
    </RequirePermission>
  );
}
