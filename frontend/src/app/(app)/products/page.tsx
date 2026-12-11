'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import {
  CalendarClock,
  Check,
  ClipboardList,
  Edit2 as EditIcon,
  Eye,
  ImagePlus,
  Package,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { PRODUCT_ITEM_TYPES, createProductSchema } from '@scms/schemas';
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
import { formatDateOnly, formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { uploadImage } from '@/lib/upload';
import { useCan } from '@/providers/auth';

const productListSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  categoryId: z.string().nullable().optional(),
  sku: z.string(),
  name: z.string(),
  description: z.string().nullable().optional(),
  unit: z.string(),
  price: z.string(),
  vatApplicable: z.boolean(),
  moq: z.number().int(),
  active: z.boolean(),
  itemType: z.string().default('material'),
  manufacturingDate: z.string().nullable().optional(),
  expiryDate: z.string().nullable().optional(),
  primaryImageUrl: z.string().nullable().optional(),
  createdAt: z.string(),
});

const productsResponseSchema = z.object({
  data: z.array(productListSchema),
  meta: z.object({ total: z.number(), page: z.number(), limit: z.number() }),
});

const productImagesResponseSchema = z.array(
  z.object({
    id: z.string(),
    productId: z.string(),
    imageUrl: z.string(),
    objectName: z.string().nullable().optional(),
    altText: z.string().nullable().optional(),
    sortOrder: z.number(),
    isPrimary: z.boolean(),
  }),
);

type ProductRow = z.infer<typeof productListSchema>;
type ProductImageRow = z.infer<typeof productImagesResponseSchema>[number];
type FormInput = z.input<typeof createProductSchema>;

const ITEM_TYPE_LABEL: Record<string, string> = {
  material: 'Material',
  food: 'Food',
  other: 'Other',
};

/** Custom item types are displayed as typed, with a capital first letter. */
function itemTypeLabel(value: string): string {
  const preset = ITEM_TYPE_LABEL[value.toLowerCase()];
  if (preset) return preset;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function itemTypeBadge(value: string): 'ok' | 'info' | 'neutral' | 'signal' {
  const normalized = value.toLowerCase();
  if (normalized === 'food') return 'ok';
  if (normalized === 'material') return 'info';
  if (normalized === 'other') return 'neutral';
  return 'signal';
}

const isPresetItemType = (value: string) =>
  (PRODUCT_ITEM_TYPES as readonly string[]).includes(value.toLowerCase());

const blankToNull = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? null : value);

interface NewImage {
  objectName: string;
  previewUrl: string;
}

function defaultProductForm(): FormInput {
  return {
    sku: '',
    name: '',
    description: '',
    unit: 'piece',
    price: '100.00',
    vatApplicable: true,
    moq: 1,
    active: true,
    itemType: 'material',
    manufacturingDate: undefined,
    expiryDate: undefined,
  };
}

