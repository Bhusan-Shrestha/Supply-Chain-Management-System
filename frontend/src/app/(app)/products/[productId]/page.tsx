'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { z } from 'zod';
import { ArrowLeft, Image as ImageIcon, Plus, Star, Trash2, X } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { StockBadge, useStock } from '@/components/stock-badge';
import { Alert } from '@/components/ui/alert';
import { ListSkeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { SheetBody, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/use-toast';
import { RequirePermission } from '@/features/auth/guards';
import { confirmAction } from '@/components/ui/confirm';
import { api } from '@/lib/api';
import { formatDateOnly, formatDateTime, formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { uploadImage } from '@/lib/upload';
import { useCan } from '@/providers/auth';
import { useLiveRefresh } from '@/providers/live';

const productResponseSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  sku: z.string(),
  name: z.string(),
  description: z.string().nullable().optional(),
  unit: z.string(),
  price: z.string(),
  vatApplicable: z.boolean(),
  moq: z.number().int().default(1),
  active: z.boolean(),
  itemType: z.string().default('material'),
  manufacturingDate: z.string().nullable().optional(),
  expiryDate: z.string().nullable().optional(),
  primaryImageUrl: z.string().nullable().optional(),
  createdAt: z.string(),
});

const imagesResponseSchema = z.array(
  z.object({
    id: z.string(),
    productId: z.string(),
    imageUrl: z.string(),
    objectName: z.string().nullable().optional(),
    altText: z.string().nullable().optional(),
    sortOrder: z.number(),
    isPrimary: z.boolean(),
    createdAt: z.string().optional(),
  }),
);

type Product = z.infer<typeof productResponseSchema>;
type ProductImage = z.infer<typeof imagesResponseSchema>[number];

const ITEM_TYPE_LABEL: Record<string, string> = {
  material: 'Material',
  food: 'Food',
  other: 'Other',
};

function itemTypeLabel(value: string): string {
  const preset = ITEM_TYPE_LABEL[value.toLowerCase()];
  if (preset) return preset;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function ProductDetailContent() {
  const { productId } = useParams<{ productId: string }>();
  const [product, setProduct] = useState<Product | null>(null);
  const stock = useStock();
  const [images, setImages] = useState<ProductImage[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [altText, setAltText] = useState('');
  const [makePrimary, setMakePrimary] = useState(false);
  const { toast } = useToast();
  const canUpdate = useCan('product.update');

  const loadProduct = useCallback(async () => {
    setFailure(null);
    try {
      const [productResult, imageResult] = await Promise.all([
        api.get(`/products/${productId}`, productResponseSchema),
        api.get(`/products/${productId}/images`, imagesResponseSchema).catch(() => []),
      ]);
      setProduct(productResult);
      setImages(imageResult);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else setFailure(new ApiError({ status: 500, code: 'unknown', title: 'Unknown error' }));
    } finally {
      setLoading(false);
    }
  }, [productId]);
  useLiveRefresh(loadProduct);

  useEffect(() => {
    void loadProduct();
  }, [loadProduct]);

  const resetUploadForm = () => {
    setFile(null);
    setAltText('');
    setMakePrimary(false);
  };

  const handleUpload = async () => {
    if (!file) {
      toast({ title: 'Choose an image first', variant: 'destructive' });
      return;
    }
    setUploading(true);
    try {
      const uploaded = await uploadImage(file, 'product_image');
      await api.post(`/products/${productId}/images`, {
        objectName: uploaded.objectName,
        altText: altText.trim() || product?.name || undefined,
        isPrimary: makePrimary || images.length === 0,
      });
      toast({ title: 'Image added', description: 'The product photo is ready.' });
      setShowUpload(false);
      resetUploadForm();
      await loadProduct();
    } catch (err) {
      if (err instanceof ApiError) {
        toast({ title: 'Upload failed', description: err.userMessage, variant: 'destructive' });
      } else {
        toast({ title: 'Upload failed', description: 'Unknown error', variant: 'destructive' });
      }
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteImage = async (imageId: string) => {
    if (!(await confirmAction({ title: 'Delete this image?', action: 'Delete' }))) return;
    try {
      await api.delete(`/products/images/${imageId}`);
      toast({ title: 'Image deleted' });
      await loadProduct();
    } catch (err) {
      if (err instanceof ApiError) {
        toast({ title: 'Remove failed', description: err.userMessage, variant: 'destructive' });
      }
    }
  };

  const handleSetPrimary = async (imageId: string) => {
    try {
      await api.post(`/products/images/${imageId}/primary`, {});
      toast({ title: 'Primary image updated' });
      await loadProduct();
    } catch (err) {
      if (err instanceof ApiError) {
        toast({ title: 'Update failed', description: err.userMessage, variant: 'destructive' });
      }
    }
  };

  if (loading) return <ListSkeleton label="Loading product..." />;

  if (failure || !product) {
    return (
      <div className="py-12 text-center">
        <Alert tone="danger">{failure?.userMessage ?? 'Product not found'}</Alert>
      </div>
    );
  }

  const primaryImage = images.find((image) => image.isPrimary) ?? images[0];
  const otherImages = images.filter((image) => image.id !== primaryImage?.id);
  const typeLabel = itemTypeLabel(product.itemType);

  return (
    <div>
      <PageHeader
        title={product.name}
        description={`${product.sku} · ${formatNpr(product.price)} per ${product.unit}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {canUpdate && (
              <Button variant="secondary" onClick={() => setShowUpload(true)}>
                <Plus className="mr-1.5 size-4" /> Add image
              </Button>
            )}
            <Button variant="secondary" asChild>
              <Link href="/products">
                <ArrowLeft className="mr-1.5 size-4" /> Back to products
              </Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-4">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Product photo</CardTitle>
            </CardHeader>
            <CardContent>
              {primaryImage ? (
                <div className="relative aspect-square overflow-hidden rounded-sm bg-sunken">
                  <img
                    src={primaryImage.imageUrl}
                    alt={primaryImage.altText ?? product.name}
                    className="size-full object-cover"
                  />
                  <span className="absolute bottom-2 left-2 rounded-sm bg-ink/85 px-2 py-1 text-xs font-medium text-paper">
                    Primary
                  </span>
                </div>
              ) : (
                <div className="flex aspect-square flex-col items-center justify-center gap-2 rounded-sm bg-sunken">
                  <ImageIcon className="size-16 text-ink-faint" aria-hidden />
                  <p className="text-xs text-ink-soft">No product photo yet</p>
                  {canUpdate && (
                    <Button size="sm" variant="secondary" onClick={() => setShowUpload(true)}>
                      <Plus className="mr-1 size-3.5" /> Add photo
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {otherImages.length > 0 && (
            <div className="grid grid-cols-2 gap-3">
              {otherImages.map((image) => (
                <div key={image.id} className="group relative aspect-square overflow-hidden rounded-sm border border-rail">
                  <img
                    src={image.imageUrl}
                    alt={image.altText ?? product.name}
                    className="size-full object-cover"
                  />
                  {canUpdate && (
                    <div className="absolute inset-x-0 bottom-0 flex justify-between gap-2 bg-ink/75 p-1.5">
                      <button
                        type="button"
                        onClick={() => void handleSetPrimary(image.id)}
                        className="rounded-sm p-1 text-paper hover:bg-signal"
                        aria-label="Set as primary image"
                      >
                        <Star className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteImage(image.id)}
                        className="rounded-sm bg-surface p-1 text-danger hover:bg-danger hover:text-surface"
                        aria-label="Remove image"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Product details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <dl className="grid gap-4 sm:grid-cols-2">
                <Detail label="SKU" value={product.sku} mono />
                <Detail label="Item type" value={typeLabel} />
                <Detail label="Unit" value={product.unit} />
                <Detail label="Unit price" value={formatNpr(product.price)} />
                <Detail label="Minimum order" value={`${product.moq} ${product.unit}`} />
                <Detail label="VAT" value={product.vatApplicable ? '13% VAT' : 'Exempt'} />
              </dl>

              <Separator />

              <dl className="grid gap-4 sm:grid-cols-2">
                <Detail
                  label="Manufacture date"
                  value={product.manufacturingDate ? formatDateOnly(product.manufacturingDate) : '—'}
                />
                <Detail
                  label="Expiry date"
                  value={product.expiryDate ? formatDateOnly(product.expiryDate) : 'No expiry'}
                />
              </dl>

              <div>
                <p className="text-xs text-ink-soft">Description</p>
                <p className="mt-1 text-sm text-ink">{product.description || 'No description'}</p>
              </div>

              <div className="flex flex-wrap gap-2">
                <StockBadge stock={stock} productId={product.id} active={product.active} />
                <Badge tone={product.vatApplicable ? 'info' : 'neutral'}>
                  {product.vatApplicable ? '13% VAT' : 'VAT exempt'}
                </Badge>
                {product.expiryDate && (
                  <Badge tone="warn">
                    Expires {formatDateOnly(product.expiryDate)}
                  </Badge>
                )}
              </div>

              <p className="text-xs text-ink-soft">Created {formatDateTime(product.createdAt)}</p>
            </CardContent>
          </Card>
        </div>
      </div>

      {showUpload && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[1px] sm:items-center sm:p-4">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-2xl border border-rail-strong bg-surface shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-md">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>Add product image</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">JPEG, PNG, WebP or GIF, up to 5 MB.</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowUpload(false);
                  resetUploadForm();
                }}
                className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </SheetHeader>
            <SheetBody className="space-y-4">
              {images.length >= 2 ? (
                <Alert tone="warning">
                  Maximum 2 images allowed per product. Remove an image to add another.
                </Alert>
              ) : (
                <>
                  <Field label="Image file">
                    {(c) => (
                      <Input
                        {...c}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                      />
                    )}
                  </Field>
                  <Field label="Alt text" optional>
                    {(c) => (
                      <Input
                        {...c}
                        value={altText}
                        onChange={(event) => setAltText(event.target.value)}
                        placeholder="Describe the photo for screen readers"
                      />
                    )}
                  </Field>
                  <label className="flex items-center gap-2 text-sm text-ink-soft">
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--signal)]"
                      checked={makePrimary}
                      onChange={(event) => setMakePrimary(event.target.checked)}
                    />
                    <span>Set as primary image</span>
                  </label>
                  <div className="flex justify-end gap-3 border-t border-rail pt-4">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        setShowUpload(false);
                        resetUploadForm();
                      }}
                    >
                      Cancel
                    </Button>
                    <Button type="button" loading={uploading} onClick={() => void handleUpload()}>
                      Upload image
                    </Button>
                  </div>
                </>
              )}
            </SheetBody>
          </div>
        </div>
      )}
    </div>
  );
}

function Detail({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-ink-soft">{label}</dt>
      <dd className={mono ? 'mt-1 font-mono text-sm text-ink' : 'mt-1 text-sm text-ink'}>{value}</dd>
    </div>
  );
}

export default function ProductDetailPage() {
  return (
    <RequirePermission anyOf={['product.view']}>
      <ProductDetailContent />
    </RequirePermission>
  );
}
