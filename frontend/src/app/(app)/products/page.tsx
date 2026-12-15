'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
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
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { createProductSchema } from '@scms/schemas';
import { Pager, usePaged } from '@/components/pager';
import { PageHeader } from '@/components/shell/page-header';
import { ProductThumb } from '@/components/product-thumb';
import { Alert } from '@/components/ui/alert';
import { ListSkeleton } from '@/components/ui/skeleton';
import { StockBadge, useStock } from '@/components/stock-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Sheet, SheetBody, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { confirmAction } from '@/components/ui/confirm';
import { api } from '@/lib/api';
import { formatDateOnly, formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { uploadImage } from '@/lib/upload';
import { useCan } from '@/providers/auth';
import { useLiveRefresh } from '@/providers/live';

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
  itemType: z.string().default('Material'),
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

const itemTypesResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      requiresExpiry: z.boolean(),
      preset: z.boolean(),
    }),
  ),
});
type ItemType = z.infer<typeof itemTypesResponseSchema>['items'][number];

const today = () => new Date().toISOString().slice(0, 10);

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
    price: '100',
    vatApplicable: true,
    moq: 1,
    active: true,
    itemType: 'Material',
    manufacturingDate: today(),
    expiryDate: undefined,
  };
}

/** Expired, or running out within 90 days. */
const expiresSoon = (iso: string) => new Date(iso).getTime() <= Date.now() + 90 * 24 * 60 * 60 * 1000;

