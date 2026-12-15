'use client';

import { useCallback, useEffect, useState } from 'react';
import { z } from 'zod';
import { Badge } from '@/components/ui/badge';
import { api } from '@/lib/api';
import { useLiveRefresh } from '@/providers/live';

const balancesSchema = z.array(z.object({ productId: z.string(), available: z.number() }));

/** Available units per product, or null while loading or when stock cannot be read. */
export function useStock() {
  const [stock, setStock] = useState<Map<string, number> | null>(null);
  const load = useCallback(async () => {
    try {
      const rows = await api.get('/stock/balances', balancesSchema);
      setStock(new Map(rows.map((r) => [r.productId, r.available])));
    } catch {
      // Show a dash instead of claiming "Out of stock".
    }
  }, []);
  useLiveRefresh(load);
  useEffect(() => {
    void load();
  }, [load]);
  return stock;
}

/** In stock or out of stock, plus a mark when the seller has switched the item off. */
export function StockBadge({ stock, productId, active }: { stock: Map<string, number> | null; productId: string; active: boolean }) {
  const available = stock && (stock.get(productId) ?? 0);
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {available === null ? (
        <span className="text-ink-faint">—</span>
      ) : available > 0 ? (
        <Badge tone="ok" dot>In stock</Badge>
      ) : (
        <Badge tone="warn" dot>Out of stock</Badge>
      )}
      {!active && <Badge tone="neutral">Inactive</Badge>}
    </span>
  );
}
