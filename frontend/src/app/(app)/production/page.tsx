'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { Factory, Plus, Search, X } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Sheet, SheetBody, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';

const bomsResponseSchema = z.object({
  data: z.array(
    z.object({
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
    }),
  ),
});

const productionResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      organizationId: z.string(),
      bomId: z.string(),
      warehouseId: z.string(),
      outputQuantity: z.number(),
      outputBatchId: z.string(),
      wastage: z.number(),
      createdAt: z.string(),
    }),
  ),
});

const createBomSchema = z.object({
  finishedProductId: z.string().uuid(),
  version: z.string().trim().min(1).max(50),
  lines: z.array(
    z.object({
      componentProductId: z.string().uuid(),
      quantity: z.number().int().positive(),
    }),
  ),
});

const createProductionSchema = z.object({
  bomId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  outputQuantity: z.number().int().positive(),
  wastage: z.number().int().nonnegative().default(0),
});

type Bom = z.infer<typeof bomsResponseSchema>['data'][number];
type ProductionRun = z.infer<typeof productionResponseSchema>['data'][number];

function ProductionContent() {
  const [boms, setBoms] = useState<Bom[]>([]);
  const [production, setProduction] = useState<ProductionRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [bomModal, setBomModal] = useState(false);
  const [prodModal, setProdModal] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const canView = useCan('production.view');
  const canManageBom = useCan('bom.manage');
  const canRun = useCan('production.run');

  const load = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const [bomsRes, prodRes] = await Promise.all([
        api.get('/boms?limit=100', bomsResponseSchema),
        api.get('/production?limit=100', productionResponseSchema),
      ]);
      setBoms(bomsRes.data);
      setProduction(prodRes.data);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredBoms = useMemo(() => {
    if (!search.trim()) return boms;
    const q = search.toLowerCase();
    return boms.filter((b) => b.version.toLowerCase().includes(q) || b.finishedProductId.toLowerCase().includes(q));
  }, [boms, search]);

  const filteredProduction = useMemo(() => {
    if (!search.trim()) return production;
    const q = search.toLowerCase();
    return production.filter((p) => p.outputBatchId.toLowerCase().includes(q));
  }, [production, search]);

  const onCreateBom = (values: z.infer<typeof createBomSchema>) => {
    setFormError(null);
    void api
      .post('/boms', values)
      .then(() => {
        setBomModal(false);
        return load();
      })
      .catch((err) => {
        if (err instanceof ApiError) setFormError(err.userMessage);
        else setFormError('Unable to create BOM');
      });
  };

  const onRunProduction = (values: z.infer<typeof createProductionSchema>) => {
    setFormError(null);
    void api
      .post('/production', values)
      .then(() => {
        setProdModal(false);
        return load();
      })
      .catch((err) => {
        if (err instanceof ApiError) setFormError(err.userMessage);
        else setFormError('Unable to run production');
      });
  };

  return (
    <div>
      <PageHeader
        title="Production"
        description="Define bills of materials and run production to turn components into finished goods."
        actions={
          <div className="flex flex-wrap gap-2">
            {canManageBom && (
              <Button onClick={() => setBomModal(true)}>
                <Plus className="mr-1.5 size-4" /> New BOM
              </Button>
            )}
            {canRun && (
              <Button onClick={() => setProdModal(true)}>
                <Factory className="mr-1.5 size-4" /> Run production
              </Button>
            )}
          </div>
        }
      />

      {failure && <Alert tone="danger" className="mb-6">{failure.userMessage}</Alert>}

      <div className="mb-6 flex items-center justify-between gap-4">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by BOM version or batch ID..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">
          {filteredBoms.length} BOM &middot; {filteredProduction.length} production run
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Sheet className="col-span-1 lg:col-span-1">
          <SheetHeader>
            <SheetTitle>Bills of material</SheetTitle>
          </SheetHeader>
          <SheetBody className="space-y-4">
            {loading ? (
              <div className="py-12 text-center text-sm text-ink-soft">Loading...</div>
            ) : filteredBoms.length === 0 ? (
              <EmptyState icon={Factory} title="No BOMs yet">
                Create a bill of material to define what components go into a finished product.
              </EmptyState>
            ) : (
              <div className="space-y-2">
                {filteredBoms.map((b) => (
                  <div key={b.id} className="p-3 border border-rail rounded-sm bg-surface text-sm">
                    <div className="flex justify-between mb-1">
                      <span className="font-medium text-ink">{b.version}</span>
                      <Badge tone={b.active ? 'ok' : 'neutral'}>{b.active ? 'Active' : 'Inactive'}</Badge>
                    </div>
                    <p className="text-xs text-ink-soft mb-1">Finished product: {b.finishedProductId}</p>
                    <div className="flex gap-2">
                      {b.lines.map((l) => (
                        <Badge key={l.componentProductId} tone="neutral" className="text-[10px]">
                          {l.componentProductId} &times;{l.quantity}
                        </Badge>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SheetBody>
        </Sheet>

        <Sheet className="col-span-1 lg:col-span-1">
          <SheetHeader>
            <SheetTitle>Production runs</SheetTitle>
          </SheetHeader>
          <SheetBody className="space-y-4">
            {loading ? (
              <div className="py-12 text-center text-sm text-ink-soft">Loading...</div>
            ) : filteredProduction.length === 0 ? (
              <EmptyState icon={Factory} title="No production runs yet">
                Run a production to consume components and produce finished goods.
              </EmptyState>
            ) : (
              <div className="space-y-2">
                {filteredProduction.map((p) => (
                  <div key={p.id} className="p-3 border border-rail rounded-sm bg-surface text-sm">
                    <div className="flex justify-between mb-1">
                      <span className="font-medium text-ink">{p.outputBatchId}</span>
                      <Badge tone="ok">Completed</Badge>
                    </div>
                    <p className="text-xs text-ink-soft mb-1">BOM: {p.bomId}</p>
                    <div className="flex gap-2">
                      <span className="text-xs text-ink-soft">Output: {p.outputQuantity}</span>
                      <span className="text-xs text-ink-soft">Wastage: {p.wastage}</span>
                    </div>
                    <p className="text-[10px] text-ink-soft mt-1">{formatDateTime(p.createdAt)}</p>
                  </div>
                ))}
              </div>
            )}
          </SheetBody>
        </Sheet>
      </div>

      {bomModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg rounded-sm border border-rail-strong bg-surface shadow-xl">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>New bill of material</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">List the components and quantities needed.</p>
              </div>
              <button
                type="button"
                onClick={() => setBomModal(false)}
                className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </SheetHeader>

            <SheetBody>
              {formError && <Alert tone="danger" className="mb-4">{formError}</Alert>}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const fd = new FormData(e.currentTarget);
                  onCreateBom({
                    finishedProductId: fd.get('finishedProductId') as string,
                    version: fd.get('version') as string,
                    lines: JSON.parse(fd.get('lines') as string || '[]'),
                  });
                }}
                noValidate
                className="space-y-4"
              >
                <Field label="Finished product ID">
                  {(c) => <Input {...c} placeholder="Product UUID" name="finishedProductId" required />}
                </Field>
                <Field label="Version">
                  {(c) => <Input {...c} placeholder="e.g. v1.0" name="version" required />}
                </Field>
                <Field label="Lines (JSON array)">
                  {(c) => (
                    <Input
                      {...c}
                      placeholder='[{"componentProductId":"...","quantity":2}]'
                      name="lines"
                      className="text-xs font-mono"
                      required
                    />
                  )}
                </Field>
                <p className="text-xs text-ink-soft">
                  Enter an array of objects, each with componentProductId and quantity.
                </p>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setBomModal(false)}>
                    Cancel
                  </Button>
                  <Button type="submit">Create BOM</Button>
                </SheetFooter>
              </form>
            </SheetBody>
          </div>
        </div>
      )}

      {prodModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg rounded-sm border border-rail-strong bg-surface shadow-xl">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>Run production</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">Consume components and produce finished goods.</p>
              </div>
              <button
                type="button"
                onClick={() => setProdModal(false)}
                className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </SheetHeader>

            <SheetBody>
              {formError && <Alert tone="danger" className="mb-4">{formError}</Alert>}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const fd = new FormData(e.currentTarget);
                  onRunProduction({
                    bomId: fd.get('bomId') as string,
                    warehouseId: fd.get('warehouseId') as string,
                    outputQuantity: Number(fd.get('outputQuantity')),
                    wastage: Number(fd.get('wastage') || 0),
                  });
                }}
                noValidate
                className="space-y-4"
              >
                <Field label="BOM ID">
                  {(c) => <Input {...c} placeholder="BOM UUID" name="bomId" required />}
                </Field>
                <Field label="Warehouse ID">
                  {(c) => <Input {...c} placeholder="Warehouse UUID" name="warehouseId" required />}
                </Field>
                <Field label="Output quantity">
                  {(c) => <Input {...c} type="number" min={1} name="outputQuantity" required />}
                </Field>
                <Field label="Wastage">
                  {(c) => <Input {...c} type="number" min={0} defaultValue={0} name="wastage" />}
                </Field>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setProdModal(false)}>
                    Cancel
                  </Button>
                  <Button type="submit">Run production</Button>
                </SheetFooter>
              </form>
            </SheetBody>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ProductionPage() {
  return (
    <RequirePermission anyOf={['production.view', 'bom.manage', 'production.run']}>
      <ProductionContent />
    </RequirePermission>
  );
}
