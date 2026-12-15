'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import { Edit2, Percent, Plus, Search, Trash2, X } from 'lucide-react';
import { createPriceTierSchema, type PriceTier } from '@scms/schemas';
import { PageHeader } from '@/components/shell/page-header';
import { ProductThumb } from '@/components/product-thumb';
import { StockBadge, useStock } from '@/components/stock-badge';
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
import { formatDateTime, formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';
import { useLiveRefresh } from '@/providers/live';

const priceTiersResponseSchema = z.array(
  z.object({
    id: z.string(),
    organizationId: z.string(),
    productId: z.string(),
    minQuantity: z.number().int(),
    unitPrice: z.string(),
    active: z.boolean(),
    createdAt: z.string(),
  }),
);

const productsResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      sku: z.string(),
      unit: z.string(),
    }),
  ),
});

type FormInput = z.input<typeof createPriceTierSchema>;
type ProductOption = z.infer<typeof productsResponseSchema>['data'][number];

function PriceTiersContent() {
  const [priceTiers, setPriceTiers] = useState<PriceTier[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const canCreate = useCan('product.create');
  const canUpdate = useCan('product.update');
  const canDelete = useCan('product.delete');
  const [editingId, setEditingId] = useState<string | null>(null);
  const stock = useStock();

  const form = useForm<FormInput>({
    resolver: zodResolver(createPriceTierSchema),
    defaultValues: {
      productId: '',
      minQuantity: 1,
      unitPrice: '100',
      active: true,
    },
    mode: 'onTouched',
  });

  const { register, handleSubmit, reset, formState } = form;
  const { errors, isSubmitting } = formState;

  const loadPriceTiers = useCallback(async () => {
    setFailure(null);
    try {
      const tiers = await api.get('/price-tiers', priceTiersResponseSchema);
      setPriceTiers(tiers);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else throw err;
    } finally {
      setLoading(false);
    }
  }, []);
  useLiveRefresh(loadPriceTiers);

  useEffect(() => {
    void loadPriceTiers();
  }, [loadPriceTiers]);

  useEffect(() => {
    async function loadProducts() {
      try {
        const res = await api.get('/products?limit=100', productsResponseSchema);
        setProducts(res.data);
      } catch {
        // Leave the picker empty; the rest of the page still works.
      }
    }
    void loadProducts();
  }, []);

  const productById = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products],
  );

  const productName = (productId: string) =>
    productById.get(productId)?.name ?? 'Unknown product';

  const filteredPriceTiers = useMemo(() => {
    if (!search.trim()) return priceTiers;
    const q = search.toLowerCase();
    return priceTiers.filter((pt) => {
      const product = productById.get(pt.productId);
      return (
        pt.productId.toLowerCase().includes(q) ||
        (product?.name ?? '').toLowerCase().includes(q) ||
        (product?.sku ?? '').toLowerCase().includes(q)
      );
    });
  }, [priceTiers, productById, search]);

  const onAddPriceTier = handleSubmit(async (values) => {
    setFormError(null);
    try {
      if (editingId) await api.put(`/price-tiers/${editingId}`, { minQuantity: values.minQuantity, unitPrice: values.unitPrice, active: values.active });
      else await api.post('/price-tiers', values);
      reset();
      setEditingId(null);
      setModalOpen(false);
      await loadPriceTiers();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to create price tier');
    }
  });

  const startEdit = (pt: PriceTier) => {
    setEditingId(pt.id);
    setFormError(null);
    reset({ productId: pt.productId, minQuantity: pt.minQuantity, unitPrice: pt.unitPrice, active: pt.active });
    setModalOpen(true);
  };

  const remove = async (pt: PriceTier) => {
    if (!(await confirmAction({ title: `Delete the ${pt.minQuantity}+ price tier?`, message: `Buyers of ${productName(pt.productId)} will no longer get this price.`, action: 'Delete' }))) return;
    try {
      await api.delete(`/price-tiers/${pt.id}`);
      await loadPriceTiers();
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    }
  };

  return (
    <div>
      <PageHeader
        title="Price Tiers"
        description="Volume-based pricing tiers for products. Larger quantities can qualify for lower per-unit rates."
        actions={
          canCreate ? (
            <Button onClick={() => { setEditingId(null); reset({ productId: '', minQuantity: 1, unitPrice: '100', active: true }); setFormError(null); setModalOpen(true); }}>
              <Plus className="mr-1.5 size-4" /> Add price tier
            </Button>
          ) : undefined
        }
      />

      {failure && (
        <Alert tone="danger" className="mb-6">{failure.userMessage}</Alert>
      )}

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product name or SKU..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">
          Showing <span className="font-semibold text-ink">{filteredPriceTiers.length}</span> price tiers
        </p>
      </div>

      {loading ? (
        <ListSkeleton label="Loading price tiers..." />
      ) : filteredPriceTiers.length === 0 ? (
        <EmptyState
          icon={Percent}
          title={search ? 'No matching price tiers' : 'No price tiers configured'}
          action={
            canCreate && !search ? (
              <Button onClick={() => setModalOpen(true)}>Add your first price tier</Button>
            ) : undefined
          }
        >
          {search ? 'Try adjusting your search.' : 'Volume-based pricing tiers will appear here once created.'}
        </EmptyState>
      ) : (
        <Sheet className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">Product</th>
                  <th className="px-5 py-3.5 text-right">Min Qty</th>
                  <th className="px-5 py-3.5 text-right">Unit Price</th>
                  <th className="px-5 py-3.5">Stock</th>
                  <th className="px-5 py-3.5">Created</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {filteredPriceTiers.map((pt) => (
                  <tr key={pt.id} className="transition-colors hover:bg-sunken/20">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <ProductThumb productId={pt.productId} />
                        <div>
                          <div className="font-medium text-ink">{productName(pt.productId)}</div>
                          <div className="font-mono text-xs text-ink-soft">
                            {productById.get(pt.productId)?.sku ?? '—'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right font-medium text-ink">
                      {pt.minQuantity.toLocaleString()}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right font-medium text-ink">
                      {formatNpr(pt.unitPrice)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <StockBadge stock={stock} productId={pt.productId} active={pt.active} />
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">
                      {formatDateTime(pt.createdAt)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right">
                      <div className="flex justify-end gap-2">
                        {canUpdate && (
                          <Button size="sm" variant="secondary" onClick={() => startEdit(pt)}>
                            <Edit2 className="mr-1 size-3" /> Edit
                          </Button>
                        )}
                        {canDelete && (
                          <Button size="sm" variant="danger" onClick={() => void remove(pt)}>
                            <Trash2 className="mr-1 size-3" /> Delete
                          </Button>
                        )}
                      </div>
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
                <SheetTitle>{editingId ? 'Edit price tier' : 'Add Price Tier'}</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  Set a discounted unit price that applies when order quantity meets or exceeds this threshold.
                </p>
              </div>
              <button
                type="button"
                onClick={() => { setModalOpen(false); setEditingId(null); }}
                className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink"
                aria-label="Close modal"
              >
                <X className="size-4" />
              </button>
            </SheetHeader>

            <SheetBody>
              {formError && <Alert tone="danger" className="mb-4">{formError}</Alert>}
              <form onSubmit={onAddPriceTier} noValidate className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Product" error={errors.productId?.message}>
                    {(c) => (
                      <select
                        {...c}
                        {...register('productId')}
                        disabled={editingId !== null}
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
                  <Field label="Minimum Quantity" error={errors.minQuantity?.message}>
                    {(c) => (
                      <Input
                        {...c}
                        type="number"
                        min={1}
                        placeholder="e.g. 100"
                        {...register('minQuantity', { valueAsNumber: true })}
                      />
                    )}
                  </Field>
                </div>
                <Field label="Unit Price (NPR)" error={errors.unitPrice?.message}>
                  {(c) => (
                    <Input
                      {...c}
                      placeholder="e.g. 850.00"
                      {...register('unitPrice')}
                    />
                  )}
                </Field>
                <label className="flex items-center gap-2 text-sm text-ink-soft">
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--signal)]"
                    {...register('active')}
                  />
                  <span>Active tier</span>
                </label>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={isSubmitting}>
                    {isSubmitting ? 'Saving...' : editingId ? 'Save changes' : 'Create tier'}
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

export default function PriceTiersPage() {
  return (
    <RequirePermission anyOf={['product.view']}>
      <PriceTiersContent />
    </RequirePermission>
  );
}
