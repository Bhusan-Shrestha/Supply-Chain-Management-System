'use client';

import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Boxes, ClipboardList, Plus, Search, Truck, X } from 'lucide-react';
import {
  recordStockMovementSchema,
  createReservationSchema,
  type StockBalance,
  type StockMovement,
} from '@scms/schemas';
import { PageHeader } from '@/components/shell/page-header';
import { ProductThumb } from '@/components/product-thumb';
import { Alert } from '@/components/ui/alert';
import { ListSkeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Sheet, SheetBody, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { SendToMarketplace } from '@/features/inventory/send-to-marketplace';
import { api } from '@/lib/api';
import { formatDateOnly, formatDateTime, formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';
import { useLiveRefresh } from '@/providers/live';

const balancesSchema = z.array(
  z.object({
    productId: z.string(),
    productName: z.string().nullable().optional(),
    sku: z.string().nullable().optional(),
    unit: z.string().nullable().optional(),
    onHand: z.number(),
    reserved: z.number(),
    available: z.number(),
    updatedAt: z.string(),
  }),
);

const productsResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      price: z.string(),
      listed: z.boolean(),
    }),
  ),
  meta: z.object({ total: z.number(), page: z.number(), limit: z.number() }),
});

const movementsResponseSchema = z.array(
  z.object({
    id: z.string(),
    organizationId: z.string(),
    productId: z.string(),
    productName: z.string().nullable().optional(),
    sku: z.string().nullable().optional(),
    unit: z.string().nullable().optional(),
    batchId: z.string().nullable().optional(),
    type: z.enum(['IN', 'OUT', 'ADJUSTMENT', 'TRANSFER']),
    quantity: z.number(),
    reference: z.string().nullable(),
    reason: z.string(),
    createdAt: z.string(),
  }),
);

const reservationsResponseSchema = z.array(
  z.object({
    id: z.string(),
    organizationId: z.string(),
    productId: z.string(),
    productName: z.string(),
    sku: z.string(),
    unit: z.string(),
    quantity: z.number(),
    unitPrice: z.string(),
    totalAmount: z.string(),
    status: z.string(),
    orderId: z.string().nullable().optional(),
    createdAt: z.string(),
  }),
);

const nearExpiryResponseSchema = z.array(
  z.object({
    id: z.string(),
    batchNumber: z.string(),
    expiryDate: z.string(),
    currentQuantity: z.number(),
    productId: z.string(),
    productName: z.string(),
  }),
);

type MovementInput = z.input<typeof recordStockMovementSchema>;
type ReservationInput = z.input<typeof createReservationSchema>;