function ProductsContent() {
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Image state. Existing images are listed from the API; new ones are uploaded first and
  // linked to the product once it exists.
  const [existingImages, setExistingImages] = useState<ProductImageRow[]>([]);
  const [removedImageIds, setRemovedImageIds] = useState<string[]>([]);
  const [newImages, setNewImages] = useState<NewImage[]>([]);
  const [imagesLoading, setImagesLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const canCreate = useCan('product.create');
  const canUpdate = useCan('product.update');
  const canDelete = useCan('product.delete');

  const form = useForm<FormInput>({
    resolver: zodResolver(createProductSchema),
    defaultValues: defaultProductForm(),
    mode: 'onTouched',
  });

  const { register, handleSubmit, reset, formState, setValue, watch } = form;
  const { errors, isSubmitting } = formState;
  const itemType = watch('itemType') ?? 'material';
  const isFood = itemType.trim().toLowerCase() === 'food';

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

  const stats = useMemo(() => {
    const in90Days = Date.now() + 90 * 24 * 60 * 60 * 1000;
    return {
      total: products.length,
      active: products.filter((p) => p.active).length,
      food: products.filter((p) => p.itemType.toLowerCase() === 'food').length,
      expiringSoon: products.filter(
        (p) => p.expiryDate && new Date(p.expiryDate).getTime() <= in90Days,
      ).length,
    };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (typeFilter === 'custom' && isPresetItemType(p.itemType)) return false;
      if (typeFilter !== 'all' && typeFilter !== 'custom' && p.itemType.toLowerCase() !== typeFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        itemTypeLabel(p.itemType).toLowerCase().includes(q)
      );
    });
  }, [products, search, typeFilter]);

  const activeExistingImages = existingImages.filter((image) => !removedImageIds.includes(image.id));
  const imageCount = activeExistingImages.length + newImages.length;

  const clearImages = useCallback(() => {
    setExistingImages([]);
    setRemovedImageIds([]);
    setNewImages((images) => {
      for (const image of images) URL.revokeObjectURL(image.previewUrl);
      return [];
    });
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, []);

  const openCreate = () => {
    setEditingProductId(null);
    setFormError(null);
    reset(defaultProductForm());
    clearImages();
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingProductId(null);
    setFormError(null);
    reset(defaultProductForm());
    clearImages();
  };

  const editProduct = async (product: ProductRow) => {
    setEditingProductId(product.id);
    setFormError(null);
    setExistingImages([]);
    setRemovedImageIds([]);
    setNewImages([]);
    reset({
      sku: product.sku,
      name: product.name,
      description: product.description ?? '',
      unit: product.unit,
      price: product.price,
      vatApplicable: product.vatApplicable,
      moq: product.moq,
      active: product.active,
      itemType: product.itemType,
      manufacturingDate: product.manufacturingDate ?? undefined,
      expiryDate: product.expiryDate ?? undefined,
    });
    setModalOpen(true);

    setImagesLoading(true);
    try {
      const images = await api.get(`/products/${product.id}/images`, productImagesResponseSchema);
      setExistingImages(images);
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
    } finally {
      setImagesLoading(false);
    }
  };

  const onPickFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setFormError(null);

    const room = 2 - imageCount;
    if (room <= 0) {
      setFormError('A product can have at most 2 images.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setUploading(true);
    try {
      for (const file of Array.from(files).slice(0, room)) {
        const uploaded = await uploadImage(file, 'product_image');
        setNewImages((images) => [
          ...images,
          { objectName: uploaded.objectName, previewUrl: URL.createObjectURL(file) },
        ]);
      }
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to upload the image');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const removeNewImage = (index: number) => {
    setNewImages((images) => {
      const image = images[index];
      if (image) URL.revokeObjectURL(image.previewUrl);
      return images.filter((_, i) => i !== index);
    });
  };

  const onSaveProduct = handleSubmit(async (values) => {
    setFormError(null);
    const payload = {
      ...values,
      description: values.description?.trim() ? values.description : undefined,
      manufacturingDate: values.manufacturingDate || null,
      expiryDate: values.expiryDate || null,
    };

    try {
      let productId = editingProductId;
      if (productId) {
        await api.put(`/products/${productId}`, payload);
        for (const imageId of removedImageIds) {
          await api.delete(`/products/images/${imageId}`);
        }
      } else {
        const created = await api.post<{ id: string }>('/products', payload, z.object({ id: z.string() }));
        productId = created.id;
      }

      const keepPrimary = activeExistingImages.some((image) => image.isPrimary);
      for (const [index, image] of newImages.entries()) {
        await api.post(`/products/${productId}/images`, {
          objectName: image.objectName,
          altText: values.name,
          isPrimary: !keepPrimary && index === 0,
        });
      }

      closeModal();
      await loadProducts();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError(editingProductId ? 'Unable to update product' : 'Unable to create product');
    }
  });

  const deleteProduct = async (id: string) => {
    if (!window.confirm('Delete this product? This cannot be undone.')) return;
    try {
      await api.delete(`/products/${id}`);
      await loadProducts();
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    }
  };

  return (
    <div>
      <PageHeader
        title="Products"
        description="Manage your product catalog: photos, pricing, units and shelf life."
        actions={
          canCreate ? (
            <Button onClick={openCreate}>
              <Plus className="mr-1.5 size-4" /> Add product
            </Button>
          ) : undefined
        }
      />

      {failure && <Alert tone="danger" className="mb-6">{failure.userMessage}</Alert>}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Products"
          value={stats.total}
          hint="In your catalog"
          icon={<Package className="size-4" aria-hidden />}
        />
        <StatCard
          label="Active"
          value={stats.active}
          hint="Visible to buyers"
          icon={<Check className="size-4" aria-hidden />}
        />
        <StatCard
          label="Food items"
          value={stats.food}
          hint="Expiry date required"
          icon={<ClipboardList className="size-4" aria-hidden />}
        />
        <StatCard
          label="Expiring soon"
          value={stats.expiringSoon}
          hint="Already expired or within 90 days"
          icon={<CalendarClock className="size-4" aria-hidden />}
        />
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {[
          { value: 'all', label: 'All types' },
          ...PRODUCT_ITEM_TYPES.map((type) => ({ value: type, label: ITEM_TYPE_LABEL[type] })),
          { value: 'custom', label: 'Custom' },
        ].map((filter) => (
          <Button
            key={filter.value}
            type="button"
            size="sm"
            variant={typeFilter === filter.value ? 'primary' : 'secondary'}
            onClick={() => setTypeFilter(filter.value)}
          >
            {filter.label}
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
            placeholder="Search by name, SKU or type..."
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
          icon={ClipboardList}
          title={search || typeFilter !== 'all' ? 'No matching products' : 'No products found'}
          action={
            canCreate && !search && typeFilter === 'all' ? (
              <Button onClick={openCreate}>Add your first product</Button>
            ) : undefined
          }
        >
          {search || typeFilter !== 'all'
            ? 'Try adjusting your search or type filter.'
            : 'Your organization has not registered any catalog items yet.'}
        </EmptyState>
      ) : (
        <Sheet className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">Product</th>
                  <th className="px-5 py-3.5">Type</th>
                  <th className="px-5 py-3.5">Price</th>
                  <th className="px-5 py-3.5">Shelf life</th>
                  <th className="px-5 py-3.5">Tax</th>
                  <th className="px-5 py-3.5">State</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {filteredProducts.map((p) => (
                  <tr key={p.id} className="transition-colors hover:bg-sunken/20">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <ProductThumb src={p.primaryImageUrl} name={p.name} />
                        <div className="min-w-0">
                          <div className="truncate font-medium text-ink">{p.name}</div>
                          <div className="font-mono text-xs text-ink-soft">{p.sku}</div>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <Badge tone={itemTypeBadge(p.itemType)}>{itemTypeLabel(p.itemType)}</Badge>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <div className="font-medium text-ink">{formatNpr(p.price)}</div>
                      <div className="text-xs text-ink-soft">per {p.unit}</div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">
                      {p.expiryDate ? (
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarClock className="size-3.5" aria-hidden />
                          Expires {formatDateOnly(p.expiryDate)}
                        </span>
                      ) : (
                        'No expiry'
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      {p.vatApplicable ? <Badge tone="info">13% VAT</Badge> : <Badge tone="neutral">Exempt</Badge>}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      {p.active ? <Badge tone="ok" dot>Active</Badge> : <Badge tone="neutral">Inactive</Badge>}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right">
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="ghost" asChild>
                          <Link href={`/products/${p.id}`}>
                            <Eye className="mr-1 size-3" /> View
                          </Link>
                        </Button>
                        {canUpdate && (
                          <Button size="sm" variant="secondary" onClick={() => void editProduct(p)}>
                            <EditIcon className="mr-1 size-3" /> Edit
                          </Button>
                        )}
                        {canDelete && (
                          <Button size="sm" variant="danger" onClick={() => void deleteProduct(p.id)}>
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
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/40 p-4 backdrop-blur-[1px] sm:items-center">
          <div className="w-full max-w-2xl rounded-sm border border-rail-strong bg-surface shadow-xl">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>{editingProductId ? 'Edit product' : 'Add catalog product'}</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  {editingProductId
                    ? 'Update product details, photos and shelf life.'
                    : 'Register a new SKU, upload a photo and set its shelf life.'}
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

              <form onSubmit={onSaveProduct} noValidate className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="SKU / item code" error={errors.sku?.message}>
                    {(c) => (
                      <Input
                        {...c}
                        {...register('sku')}
                        placeholder="e.g. WHEAT-50KG"
                        className="font-mono uppercase"
                        disabled={editingProductId !== null}
                      />
                    )}
                  </Field>
                  <Field label="Product name" error={errors.name?.message}>
                    {(c) => <Input {...c} {...register('name')} placeholder="e.g. Whole grain wheat" />}
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <Field
                    label="Item type"
                    hint="Pick a preset or add your own category"
                    error={errors.itemType?.message}
                  >
                    {(c) => (
                      <div className="space-y-2">
                        <select
                          {...c}
                          value={isPresetItemType(itemType) ? itemType.toLowerCase() : 'custom'}
                          onChange={(event) => {
                            const value = event.target.value;
                            setValue('itemType', value === 'custom' ? '' : value, {
                              shouldValidate: true,
                              shouldDirty: true,
                            });
                          }}
                          className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink"
                        >
                          {PRODUCT_ITEM_TYPES.map((type) => (
                            <option key={type} value={type}>
                              {ITEM_TYPE_LABEL[type]}
                            </option>
                          ))}
                          <option value="custom">Custom type…</option>
                        </select>
                        {!isPresetItemType(itemType) && (
                          <Input
                            {...register('itemType')}
                            aria-label="Custom item type"
                            placeholder="e.g. Electronics, Packaging"
                            autoFocus
                          />
                        )}
                      </div>
                    )}
                  </Field>
                  <Field label="Unit" error={errors.unit?.message}>
                    {(c) => <Input {...c} {...register('unit')} placeholder="e.g. piece, sack, kg" />}
                  </Field>
                  <Field label="Unit price (NPR)" error={errors.price?.message}>
                    {(c) => <Input {...c} {...register('price')} placeholder="0.00" />}
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Manufacture date" optional error={errors.manufacturingDate?.message}>
                    {(c) => (
                      <Input
                        {...c}
                        type="date"
                        {...register('manufacturingDate', { setValueAs: blankToNull })}
                      />
                    )}
                  </Field>
                  <Field
                    label="Expiry date"
                    optional={!isFood}
                    hint={isFood ? 'Required for food items' : 'Optional for non-food items'}
                    error={errors.expiryDate?.message}
                    className="sm:col-span-2"
                  >
                    {(c) => (
                      <Input
                        {...c}
                        type="date"
                        {...register('expiryDate', { setValueAs: blankToNull })}
                      />
                    )}
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Min order qty" error={errors.moq?.message}>
                    {(c) => (
                      <Input {...c} {...register('moq', { valueAsNumber: true })} type="number" min={1} />
                    )}
                  </Field>
                  <Field label="Description" optional error={errors.description?.message} className="sm:col-span-2">
                    {(c) => <Input {...c} {...register('description')} placeholder="Brief specification or notes" />}
                  </Field>
                </div>

                <div className="flex flex-wrap gap-6">
                  <label className="flex items-center gap-2 text-sm text-ink-soft">
                    <input type="checkbox" className="size-4 accent-[var(--signal)]" {...register('vatApplicable')} />
                    <span>Subject to standard 13% Nepal VAT</span>
                  </label>
                  <label className="flex items-center gap-2 text-sm text-ink-soft">
                    <input type="checkbox" className="size-4 accent-[var(--signal)]" {...register('active')} />
                    <span>Active product</span>
                  </label>
                </div>

                <div className="border-t border-rail pt-5">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-semibold text-ink">Product photos</h4>
                      <p className="text-xs text-ink-soft">Up to 2 images. JPEG, PNG, WebP or GIF, 5 MB each.</p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploading || imageCount >= 2}
                    >
                      <ImagePlus className="mr-1 size-3.5" />
                      {uploading ? 'Uploading…' : 'Upload image'}
                    </Button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      multiple
                      className="sr-only"
                      onChange={(e) => void onPickFiles(e.target.files)}
                    />
                  </div>

                  {imagesLoading ? (
                    <p className="text-sm text-ink-soft">Loading photos…</p>
                  ) : imageCount === 0 ? (
                    <div className="rounded-sm border border-dashed border-rail-strong px-4 py-6 text-center text-sm text-ink-soft">
                      No photos yet. A photo helps buyers recognise the product.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {activeExistingImages.map((image) => (
                        <ImageTile
                          key={image.id}
                          src={image.imageUrl}
                          label={image.isPrimary ? 'Primary' : undefined}
                          onRemove={() => setRemovedImageIds((ids) => [...ids, image.id])}
                        />
                      ))}
                      {newImages.map((image, index) => (
                        <ImageTile
                          key={`${image.objectName}-${index}`}
                          src={image.previewUrl}
                          label={activeExistingImages.length === 0 && index === 0 ? 'Primary' : 'New'}
                          onRemove={() => removeNewImage(index)}
                        />
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-3 border-t border-rail pt-4">
                  <Button type="button" variant="secondary" onClick={closeModal}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={isSubmitting || uploading}>
                    {editingProductId ? 'Save changes' : 'Create product'}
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

function StatCard({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: number;
  hint: string;
  icon: ReactNode;
}) {
  return (
    <Sheet className="flex items-center gap-4 p-4">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-sm bg-signal-soft text-signal">
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-wider text-ink-soft">{label}</p>
        <p className="mt-0.5 font-display text-2xl font-semibold text-ink">{value}</p>
        <p className="text-xs text-ink-faint">{hint}</p>
      </div>
    </Sheet>
  );
}

function ProductThumb({ src, name }: { src?: string | null; name: string }) {
  if (!src) {
    return (
      <div className="flex size-10 shrink-0 items-center justify-center rounded-sm border border-rail bg-sunken text-ink-faint">
        <ImagePlus className="size-4" aria-hidden />
      </div>
    );
  }
  return (
    // The image comes from our own API. alt is the product name so screen readers get context.
    <img src={src} alt={name} className="size-10 shrink-0 rounded-sm border border-rail object-cover" />
  );
}

function ImageTile({
  src,
  label,
  onRemove,
}: {
  src: string;
  label?: string;
  onRemove: () => void;
}) {
  return (
    <div className="group relative overflow-hidden rounded-sm border border-rail">
      <img src={src} alt="" className="aspect-square w-full object-cover" />
      {label && (
        <span className="absolute left-1.5 top-1.5 rounded-sm bg-ink/75 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-paper">
          {label}
        </span>
      )}
      <button
        type="button"
        onClick={onRemove}
        className="absolute right-1.5 top-1.5 rounded-sm bg-ink/75 p-1 text-paper hover:bg-danger"
        aria-label="Remove image"
      >
        <X className="size-3" />
      </button>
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
