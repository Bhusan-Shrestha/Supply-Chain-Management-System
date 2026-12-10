'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { z } from 'zod';
import { Factory, ClipboardList, Package, Truck, X, ArrowLeft } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';
import Link from 'next/link';

const productionSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  bomId: z.string(),
  warehouseId: z.string(),
  outputQuantity: z.number(),
  outputBatchId: z.string().nullable(),
  wastage: z.number(),
  createdAt: z.string(),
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

  const canView = useCan('production.view');

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const [prodRes, bomRes] = await Promise.all([
          api.get(`/production/${productionId}`, productionSchema).catch(() => null),
          api.get(`/boms`, z.object({ data: z.array(bomSchema) })).catch(() => ({ data: [] as Bom[] })),
        ]);

        if (prodRes) setProduction(prodRes);

        // Find the BOM used by this production run
        if (prodRes && bomRes.data.length > 0) {
          const relatedBom = bomRes.data.find((b) => b.id === prodRes.bomId);
          setBom(relatedBom ?? null);
        }
      } catch (err) {
        if (err instanceof ApiError) setErrorMsg(err.userMessage);
        else setErrorMsg('Failed to load production run');
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [productionId]);

  if (loading) return <div className="py-12 text-center text-sm text-ink-soft">Loading production run...</div>;
  if (errorMsg || !production) return <Alert tone="danger">{errorMsg || 'Failed to load production run'}</Alert>;

  return (
    <div>
      <PageHeader
        title={`Production Run ${production.id.slice(0, 8)}`}
        description={`Output: ${production.outputQuantity} units · Wastage: ${production.wastage}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/production">
              <Button variant="secondary">← Back to Production</Button>
            </Link>
          </div>
        }
      />

      {canView ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="col-span-2">
            <div className="rounded-sm border border-rail p-6 bg-surface">
              <dl className="grid gap-4 md:grid-cols-3">
                <dt className="text-ink-soft text-sm">Production ID</dt>
                <dd className="text-ink font-mono">{production.id}</dd>
                <dt className="text-ink-soft text-sm">BOM ID</dt>
                <dd className="text-ink font-mono">{production.bomId}</dd>
                <dt className="text-ink-soft text-sm">Warehouse ID</dt>
                <dd className="text-ink font-mono">{production.warehouseId}</dd>
                <dt className="text-ink-soft text-sm">Output Quantity</dt>
                <dd className="text-ink font-medium">{production.outputQuantity.toLocaleString()} units</dd>
                <dt className="text-ink-soft text-sm">Wastage</dt>
                <dd className="text-ink font-medium">{production.wastage.toLocaleString()} units</dd>
                <dt className="text-ink-soft text-sm">Output Batch ID</dt>
                <dd className="text-ink font-mono">{production.outputBatchId}</dd>
                <dt className="text-ink-soft text-sm">Organization ID</dt>
                <dd className="text-ink font-mono">{production.organizationId}</dd>
                <dt className="text-ink-soft text-sm">Created</dt>
                <dd className="text-ink">{formatDateTime(production.createdAt)}</dd>
              </dl>
            </div>
          </div>

          <div className="col-span-1">
            <div className="rounded-sm border border-rail p-6 bg-surface">
              <h3 className="text-sm font-semibold text-ink mb-4">Bill of Materials</h3>
              {bom ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 mb-2">
                    <Package className="size-4 text-ink-soft" />
                    <span className="text-sm font-medium text-ink">BOM Version: {bom.version}</span>
                  </div>
                  {bom.lines.length > 0 ? (
                    <ul className="space-y-2">
                      {bom.lines.map((line, idx) => (
                        <li key={idx} className="flex justify-between items-center p-2 rounded-sm border border-rail bg-surface/50">
                          <span className="text-xs font-mono text-ink-soft">{line.componentProductId}</span>
                          <span className="text-xs font-medium text-ink">{line.quantity}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-ink-soft">No BOM lines defined.</p>
                  )}
                </div>
              ) : (
                <EmptyState icon={Package} title="BOM not found">
                  The BOM referenced by this production run could not be loaded.
                </EmptyState>
              )}
            </div>
          </div>
        </div>
      ) : (
        <Alert tone="danger">You do not have permission to view production details.</Alert>
      )}
    </div>
  );
}
