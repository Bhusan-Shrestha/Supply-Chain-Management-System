'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ShoppingCart, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { ListSkeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Sheet } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { cartSchema, marketplaceSchema, tradeRulesSchema, type Cart, type MarketProduct } from '@/features/cart/schemas';
import { api } from '@/lib/api';
import { formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useUser } from '@/providers/auth';

function CartContent() {
  const me = useUser();
  const [cart, setCart] = useState<Cart>({ id: null, lines: [] });
  const [products, setProducts] = useState<Map<string, MarketProduct>>(new Map());
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [allowedSellers, setAllowedSellers] = useState<Set<string> | null>(null);

  const load = useCallback(async () => {
    try {
      const [c, market, rules] = await Promise.all([
        api.get('/cart', cartSchema),
        api.get('/reference/marketplace', marketplaceSchema),
        api.get('/trade-rules', tradeRulesSchema).catch(() => null),
      ]);
      setCart(c);
      if (rules && me.organization) {
        setAllowedSellers(new Set(rules.filter((r) => r.allowed && r.buyerOrganizationType === me.organization?.type).map((r) => r.sellerOrganizationType)));
      }
      setProducts(new Map(market.map((p) => [p.id, p])));
    } catch (err) {
      setFailure(err instanceof ApiError ? err.userMessage : 'Unable to load your cart');
    } finally {
      setLoading(false);
    }
  }, [me.organization]);

  useEffect(() => {
    void load();
  }, [load]);

  // One order per supplier: group the lines by seller.
  const groups = useMemo(() => {
    const bySeller = new Map<string, { name: string; type: string; lines: Array<{ product: MarketProduct; quantity: number }> }>();
    for (const line of cart.lines) {
      const product = products.get(line.productId);
      if (!product) continue;
      const group = bySeller.get(product.organizationId) ?? { name: product.organizationName, type: product.organizationType, lines: [] };
      group.lines.push({ product, quantity: line.quantity });
      bySeller.set(product.organizationId, group);
    }
    return [...bySeller.entries()];
  }, [cart.lines, products]);

  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key);
    setFailure(null);
    setNotice(null);
    try {
      await action();
      await load();
    } catch (err) {
      setFailure(err instanceof ApiError ? err.userMessage : 'That did not work. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  const setQuantity = (productId: string, quantity: number) =>
    run(productId, async () => {
      if (!cart.id || !Number.isInteger(quantity) || quantity < 1) throw new ApiError({ status: 400, code: 'request_failed', title: 'Quantity must be 1 or more' });
      await api.post('/cart/lines', { cartId: cart.id, productId, quantity });
    });

  const removeLine = (productId: string) => run(productId, () => api.delete(`/cart/lines/${productId}`));

  const placeOrder = (sellerId: string, group: (typeof groups)[number][1]) =>
    run(`order-${sellerId}`, async () => {
      await api.post('/orders', {
        sellerOrganizationId: sellerId,
        buyerOrganizationId: me.organization?.id ?? null,
        lines: group.lines.map((l) => ({ productId: l.product.id, quantity: l.quantity })),
        idempotencyKey: crypto.randomUUID(),
      });
      for (const l of group.lines) await api.delete(`/cart/lines/${l.product.id}`);
      setNotice(`Order sent to ${group.name}. Track it under Orders.`);
    });

  if (loading) return <ListSkeleton label="Loading cart…" />;

  return (
    <div>
      <PageHeader title="Cart" description="Review what you want to buy. One order is sent per supplier." />
      {failure && <Alert tone="danger" className="mb-4">{failure}</Alert>}
      {notice && (
        <Alert tone="success" className="mb-4">
          {notice} <Link href="/orders" className="underline underline-offset-4">View orders</Link>
        </Alert>
      )}

      {groups.length === 0 ? (
        <EmptyState icon={ShoppingCart} title="Your cart is empty" action={<Button asChild><Link href="/marketplace">Browse the marketplace</Link></Button>}>
          Add products from the marketplace to start an order.
        </EmptyState>
      ) : (
        <div className="space-y-6">
          {groups.map(([sellerId, group]) => {
            const blocked = allowedSellers !== null && !allowedSellers.has(group.type);
            const total = group.lines.reduce((sum, l) => sum + Number(l.product.price) * l.quantity, 0);
            return (
              <Sheet key={sellerId} className="overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rail px-5 py-3">
                  <h2 className="font-display text-lg">{group.name}</h2>
                  <Button loading={busy === `order-${sellerId}`} disabled={blocked} onClick={() => void placeOrder(sellerId, group)}>
                    Place order · {formatNpr(total)}
                  </Button>
                </div>
                {blocked && (
                  <p className="border-b border-rail bg-warn-soft px-5 py-2 text-sm text-warn">
                    Your organization is not allowed to buy from a {group.type}. Remove these items to continue.
                  </p>
                )}
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                    <tr>
                      <th className="px-5 py-3">Product</th>
                      <th className="px-5 py-3 text-right">Price</th>
                      <th className="px-5 py-3 text-right">Quantity</th>
                      <th className="px-5 py-3 text-right">Line total</th>
                      <th className="px-5 py-3 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rail">
                    {group.lines.map(({ product, quantity }) => (
                      <tr key={product.id}>
                        <td className="px-5 py-3">
                          <div className="font-medium text-ink">{product.name}</div>
                          <div className="font-mono text-xs text-ink-soft">{product.sku}</div>
                        </td>
                        <td className="px-5 py-3 text-right">{formatNpr(product.price)}</td>
                        <td className="px-5 py-3 text-right">
                          <input
                            type="number"
                            min={1}
                            inputMode="numeric"
                            aria-label={`Quantity of ${product.name}`}
                            defaultValue={quantity}
                            disabled={busy === product.id}
                            onBlur={(e) => {
                              const next = Number(e.target.value);
                              if (next !== quantity) void setQuantity(product.id, next);
                            }}
                            className="h-9 w-20 rounded-sm border border-rail-strong bg-surface px-2 text-right text-sm text-ink"
                          />
                        </td>
                        <td className="px-5 py-3 text-right font-mono text-xs">{formatNpr(Number(product.price) * quantity)}</td>
                        <td className="px-5 py-3 text-right">
                          <Button size="sm" variant="danger" disabled={busy === product.id} onClick={() => void removeLine(product.id)} aria-label={`Remove ${product.name}`}>
                            <Trash2 className="size-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="border-t border-rail px-5 py-3 text-xs text-ink-faint">
                  The final price (quantity discounts, plus 13% VAT where it applies) is confirmed when the order is placed.
                </p>
              </Sheet>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function CartPage() {
  return (
    <RequirePermission anyOf={['order.create']}>
      <CartContent />
    </RequirePermission>
  );
}
