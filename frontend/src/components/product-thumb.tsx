'use client';

import { useState } from 'react';
import { Package } from 'lucide-react';
import { cn } from '@/lib/cn';

/** A product's main photo, or a placeholder when it has none. Decorative: the name sits beside it. */
export function ProductThumb({ productId, className }: { productId?: string | null; className?: string }) {
  const [failedId, setFailedId] = useState<string | null>(null);
  const box = cn('size-10 shrink-0 rounded-sm border border-rail', className);
  if (!productId || failedId === productId) {
    return (
      <span className={cn(box, 'grid place-items-center bg-sunken text-ink-faint')} aria-hidden>
        <Package className="size-4" />
      </span>
    );
  }
  return (
    <img
      src={`/api/v1/files/public/product-images/by-product/${productId}`}
      alt=""
      loading="lazy"
      onError={() => setFailedId(productId)}
      className={cn(box, 'object-cover')}
    />
  );
}
