'use client';

import { useState, useEffect } from 'react';
import { z } from 'zod';
import { Search } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { publicApi } from '@/lib/api';
import { ApiError } from '@/lib/problem';

const productSchema = z.object({
  id: z.string(),
  sku: z.string(),
  name: z.string(),
  unit: z.string(),
  price: z.string(),
  organizationName: z.string(),
  organizationType: z.string(),
});

const marketplaceResponseSchema = z.array(productSchema);

type Product = z.infer<typeof productSchema>;

export default function MarketplacePage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await publicApi.get('/reference/marketplace', marketplaceResponseSchema);
        if (!cancelled) setProducts(res);
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof ApiError ? err.userMessage : 'Failed to load products');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, []);

  if (loading) return <div className="py-12 text-center text-sm text-ink-soft">Loading products...</div>;
  if (errorMsg) return <Alert tone="danger">{errorMsg}</Alert>;

  const filtered = products.filter((p) =>
    p.name.toLowerCase().includes(search.toLowerCase()) ||
    p.sku.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div>
      <PageHeader
        title="Marketplace"
        description="Browse available products from suppliers."
        actions={
          <div className="flex flex-wrap gap-2">
            <Field label="Search products" hint="Search by name or SKU">
              {({ id }) => (
                <Input
                  id={id}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search..."
                />
              )}
            </Field>
          </div>
        }
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No products found"
        >
          Try adjusting your search or check back later for new inventory.
        </EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((product) => (
            <div key={product.id} className="rounded-sm border border-rail bg-surface p-5">
              <div className="flex items-start justify-between mb-3">
                <h3 className="text-sm font-semibold text-ink">{product.name}</h3>
                <Badge tone="ok" dot>Active</Badge>
              </div>
              <p className="text-xs text-ink-soft mb-1 font-mono">{product.sku}</p>
              <p className="text-sm text-ink-soft mb-3">
                {product.organizationName} · {product.organizationType}
              </p>
              <div className="flex items-baseline gap-2 mb-3">
                <span className="text-lg font-bold text-ink">{product.price}</span>
                <span className="text-xs text-ink-soft">/{product.unit}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
