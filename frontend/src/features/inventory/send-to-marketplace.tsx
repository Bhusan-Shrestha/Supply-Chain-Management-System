'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';

const tiersSchema = z.array(z.object({ productId: z.string(), minQuantity: z.number(), unitPrice: z.string() }));

/** Puts one product on the marketplace, with the seller's own volume prices added first. */
export function SendToMarketplace({ product, onClose, onSent }: {
  product: { id: string; name: string; price: string };
  onClose: () => void;
  onSent: () => void;
}) {
  const [existing, setExisting] = useState<z.infer<typeof tiersSchema>>([]);
  const [rows, setRows] = useState<{ key: number; min: string; price: string }[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void api.get('/price-tiers', tiersSchema)
      .then((all) => setExisting(all.filter((t) => t.productId === product.id)))
      .catch(() => undefined);
  }, [product.id]);

  const change = (key: number, part: { min?: string; price?: string }) =>
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...part } : r)));

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (rows.some((r) => !(Number.isInteger(Number(r.min)) && Number(r.min) >= 1 && Number(r.price) > 0))) {
      return setFailure('Each price tier needs a whole quantity and a price above zero.');
    }
    setBusy(true);
    setFailure(null);
    try {
      for (const row of rows) {
        await api.post('/price-tiers', { productId: product.id, minQuantity: Number(row.min), unitPrice: Number(row.price).toFixed(2), active: true });
        // Saved rows leave the form, so trying again after an error does not repeat them.
        setRows((all) => all.filter((r) => r.key !== row.key));
        setExisting((all) => [...all, { productId: product.id, minQuantity: Number(row.min), unitPrice: row.price }]);
      }
      await api.put(`/products/${product.id}`, { listed: true });
      onSent();
    } catch (err) {
      setFailure(err instanceof ApiError ? err.userMessage : 'Could not send the product to the marketplace');
      setBusy(false);
    }
  };

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/55" />
        <Dialog.Content aria-describedby={undefined} className="fixed left-1/2 top-1/2 z-50 max-h-[92dvh] w-[min(32rem,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-md border border-rail-strong bg-surface p-6 shadow-overlay">
          <Dialog.Title className="font-display text-xl text-ink">Send to marketplace</Dialog.Title>
          <p className="mt-1 text-sm text-ink-soft">{product.name} · {formatNpr(product.price)} each. Price tiers are optional.</p>
          {failure && <Alert tone="danger" className="mt-3">{failure}</Alert>}
          <form onSubmit={send} noValidate className="mt-4 space-y-3">
            {existing.length > 0 && (
              <ul className="space-y-1 rounded-sm bg-sunken px-3 py-2 text-sm text-ink-soft">
                {existing.map((t) => <li key={t.minQuantity}>{t.minQuantity}+ at {formatNpr(t.unitPrice)} each</li>)}
              </ul>
            )}
            {rows.map((r) => (
              <div key={r.key} className="flex gap-2">
                <Input type="number" min={1} aria-label="Minimum quantity" placeholder="From quantity" value={r.min} onChange={(e) => change(r.key, { min: e.target.value })} />
                <Input type="number" min={0} step="0.01" aria-label="Price each" placeholder="Price each" value={r.price} onChange={(e) => change(r.key, { price: e.target.value })} />
                <Button type="button" variant="secondary" onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}>Remove</Button>
              </div>
            ))}
            <Button type="button" variant="secondary" size="sm" onClick={() => setRows((all) => [...all, { key: Date.now(), min: '', price: '' }])}>Add price tier</Button>
            <div className="flex justify-end gap-3 pt-3">
              <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
              <Button type="submit" loading={busy}>Send to marketplace</Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
