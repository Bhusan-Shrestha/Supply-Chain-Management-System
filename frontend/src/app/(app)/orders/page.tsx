'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import { ClipboardList, MessageSquare, Plus, Search, Store, Trash2, X } from 'lucide-react';
import { ORDER_STATUSES, createOrderSchema, type Order } from '@scms/schemas';
import Link from 'next/link';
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
import { unitPriceFor } from '@/features/cart/schemas';
import { DeliveryAddressDialog } from '@/features/orders/delivery-address';
import { api } from '@/lib/api';
import { formatDateTime, formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan, useUser } from '@/providers/auth';
import { useLiveRefresh } from '@/providers/live';

const ordersResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      orderNumber: z.string(),
      organizationId: z.string(),
      sellerOrganizationId: z.string(),
      sellerOrganizationType: z.string(),
      sellerOrganizationName: z.string().nullable().optional(),
      buyerOrganizationId: z.string().nullable(),
      buyerOrganizationType: z.string().nullable().optional(),
      buyerOrganizationName: z.string().nullable().optional(),
      status: z.enum(ORDER_STATUSES),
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
      createdAt: z.string(),
      updatedAt: z.string(),
    }),
  ),
  meta: z.object({ total: z.number(), page: z.number(), limit: z.number() }),
});

const directorySchema = z.array(
  z.object({ id: z.string(), name: z.string(), type: z.string() }),
);

const marketplaceSchema = z.array(
  z.object({
    id: z.string(),
    sku: z.string(),
    name: z.string(),
    unit: z.string(),
    price: z.string(),
    moq: z.number(),
    vatApplicable: z.boolean(),
    organizationId: z.string(),
    organizationName: z.string(),
    organizationType: z.string(),
    available: z.number(),
    tiers: z.array(z.object({ minQuantity: z.number(), unitPrice: z.string() })),
    itemType: z.string().nullable().optional(),
    expiryDate: z.string().nullable().optional(),
  }),
);

type FormInput = z.input<typeof createOrderSchema>;
type OrderItem = z.infer<typeof ordersResponseSchema>['data'][number];
type Seller = z.infer<typeof directorySchema>[number];
type MarketProduct = z.infer<typeof marketplaceSchema>[number];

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

const TYPE_LABEL: Record<string, string> = {
  manufacturer: 'Manufacturer',
  wholesaler: 'Wholesaler',
  retailer: 'Retailer',
};

const VAT_RATE = 0.13;

const createOrderDefaults = (): FormInput => ({
  sellerOrganizationId: '',
  buyerOrganizationId: '',
  lines: [{ productId: '', quantity: 1 }],
  idempotencyKey: globalThis.crypto.randomUUID(),
});

/** Sellers act on Pending, Approved and Processing orders; buyers act once an order is Shipped. */
function needsMyAction(order: OrderItem, mine: string | undefined): boolean {
  if (!mine) return false;
  if (order.sellerOrganizationId === mine) return ['Pending', 'Approved', 'Processing'].includes(order.status);
  if (order.buyerOrganizationId === mine) return order.status === 'Shipped';
  return false;
}

function ChatLink({ organizationId, label }: { organizationId: string; label: string }) {
  return (
    <Link href={`/chat?org=${organizationId}`} onClick={(e) => e.stopPropagation()} className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-signal hover:underline">
      <MessageSquare className="size-3" aria-hidden /> {label}
    </Link>
  );
}

