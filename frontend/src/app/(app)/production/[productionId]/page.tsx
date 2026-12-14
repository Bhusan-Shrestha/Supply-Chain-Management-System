'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { z } from 'zod';
import { Package } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { ProductThumb } from '@/components/product-thumb';
import { Alert } from '@/components/ui/alert';
import { ListSkeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Sheet, SheetBody, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';
import { useProductOptions } from '@/features/reference/use-options';
import { useLiveRefresh } from '@/providers/live';

const productionSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  bomId: z.string(),
  outputQuantity: z.number(),
  outputBatchId: z.string().nullable(),
  wastage: z.number(),
  createdAt: z.string(),
  // Joined by the API so the page never has to print a raw UUID.
  bomVersion: z.string().nullable().optional(),
  finishedProductId: z.string().nullable().optional(),
  finishedProductName: z.string().nullable().optional(),
  finishedProductSku: z.string().nullable().optional(),
  finishedProductUnit: z.string().nullable().optional(),
  outputBatchNumber: z.string().nullable().optional(),
});

type Production = z.infer<typeof productionSchema>;

const bomSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  finishedProductId: z.string(),
  version: z.string(),
  lines: z.array(
    z.object({
      componentProductId: z.string(),
      quantity: z.number(),
    }),
  ),
  active: z.boolean(),
  createdAt: z.string(),
});

type Bom = z.infer<typeof bomSchema>;

export default function ProductionDetailPage() {
  const params = useParams<{ productionId: string }>();
  const productionId = params.productionId;

  const [production, setProduction] = useState<Production | null>(null);
  const [bom, setBom] = useState<Bom | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const canView = useCan('production.view');
  const { name: productName } = useProductOptions();

  const load = useCallback(async () => {
    setErrorMsg(null);
    try {
      const prod = await api.get(`/production/${productionId}`, productionSchema);
      setProduction(prod);

      const boms = await api
        .get('/boms?limit=100', z.object({ data: z.array(bomSchema) }))
        .catch(() => ({ data: [] as Bom[] }));
      setBom(boms.data.find((item) => item.id === prod.bomId) ?? null);
    } catch (err) {
      if (err instanceof ApiError) setErrorMsg(err.userMessage);
      else setErrorMsg('Failed to load production run');
    } finally {
      setLoading(false);
    }
  }, [productionId]);
  useLiveRefresh(load);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  if (loading) {
    return <ListSkeleton label="Loading production run..." />;
  }

  if (errorMsg || !production) {
    return (
      <div className="space-y-4">
        <Alert tone="danger">{errorMsg ?? 'Failed to load production run'}</Alert>
        <Button variant="secondary" onClick={() => setReloadKey((key) => key + 1)}>
          Try again
        </Button>
      </div>
    );
  }

  const productLabel =
    production.finishedProductName ?? productName(production.finishedProductId ?? '');
  const unit = production.finishedProductUnit ?? 'units';

  return (
    <div>
      <PageHeader
        title={productLabel}
        description={`Production run · ${production.bomVersion ?? 'BOM'} · ${formatDateTime(production.createdAt)}`}
        actions={
          <Link href="/production">
            <Button variant="secondary">← Back to Production</Button>
          </Link>
        }
      />

      {canView ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Sheet>
              <SheetHeader>
                <SheetTitle>Output</SheetTitle>
              </SheetHeader>
              <SheetBody>
                <dl className="grid gap-5 sm:grid-cols-3">
                  <div>
                    <dt className="text-xs uppercase tracking-wider text-ink-soft">Product</dt>
                    <dd className="mt-1 font-medium text-ink">{productLabel}</dd>
                    <dd className="font-mono text-xs text-ink-soft">
                      {production.finishedProductSku ?? '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase tracking-wider text-ink-soft">Quantity</dt>
                    <dd className="mt-1 font-medium text-ink">
                      {production.outputQuantity.toLocaleString()} {unit}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase tracking-wider text-ink-soft">Wastage</dt>
                    <dd className="mt-1 font-medium text-ink">
                      {production.wastage.toLocaleString()} {unit}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase tracking-wider text-ink-soft">Output batch</dt>
                    <dd className="mt-1 font-mono text-sm text-ink">
                      {production.outputBatchNumber ?? 'Batch recorded'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase tracking-wider text-ink-soft">BOM version</dt>
                    <dd className="mt-1 font-mono text-sm text-ink">
                      {production.bomVersion ?? '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase tracking-wider text-ink-soft">Run at</dt>
                    <dd className="mt-1 text-sm text-ink">{formatDateTime(production.createdAt)}</dd>
                  </div>
                </dl>
              </SheetBody>
            </Sheet>
          </div>

          <div>
            <Sheet>
              <SheetHeader>
                <SheetTitle>Components consumed</SheetTitle>
              </SheetHeader>
              <SheetBody>
                {bom && bom.lines.length > 0 ? (
                  <ul className="space-y-2">
                    {bom.lines.map((line, index) => (
                      <li
                        key={`${line.componentProductId}-${index}`}
                        className="flex items-center justify-between gap-3 rounded-sm border border-rail bg-surface p-3"
                      >
                        <ProductThumb productId={line.componentProductId} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-ink">
                            {productName(line.componentProductId)}
                          </p>
                        </div>
                        <span className="shrink-0 text-sm font-semibold text-ink-soft">
                          × {line.quantity.toLocaleString()}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState icon={Package} title="BOM not found">
                    The components used by this run could not be loaded.
                  </EmptyState>
                )}
              </SheetBody>
            </Sheet>
          </div>
        </div>
      ) : (
        <Alert tone="danger">You do not have permission to view production details.</Alert>
      )}
    </div>
  );
}
