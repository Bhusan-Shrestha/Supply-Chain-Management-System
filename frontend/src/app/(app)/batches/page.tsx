'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import { uuidSchema } from '@scms/schemas';
import { Boxes, Edit2, Plus, Search, Trash2, X } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { ProductThumb } from '@/components/product-thumb';
import { Alert } from '@/components/ui/alert';
import { ListSkeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Sheet, SheetBody, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { confirmAction } from '@/components/ui/confirm';
import { api } from '@/lib/api';
import { formatDateOnly } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';
import { useLiveRefresh } from '@/providers/live';

const batchesResponseSchema = z.array(
  z.object({
    id: z.string(),
    productId: z.string(),
    productName: z.string().nullable(),
    batchNumber: z.string(),
    initialQuantity: z.number(),
    remainingQuantity: z.number(),
    expiryDate: z.string().nullable(),
    createdAt: z.string(),
  }),
);

type Batch = z.infer<typeof batchesResponseSchema>[number];

const createBatchSchema = z.object({
  productId: uuidSchema,
  batchNumber: z.string().min(1).max(50),
  initialQuantity: z.number().int().positive(),
  expiryDate: z.string().optional(),
});

const productsResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      sku: z.string(),
    }),
  ),
});

type CreateBatchInput = z.input<typeof createBatchSchema>;
type ProductOption = z.infer<typeof productsResponseSchema>['data'][number];

function BatchesContent() {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Batch | null>(null);
  const moved = editing !== null && editing.initialQuantity !== editing.remainingQuantity;
  const canCreate = useCan('batch.manage');

  const batchForm = useForm<CreateBatchInput>({
    resolver: zodResolver(createBatchSchema),
    defaultValues: { productId: '', batchNumber: '', initialQuantity: 1, expiryDate: '' },
    mode: 'onTouched',
  });

  const { register, handleSubmit, reset, formState } = batchForm;
  const { errors, isSubmitting } = formState;

  const loadBatches = useCallback(async () => {
    setFailure(null);
    try {
      const batches = await api.get(
        '/batches',
        batchesResponseSchema,
      );
      setBatches(batches);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    } finally {
      setLoading(false);
    }
  }, []);
  useLiveRefresh(loadBatches);

  useEffect(() => {
    void loadBatches();
  }, [loadBatches]);

  useEffect(() => {
    async function loadProducts() {
      try {
        const res = await api.get('/products?limit=100', productsResponseSchema);
        setProducts(res.data);
      } catch {
        // The batch list still works; the form falls back to an empty picker.
      }
    }
    void loadProducts();
  }, []);

  const filtered = useMemo(() => {
    if (!search.trim()) return batches;
    const q = search.toLowerCase();
    return batches.filter(
      (b) => b.batchNumber.toLowerCase().includes(q) || (b.productName ?? '').toLowerCase().includes(q),
    );
  }, [batches, search]);

  const removeBatch = async (id: string, number: string) => {
    if (!(await confirmAction({ title: `Delete batch ${number}?`, message: 'Its stock is taken back out.', action: 'Delete' }))) return;
    try {
      await api.delete(`/batches/${id}`);
      await loadBatches();
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    }
  };

  const openForm = (batch: Batch | null) => {
    setEditing(batch);
    setFormError(null);
    reset(batch
      ? { productId: batch.productId, batchNumber: batch.batchNumber, initialQuantity: batch.initialQuantity, expiryDate: batch.expiryDate?.slice(0, 10) ?? '' }
      : { productId: '', batchNumber: '', initialQuantity: 1, expiryDate: '' });
    setModalOpen(true);
  };

  const onCreate = handleSubmit(async (values) => {
    setFormError(null);
    setCreating(true);
    try {
      if (editing) await api.put(`/batches/${editing.id}`, { batchNumber: values.batchNumber, expiryDate: values.expiryDate ?? '', initialQuantity: values.initialQuantity });
      else await api.post('/batches', values);
      setModalOpen(false);
      await loadBatches();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to save the batch');
    } finally {
      setCreating(false);
    }
  });

  return (
    <div>
      <PageHeader
        title="Batches"
        description="Track product batches with quantities and expiry dates."
        actions={
          canCreate && (
            <Button onClick={() => openForm(null)}>
              <Plus className="mr-1.5 size-4" /> Add batch
            </Button>
          )
        }
      />

      {failure && <Alert tone="danger">{failure.userMessage}</Alert>}

      <div className="mb-6 flex items-center justify-between gap-4">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by batch number or product..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">{filtered.length} batch{filtered.length !== 1 ? 'es' : ''}</p>
      </div>

      {loading ? (
        <ListSkeleton label="Loading batches..." />
      ) : filtered.length === 0 ? (
        <EmptyState icon={Boxes} title="No batches">
          Add your first product batch.
        </EmptyState>
      ) : (
        <div className="rounded-sm border border-rail bg-surface divide-y divide-rail">
          {filtered.map((batch) => (
            <div key={batch.id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 flex-1 basis-60 items-start gap-3">
                  <ProductThumb productId={batch.productId} />
                  <div className="flex-1">
                    <span className="break-words font-medium text-ink">{batch.batchNumber}</span>
                    {batch.productName && (
                      <p className="text-sm text-ink-soft">Product: {batch.productName}</p>
                    )}
                    <p className="text-sm text-ink-soft font-mono">
                      {batch.initialQuantity} units · {batch.remainingQuantity} remaining
                    </p>
                    {batch.expiryDate && (
                      <span className="text-xs text-ink-soft">Expires: {formatDateOnly(batch.expiryDate)}</span>
                    )}
                  </div>
                </div>
                <div className="flex gap-2">
                  {canCreate && (
                    <Button size="sm" variant="secondary" onClick={() => openForm(batch)}>
                      <Edit2 className="mr-1 size-3" /> Edit
                    </Button>
                  )}
                  {canCreate && batch.initialQuantity === batch.remainingQuantity && (
                    <Button size="sm" variant="danger" onClick={() => void removeBatch(batch.id, batch.batchNumber)}>
                      <Trash2 className="mr-1 size-3" /> Delete
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[1px] sm:items-center sm:p-4">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-2xl border border-rail-strong bg-surface shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-md">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>{editing ? 'Edit batch' : 'Add batch'}</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">{editing ? editing.productName : 'Register a new product batch.'}</p>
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
                {!editing && (
                <Field label="Product" error={errors.productId?.message}>
                  {(c) => (
                    <select
                      {...c}
                      {...register('productId')}
                      className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink"
                    >
                      <option value="">Choose a product</option>
                      {products.map((product) => (
                        <option key={product.id} value={product.id}>
                          {product.name} — {product.sku}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                )}
                <Field label="Batch number" error={errors.batchNumber?.message}>
                  {(c) => (
                    <Input {...c} {...register('batchNumber')} placeholder="e.g. BATCH-001" required />
                  )}
                </Field>
                <Field label={moved ? 'Initial quantity (some was moved or sold, so it cannot change)' : 'Initial quantity'} error={errors.initialQuantity?.message}>
                  {(c) => (
                    <Input {...c} {...register('initialQuantity', { valueAsNumber: true })} type="number" min={1} required readOnly={moved} />
                  )}
                </Field>
                <Field label="Expiry date (optional)">
                  {(c) => (
                    <Input {...c} {...register('expiryDate')} type="date" />
                  )}
                </Field>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={isSubmitting || creating}>
                    {editing ? 'Save changes' : 'Create batch'}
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

export default function BatchesPage() {
  return (
    <RequirePermission anyOf={['product.view']}>
      <BatchesContent />
    </RequirePermission>
  );
}