function OrdersContent() {
  const router = useRouter();
  const user = useUser();
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [sellers, setSellers] = useState<Seller[]>([]);
  const [marketplace, setMarketplace] = useState<MarketProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  // 'todo' = orders waiting for this organization to act, 'selling' / 'buying' = by role.
  const [view, setView] = useState<'all' | 'todo' | 'selling' | 'buying'>('all');
  const [page, setPage] = useState(1);
  const [totalOrders, setTotalOrders] = useState(0);
  const LIMIT = 50;
  const [modalOpen, setModalOpen] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  // The order waiting for its delivery address to be confirmed.
  const [confirming, setConfirming] = useState<FormInput | null>(null);
  const canCreate = useCan('order.create');

  const form = useForm<FormInput>({
    resolver: zodResolver(createOrderSchema),
    defaultValues: createOrderDefaults(),
    mode: 'onTouched',
  });

  const { register, handleSubmit, reset, formState, setValue, watch, control } = form;
  const { errors, isSubmitting } = formState;
  const { fields, append, remove } = useFieldArray({ control, name: 'lines' });

  const sellerId = watch('sellerOrganizationId');
  const watchedLines = watch('lines');

  const loadOrders = useCallback(async () => {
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
  }, [page, statusFilter]);
  useLiveRefresh(loadOrders);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    async function loadPickers() {
      try {
        const [orgs, products] = await Promise.all([
          api.get('/organizations/directory', directorySchema),
          api.get('/reference/marketplace', marketplaceSchema),
        ]);
        setSellers(orgs);
        setMarketplace(products);
      } catch (err) {
        if (err instanceof ApiError) setFailure(err);
      }
    }
    void loadPickers();
  }, [modalOpen]); // again when the form opens, so stock left is current

  const sellerProducts = useMemo(
    () => marketplace.filter((product) => product.organizationId === sellerId),
    [marketplace, sellerId],
  );
  const productById = useMemo(
    () => new Map(sellerProducts.map((product) => [product.id, product])),
    [sellerProducts],
  );

  // Changing the seller clears the lines, because products belong to one seller.
  useEffect(() => {
    setValue('lines', [{ productId: '', quantity: 1 }]);
  }, [sellerId, setValue]);

  const linePreviews = (watchedLines ?? []).map((line) => {
    const product = productById.get(line.productId);
    const quantity = Number(line.quantity) || 0;
    const subtotal = product ? unitPriceFor(product, quantity) * quantity : 0;
    const vat = product?.vatApplicable ? subtotal * VAT_RATE : 0;
    return { product, quantity, subtotal, vat, total: subtotal + vat };
  });

  const totals = linePreviews.reduce(
    (sum, line) => ({
      subtotal: sum.subtotal + line.subtotal,
      vat: sum.vat + line.vat,
      total: sum.total + line.total,
    }),
    { subtotal: 0, vat: 0, total: 0 },
  );

  const filtered = useMemo(() => {
    let result = orders;
    const mine = user.organization?.id;
    if (view === 'selling') result = result.filter((o) => o.sellerOrganizationId === mine);
    if (view === 'buying') result = result.filter((o) => o.buyerOrganizationId === mine);
    if (view === 'todo') result = result.filter((o) => needsMyAction(o, mine));
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (o) =>
          o.orderNumber.toLowerCase().includes(q) ||
          (o.sellerOrganizationName ?? '').toLowerCase().includes(q) ||
          (o.buyerOrganizationName ?? '').toLowerCase().includes(q) ||
          o.lines.some(
            (line) => line.name.toLowerCase().includes(q) || line.sku.toLowerCase().includes(q),
          ),
      );
    }
    return result;
  }, [orders, search, view, user.organization?.id]);

  const todoCount = orders.filter((o) => needsMyAction(o, user.organization?.id)).length;

  const openCreate = () => {
    reset(createOrderDefaults());
    setFormError(null);
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setFormError(null);
    reset(createOrderDefaults());
  };

  const onCreateOrder = handleSubmit((values) => {
    setFormError(null);
    const short = values.lines.find((l) => Number(l.quantity) > (productById.get(l.productId)?.available ?? 0));
    if (short) {
      const product = productById.get(short.productId);
      setFormError(`Only ${product?.available ?? 0} ${product?.unit ?? ''} of ${product?.name ?? 'this product'} left.`);
      return;
    }
    const small = values.lines.find((l) => Number(l.quantity) < (productById.get(l.productId)?.moq ?? 1));
    if (small) {
      const product = productById.get(small.productId);
      setFormError(`Order at least ${product?.moq ?? 1} ${product?.unit ?? ''} of ${product?.name ?? 'this product'}.`);
      return;
    }
    setConfirming(values);
  });

  const placeOrder = async (values: FormInput, deliveryAddressId: string) => {
    try {
      await api.post('/orders', {
        ...values,
        deliveryAddressId,
        buyerOrganizationId: values.buyerOrganizationId || null,
        lines: values.lines.map(({ productId, quantity }) => ({ productId, quantity })),
      });
      closeModal();
      await loadOrders();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to create order');
    }
  };

  const buyerName = user.organization?.name ?? 'Your organization';

  return (
    <div>
      <PageHeader
        title="Orders"
        description="Buy from suppliers, track approvals and follow each order to delivery."
        actions={
          canCreate ? (
            <Button onClick={openCreate}>
              <Plus className="mr-1.5 size-4" /> New order
            </Button>
          ) : undefined
        }
      />

      {failure && <Alert tone="danger" className="mb-6">{failure.userMessage}</Alert>}

      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Order view">
        {([
          ['all', 'All orders'],
          ['todo', `Needs my action${todoCount ? ` (${todoCount})` : ''}`],
          ['selling', 'I am selling'],
          ['buying', 'I am buying'],
        ] as const)
          .filter(([value]) => user.organization?.type !== 'retailer' || (value !== 'selling' && value !== 'buying'))
          .map(([value, label]) => (
          <Button
            key={value}
            size="sm"
            role="tab"
            aria-selected={view === value}
            variant={view === value ? 'primary' : 'secondary'}
            onClick={() => setView(value)}
          >
            {label}
          </Button>
        ))}
      </div>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by order number, supplier or product..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-10 rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink focus:border-signal focus:outline-none"
        >
          <option value="">All statuses</option>
          {ORDER_STATUSES.map((status) => (
            <option key={status} value={status}>
              {status}
            </option>
          ))}
        </select>
        <p className="text-xs text-ink-soft">
          Showing{' '}
          <span className="font-semibold text-ink">
            {totalOrders === 0 ? 0 : Math.min((page - 1) * LIMIT + 1, totalOrders)} –{' '}
            {Math.min(page * LIMIT, totalOrders)}
          </span>{' '}
          of <span className="font-semibold text-ink">{totalOrders}</span> orders
        </p>
      </div>

      {loading ? (
        <ListSkeleton label="Loading orders..." />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={search || statusFilter ? 'No matching orders' : 'No orders yet'}
          action={
            canCreate && !search && !statusFilter ? (
              <Button onClick={openCreate}>Create your first order</Button>
            ) : undefined
          }
        >
          {search || statusFilter
            ? 'Try adjusting your search or status filter.'
            : 'Orders you create will appear here.'}
        </EmptyState>
      ) : (
        <Sheet className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">Order #</th>
                  <th className="px-5 py-3.5">Supplier (seller)</th>
                  <th className="px-5 py-3.5">Buyer</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Total</th>
                  <th className="px-5 py-3.5">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {filtered.map((order) => (
                  <tr key={order.id} onClick={() => router.push(`/orders/${order.id}`)} className="cursor-pointer transition-colors hover:bg-sunken/40">
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs font-bold text-ink">
                      <Link href={`/orders/${order.id}`} onClick={(e) => e.stopPropagation()} className="underline-offset-4 hover:underline">
                        {order.orderNumber}
                      </Link>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-ink">
                        {order.sellerOrganizationName ?? 'Unknown seller'}
                      </div>
                      {order.sellerOrganizationId !== user.organization?.id && (
                        <ChatLink organizationId={order.sellerOrganizationId} label="Chat with seller" />
                      )}
                      <div className="text-xs text-ink-soft">
                        {TYPE_LABEL[order.sellerOrganizationType] ?? order.sellerOrganizationType}
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-ink">
                        {order.buyerOrganizationName ?? 'Unknown buyer'}
                      </div>
                      {order.buyerOrganizationId && order.buyerOrganizationId !== user.organization?.id && (
                        <ChatLink organizationId={order.buyerOrganizationId} label="Chat with buyer" />
                      )}
                      <div className="text-xs text-ink-soft">
                        {order.buyerOrganizationType
                          ? (TYPE_LABEL[order.buyerOrganizationType] ?? order.buyerOrganizationType)
                          : 'No buyer recorded'}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <Badge tone={STATUS_BADGE[order.status]}>{order.status}</Badge>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right font-medium text-ink">
                      {formatNpr(order.total)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">
                      {formatDateTime(order.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between gap-4 border-t border-rail px-5 py-3">
            <Button
              variant="secondary"
              size="sm"
              disabled={page === 1 || loading}
              onClick={() => setPage((current) => current - 1)}
            >
              Prev
            </Button>
            <span className="text-xs text-ink-soft">
              Page <span className="font-semibold text-ink">{page}</span> of{' '}
              <span className="font-semibold text-ink">{Math.ceil(totalOrders / LIMIT) || 1}</span>
            </span>
            <Button
              variant="secondary"
              size="sm"
              disabled={page * LIMIT >= totalOrders || loading}
              onClick={() => setPage((current) => current + 1)}
            >
              Next
            </Button>
          </div>
        </Sheet>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[1px] sm:items-center sm:p-4">
          <div className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-2xl border border-rail-strong bg-surface shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-md">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>Create order</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  Choose a supplier and products. Prices, VAT and totals are calculated from their catalog.
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </SheetHeader>

            <SheetBody>
              {formError && <Alert tone="danger" className="mb-4">{formError}</Alert>}

              <form onSubmit={onCreateOrder} noValidate className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Supplier (seller)" error={errors.sellerOrganizationId?.message}>
                    {(c) => (
                      <select
                        {...c}
                        {...register('sellerOrganizationId')}
                        className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink"
                      >
                        <option value="">Choose a supplier</option>
                        {sellers.map((seller) => (
                          <option key={seller.id} value={seller.id}>
                            {seller.name} — {TYPE_LABEL[seller.type] ?? seller.type}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                  <div>
                    <p className="mb-1.5 text-sm font-medium">Buyer</p>
                    <div className="flex h-10 items-center gap-2 rounded-sm border border-rail bg-sunken px-3 text-sm text-ink">
                      <Store className="size-4 text-ink-soft" aria-hidden />
                      <span className="truncate">{buyerName}</span>
                      <span className="ml-auto text-xs text-ink-faint">you</span>
                    </div>
                  </div>
                </div>

                <div className="pt-1">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold uppercase tracking-wider text-ink-soft">
                      Line items
                    </h3>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => append({ productId: '', quantity: 1 })}
                      disabled={!sellerId}
                    >
                      <Plus className="mr-1 size-3.5" /> Add line item
                    </Button>
                  </div>

                  {!sellerId && (
                    <p className="rounded-sm border border-dashed border-rail-strong px-4 py-3 text-sm text-ink-soft">
                      Choose a supplier first, then add the products you want to buy.
                    </p>
                  )}

                  {sellerId && sellerProducts.length === 0 && (
                    <p className="rounded-sm border border-dashed border-rail-strong px-4 py-3 text-sm text-ink-soft">
                      This supplier has no active products right now.
                    </p>
                  )}

                  <div className="space-y-3">
                    {fields.map((field, index) => {
                      const preview = linePreviews[index];
                      return (
                        <div key={field.id} className="rounded-sm border border-rail bg-sunken/30 p-4">
                          <div className="grid gap-3 sm:grid-cols-[1fr_7rem_auto]">
                            <Field
                              label={`Product ${index + 1}`}
                              error={errors.lines?.[index]?.productId?.message}
                            >
                              {(c) => (
                                <select
                                  {...c}
                                  {...register(`lines.${index}.productId`)}
                                  disabled={!sellerId}
                                  className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink"
                                >
                                  <option value="">Choose a product</option>
                                  {sellerProducts.map((product) => (
                                    <option key={product.id} value={product.id}>
                                      {product.name} — {formatNpr(product.price)} / {product.unit} ({product.available} left)
                                    </option>
                                  ))}
                                </select>
                              )}
                            </Field>
                            <Field label="Quantity" error={errors.lines?.[index]?.quantity?.message}>
                              {(c) => (
                                <Input
                                  {...c}
                                  type="number"
                                  min={1}
                                  max={preview?.product?.available}
                                  {...register(`lines.${index}.quantity`, { valueAsNumber: true })}
                                />
                              )}
                            </Field>
                            <button
                              type="button"
                              onClick={() => remove(index)}
                              disabled={fields.length <= 1}
                              className="self-end rounded-sm p-2 text-danger hover:bg-danger hover:text-surface disabled:opacity-40"
                              aria-label="Remove line"
                            >
                              <Trash2 className="size-4" />
                            </button>
                          </div>

                          {preview?.product && (
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-rail pt-2 text-xs text-ink-soft">
                              <span>
                                {preview.product.sku} · MOQ {preview.product.moq} {preview.product.unit} · {preview.product.available} left
                                {preview.quantity > preview.product.available ? ' · more than is left' : ''}
                                {preview.quantity > 0 && preview.quantity < preview.product.moq
                                  ? ' · below minimum order quantity'
                                  : ''}
                              </span>
                              <span>
                                {preview.product.vatApplicable ? '13% VAT' : 'VAT exempt'} ·{' '}
                                <span className="font-medium text-ink">{formatNpr(preview.total)}</span>
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1 rounded-sm border border-rail bg-sunken/40 px-4 py-3 text-sm">
                  <div className="flex justify-between text-ink-soft">
                    <span>Subtotal</span>
                    <span>{formatNpr(totals.subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-ink-soft">
                    <span>VAT</span>
                    <span>{formatNpr(totals.vat)}</span>
                  </div>
                  <div className="flex justify-between border-t border-rail pt-1 font-semibold text-ink">
                    <span>Total</span>
                    <span>{formatNpr(totals.total)}</span>
                  </div>
                </div>

                <SheetFooter className="flex justify-end gap-3 border-t border-rail pt-4">
                  <Button type="button" variant="secondary" onClick={closeModal}>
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

      {confirming && (
        <DeliveryAddressDialog
          onClose={() => setConfirming(null)}
          onConfirm={(addressId) => {
            setConfirming(null);
            void placeOrder(confirming, addressId);
          }}
        />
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
