'use client';

import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Boxes, ClipboardList, Plus, Truck, Warehouse as WarehouseIcon, X } from 'lucide-react';
import {
  createReservationSchema,
  createWarehouseSchema,
  recordStockMovementSchema,
  transferStockSchema,
  type StockBalance,
  type StockMovement,
  type Warehouse,
} from '@scms/schemas';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Sheet, SheetBody, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';

const balancesSchema = z.array(
  z.object({
    productId: z.string(),
    warehouseId: z.string(),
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
    }),
  ),
  meta: z.object({ total: z.number(), page: z.number(), limit: z.number() }),
});

const warehousesResponseSchema = z.array(
  z.object({
    id: z.string(),
    organizationId: z.string(),
    name: z.string(),
    code: z.string(),
    location: z.string().nullable(),
    capacity: z.number().nullable(),
    active: z.boolean(),
    createdAt: z.string(),
  }),
);

const movementsResponseSchema = z.array(
  z.object({
    id: z.string(),
    organizationId: z.string(),
    productId: z.string(),
    warehouseId: z.string(),
    batchId: z.string().nullable().optional(),
    type: z.enum(['IN', 'OUT', 'ADJUSTMENT', 'TRANSFER']),
    quantity: z.number(),
    reference: z.string().nullable(),
    reason: z.string(),
    createdAt: z.string(),
  }),
);

type MovementInput = z.input<typeof recordStockMovementSchema>;
type WarehouseInput = z.input<typeof createWarehouseSchema>;
type TransferInput = z.input<typeof transferStockSchema>;
type ReservationInput = z.input<typeof createReservationSchema>;

const transfersResponseSchema = z.object({
  data: z.array(
    z.object({
      outbound: z.object({ id: z.string() }),
      inbound: z.object({ id: z.string() }),
      reference: z.string(),
    }),
  ),
});

const reservationsResponseSchema = z.array(
  z.object({
    id: z.string(),
    organizationId: z.string(),
    productId: z.string(),
    warehouseId: z.string().nullable(),
    quantity: z.number(),
    status: z.string(),
    createdAt: z.string(),
  }),
);

const nearExpiryResponseSchema = z.array(
  z.object({
    id: z.string(),
    batchNumber: z.string(),
    expiryDate: z.string(),
    currentQuantity: z.number(),
    productName: z.string(),
  }),
);

