'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Search, ShoppingCart } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { ListSkeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { api } from '@/lib/api';
import { formatDateOnly, formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan, useUser } from '@/providers/auth';
import { cartSchema, marketplaceSchema, tradeRulesSchema, type MarketProduct } from '@/features/cart/schemas';

export default function MarketplacePage() {
  const me = useUser();
  const canBuy = useCan('order.create');
  const [products, setProducts] = useState<MarketProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  // Seller types this organization is allowed to buy from (trade rules).
  const [allowedSellers, setAllowedSellers] = useState<Set<string> | null>(null);

  const load = useCallback(async () => {
    try {
      const [market, rules] = await Promise.all([
        api.get('/reference/marketplace', marketplaceSchema),
        api.get('/trade-rules', tradeRulesSchema).catch(() => null),
      ]);
      setProducts(market);
      if (rules && me.organization) {
        setAllowedSellers(new Set(rules.filter((r) => r.allowed && r.buyerOrganizationType === me.organization?.type).map((r) => r.sellerOrganizationType)));
      }
    } catch (err) {
      setFailure(err instanceof ApiError ? err.userMessage : 'Failed to load products');
    } finally {
      setLoading(false);
    }
  }, [me.organization]);

  useEffect(() => {
    void load();
  }, [load]);

  const buyable = useMemo(
    () => (allowedSellers ? products.filter((p) => allowedSellers.has(p.organizationType)) : products),
    [products, allowedSellers],
  );
  const sellers = useMemo(() => [...new Set(buyable.map((p) => p.organizationType))], [buyable]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return buyable.filter(
      (p) =>
        (typeFilter === 'all' || p.organizationType === typeFilter) &&
        (!q || [p.name, p.sku, p.organizationName, p.itemType ?? ''].some((v) => v.toLowerCase().includes(q))),
    );
  }, [buyable, search, typeFilter]);

  const addToCart = async (product: MarketProduct) => {
    const raw = quantities[product.id];
    const quantity = Math.max(product.moq, Number(raw ?? product.moq) || product.moq);
    setBusy(product.id);
    setNotice(null);
    setFailure(null);
    try {
      const cart = await api.get('/cart', cartSchema);
      if (!cart.id) {
        await api.post('/cart', { lines: [{ productId: product.id, quantity }] });
      } else {
        const existing = cart.lines.find((l) => l.productId === product.id)?.quantity ?? 0;
        await api.post('/cart/lines', { cartId: cart.id, productId: product.id, quantity: existing + quantity });
      }
      setNotice(`${quantity} × ${product.name} added to your cart.`);
    } catch (err) {
      setFailure(err instanceof ApiError ? err.userMessage : 'Could not add to the cart');
    } finally {
      setBusy(null);
    }
  };

  if (loading) return <ListSkeleton label="Loading products…" />;

  return (
    <div>
      <PageHeader
        title="Marketplace"
        description="Browse products from verified suppliers and add them to your cart."
        actions={
          canBuy ? (
            <Button variant="secondary" asChild>
              <Link href="/cart">
                <ShoppingCart className="mr-1.5 size-4" /> Open cart
              </Link>
            </Button>
          ) : undefined
        }
      />

      {failure && <Alert tone="danger" className="mb-4">{failure}</Alert>}
      {notice && <Alert tone="success" className="mb-4">{notice}</Alert>}

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product, SKU, supplier or type…"
            aria-label="Search products"
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {['all', ...sellers].map((value) => (
            <Button key={value} size="sm" variant={typeFilter === value ? 'primary' : 'secondary'} onClick={() => setTypeFilter(value)}>
              {value === 'all' ? 'All suppliers' : `${value.charAt(0).toUpperCase()}${value.slice(1)}s`}
            </Button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={Search} title="No products found">
          Try a different search, or check back later for new inventory.
        </EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((product) => {
            const own = product.organizationId === me.organization?.id;
            return (
              <div key={product.id} className="flex flex-col rounded-sm border border-rail bg-surface p-5">
                <div className="mb-2 flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-ink">{product.name}</h3>
                  {product.itemType && <Badge tone="info">{product.itemType}</Badge>}
                </div>
                <p className="mb-1 font-mono text-xs text-ink-soft">{product.sku}</p>
                <p className="mb-3 text-sm text-ink-soft">
                  {product.organizationName} · {product.organizationType}
                </p>
                <div className="mb-1 flex items-baseline gap-2">
                  <span className="text-lg font-bold text-ink">{formatNpr(product.price)}</span>
                  <span className="text-xs text-ink-soft">/{product.unit}</span>
                </div>
                <p className="mb-4 text-xs text-ink-faint">
                  Min order {product.moq}
                  {product.expiryDate ? ` · Expires ${formatDateOnly(product.expiryDate)}` : ''}
                </p>
                <div className="mt-auto">
                  {own ? (
                    <p className="text-xs text-ink-soft">This is your own product.</p>
                  ) : canBuy ? (
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min={product.moq}
                        inputMode="numeric"
                        aria-label={`Quantity of ${product.name}`}
                        value={quantities[product.id] ?? String(product.moq)}
                        onChange={(e) => setQuantities((q) => ({ ...q, [product.id]: e.target.value }))}
                        className="h-9 w-20 rounded-sm border border-rail-strong bg-surface px-2 text-sm text-ink"
                      />
                      <Button size="sm" className="flex-1" loading={busy === product.id} onClick={() => void addToCart(product)}>
                        <ShoppingCart className="mr-1 size-3.5" /> Add to cart
                      </Button>
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

