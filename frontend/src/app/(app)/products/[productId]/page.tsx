'use client';

import { useCallback, useEffect, useState } from 'react';
import { z } from 'zod';
import { ArrowLeft, Image, Plus, Trash2, X } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { SheetBody, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Toaster } from '@/components/ui/toaster';
import { useToast } from '@/components/ui/use-toast';
import { api } from '@/lib/api';
import { formatDateTime, formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { RequirePermission } from '@/features/auth/guards';
import { useCan } from '@/providers/auth';
import { createProductImageSchema, type Product, type ProductImage } from '@scms/schemas';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const productResponseSchema = z.object({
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
});

const imagesResponseSchema = z.array(
  z.object({
    id: z.string(),
    productId: z.string(),
    organizationId: z.string(),
    imageUrl: z.string(),
    altText: z.string().nullable(),
    sortOrder: z.number(),
    isPrimary: z.boolean(),
    createdAt: z.string(),
  }),
);

const productImageFormSchema = z.object({
  imageUrl: z.string().url(),
  altText: z.string().min(1).max(200).optional(),
  isPrimary: z.boolean().default(false),
});

function ProductDetailPage({ params }: { params: Promise<{ productId: string }> }) {
  const [product, setProduct] = useState<Product | null>(null);
  const [images, setImages] = useState<ProductImage[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const { toast } = useToast();

  const productId = (params as unknown as { productId: string }).productId;

  const loadProduct = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const [prodRes, imgRes] = await Promise.all([
        api.get(`/products/${productId}`, productResponseSchema),
        api.get(`/products/${productId}/images`, imagesResponseSchema),
      ]);
      setProduct(prodRes);
      setImages(imgRes);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else setFailure(new ApiError({ status: 500, code: 'unknown', title: 'Unknown error' }));
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    void loadProduct();
  }, [productId, loadProduct]);

  const handleUpload = async (values: z.infer<typeof productImageFormSchema>) => {
    setUploading(true);
    try {
      await api.post(`/products/${productId}/images`, values);
      toast({ title: 'Image uploaded', description: 'Product image added successfully.' });
      setShowUpload(false);
      void loadProduct();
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
    if (!confirm('Delete this image?')) return;
    try {
      await api.delete(`/products/images/${imageId}`);
      toast({ title: 'Image deleted', description: 'Image removed successfully.' });
      void loadProduct();
    } catch (err) {
      if (err instanceof ApiError) {
        toast({ title: 'Delete failed', description: err.userMessage, variant: 'destructive' });
      } else {
        toast({ title: 'Delete failed', description: 'Unknown error', variant: 'destructive' });
      }
    }
  };

  const handleSetPrimary = async (imageId: string) => {
    try {
      await api.post(`/products/images/${imageId}/primary`, {});
      toast({ title: 'Primary image updated', description: '' });
      void loadProduct();
    } catch (err) {
      if (err instanceof ApiError) {
        toast({ title: 'Update failed', description: err.userMessage, variant: 'destructive' });
      } else {
        toast({ title: 'Update failed', description: 'Unknown error', variant: 'destructive' });
      }
    }
  };

  if (loading) {
    return (
      <div className="py-12 text-center text-sm text-ink-soft">Loading product...</div>
    );
  }

  if (failure || !product) {
    return (
      <div className="py-12 text-center">
        <Alert tone="danger">{failure?.userMessage ?? 'Product not found'}</Alert>
      </div>
    );
  }

  const primaryImage = images.find((i) => i.isPrimary);
  const otherImages = images.filter((i) => !i.isPrimary);

  const form = useForm<z.infer<typeof productImageFormSchema>>({
    resolver: zodResolver(productImageFormSchema),
    defaultValues: { imageUrl: '', altText: '', isPrimary: false },
  });

  const { register, handleSubmit, formState } = form;
  const { register: reg2 } = form;

  return (
    <div>
      <Toaster />
      <PageHeader
        title={product.name}
        description={`SKU: ${product.sku} · ${formatNpr(product.price)}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {useCan('product.update') && (
              <Button variant="secondary" onClick={() => setShowUpload(true)}>
                <Plus className="mr-1.5 size-4" /> Add image
              </Button>
            )}
            <Button variant="secondary" asChild>
              <a href="/orders">
                <ArrowLeft className="mr-1.5 size-4" /> Back to orders
              </a>
            </Button>
          </div>
        }
      />

      {failure && <Alert tone="danger" className="mb-6">{ (failure as ApiError).userMessage }</Alert>}

      <div className="grid gap-6 lg:grid-cols-4">
        {/* Image Gallery */}
        <div className="lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Product Images</CardTitle>
            </CardHeader>
            <CardContent>
              {primaryImage ? (
                <div className="relative aspect-square bg-sunken rounded-sm overflow-hidden">
                  <img
                    src={primaryImage.imageUrl}
                    alt={primaryImage.altText ?? product.name}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute bottom-2 left-2 bg-ink/90 text-ink-inverse text-xs px-2 py-1 rounded">
                    Primary
                  </div>
                </div>
              ) : (
                <div className="aspect-square bg-sunken rounded-sm flex items-center justify-center">
                  <Image className="w-16 h-16 text-ink-faint" />
                  <p className="text-xs text-ink-soft mt-2">No primary image</p>
                </div>
              )}
            </CardContent>
          </Card>

          {otherImages.length > 0 && (
            <div className="mt-4 grid gap-2">
              {otherImages.map((img) => (
                <div key={img.id} className="relative aspect-square bg-sunken rounded-sm overflow-hidden group cursor-pointer">
                  <img
                    src={img.imageUrl}
                    alt={img.altText ?? product.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  />
                  <button
                    onClick={() => handleSetPrimary(img.id)}
                    className="absolute top-2 left-2 bg-ink/90 text-ink-inverse text-xs px-2 py-1 rounded hover:bg-ink/70"
                  >
                    Set primary
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDeleteImage(img.id);
                    }}
                    className="absolute top-2 right-2 bg-red-500/90 text-white text-xs px-2 py-1 rounded hover:bg-red-600"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ))}
              {images.length < 2 && useCan('product.update') && (
                <div className="relative aspect-square bg-sunken/50 rounded-sm border border-dashed border-ink-soft flex items-center justify-center cursor-pointer group hover:bg-sunken/80" onClick={() => setShowUpload(true)}>
                  <Plus className="w-8 h-8 text-ink-soft" />
                  <p className="text-xs text-ink-soft mt-2">Add image</p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Product Details */}
        <div className="lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Product Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-ink-soft">SKU</p>
                  <p className="font-mono text-ink">{product.sku}</p>
                </div>
                <div>
                  <p className="text-xs text-ink-soft">Unit</p>
                  <p className="text-ink">{product.unit}</p>
                </div>
                <div>
                  <p className="text-xs text-ink-soft">Price</p>
                  <p className="font-medium text-ink">{formatNpr(product.price)}</p>
                </div>
                <div>
                  <p className="text-xs text-ink-soft">MOQ</p>
                  <p className="text-ink">{product.moq}</p>
                </div>
              </div>

              <p className="text-xs text-ink-soft">Description</p>
              <p className="text-ink-soft">{product.description ?? 'No description'}</p>

              <Separator />

              <p className="text-xs text-ink-soft">Status</p>
              <Badge tone={product.active ? 'ok' : 'neutral'}>
                {product.active ? 'Active' : 'Inactive'}
              </Badge>

              <p className="text-xs text-ink-soft mt-4">VAT</p>
              <Badge tone={product.vatApplicable ? 'info' : 'neutral'}>
                {product.vatApplicable ? '13% VAT' : 'Exempt'}
              </Badge>

              <p className="text-xs text-ink-soft mt-4">Created</p>
              <p className="text-ink-soft">{formatDateTime(product.createdAt)}</p>
            </CardContent>
          </Card>
        </div>
      </div>

      {showUpload && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-sm border border-rail-strong bg-surface shadow-xl">
            <SheetHeader className="flex flex-row items-center justify-between">
              <SheetTitle>Add Product Image</SheetTitle>
              <button
                type="button"
                onClick={() => setShowUpload(false)}
                className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </SheetHeader>
            <SheetBody className="space-y-4">
              {images.length >= 2 && (
                <Alert tone="warning">
                  Maximum 2 images allowed per product. Delete an image to add another.
                </Alert>
              )}
              {images.length < 2 && (
                <form onSubmit={handleSubmit(handleUpload)} noValidate className="space-y-4">
                  <div className="space-y-2">
                    <Label>Image URL</Label>
                    <Input
                      {...register('imageUrl')}
                      placeholder="https://example.com/image.jpg"
                      className={formState.errors.imageUrl ? 'border-red-500' : ''}
                    />
                    {formState.errors.imageUrl?.message && (
                      <p className="text-xs text-red-500">{String(formState.errors.imageUrl.message)}</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label>Alt Text (optional)</Label>
                    <Input
                      {...register('altText')}
                      placeholder="Description of the image"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-sm text-ink-soft">
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--signal)]"
                      {...register('isPrimary')}
                    />
                    <span>Set as primary image</span>
                  </label>
                  <div className="flex justify-end gap-3 border-t border-rail pt-4">
                    <Button type="button" variant="secondary" onClick={() => setShowUpload(false)}>
                      Cancel
                    </Button>
                    <Button type="submit" loading={uploading}>
                      Upload
                    </Button>
                  </div>
                </form>
              )}
            </SheetBody>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ProductDetailPageWrapper({ params }: { params: Promise<{ productId: string }> }) {
  return (
    <RequirePermission anyOf={['product.view']}>
      <ProductDetailPage params={params} />
    </RequirePermission>
  );
}
