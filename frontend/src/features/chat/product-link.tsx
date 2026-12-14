'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, X } from 'lucide-react';
import { ProductThumb } from '@/components/product-thumb';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { formatDateOnly, formatNpr } from '@/lib/format';
import { chatProductSchema, type ChatProduct } from './api';

/** A shared product inside a message. Null while loading, "unavailable" once it is gone. */
function useChatProduct(productId: string) {
  const [product, setProduct] = useState<ChatProduct | 'unavailable' | null>(null);
  useEffect(() => {
    let current = true;
    api
      .get(`/chat/products/${productId}`, chatProductSchema)
      .then((p) => current && setProduct(p))
      .catch(() => current && setProduct('unavailable'));
    return () => {
      current = false;
    };
  }, [productId]);
  return product;
}

export function ProductCard({ productId, onOpen }: { productId: string; onOpen: (product: ChatProduct) => void }) {
  const product = useChatProduct(productId);
  if (product === null) return <p className="text-xs text-ink-soft">Loading product…</p>;
  if (product === 'unavailable') return <p className="text-xs text-ink-soft">This product is no longer available.</p>;
  return (
    <button
      type="button"
      onClick={() => onOpen(product)}
      className="flex w-full items-center gap-3 rounded-md border border-rail bg-surface p-2 text-left text-ink hover:bg-sunken"
    >
      <ProductThumb productId={product.id} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium">{product.name}</span>
        <span className="block text-xs text-ink-soft">
          {formatNpr(product.price)} / {product.unit}
        </span>
      </span>
    </button>
  );
}

export function ProductPreview({ product, onClose }: { product: ChatProduct; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={product.name}
        className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-rail-strong bg-surface p-5 shadow-2xl sm:rounded-md"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 className="font-display text-xl text-ink">{product.name}</h2>
          <button type="button" autoFocus onClick={onClose} aria-label="Close" className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken">
            <X className="size-4" />
          </button>
        </div>
        <ProductThumb productId={product.id} className="mb-4 aspect-[4/3] h-auto w-full" />
        <p className="text-lg font-bold text-ink">
          {formatNpr(product.price)} <span className="text-xs font-normal text-ink-soft">/ {product.unit}</span>
        </p>
        <p className="mt-1 text-sm text-ink-soft">
          {product.organizationName} · {product.organizationType}
        </p>
        {product.description && <p className="mt-3 text-sm text-ink">{product.description}</p>}
        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
          <div><dt className="text-xs text-ink-soft">SKU</dt><dd className="font-mono">{product.sku}</dd></div>
          <div><dt className="text-xs text-ink-soft">Minimum order</dt><dd>{product.moq}</dd></div>
          {product.manufacturingDate && <div><dt className="text-xs text-ink-soft">Made</dt><dd>{formatDateOnly(product.manufacturingDate)}</dd></div>}
          {product.expiryDate && <div><dt className="text-xs text-ink-soft">Expires</dt><dd>{formatDateOnly(product.expiryDate)}</dd></div>}
        </dl>
        <div className="mt-5">
          {product.mine ? (
            <Button asChild className="w-full">
              <Link href={`/products/${product.id}`}><ExternalLink className="mr-1 size-3.5" /> Open in my products</Link>
            </Button>
          ) : product.available ? (
            <Button asChild className="w-full">
              <Link href={`/marketplace?product=${product.id}`}><ExternalLink className="mr-1 size-3.5" /> View in marketplace</Link>
            </Button>
          ) : (
            <p className="text-sm text-ink-soft">Your organization type cannot buy this product from the marketplace.</p>
          )}
        </div>
      </div>
    </div>
  );
}
