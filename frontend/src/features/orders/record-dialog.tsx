'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { z } from 'zod';
import { ProductThumb } from '@/components/product-thumb';
import { api } from '@/lib/api';

const orderLinesSchema = z.object({
  lines: z.array(
    z.object({ id: z.string(), productId: z.string(), name: z.string(), sku: z.string(), unit: z.string(), quantity: z.number() }),
  ),
});

/** Details of a claim or return, with the goods on its order. A native dialog handles focus and Escape. */
export function RecordDialog({
  title,
  orderId,
  rows,
  onClose,
  children,
}: {
  title: string;
  orderId: string | null;
  rows: [label: string, value: ReactNode][];
  onClose: () => void;
  children?: ReactNode;
}) {
  const order = useQuery({
    queryKey: ['order-lines', orderId],
    queryFn: ({ signal }) => api.get(`/orders/${orderId}`, orderLinesSchema, { signal }),
    enabled: Boolean(orderId),
  });

  return (
    <dialog
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      aria-label={title}
      className="m-auto max-h-[92dvh] w-[min(32rem,calc(100%-2rem))] overflow-y-auto rounded-md border border-rail-strong bg-surface p-0 text-ink shadow-2xl backdrop:bg-black/55"
    >
      <div className="space-y-4 p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-2xl">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink">
            <X className="size-4" />
          </button>
        </div>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs uppercase tracking-wide text-ink-soft">{label}</dt>
              <dd className="mt-1 break-words">{value}</dd>
            </div>
          ))}
        </dl>
        {order.data && (
          <ul className="space-y-2 border-t border-rail pt-4">
            {order.data.lines.map((line) => (
              <li key={line.id} className="flex items-center gap-3 text-sm">
                <ProductThumb productId={line.productId} />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{line.name}</p>
                  <p className="font-mono text-xs text-ink-soft">{line.sku}</p>
                </div>
                <span>{line.quantity} {line.unit}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-rail pt-4">
          {orderId && (
            <Link href={`/orders/${orderId}`} className="mr-auto text-sm text-signal underline underline-offset-4">
              View order
            </Link>
          )}
          {children}
        </div>
      </div>
    </dialog>
  );
}