function ProductsContent() {
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [itemTypes, setItemTypes] = useState<ItemType[]>([]);
  const [newType, setNewType] = useState<{ name: string; requiresExpiry: boolean } | null>(null);
  const [newTypeError, setNewTypeError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const stock = useStock();
  const router = useRouter();
  const params = useSearchParams();
  const wanted = params.get('edit');
  const wantsNew = params.get('new') !== null;
  const arrived = useRef(false);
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

  const { register, handleSubmit, reset, formState, setValue, setError, watch } = form;
  const { errors, isSubmitting } = formState;
  const itemType = watch('itemType') ?? 'Material';
  const expiryValue = watch('expiryDate');
  const selectedType = itemTypes.find((t) => t.name.toLowerCase() === itemType.toLowerCase());
  const expiryRequired = selectedType?.requiresExpiry ?? false;
  // Expiry is shown only when the type needs it (or the product already has one to keep).
  const showExpiry = expiryRequired || Boolean(expiryValue);

  const loadItemTypes = useCallback(async () => {
    try {
      setItemTypes((await api.get('/item-types', itemTypesResponseSchema)).items);
    } catch {
      setItemTypes([]);
    }
  }, []);

  const loadProducts = useCallback(async () => {
    setFailure(null);
    try {
      // The API caps a page at 100, so read every page before filtering on the client.
      const all = [];
      for (let offset = 0; ; offset += 100) {
        const res = await api.get(`/products?limit=100&offset=${offset}`, productsResponseSchema);
        all.push(...res.data);
        if (res.data.length < 100) break;
      }
      setProducts(all);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else throw err;
    } finally {
      setLoading(false);
    }
  }, []);
  useLiveRefresh(loadProducts);

  useEffect(() => {
    void loadProducts();
    void loadItemTypes();
  }, [loadProducts, loadItemTypes]);

  const requiresExpiryByName = useMemo(
    () => new Map(itemTypes.map((t) => [t.name.toLowerCase(), t.requiresExpiry])),
    [itemTypes],
  );

  const stats = useMemo(() => {
    const in90Days = Date.now() + 90 * 24 * 60 * 60 * 1000;
    return {
      total: products.length,
      inStock: products.filter((p) => (stock?.get(p.id) ?? 0) > 0).length,
      food: products.filter((p) => requiresExpiryByName.get(p.itemType.toLowerCase())).length,
      expiringSoon: products.filter(
        (p) => p.expiryDate && new Date(p.expiryDate).getTime() <= in90Days,
      ).length,
    };
  }, [products, requiresExpiryByName, stock]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (typeFilter !== 'all' && p.itemType.toLowerCase() !== typeFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.itemType.toLowerCase().includes(q) ||
        (p.description ?? '').toLowerCase().includes(q)
      );
    });
  }, [products, search, typeFilter]);
  const paged = usePaged(filteredProducts);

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
    // Opened from another page to edit or add one product: go back there.
    if (wanted || wantsNew) router.back();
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
      manufacturingDate: product.manufacturingDate ?? today(),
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

  // Arriving from My listings: open the form straight away, once.
  useEffect(() => {
    if (arrived.current) return;
    const product = products.find((p) => p.id === wanted);
    if (!product && !wantsNew) return;
    arrived.current = true;
    if (product) void editProduct(product);
    else openCreate();
  });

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
    if (expiryRequired && !values.expiryDate) {
      setError('expiryDate', { type: 'required', message: `Expiry date is required for ${itemType} items` });
      return;
    }
    const payload = {
      ...values,
      description: values.description?.trim() ?? '',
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
      if (err instanceof ApiError) {
        // Show server-side field problems (for example "SKU already used") under the field too.
        for (const [field, message] of Object.entries(err.fieldErrors())) {
          if (field in values) setError(field as keyof FormInput, { type: 'server', message });
        }
        setFormError(err.userMessage);
      } else setFormError(editingProductId ? 'Unable to update product' : 'Unable to create product');
    }
  });

  const addItemType = async () => {
    if (!newType) return;
    setNewTypeError(null);
    const name = newType.name.trim();
    if (name.length < 2) {
      setNewTypeError('Enter at least 2 characters');
      return;
    }
    try {
      const created = await api.post('/item-types', { name, requiresExpiry: newType.requiresExpiry }, z.object({ name: z.string() }));
      await loadItemTypes();
      setValue('itemType', created.name, { shouldValidate: true, shouldDirty: true });
      setNewType(null);
    } catch (err) {
      setNewTypeError(err instanceof ApiError ? err.userMessage : 'Unable to add the item type');
    }
  };

  const removeItemType = async (type: ItemType) => {
    if (!(await confirmAction({ title: `Delete the item type "${type.name}"?`, action: 'Delete' }))) return;
    try {
      await api.delete(`/item-types/${type.id}`);
      setValue('itemType', 'Material', { shouldDirty: true });
      await loadItemTypes();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.userMessage : 'Unable to remove the item type');
    }
  };

  const deleteProduct = async (id: string) => {
    if (!(await confirmAction({ title: 'Delete this product?', message: 'This cannot be undone.', action: 'Delete' }))) return;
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

      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Products"
          value={stats.total}
          hint="In your catalog"
          icon={<Package className="size-4" aria-hidden />}
        />
        <StatCard
          label="In stock"
          value={stats.inStock}
          hint="Have units available"
          icon={<Check className="size-4" aria-hidden />}
        />
        <StatCard
          label="Perishable"
          value={stats.food}
          hint="Types with an expiry date"
          icon={<ClipboardList className="size-4" aria-hidden />}
        />
        <StatCard
          label="Expiring soon"
          value={stats.expiringSoon}
          hint="Already expired or within 90 days"
          icon={<CalendarClock className="size-4" aria-hidden />}
        />
      </div>

      {/* One swipeable row on phones: a long type list would push the products off screen. */}
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1 sm:flex-wrap [&>button]:shrink-0">
        {[
          { value: 'all', label: 'All types' },
          ...itemTypes.map((type) => ({ value: type.name.toLowerCase(), label: type.name })),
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
        <ListSkeleton label="Loading catalog items..." />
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
                  <th className="px-5 py-3.5">Dates</th>
                  <th className="hidden px-5 py-3.5 2xl:table-cell">Tax</th>
                  <th className="px-5 py-3.5">Stock</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {paged.rows.map((p) => (
                  <tr key={p.id} className="transition-colors hover:bg-sunken/20">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <ProductThumb productId={p.id} />
                        <div className="min-w-0">
                          <div className="truncate font-medium text-ink">{p.name}</div>
                          <div className="font-mono text-xs text-ink-soft">{p.sku}</div>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <Badge tone={requiresExpiryByName.get(p.itemType.toLowerCase()) ? 'ok' : 'info'}>{p.itemType}</Badge>
                    </td>
                    <td className="whitespace-nowrap px-5 py-4">
                      <span className="font-semibold text-ink">{formatNpr(p.price)}</span>
                      <span className="ml-1 text-xs text-ink-faint">/ {p.unit}</span>
                    </td>
                    <td className="px-5 py-4">
                      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
                        <dt className="text-ink-faint">Made</dt>
                        <dd className="text-ink-soft">{p.manufacturingDate ? formatDateOnly(p.manufacturingDate) : '—'}</dd>
                        {p.expiryDate && (
                          <>
                            <dt className="text-ink-faint">Expires</dt>
                            <dd className={expiresSoon(p.expiryDate) ? 'font-medium text-warn' : 'text-ink-soft'}>{formatDateOnly(p.expiryDate)}</dd>
                          </>
                        )}
                      </dl>
                    </td>
                    <td className="hidden whitespace-nowrap px-5 py-3.5 2xl:table-cell">
                      {p.vatApplicable ? <Badge tone="info">13% VAT</Badge> : <Badge tone="neutral">Exempt</Badge>}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <StockBadge stock={stock} productId={p.id} active={p.active} />
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right">
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="ghost" asChild>
                          <Link href={`/products/${p.id}`}>
                            <Eye className="size-3.5" aria-hidden /> <span className="hidden 2xl:inline">View</span><span className="sr-only 2xl:hidden">View</span>
                          </Link>
                        </Button>
                        {canUpdate && (
                          <Button size="sm" variant="secondary" onClick={() => void editProduct(p)}>
                            <EditIcon className="size-3.5" aria-hidden /> <span className="hidden 2xl:inline">Edit</span><span className="sr-only 2xl:hidden">Edit</span>
                          </Button>
                        )}
                        {canDelete && (
                          <Button size="sm" variant="danger" onClick={() => void deleteProduct(p.id)}>
                            <Trash2 className="size-3.5" aria-hidden /> <span className="hidden 2xl:inline">Delete</span><span className="sr-only 2xl:hidden">Delete</span>
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pager {...paged} />
          </div>
        </Sheet>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[1px] sm:items-center sm:p-4">
          <div className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-2xl border border-rail-strong bg-surface shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-md">
            <SheetHeader className="sticky top-0 z-10 flex flex-row items-center justify-between bg-surface">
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

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Item type" error={errors.itemType?.message}>
                    {(c) => (
                      <div className="space-y-2">
                        <div className="flex gap-2">
                          <Select
                            {...c}
                            value={selectedType ? selectedType.name : itemType}
                            onChange={(event) => {
                              setNewType(null);
                              setValue('itemType', event.target.value, { shouldValidate: true, shouldDirty: true });
                            }}
                          >
                            {!selectedType && <option value={itemType}>{itemType}</option>}
                            {itemTypes.map((type) => (
                              <option key={type.id} value={type.name}>
                                {type.name}
                                {type.requiresExpiry ? ' (has expiry)' : ''}
                              </option>
                            ))}
                          </Select>
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setNewType({ name: '', requiresExpiry: false })}
                            aria-label="Add a new item type"
                            title="Add a new item type"
                          >
                            <Plus className="size-4" />
                          </Button>
                          {selectedType && !selectedType.preset && (
                            <Button
                              type="button"
                              variant="danger"
                              onClick={() => void removeItemType(selectedType)}
                              aria-label={`Delete the item type ${selectedType.name}`}
                              title="Delete this custom type"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          )}
                        </div>
                        {newType && (
                          <div className="space-y-2 rounded-sm border border-rail bg-sunken/40 p-3">
                            <Input
                              value={newType.name}
                              onChange={(e) => setNewType({ ...newType, name: e.target.value })}
                              placeholder="New type, e.g. Packaging"
                              aria-label="New item type name"
                              aria-invalid={newTypeError ? true : undefined}
                              autoFocus
                            />
                            <label className="flex items-center gap-2 text-sm text-ink-soft">
                              <input
                                type="checkbox"
                                className="size-4 accent-[var(--signal)]"
                                checked={newType.requiresExpiry}
                                onChange={(e) => setNewType({ ...newType, requiresExpiry: e.target.checked })}
                              />
                              Items of this type expire (expiry date required)
                            </label>
                            {newTypeError && <p className="text-xs font-medium text-danger">{newTypeError}</p>}
                            <div className="flex gap-2">
                              <Button type="button" size="sm" onClick={() => void addItemType()}>
                                <Tag className="mr-1 size-3.5" /> Save type
                              </Button>
                              <Button type="button" size="sm" variant="secondary" onClick={() => setNewType(null)}>
                                Cancel
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </Field>
                  <div className="grid grid-cols-2 gap-4">
                    <Field label="Unit" error={errors.unit?.message}>
                      {(c) => <Input {...c} {...register('unit')} placeholder="piece, kg" />}
                    </Field>
                    <Field label="Unit price (NPR)" error={errors.price?.message}>
                      {(c) => <Input {...c} {...register('price')} inputMode="decimal" placeholder="0.00" />}
                    </Field>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Manufacture date" error={errors.manufacturingDate?.message} className={showExpiry ? undefined : 'sm:col-span-2'}>
                    {(c) => <Input {...c} type="date" max={today()} {...register('manufacturingDate')} />}
                  </Field>
                  {showExpiry && (
                    <Field
                      label="Expiry date"
                      optional={!expiryRequired}
                      hint={expiryRequired ? `Required for ${itemType} items` : undefined}
                      error={errors.expiryDate?.message}
                    >
                      {(c) => (
                        <Input {...c} type="date" {...register('expiryDate', { setValueAs: blankToNull })} />
                      )}
                    </Field>
                  )}
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Min order qty" error={errors.moq?.message}>
                    {(c) => (
                      <Input {...c} {...register('moq', { valueAsNumber: true })} type="number" inputMode="numeric" min={1} />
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
                    <span>Active (untick to hide it from buyers)</span>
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

                <div className="sticky bottom-0 -mx-5 -mb-5 flex justify-end gap-3 border-t border-rail bg-surface px-5 py-4">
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
        className="absolute right-1.5 top-1.5 rounded-sm bg-surface p-1 text-danger hover:bg-danger hover:text-surface"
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
