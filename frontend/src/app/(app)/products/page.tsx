'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import { Package, Plus, Search, X } from 'lucide-react';
import { createProductSchema, type Product } from '@scms/schemas';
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
import { formatDateTime, formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';

const productsResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      organizationId: z.string(),
      sku: z.string(),
      name: z.string(),
      description: z.string().optional(),
      unit: z.string(),
      price: z.string(),
      vatApplicable: z.boolean(),
      moq: z.number().int().default(1),
      active: z.boolean(),
      createdAt: z.string(),
    }),
  ),
  meta: z.object({
    total: z.number(),
    page: z.number(),
    limit: z.number(),
  }),
});

type FormInput = z.input<typeof createProductSchema>;

function ProductsContent() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const canCreate = useCan('product.create');

  const form = useForm<FormInput>({
    resolver: zodResolver(createProductSchema),
    defaultValues: {
      sku: '',
      name: '',
      description: '',
      unit: 'piece',
      price: '100.00',
      vatApplicable: true,
      moq: 1,
      active: true,
    },
    mode: 'onTouched',
  });

  const { register, handleSubmit, reset, formState } = form;
  const { errors, isSubmitting } = formState;

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const res = await api.get('/products?limit=100', productsResponseSchema);
      setProducts(res.data);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  const filteredProducts = useMemo(() => {
    if (!search.trim()) return products;
    const q = search.toLowerCase();
    return products.filter(
      (p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q),
    );
  }, [products, search]);

  const onAddProduct = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api.post('/products', values);
      reset();
      setModalOpen(false);
      await loadProducts();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to create product');
    }
  });

  return (
    <div>
      <PageHeader
        title="Products"
        description="Manage your organization's product catalog, units, SKU identification, and pricing."
        actions={
          canCreate ? (
            <Button onClick={() => setModalOpen(true)}>
              <Plus className="mr-1.5 size-4" /> Add product
            </Button>
          ) : undefined
        }
      />

      {failure && (
        <Alert tone="danger" className="mb-6">
          {failure.userMessage}
        </Alert>
      )}

      {/* Lightweight search and filter bar */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or SKU..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">
          Showing <span className="font-semibold text-ink">{filteredProducts.length}</span> items
        </p>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-soft">Loading catalog items...</div>
      ) : filteredProducts.length === 0 ? (
        <EmptyState
          icon={Package}
          title={search ? 'No matching products' : 'No products found'}
          action={
            canCreate && !search ? (
              <Button onClick={() => setModalOpen(true)}>Add your first product</Button>
            ) : undefined
          }
        >
          {search
            ? 'Try adjusting your search criteria.'
            : 'Your organization has not registered any catalog items yet.'}
        </EmptyState>
      ) : (
        <Sheet className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">SKU</th>
                  <th className="px-5 py-3.5">Name</th>
                  <th className="px-5 py-3.5">Unit</th>
                  <th className="px-5 py-3.5">Price</th>
                  <th className="px-5 py-3.5">Tax Status</th>
                  <th className="px-5 py-3.5">State</th>
                  <th className="px-5 py-3.5">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {filteredProducts.map((p) => (
                  <tr key={p.id} className="transition-colors hover:bg-sunken/20">
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs font-bold text-ink">
                      {p.sku}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-ink">{p.name}</div>
                      {p.description && (
                        <div className="line-clamp-1 text-xs text-ink-soft">{p.description}</div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 capitalize text-ink-soft">
                      {p.unit}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-medium text-ink">
                      {formatNpr(p.price)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      {p.vatApplicable ? (
                        <Badge tone="info">13% VAT</Badge>
                      ) : (
                        <Badge tone="neutral">Exempt</Badge>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      {p.active ? (
                        <Badge tone="ok" dot>
                          Active
                        </Badge>
                      ) : (
                        <Badge tone="neutral">Inactive</Badge>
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

      {/* Lightweight Modal for New Product */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg rounded-sm border border-rail-strong bg-surface shadow-xl">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>Add catalog product</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  Register a new SKU under your organization.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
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

              <form onSubmit={onAddProduct} noValidate className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="SKU / Item Code" error={errors.sku?.message}>
                    {(c) => (
                      <Input
                        {...c}
                        placeholder="e.g. WHEAT-50KG"
                        className="font-mono uppercase"
                        {...register('sku')}
                      />
                    )}
                  </Field>
                  <Field label="Product Name" error={errors.name?.message}>
                    {(c) => (
                      <Input
                        {...c}
                        placeholder="e.g. Whole Grain Wheat"
                        {...register('name')}
                      />
                    )}
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Unit" error={errors.unit?.message}>
                    {(c) => (
                      <Input
                        {...c}
                        placeholder="e.g. piece, sack, kg"
                        {...register('unit')}
                      />
                    )}
                  </Field>
                  <Field label="Unit Price (NPR)" error={errors.price?.message}>
                    {(c) => (
                      <Input
                        {...c}
                        placeholder="0.00"
                        {...register('price')}
                      />
                    )}
                  </Field>
                  <Field label="Min Order Qty" error={errors.moq?.message}>
                    {(c) => (
                      <Input
                        {...c}
                        type="number"
                        min={1}
                        {...register('moq', { valueAsNumber: true })}
                      />
                    )}
                  </Field>
                </div>

                <Field label="Description (optional)" error={errors.description?.message}>
                  {(c) => (
                    <Input
                      {...c}
                      placeholder="Brief specification or notes"
                      {...register('description')}
                    />
                  )}
                </Field>

                <label className="flex items-center gap-2 text-sm text-ink-soft">
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--signal)]"
                    {...register('vatApplicable')}
                  />
                  <span>Subject to standard 13% Nepal VAT</span>
                </label>

                <div className="mt-6 flex justify-end gap-3 border-t border-rail pt-4">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" loading={isSubmitting}>
                    {isSubmitting ? 'Saving...' : 'Create product'}
                  </Button>
                </div>
              </form>
            </SheetBody>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ProductsPage() {
  return (
    <RequirePermission anyOf={['product.view']}>
      <ProductsContent />
    </RequirePermission>
  );
}
