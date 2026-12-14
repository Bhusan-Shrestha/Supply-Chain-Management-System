'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Edit2, Plus, Store, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { ProductThumb } from '@/components/product-thumb';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Sheet } from '@/components/ui/sheet';
import { ListSkeleton } from '@/components/ui/skeleton';
import { RequirePermission } from '@/features/auth/guards';
import { loadSellable, SendToMarketplace, type Sellable } from '@/features/cart/send-to-marketplace';
import { api } from '@/lib/api';
import { formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';
import { useLiveRefresh } from '@/providers/live';

function Listings() {
  const [items, setItems] = useState<Sellable[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const canCreate = useCan('product.create');

  const load = useCallback(async () => {
    try {
      setItems((await loadSellable()).filter((p) => p.listed));
    } catch (err) {
      setFailure(err instanceof ApiError ? err.userMessage : 'Unable to load what you are selling');
    }
  }, []);
  useLiveRefresh(load);
  useEffect(() => {
    void load();
  }, [load]);

  const remove = async (id: string) => {
    setFailure(null);
    try {
      await api.put(`/products/${id}`, { listed: false });
      await load();
    } catch (err) {
      setFailure(err instanceof ApiError ? err.userMessage : 'Could not remove the product');
    }
  };

  return (
    <div>
      <PageHeader
        title="My listings"
        description="What you are selling on the marketplace. Stock goes down only when someone buys."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setAdding(true)}><Plus className="mr-1.5 size-4" /> Add item</Button>
            {canCreate && <Button variant="secondary" asChild><Link href="/products?new=1">New product</Link></Button>}
            <Button variant="secondary" asChild><Link href="/marketplace">Back to marketplace</Link></Button>
          </div>
        }
      />
      {adding && <SendToMarketplace onClose={() => setAdding(false)} onSent={() => { setAdding(false); void load(); }} />}
      {failure && <Alert tone="danger" className="mb-4">{failure}</Alert>}
      {!items ? (
        <ListSkeleton label="Loading your listings…" />
      ) : items.length === 0 ? (
        <EmptyState icon={Store} title="You are not selling anything yet">Use “Add item” above.</EmptyState>
      ) : (
        <Sheet className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
              <tr>
                <th className="px-5 py-3">Product</th>
                <th className="px-5 py-3 text-right">Price</th>
                <th className="px-5 py-3">Volume prices</th>
                <th className="px-5 py-3 text-right">On hand</th>
                <th className="px-5 py-3 text-right">Ordered, not received</th>
                <th className="px-5 py-3 text-right">Available</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rail">
              {items.map((p) => (
                <tr key={p.id}>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <ProductThumb productId={p.id} />
                      <span className="font-medium text-ink">{p.name}</span>
                    </div>
                  </td>
                  <td className="px-5 py-3 text-right">{formatNpr(p.price)}</td>
                  <td className="px-5 py-3 text-ink-soft">{p.tiers.map((t) => `${t.minQuantity}+ at ${formatNpr(t.unitPrice)}`).join(', ') || '—'}</td>
                  <td className="px-5 py-3 text-right">{p.onHand.toLocaleString()}</td>
                  <td className="px-5 py-3 text-right">{p.reserved.toLocaleString()}</td>
                  <td className="px-5 py-3 text-right font-semibold">{p.available.toLocaleString()}</td>
                  <td className="px-5 py-3 text-right">
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="secondary" asChild>
                        <Link href={`/products?edit=${p.id}` as never}><Edit2 className="mr-1 size-3" /> Edit</Link>
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => void remove(p.id)}><Trash2 className="mr-1 size-3" /> Remove</Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Sheet>
      )}
    </div>
  );
}

export default function ListingsPage() {
  return (
    <RequirePermission anyOf={['product.update']}>
      <Listings />
    </RequirePermission>
  );
}