function InventoryContent() {
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'balances' | 'movements' | 'reservations' | 'nearexpiry'>('balances');
  const [balances, setBalances] = useState<StockBalance[]>([]);
  const [products, setProducts] = useState<{ id: string; name: string; price: string; listed: boolean }[]>([]);
  const [sending, setSending] = useState<{ id: string; name: string; price: string } | null>(null);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<ApiError | null>(null);

  const [movementModal, setMovementModal] = useState(false);
  const [reservationModal, setReservationModal] = useState(false);
  const [nearExpiryModal, setNearExpiryModal] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [reservations, setReservations] = useState<Array<{
    id: string;
    productId: string;
    productName: string;
    sku: string;
    unit: string;
    quantity: number;
    unitPrice: string;
    totalAmount: string;
    status: string;
    orderId?: string | null | undefined;
    createdAt: string;
  }>>([]);
  const [nearExpiry, setNearExpiry] = useState<Array<{
    id: string;
    batchNumber: string;
    expiryDate: string;
    currentQuantity: number;
    productId: string;
    productName: string;
  }>>([]);

  const canAdjust = useCan('stock.adjust');
  const canList = useCan('product.update');

  const unlist = async (productId: string) => {
    setFailure(null);
    try {
      await api.put(`/products/${productId}`, { listed: false });
      await loadData();
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    }
  };

  const movementForm = useForm<MovementInput>({
    resolver: zodResolver(recordStockMovementSchema),
    defaultValues: {
      type: 'IN',
      productId: '',
      quantity: 10,
      reason: '',
      reference: '',
    },
    mode: 'onTouched',
  });

  const reservationForm = useForm<ReservationInput>({
    resolver: zodResolver(createReservationSchema),
    defaultValues: {
      productId: '',
      quantity: 1,
      unitPrice: '',
    },
    mode: 'onTouched',
  });

  const loadData = useCallback(async () => {
    setFailure(null);
    try {
      const [balRes, prodRes, movRes, resRes, neRes] = await Promise.all([
        api.get('/stock/balances', balancesSchema).catch(() => []),
        api.get('/products?limit=100', productsResponseSchema).catch(() => ({ data: [] })),
        api.get('/stock/movements', movementsResponseSchema).catch(() => []),
        api.get('/stock/reservations', reservationsResponseSchema).catch(() => []),
        api.get('/stock/near-expiry', nearExpiryResponseSchema).catch(() => []),
      ]);
      setBalances(balRes);
      setProducts((prodRes.data ?? []).map((p) => ({ id: p.id, name: p.name, price: p.price, listed: p.listed })));
      setMovements(
        movRes.map((m) => ({
          ...m,
          reference: m.reference ?? undefined,
          batchId: m.batchId ?? undefined,
        })),
      );
      setReservations(resRes);
      setNearExpiry(neRes);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else throw err;
    } finally {
      setLoading(false);
    }
  }, []);
  useLiveRefresh(loadData);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Prefer the name that came with the row (the API joins products). The local
  // product list is only a fallback, so a raw UUID is never shown to the user.
  const getProductName = (productId: string, fallback?: string | null) => {
    if (fallback) return fallback;
    const p = products.find((x) => x.id === productId);
    return p ? p.name : 'Unknown product';
  };

  const selectedReservationProduct = reservationForm.watch('productId');
  const reservationQuantity = reservationForm.watch('quantity');
  const reservationUnitPrice = reservationForm.watch('unitPrice');
  const reservationTotal =
    Number(reservationUnitPrice || 0) * Number(reservationQuantity || 0);

  useEffect(() => {
    if (!selectedReservationProduct) return;
    const product = products.find((p) => p.id === selectedReservationProduct);
    if (product) reservationForm.setValue('unitPrice', product.price, { shouldValidate: true });
  }, [selectedReservationProduct, products, reservationForm]);

  const onRecordMovement = movementForm.handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api.post('/stock/movements', values);
      movementForm.reset();
      setMovementModal(false);
      await loadData();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to record stock movement');
    }
  });

  const onCreateReservation = reservationForm.handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api.post('/stock/reservations', values);
      reservationForm.reset();
      setReservationModal(false);
      await loadData();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to create reservation');
    }
  });

  /** Keep only rows where any visible field contains the search text. */
  const inView = <T extends object>(rows: T[]): T[] => {
    const q = search.trim().toLowerCase();
    return q ? rows.filter((row) => Object.values(row).some((v) => typeof v === 'string' && v.toLowerCase().includes(q))) : rows;
  };

  const releaseReservation = async (id: string) => {
    if (!window.confirm('Release this reserved stock back to available?')) return;
    try {
      await api.post(`/stock/reservations/${id}/release`, {});
      await loadData();
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    }
  };

  const totalOnHand = balances.reduce((acc, b) => acc + b.onHand, 0);
  const totalAvailable = balances.reduce((acc, b) => acc + b.available, 0);
  const totalReserved = balances.reduce((acc, b) => acc + b.reserved, 0);

  return (
    <div>
      <PageHeader
        title="Inventory"
        description="Real-time stock balance tracking and movements."
        actions={
          <div className="flex flex-wrap gap-2">
            {canAdjust && (
              <Button onClick={() => setReservationModal(true)}>
                <ClipboardList className="mr-1.5 size-4" /> Reserve stock
              </Button>
            )}
            {canAdjust && (
              <Button onClick={() => setMovementModal(true)}>
                <Plus className="mr-1.5 size-4" /> Record movement
              </Button>
            )}
          </div>
        }
      />

      {failure && <Alert tone="danger" className="mb-6">{failure.userMessage}</Alert>}

      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Sheet className="p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-ink-soft">On Hand Units</p>
          <p className="mt-2 font-display text-3xl text-ink">{totalOnHand.toLocaleString()}</p>
        </Sheet>
        <Sheet className="p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-ink-soft">Available for Sale</p>
          <p className="mt-2 font-display text-3xl text-signal">{totalAvailable.toLocaleString()}</p>
        </Sheet>
        <Sheet className="p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-ink-soft">Reserved / In Process</p>
          <p className="mt-2 font-display text-3xl text-ink-soft">{totalReserved.toLocaleString()}</p>
        </Sheet>
      </div>

      <div className="relative mb-4 w-full max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search product, SKU, reference or reason..."
          aria-label="Search inventory"
          className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
        />
      </div>

      <div className="mb-6 flex overflow-x-auto border-b border-rail">
        <button
          type="button"
          onClick={() => setTab('balances')}
          className={`border-b-2 px-4 py-2 text-sm font-medium transition-colors ${tab === 'balances' ? 'border-signal text-ink font-semibold' : 'border-transparent text-ink-soft hover:text-ink'}`}
        >
          Stock Balances ({balances.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('movements')}
          className={`border-b-2 px-4 py-2 text-sm font-medium transition-colors ${tab === 'movements' ? 'border-signal text-ink font-semibold' : 'border-transparent text-ink-soft hover:text-ink'}`}
        >
          Movement History ({movements.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('reservations')}
          className={`border-b-2 px-4 py-2 text-sm font-medium transition-colors ${tab === 'reservations' ? 'border-signal text-ink font-semibold' : 'border-transparent text-ink-soft hover:text-ink'}`}
        >
          Reservations ({reservations.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('nearexpiry')}
          className={`border-b-2 px-4 py-2 text-sm font-medium transition-colors ${tab === 'nearexpiry' ? 'border-signal text-ink font-semibold' : 'border-transparent text-ink-soft hover:text-ink'}`}
        >
          Near Expiry ({nearExpiry.length})
        </button>
      </div>

      {renderTabContent()}

      {sending && (
        <SendToMarketplace
          product={sending}
          onClose={() => { setSending(null); void loadData(); }}
          onSent={() => { setSending(null); void loadData(); }}
        />
      )}

      {movementModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[1px] sm:items-center sm:p-4">
          <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-2xl border border-rail-strong bg-surface shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-md">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>Record Stock Movement</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  Writes an immutable entry to the ledger and updates stock balances.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMovementModal(false)}
                className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink"
                aria-label="Close modal"
              >
                <X className="size-4" />
              </button>
            </SheetHeader>

            <SheetBody>
              {formError && <Alert tone="danger" className="mb-4">{formError}</Alert>}

              <form onSubmit={onRecordMovement} noValidate className="space-y-4">
                <Field label="Movement Type" error={movementForm.formState.errors.type?.message}>
                  {(c) => (
                    <select
                      {...c}
                      {...movementForm.register('type')}
                      className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink hover:border-ink-faint focus:border-signal focus:outline-none"
                    >
                      <option value="IN">IN — Receive Supplier Shipment / Return</option>
                      <option value="OUT">OUT — Dispatch / Production Consumption</option>
                    </select>
                  )}
                </Field>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Product" error={movementForm.formState.errors.productId?.message}>
                    {(c) => (
                      <select
                        {...c}
                        {...movementForm.register('productId')}
                        className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink"
                      >
                        <option value="">Choose a product</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Quantity" error={movementForm.formState.errors.quantity?.message}>
                    {(c) => (
                      <Input
                        {...c}
                        type="number"
                        min={1}
                        {...movementForm.register('quantity', { valueAsNumber: true })}
                      />
                    )}
                  </Field>
                  <Field label="Reference document #" optional error={movementForm.formState.errors.reference?.message}>
                    {(c) => (
                      <Input
                        {...c}
                        placeholder="e.g. GRN-0102 / INV-99"
                        {...movementForm.register('reference')}
                      />
                    )}
                  </Field>
                </div>

                <Field label="Reason / notes" error={movementForm.formState.errors.reason?.message}>
                  {(c) => (
                    <Input
                      {...c}
                      placeholder="e.g. Direct supplier delivery received"
                      {...movementForm.register('reason')}
                    />
                  )}
                </Field>

                <div className="mt-6 flex justify-end gap-3 border-t border-rail pt-4">
                  <Button type="button" variant="secondary" onClick={() => setMovementModal(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={movementForm.formState.isSubmitting}>
                    Record entry
                  </Button>
                </div>
              </form>
            </SheetBody>
          </div>
        </div>
      )}

      {canAdjust && reservationModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[1px] sm:items-center sm:p-4">
          <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-2xl border border-rail-strong bg-surface shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-md">
            <div className="flex flex-row items-center justify-between p-5 border-b border-rail">
              <div>
                <h3 className="text-sm font-semibold text-ink">Reserve Stock</h3>
                <p className="mt-1 text-xs text-ink-soft">Hold stock for upcoming orders or production.</p>
              </div>
              <button
                type="button"
                onClick={() => setReservationModal(false)}
                className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink"
                aria-label="Close modal"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="p-5">
              {formError && <Alert tone="danger" className="mb-4">{formError}</Alert>}
              <form onSubmit={onCreateReservation} noValidate className="space-y-4">
                <Field label="Product" error={reservationForm.formState.errors.productId?.message}>
                  {(c) => (
                    <select
                      {...c}
                      {...reservationForm.register('productId')}
                      className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink"
                    >
                      <option value="">Choose a product</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Unit price (NPR)" error={reservationForm.formState.errors.unitPrice?.message}>
                    {(c) => (
                      <Input
                        {...c}
                        inputMode="decimal"
                        placeholder="0.00"
                        {...reservationForm.register('unitPrice', {
                          setValueAs: (value) => (value === '' ? undefined : value),
                        })}
                      />
                    )}
                  </Field>
                  <Field label="Quantity" error={reservationForm.formState.errors.quantity?.message}>
                    {(c) => (
                      <Input
                        {...c}
                        type="number"
                        min={1}
                        {...reservationForm.register('quantity', { valueAsNumber: true })}
                      />
                    )}
                  </Field>
                </div>

                <div className="flex items-center justify-between rounded-sm border border-rail bg-sunken/40 px-4 py-3">
                  <span className="text-sm text-ink-soft">Reservation value</span>
                  <span className="font-display text-lg font-semibold text-ink">
                    {formatNpr(reservationTotal)}
                  </span>
                </div>
                <div className="mt-6 flex justify-end gap-3 border-t border-rail pt-4">
                  <Button type="button" variant="secondary" onClick={() => setReservationModal(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={reservationForm.formState.isSubmitting}>
                    Create reservation
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {nearExpiryModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[1px] sm:items-center sm:p-4">
          <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-2xl border border-rail-strong bg-surface shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-md">
            <div className="flex flex-row items-center justify-between p-5 border-b border-rail">
              <div>
                <h3 className="text-sm font-semibold text-ink">Near Expiry Alerts</h3>
                <p className="mt-1 text-xs text-ink-soft">Batches approaching expiry within the next 30 days.</p>
              </div>
              <button
                type="button"
                onClick={() => setNearExpiryModal(false)}
                className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink"
                aria-label="Close modal"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="p-5">
              {nearExpiry.length === 0 ? (
                <p className="text-ink-soft text-sm">No near-expiry stock.</p>
              ) : (
                <div className="space-y-3">
                  {nearExpiry.map((n) => (
                    <div
                      key={n.id}
                      className="flex items-start justify-between gap-3 p-3 rounded-sm border border-rail bg-surface"
                    >
                      <ProductThumb productId={n.productId} />
                      <div className="flex-1">
                        <p className="text-sm font-medium text-ink">{n.batchNumber}</p>
                        <p className="text-xs text-ink-soft">{n.productName}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-medium text-ink">{n.currentQuantity.toLocaleString()}</p>
                        <p className="text-xs text-ink-soft">Expires {formatDateOnly(n.expiryDate)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );

  function renderTabContent() {
    if (loading) {
      return <ListSkeleton label="Loading inventory ledger..." />;
    }

    if (tab === 'balances') {
      if (balances.length === 0) {
        return (
          <EmptyState
            icon={Boxes}
            title="No inventory records"
            action={
              canAdjust ? (
                <Button onClick={() => setMovementModal(true)}>Record initial receipt</Button>
              ) : undefined
            }
          >
            No stock movements have been recorded yet. Record an initial receipt to begin tracking.
          </EmptyState>
        );
      }
      return (
        <Sheet className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">Product</th>
                  <th className="px-5 py-3.5 text-right">On Hand</th>
                  <th className="px-5 py-3.5 text-right">Reserved</th>
                  <th className="px-5 py-3.5 text-right">Available</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Last Updated</th>
                  {canList && <th className="px-5 py-3.5">Marketplace</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {inView(balances).map((b, idx) => (
                  <tr key={`${b.productId}-${idx}`} className="transition-colors hover:bg-sunken/20">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <ProductThumb productId={b.productId} />
                        <div>
                          <div className="font-medium text-ink">
                            {getProductName(b.productId, b.productName)}
                          </div>
                          <div className="font-mono text-xs text-ink-soft">{b.sku ?? '—'}</div>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right font-medium text-ink">
                      {b.onHand.toLocaleString()}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right text-ink-soft">
                      {b.reserved.toLocaleString()}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right font-semibold text-signal">
                      {b.available.toLocaleString()}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      {b.available > 0 ? (
                        <Badge tone="ok" dot>In Stock</Badge>
                      ) : (
                        <Badge tone="warn" dot>Zero Stock</Badge>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">
                      {formatDateTime(b.updatedAt)}
                    </td>
                    {canList && (
                      <td className="whitespace-nowrap px-5 py-3.5">
                        {products.filter((p) => p.id === b.productId).map((p) => p.listed ? (
                          <Button key={p.id} size="sm" variant="secondary" onClick={() => void unlist(p.id)}>Remove from marketplace</Button>
                        ) : (
                          <Button key={p.id} size="sm" onClick={() => setSending(p)}>Send to marketplace</Button>
                        ))}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Sheet>
      );
    }

    if (tab === 'movements') {
      if (movements.length === 0) {
        return (
          <EmptyState
            icon={Boxes}
            title="No movement logs"
          >
            The immutable movement log is currently empty.
          </EmptyState>
        );
      }
      return (
        <Sheet className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">Date</th>
                  <th className="px-5 py-3.5">Type</th>
                  <th className="px-5 py-3.5">Quantity</th>
                  <th className="px-5 py-3.5">Reason</th>
                  <th className="px-5 py-3.5">Reference</th>
                  <th className="px-5 py-3.5">Product</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {inView(movements).map((m) => (
                  <tr key={m.id} className="transition-colors hover:bg-sunken/20">
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">
                      {formatDateTime(m.createdAt)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      {m.type === 'IN' ? (
                        <Badge tone="ok" className="gap-1">
                          <ArrowDownLeft className="size-3" /> IN
                        </Badge>
                      ) : m.type === 'OUT' ? (
                        <Badge tone="warn" className="gap-1">
                          <ArrowUpRight className="size-3" /> OUT
                        </Badge>
                      ) : (
                        <Badge tone="info">{m.type}</Badge>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-semibold text-ink">
                      {m.quantity.toLocaleString()}
                    </td>
                    <td className="px-5 py-3.5 text-ink-soft">{m.reason}</td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs text-ink-soft">
                      {m.reference ?? '—'}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <ProductThumb productId={m.productId} />
                        <div>
                          <div className="text-ink-soft">{getProductName(m.productId, m.productName)}</div>
                          <div className="font-mono text-xs text-ink-faint">{m.sku ?? '—'}</div>
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Sheet>
      );
    }

    if (tab === 'reservations') {
      if (reservations.length === 0) {
        return (
          <EmptyState
            icon={ClipboardList}
            title="No stock reservations"
          >
            Reserve stock to hold it for upcoming orders or production.
          </EmptyState>
        );
      }
      return (
        <Sheet className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">Product</th>
                  <th className="px-5 py-3.5 text-right">Quantity</th>
                  <th className="px-5 py-3.5 text-right">Unit price</th>
                  <th className="px-5 py-3.5 text-right">Value</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Reserved</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {inView(reservations).map((r) => (
                  <tr key={r.id} className="transition-colors hover:bg-sunken/20">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <ProductThumb productId={r.productId} />
                        <div>
                          <div className="font-medium text-ink">{r.productName || getProductName(r.productId)}</div>
                          <div className="font-mono text-xs text-ink-soft">
                            {r.sku} · {r.unit}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right text-ink">
                      {r.quantity.toLocaleString()} {r.unit}
                    </td>
                    <td className="px-5 py-3.5 text-right text-ink-soft">{formatNpr(r.unitPrice)}</td>
                    <td className="px-5 py-3.5 text-right font-medium text-ink">
                      {formatNpr(r.totalAmount)}
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge tone="ok" dot>{r.status}</Badge>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-ink-soft">{formatDateTime(r.createdAt)}</td>
                    <td className="px-5 py-3.5 text-right">
                      {canAdjust && !r.orderId ? (
                        <Button size="sm" variant="secondary" onClick={() => void releaseReservation(r.id)}>Release</Button>
                      ) : (
                        <span className="text-xs text-ink-faint">{r.orderId ? 'Held by an order' : ''}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Sheet>
      );
    }

    if (tab === 'nearexpiry') {
      if (nearExpiry.length === 0) {
        return (
          <EmptyState
            icon={AlertTriangle}
            title="No near-expiry stock"
          >
            All batches are within safe expiry windows.
          </EmptyState>
        );
      }
      return (
        <Sheet className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">Batch</th>
                  <th className="px-5 py-3.5">Product</th>
                  <th className="px-5 py-3.5 text-right">Quantity</th>
                  <th className="px-5 py-3.5">Expires</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {inView(nearExpiry).map((n) => (
                  <tr key={n.id} className="transition-colors hover:bg-sunken/20">
                    <td className="px-5 py-3.5 font-mono text-xs text-ink">{n.batchNumber}</td>
                    <td className="px-5 py-3.5 text-ink-soft"><div className="flex items-center gap-3"><ProductThumb productId={n.productId} />{n.productName}</div></td>
                    <td className="px-5 py-3.5 text-right text-ink">{n.currentQuantity.toLocaleString()}</td>
                    <td className="px-5 py-3.5 text-xs text-ink-soft">{formatDateOnly(n.expiryDate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Sheet>
      );
    }

    return null;
  }
}

export default function InventoryPage() {
  return (
    <RequirePermission anyOf={['inventory.view']}>
      <InventoryContent />
    </RequirePermission>
  );
}