function InventoryContent() {
  const [tab, setTab] = useState<'balances' | 'movements' | 'warehouses' | 'transfers' | 'reservations' | 'nearexpiry'>('balances');
  const [balances, setBalances] = useState<StockBalance[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [products, setProducts] = useState<{ id: string; name: string }[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<ApiError | null>(null);

  const getProductName = (productId: string) => {
    const p = products.find((x) => x.id === productId);
    return p ? p.name : productId;
  };

  const getWarehouseName = (warehouseId: string) => {
    const w = warehouses.find((x) => x.id === warehouseId);
    return w ? `${w.name} (${w.code})` : warehouseId;
  };

  const [movementModal, setMovementModal] = useState(false);
  const [warehouseModal, setWarehouseModal] = useState(false);
  const [transferModal, setTransferModal] = useState(false);
  const [reservationModal, setReservationModal] = useState(false);
  const [nearExpiryModal, setNearExpiryModal] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [transfers, setTransfers] = useState<Array<{
    outbound: { id: string };
    inbound: { id: string };
    reference: string;
  }>>([]);
  const [reservations, setReservations] = useState<Array<{
    id: string;
    productId: string;
    warehouseId: string | null;
    quantity: number;
    status: string;
    createdAt: string;
  }>>([]);
  const [nearExpiry, setNearExpiry] = useState<Array<{
    id: string;
    batchNumber: string;
    expiryDate: string;
    currentQuantity: number;
    productName: string;
  }>>([]);

  const canAdjust = useCan('stock.adjust');
  const canTransfer = useCan('stock.transfer');
  const canManageWarehouse = useCan('warehouse.manage');

  const movementForm = useForm<MovementInput>({
    resolver: zodResolver(recordStockMovementSchema),
    defaultValues: {
      type: 'IN',
      quantity: 10,
      reason: '',
      reference: '',
    },
    mode: 'onTouched',
  });

  const warehouseForm = useForm<WarehouseInput>({
    resolver: zodResolver(createWarehouseSchema),
    defaultValues: {
      name: '',
      code: '',
      location: '',
      capacity: 5000,
      active: true,
    },
    mode: 'onTouched',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const [balRes, whRes, prodRes, movRes, trRes, resRes, neRes] = await Promise.all([
        api.get('/stock/balances', balancesSchema).catch(() => []),
        api.get('/warehouses', warehousesResponseSchema).catch(() => []),
        api.get('/products?limit=1000', productsResponseSchema).catch(() => ({ data: [] })),
        api.get('/stock/movements', movementsResponseSchema).catch(() => []),
        api.get('/stock/transfers?limit=100', transfersResponseSchema).catch(() => ({ data: [] })),
        api.get('/stock/reservations', reservationsResponseSchema).catch(() => []),
        api.get('/stock/near-expiry', nearExpiryResponseSchema).catch(() => []),
      ]);
      setBalances(balRes);
      setWarehouses(whRes.map((warehouse) => ({
        ...warehouse,
        location: warehouse.location ?? undefined,
        capacity: warehouse.capacity ?? undefined,
      })));
      setProducts((prodRes.data ?? []).map((p) => ({ id: p.id, name: p.name })));
      setMovements(movRes.map((movement) => ({
        ...movement,
        reference: movement.reference ?? undefined,
      })));
      setTransfers(trRes.data);
      setReservations(resRes);
      setNearExpiry(neRes);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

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

  const onAddWarehouse = warehouseForm.handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api.post('/warehouses', values);
      warehouseForm.reset();
      setWarehouseModal(false);
      await loadData();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to create warehouse');
    }
  });

  const transferForm = useForm<TransferInput>({
    resolver: zodResolver(transferStockSchema),
    defaultValues: {
      productId: '',
      fromWarehouseId: '',
      toWarehouseId: '',
      quantity: 1,
      reason: '',
      reference: '',
    },
    mode: 'onTouched',
  });

  const onTransferStock = transferForm.handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api.post('/stock/transfers', values);
      transferForm.reset();
      setTransferModal(false);
      await loadData();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to transfer stock');
    }
  });

  const reservationForm = useForm<ReservationInput>({
    resolver: zodResolver(createReservationSchema),
    defaultValues: {
      productId: '',
      warehouseId: '',
      quantity: 1,
    },
    mode: 'onTouched',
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

  const totalOnHand = balances.reduce((acc, b) => acc + b.onHand, 0);
  const totalAvailable = balances.reduce((acc, b) => acc + b.available, 0);
  const totalReserved = balances.reduce((acc, b) => acc + b.reserved, 0);

  return (
    <div>
      <PageHeader
        title="Inventory & Warehouses"
        description="Real-time stock balance tracking, warehouse locations, and immutable ledger movements."
        actions={
          <div className="flex flex-wrap gap-2">
            {canManageWarehouse && (
              <Button variant="secondary" onClick={() => setWarehouseModal(true)}>
                <WarehouseIcon className="mr-1.5 size-4" /> Add warehouse
              </Button>
            )}
            {canTransfer && (
              <Button onClick={() => setTransferModal(true)}>
                <Truck className="mr-1.5 size-4" /> Transfer stock
              </Button>
            )}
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

      {failure && (
        <Alert tone="danger" className="mb-6">
          {failure.userMessage}
        </Alert>
      )}

      {/* High-speed summary KPI widgets */}
      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Sheet className="p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-ink-soft">
            On Hand Units
          </p>
          <p className="mt-2 font-display text-3xl text-ink">{totalOnHand.toLocaleString()}</p>
        </Sheet>
        <Sheet className="p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-ink-soft">
            Available for Sale
          </p>
          <p className="mt-2 font-display text-3xl text-signal">{totalAvailable.toLocaleString()}</p>
        </Sheet>
        <Sheet className="p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-ink-soft">
            Reserved / In Process
          </p>
          <p className="mt-2 font-display text-3xl text-ink-soft">{totalReserved.toLocaleString()}</p>
        </Sheet>
        <Sheet className="p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-ink-soft">
            Active Depots
          </p>
          <p className="mt-2 font-display text-3xl text-ink">{warehouses.length}</p>
        </Sheet>
      </div>

      {/* Fast View Navigation Tabs */}
      <div className="mb-6 flex border-b border-rail">
        <button
          type="button"
          onClick={() => setTab('balances')}
          className={`border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
            tab === 'balances'
              ? 'border-signal text-ink font-semibold'
              : 'border-transparent text-ink-soft hover:text-ink'
          }`}
        >
          Stock Balances ({balances.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('movements')}
          className={`border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
            tab === 'movements'
              ? 'border-signal text-ink font-semibold'
              : 'border-transparent text-ink-soft hover:text-ink'
          }`}
        >
          Movement History ({movements.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('warehouses')}
          className={`border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
            tab === 'warehouses'
              ? 'border-signal text-ink font-semibold'
              : 'border-transparent text-ink-soft hover:text-ink'
          }`}
        >
          Depots & Warehouses ({warehouses.length})
        </button>
        {canTransfer && (
          <button
            type="button"
            onClick={() => setTab('transfers')}
            className={`border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
              tab === 'transfers'
                ? 'border-signal text-ink font-semibold'
                : 'border-transparent text-ink-soft hover:text-ink'
            }`}
          >
            Transfers ({transfers.length})
          </button>
        )}
        <button
          type="button"
          onClick={() => setTab('reservations')}
          className={`border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
            tab === 'reservations'
              ? 'border-signal text-ink font-semibold'
              : 'border-transparent text-ink-soft hover:text-ink'
          }`}
        >
          Reservations ({reservations.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('nearexpiry')}
          className={`border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
            tab === 'nearexpiry'
              ? 'border-signal text-ink font-semibold'
              : 'border-transparent text-ink-soft hover:text-ink'
          }`}
        >
          Near Expiry ({nearExpiry.length})
        </button>
      </div>

      {renderTabContent()}

      {/* Movement Modal */}
      {movementModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg rounded-sm border border-rail-strong bg-surface shadow-xl">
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
              {formError && (
                <Alert tone="danger" className="mb-4">
                  {formError}
                </Alert>
              )}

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
                  <Field label="Warehouse" error={movementForm.formState.errors.warehouseId?.message}>
                    {(c) => (
                      <Select
                        {...c}
                        {...movementForm.register('warehouseId')}
                        className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink"
                      >
                        <option value="">Choose a warehouse</option>
                        {warehouses.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name} ({w.code})
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                  <Field label="Product" error={movementForm.formState.errors.productId?.message}>
                    {(c) => (
                      <Select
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
                      </Select>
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
                  <Field label="Reference Document #" error={movementForm.formState.errors.reference?.message}>
                    {(c) => (
                      <Input
                        {...c}
                        placeholder="e.g. GRN-0102 / INV-99"
                        {...movementForm.register('reference')}
                      />
                    )}
                  </Field>
                </div>

                <Field label="Reason / Notes" error={movementForm.formState.errors.reason?.message}>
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

      {/* Warehouse Modal */}
      {warehouseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg rounded-sm border border-rail-strong bg-surface shadow-xl">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>Add Depot / Warehouse</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  Register a physical location for storing organization goods.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWarehouseModal(false)}
                className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink"
                aria-label="Close modal"
              >
                <X className="size-4" />
              </button>
            </SheetHeader>

            <SheetBody>
              {formError && (
                <Alert tone="danger" className="mb-4">
                  {formError}
                </Alert>
              )}

              <form onSubmit={onAddWarehouse} noValidate className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Warehouse Name" error={warehouseForm.formState.errors.name?.message}>
                    {(c) => (
                      <Input
                        {...c}
                        placeholder="e.g. Biratnagar Regional Hub"
                        {...warehouseForm.register('name')}
                      />
                    )}
                  </Field>
                  <Field label="Depot Code" error={warehouseForm.formState.errors.code?.message}>
                    {(c) => (
                      <Input
                        {...c}
                        placeholder="e.g. BRT-01"
                        className="font-mono uppercase"
                        {...warehouseForm.register('code')}
                      />
                    )}
                  </Field>
                </div>

                <Field label="Physical Location" error={warehouseForm.formState.errors.location?.message}>
                  {(c) => (
                    <Input
                      {...c}
                      placeholder="e.g. Ward 4, Industrial Area, Biratnagar"
                      {...warehouseForm.register('location')}
                    />
                  )}
                </Field>

                <Field label="Storage Capacity (units)" error={warehouseForm.formState.errors.capacity?.message}>
                  {(c) => (
                    <Input
                      {...c}
                      type="number"
                      placeholder="e.g. 10000"
                      {...warehouseForm.register('capacity', { valueAsNumber: true })}
                    />
                  )}
                </Field>

                <div className="mt-6 flex justify-end gap-3 border-t border-rail pt-4">
                  <Button type="button" variant="secondary" onClick={() => setWarehouseModal(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={warehouseForm.formState.isSubmitting}>
                    Save warehouse
                  </Button>
                </div>
              </form>
            </SheetBody>
          </div>
        </div>
      )}

      {/* Transfer Modal */}
      {canTransfer && transferModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg rounded-sm border border-rail-strong bg-surface shadow-xl">
            <div className="flex flex-row items-center justify-between p-5 border-b border-rail">
              <div>
                <h3 className="text-sm font-semibold text-ink">Transfer Stock</h3>
                <p className="mt-1 text-xs text-ink-soft">
                  Move stock between warehouses.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTransferModal(false)}
                className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink"
                aria-label="Close modal"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="p-5">
              {formError && (
                <Alert tone="danger" className="mb-4">
                  {formError}
                </Alert>
              )}
              <form onSubmit={onTransferStock} noValidate className="space-y-4">
                <Field label="Product" error={transferForm.formState.errors.productId?.message}>
                  {(c) => (
                    <Select
                      {...c}
                      {...transferForm.register('productId')}
                      className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink"
                    >
                      <option value="">Choose a product</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="From Warehouse" error={transferForm.formState.errors.fromWarehouseId?.message}>
                    {(c) => (
                      <Select
                        {...c}
                        {...transferForm.register('fromWarehouseId')}
                        className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink"
                      >
                        <option value="">Choose a warehouse</option>
                        {warehouses.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name} ({w.code})
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                  <Field label="To Warehouse" error={transferForm.formState.errors.toWarehouseId?.message}>
                    {(c) => (
                      <Select
                        {...c}
                        {...transferForm.register('toWarehouseId')}
                        className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink"
                      >
                        <option value="">Choose a warehouse</option>
                        {warehouses.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name} ({w.code})
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Quantity" error={transferForm.formState.errors.quantity?.message}>
                    {(c) => (
                      <Input
                        {...c}
                        type="number"
                        min={1}
                        {...transferForm.register('quantity', { valueAsNumber: true })}
                      />
                    )}
                  </Field>
                  <Field label="Reference Document #" error={transferForm.formState.errors.reference?.message}>
                    {(c) => (
                      <Input
                        {...c}
                        placeholder="e.g. TR-2024-001"
                        {...transferForm.register('reference')}
                      />
                    )}
                  </Field>
                </div>
                <Field label="Reason" error={transferForm.formState.errors.reason?.message}>
                  {(c) => (
                    <Input
                      {...c}
                      placeholder="e.g. Rebalance stock to regional hub"
                      {...transferForm.register('reason')}
                    />
                  )}
                </Field>
                <div className="mt-6 flex justify-end gap-3 border-t border-rail pt-4">
                  <Button type="button" variant="secondary" onClick={() => setTransferModal(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={transferForm.formState.isSubmitting}>
                    Transfer stock
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Reservation Modal */}
      {canAdjust && reservationModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg rounded-sm border border-rail-strong bg-surface shadow-xl">
            <div className="flex flex-row items-center justify-between p-5 border-b border-rail">
              <div>
                <h3 className="text-sm font-semibold text-ink">Reserve Stock</h3>
                <p className="mt-1 text-xs text-ink-soft">
                  Hold stock for upcoming orders or production.
                </p>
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
              {formError && (
                <Alert tone="danger" className="mb-4">
                  {formError}
                </Alert>
              )}
              <form onSubmit={onCreateReservation} noValidate className="space-y-4">
                <Field label="Product" error={reservationForm.formState.errors.productId?.message}>
                  {(c) => (
                    <Select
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
                    </Select>
                  )}
                </Field>
                <Field label="Warehouse" error={reservationForm.formState.errors.warehouseId?.message}>
                  {(c) => (
                    <Select
                      {...c}
                      {...reservationForm.register('warehouseId')}
                      className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink"
                    >
                      <option value="">Choose a warehouse</option>
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} ({w.code})
                        </option>
                      ))}
                    </Select>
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

      {/* Near Expiry Modal */}
      {nearExpiryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg rounded-sm border border-rail-strong bg-surface shadow-xl">
            <div className="flex flex-row items-center justify-between p-5 border-b border-rail">
              <div>
                <h3 className="text-sm font-semibold text-ink">Near Expiry Alerts</h3>
                <p className="mt-1 text-xs text-ink-soft">
                  Batches approaching expiry within the next 30 days.
                </p>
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
                      <div>
                        <p className="text-sm font-medium text-ink">{n.batchNumber}</p>
                        <p className="text-xs text-ink-soft">{n.productName}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-medium text-ink">{n.currentQuantity.toLocaleString()}</p>
                        <p className="text-xs text-ink-soft">Expires {formatDateTime(n.expiryDate)}</p>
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
      return <div className="py-12 text-center text-sm text-ink-soft">Loading inventory ledger...</div>;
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
            No stock movements have been recorded yet. Record an initial receipt or transfer to begin tracking.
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
                  <th className="px-5 py-3.5">Warehouse</th>
                  <th className="px-5 py-3.5 text-right">On Hand</th>
                  <th className="px-5 py-3.5 text-right">Reserved</th>
                  <th className="px-5 py-3.5 text-right">Available</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Last Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {balances.map((b, idx) => (
                  <tr key={`${b.productId}-${b.warehouseId}-${idx}`} className="transition-colors hover:bg-sunken/20">
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs font-medium text-ink">
                      {getProductName(b.productId)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs text-ink-soft">
                      {getWarehouseName(b.warehouseId)}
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
                {movements.map((m) => (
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
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs text-ink-soft">
                      {getProductName(m.productId)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Sheet>
      );
    }

    if (tab === 'warehouses') {
      if (warehouses.length === 0) {
        return (
          <EmptyState
            icon={WarehouseIcon}
            title="No warehouses configured"
            action={
              canManageWarehouse ? (
                <Button onClick={() => setWarehouseModal(true)}>Add warehouse</Button>
              ) : undefined
            }
          >
            Create your first warehouse or storage location to organize your physical inventory.
          </EmptyState>
        );
      }
      return (
        <Sheet className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">Code</th>
                  <th className="px-5 py-3.5">Name</th>
                  <th className="px-5 py-3.5">Location</th>
                  <th className="px-5 py-3.5">Capacity</th>
                  <th className="px-5 py-3.5">State</th>
                  <th className="px-5 py-3.5">Registered</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {warehouses.map((w) => (
                  <tr key={w.id} className="transition-colors hover:bg-sunken/20">
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs font-bold text-ink">
                      {w.code}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-medium text-ink">
                      {w.name}
                    </td>
                    <td className="px-5 py-3.5 text-ink-soft">{w.location ?? '—'}</td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-ink-soft">
                      {w.capacity ? `${w.capacity.toLocaleString()} units` : 'Uncapped'}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      {w.active ? <Badge tone="ok" dot>Active</Badge> : <Badge tone="neutral">Inactive</Badge>}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">
                      {formatDateTime(w.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Sheet>
      );
    }

    if (tab === 'transfers') {
      if (transfers.length === 0) {
        return (
          <EmptyState
            icon={Truck}
            title="No stock transfers"
          >
            Transfer stock between warehouses to rebalance inventory across your depots.
          </EmptyState>
        );
      }
      return (
        <Sheet className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">Reference</th>
                  <th className="px-5 py-3.5">Outbound</th>
                  <th className="px-5 py-3.5">Inbound</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {transfers.map((t) => (
                  <tr key={t.reference} className="transition-colors hover:bg-sunken/20">
                    <td className="px-5 py-3.5 font-mono text-xs text-ink">{t.reference}</td>
                    <td className="px-5 py-3.5 text-ink-soft">{t.outbound.id}</td>
                    <td className="px-5 py-3.5 text-ink-soft">{t.inbound.id}</td>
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
                  <th className="px-5 py-3.5">Warehouse</th>
                  <th className="px-5 py-3.5 text-right">Quantity</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Reserved</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {reservations.map((r) => (
                  <tr key={r.id} className="transition-colors hover:bg-sunken/20">
                    <td className="px-5 py-3.5 font-mono text-xs text-ink">{getProductName(r.productId)}</td>
                    <td className="px-5 py-3.5 font-mono text-xs text-ink-soft">{getWarehouseName(r.warehouseId)}</td>
                    <td className="px-5 py-3.5 text-right text-ink">{r.quantity.toLocaleString()}</td>
                    <td className="px-5 py-3.5 text-ink-soft">{r.status}</td>
                    <td className="px-5 py-3.5 text-xs text-ink-soft">{formatDateTime(r.createdAt)}</td>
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
                {nearExpiry.map((n) => (
                  <tr key={n.id} className="transition-colors hover:bg-sunken/20">
                    <td className="px-5 py-3.5 font-mono text-xs text-ink">{n.batchNumber}</td>
                    <td className="px-5 py-3.5 text-ink-soft">{n.productName}</td>
                    <td className="px-5 py-3.5 text-right text-ink">{n.currentQuantity.toLocaleString()}</td>
                    <td className="px-5 py-3.5 text-xs text-ink-soft">{formatDateTime(n.expiryDate)}</td>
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
