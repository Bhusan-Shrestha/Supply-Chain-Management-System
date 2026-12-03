'use client';

import { useEffect, useState } from 'react';
import { z } from 'zod';
import { ShoppingCart } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { EmptyState } from '@/components/ui/empty-state';
import { api } from '@/lib/api';
import { formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';

const cartSchema = z.object({
  id: z.string().nullable(),
  organizationId: z.string(),
  lines: z.array(
    z.object({
      id: z.string(),
      productId: z.string(),
      productName: z.string(),
      quantity: z.number(),
      unitPrice: z.string(),
      lineTotal: z.string(),
    }),
  ),
  updatedAt: z.string(),
});

type Cart = z.infer<typeof cartSchema>;

export default function CartPage() {
  const [cart, setCart] = useState<Cart | null>(null);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const canCreate = useCan('order.create');
  const canView = useCan('order.view');

  useEffect(() => {
    async function load() {
      try {
        const res = await api.get<Cart | null>('/cart', cartSchema);
        setCart(res);
      } catch (err) {
        if (err instanceof ApiError) setFailure(err);
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, []);

  if (loading) {
    return <div className="py-12 text-center text-sm text-ink-soft">Loading cart...</div>;
  }

  const total = cart?.lines.reduce((sum, line) => sum + Number(line.lineTotal), 0) || 0;

  if (!cart || cart.lines.length === 0) {
    return (
      <div className="py-12 text-center">
        <EmptyState icon={ShoppingCart} title="Your cart is empty">
          Add products to your cart to begin checkout.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="rounded-sm border border-rail bg-surface">
      <PageHeader title="Shopping Cart" description={`Total: ${formatNpr(total.toFixed(2))}`} />
      {failure && <Alert tone="danger">{failure.title}</Alert>}
      <table className="w-full text-left text-sm">
        <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
          <tr>
            <th className="px-5 py-3.5">Product</th>
            <th className="px-5 py-3.5 text-right">Unit Price</th>
            <th className="px-5 py-3.5 text-right">Qty</th>
            <th className="px-5 py-3.5 text-right">Line Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-rail">
          {cart.lines.map((line) => (
            <tr key={line.id}>
              <td className="px-5 py-3.5">{line.productName}</td>
              <td className="px-5 py-3.5 text-right font-mono text-xs">{formatNpr(line.unitPrice)}</td>
              <td className="px-5 py-3.5 text-right">{line.quantity}</td>
              <td className="px-5 py-3.5 text-right font-mono text-xs">{formatNpr(line.lineTotal)}</td>
            </tr>
          ))}
          <tr className="bg-sunken/20">
            <td className="px-5 py-3.5 text-ink font-medium">Total</td>
            <td className="px-5 py-3.5 text-right" colSpan={2} />
            <td className="px-5 py-3.5 text-right font-mono text-ink font-bold">{formatNpr(total.toFixed(2))}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}