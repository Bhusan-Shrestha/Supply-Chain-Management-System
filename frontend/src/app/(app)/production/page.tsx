'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { uuidSchema } from '@scms/schemas';
import { Factory, Plus, Search, Trash2, X } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { ProductThumb } from '@/components/product-thumb';
import { Alert } from '@/components/ui/alert';
import { ListSkeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Sheet, SheetBody, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';
import { useLiveRefresh } from '@/providers/live';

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
      outputQuantity: z.number(),
      outputBatchId: z.string(),
      wastage: z.number(),
      createdAt: z.string(),
    }),
  ),
});

const productsResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      sku: z.string(),
      unit: z.string(),
    }),
  ),
});

const batchesResponseSchema = z.array(
  z.object({
    id: z.string(),
    batchNumber: z.string(),
  }),
);

const createBomSchema = z.object({
  finishedProductId: uuidSchema,
  version: z.string().trim().min(1).max(50),
  lines: z
    .array(
      z.object({
        componentProductId: uuidSchema,
        quantity: z.number().int().positive(),
      }),
    )
    .min(1),
});

const createProductionSchema = z.object({
  bomId: uuidSchema,
  outputQuantity: z.number().int().positive(),
  wastage: z.number().int().nonnegative().default(0),
});

type Bom = z.infer<typeof bomsResponseSchema>['data'][number];
type ProductionRun = z.infer<typeof productionResponseSchema>['data'][number];
type Product = z.infer<typeof productsResponseSchema>['data'][number];
type Batch = z.infer<typeof batchesResponseSchema>[number];

type BomForm = {
  finishedProductId: string;
  version: string;
  lines: Array<{ componentProductId: string; quantity: number }>;
};

const emptyBomForm = (): BomForm => ({
  finishedProductId: '',
  version: 'v1.0',
  lines: [{ componentProductId: '', quantity: 1 }],
});

function ProductionContent() {
  const [boms, setBoms] = useState<Bom[]>([]);
  const [production, setProduction] = useState<ProductionRun[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [bomModal, setBomModal] = useState(false);
  const [prodModal, setProdModal] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [bomForm, setBomForm] = useState<BomForm>(emptyBomForm);
  const [runForm, setRunForm] = useState({ bomId: '', outputQuantity: 1, wastage: 0 });
  const canManageBom = useCan('bom.manage');
  const canRun = useCan('production.run');

  const load = useCallback(async () => {
    setFailure(null);
    try {
      const [bomsRes, prodRes, productRes, batchRes] = await Promise.all([
        api.get('/boms?limit=100', bomsResponseSchema),
        api.get('/production?limit=100', productionResponseSchema),
        api.get('/products?limit=100', productsResponseSchema).catch(() => ({ data: [] })),
        api.get('/batches', batchesResponseSchema).catch(() => []),
      ]);
      setBoms(bomsRes.data);
      setProduction(prodRes.data);
      setProducts(productRes.data);
      setBatches(batchRes);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else throw err;
    } finally {
      setLoading(false);
    }
  }, []);
  useLiveRefresh(load);

  useEffect(() => {
    void load();
  }, [load]);

  const productName = useCallback(
    (id: string) => products.find((product) => product.id === id)?.name ?? 'Unknown product',
    [products],
  );

  const batchNumber = useCallback(
    (id: string) => batches.find((batch) => batch.id === id)?.batchNumber,
    [batches],
  );

  const bomById = useMemo(() => new Map(boms.map((bom) => [bom.id, bom])), [boms]);

  const bomLabel = useCallback(
    (bomId: string) => {
      const bom = bomById.get(bomId);
      if (!bom) return 'Unknown BOM';
      return `${productName(bom.finishedProductId)} · ${bom.version}`;
    },
    [bomById, productName],
  );

  const filteredBoms = useMemo(() => {
    if (!search.trim()) return boms;
    const q = search.toLowerCase();
    return boms.filter(
      (b) =>
        b.version.toLowerCase().includes(q) ||
        productName(b.finishedProductId).toLowerCase().includes(q) ||
        b.lines.some((line) => productName(line.componentProductId).toLowerCase().includes(q)),
    );
  }, [boms, productName, search]);

  const filteredProduction = useMemo(() => {
    if (!search.trim()) return production;
    const q = search.toLowerCase();
    return production.filter(
      (p) =>
        bomLabel(p.bomId).toLowerCase().includes(q) ||
        (batchNumber(p.outputBatchId) ?? '').toLowerCase().includes(q),
    );
  }, [production, bomLabel, batchNumber, search]);

  const openBomModal = () => {
    setFormError(null);
    setBomForm(emptyBomForm());
    setBomModal(true);
  };

  const openProdModal = () => {
    setFormError(null);
    setRunForm({ bomId: boms[0]?.id ?? '', outputQuantity: 1, wastage: 0 });
    setProdModal(true);
  };

  const onCreateBom = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const parsed = createBomSchema.safeParse(bomForm);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Fill in every BOM field');
      return;
    }
    setSaving(true);
    try {
      await api.post('/boms', parsed.data);
      setBomModal(false);
      await load();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to create BOM');
    } finally {
      setSaving(false);
    }
  };

  const onRunProduction = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const parsed = createProductionSchema.safeParse(runForm);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Fill in every production field');
      return;
    }
    setSaving(true);
    try {
      await api.post('/production', parsed.data);
      setProdModal(false);
      await load();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to run production');
    } finally {
      setSaving(false);
    }
  };

  const updateBomLine = (index: number, patch: Partial<BomForm['lines'][number]>) => {
    setBomForm((current) => ({
      ...current,
      lines: current.lines.map((line, i) => (i === index ? { ...line, ...patch } : line)),
    }));
  };

  return (
    <div>
      <PageHeader
        title="Production"
        description="Define bills of materials and run production to turn components into finished goods."
        actions={
          <div className="flex flex-wrap gap-2">
            {canManageBom && (
              <Button onClick={openBomModal}>
                <Plus className="mr-1.5 size-4" /> New BOM
              </Button>
            )}
            {canRun && (
              <Button onClick={openProdModal}>
                <Factory className="mr-1.5 size-4" /> Run production
              </Button>
            )}
          </div>
        }
      />

      {failure && <Alert tone="danger" className="mb-6">{failure.userMessage}</Alert>}

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product, BOM version or batch..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">
          {filteredBoms.length} BOM &middot; {filteredProduction.length} production {filteredProduction.length === 1 ? 'run' : 'runs'}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Sheet>
          <SheetHeader>
            <SheetTitle>Bills of material</SheetTitle>
          </SheetHeader>
          <SheetBody className="space-y-4">
            {loading ? (
              <ListSkeleton label="Loading..." />
            ) : filteredBoms.length === 0 ? (
              <EmptyState icon={Factory} title="No BOMs yet">
                Create a bill of material to define what components go into a finished product.
              </EmptyState>
            ) : (
              <div className="space-y-2">
                {filteredBoms.map((b) => (
                  <div key={b.id} className="rounded-sm border border-rail bg-surface p-3 text-sm">
                    <div className="mb-1 flex items-center justify-between gap-3">
                      <ProductThumb productId={b.finishedProductId} />
                      <span className="flex-1 font-medium text-ink">
                        {productName(b.finishedProductId)}
                      </span>
                      <Badge tone={b.active ? 'ok' : 'neutral'}>
                        {b.active ? 'Active' : 'Inactive'}
                      </Badge>
                    </div>
                    <p className="mb-2 text-xs text-ink-soft">Version {b.version}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {b.lines.map((line) => (
                        <Badge key={`${line.componentProductId}-${line.quantity}`} tone="neutral">
                          <ProductThumb productId={line.componentProductId} className="mr-1 size-5" />
                          {productName(line.componentProductId)} &times;{line.quantity}
                        </Badge>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SheetBody>
        </Sheet>

        <Sheet>
          <SheetHeader>
            <SheetTitle>Production runs</SheetTitle>
          </SheetHeader>
          <SheetBody className="space-y-4">
            {loading ? (
              <ListSkeleton label="Loading..." />
            ) : filteredProduction.length === 0 ? (
              <EmptyState icon={Factory} title="No production runs yet">
                Run a production to consume components and produce finished goods.
              </EmptyState>
            ) : (
              <div className="space-y-2">
                {filteredProduction.map((p) => (
                  <div key={p.id} className="rounded-sm border border-rail bg-surface p-3 text-sm">
                    <div className="mb-1 flex justify-between gap-3">
                      <span className="font-medium text-ink">{bomLabel(p.bomId)}</span>
                      <Badge tone="ok">Completed</Badge>
                    </div>
                    <p className="mb-1 text-xs text-ink-soft">
                      Output batch: {batchNumber(p.outputBatchId) ?? 'Batch recorded'}
                    </p>
                    <div className="flex gap-3">
                      <span className="text-xs text-ink-soft">
                        Output: {p.outputQuantity.toLocaleString()}
                      </span>
                      <span className="text-xs text-ink-soft">
                        Wastage: {p.wastage.toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-1 text-[10px] text-ink-soft">{formatDateTime(p.createdAt)}</p>
                  </div>
                ))}
              </div>
            )}
          </SheetBody>
        </Sheet>
      </div>

      {bomModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[1px] sm:items-center sm:p-4">
          <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-2xl border border-rail-strong bg-surface shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-md">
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
              <form onSubmit={onCreateBom} noValidate className="space-y-4">
                <Field label="Finished product">
                  {(c) => (
                    <select
                      {...c}
                      value={bomForm.finishedProductId}
                      onChange={(event) =>
                        setBomForm((current) => ({
                          ...current,
                          finishedProductId: event.target.value,
                        }))
                      }
                      className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink"
                    >
                      <option value="">Choose a product</option>
                      {products.map((product) => (
                        <option key={product.id} value={product.id}>
                          {product.name} — {product.sku}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>

                <Field label="Version">
                  {(c) => (
                    <Input
                      {...c}
                      value={bomForm.version}
                      onChange={(event) =>
                        setBomForm((current) => ({ ...current, version: event.target.value }))
                      }
                      placeholder="e.g. v1.0"
                    />
                  )}
                </Field>

                <div className="space-y-2 border-t border-rail pt-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-medium">Components</p>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        setBomForm((current) => ({
                          ...current,
                          lines: [...current.lines, { componentProductId: '', quantity: 1 }],
                        }))
                      }
                    >
                      <Plus className="mr-1 size-3.5" /> Add component
                    </Button>
                  </div>

                  {bomForm.lines.map((line, index) => (
                    <div key={index} className="grid gap-2 sm:grid-cols-[1fr_6rem_auto]">
                      <select
                        value={line.componentProductId}
                        onChange={(event) =>
                          updateBomLine(index, { componentProductId: event.target.value })
                        }
                        aria-label={`Component ${index + 1}`}
                        className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink"
                      >
                        <option value="">Choose a component</option>
                        {products.map((product) => (
                          <option key={product.id} value={product.id}>
                            {product.name} — {product.sku}
                          </option>
                        ))}
                      </select>
                      <Input
                        type="number"
                        min={1}
                        value={line.quantity}
                        aria-label={`Component ${index + 1} quantity`}
                        onChange={(event) =>
                          updateBomLine(index, { quantity: Number(event.target.value) })
                        }
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setBomForm((current) => ({
                            ...current,
                            lines: current.lines.filter((_, i) => i !== index),
                          }))
                        }
                        disabled={bomForm.lines.length <= 1}
                        className="self-end rounded-sm p-2 text-danger hover:bg-danger hover:text-surface disabled:opacity-40"
                        aria-label="Remove component"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end gap-3 border-t border-rail pt-4">
                  <Button type="button" variant="secondary" onClick={() => setBomModal(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={saving}>
                    Create BOM
                  </Button>
                </div>
              </form>
            </SheetBody>
          </div>
        </div>
      )}

      {prodModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[1px] sm:items-center sm:p-4">
          <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-2xl border border-rail-strong bg-surface shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-md">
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
              <form onSubmit={onRunProduction} noValidate className="space-y-4">
                <Field label="Bill of material">
                  {(c) => (
                    <select
                      {...c}
                      value={runForm.bomId}
                      onChange={(event) =>
                        setRunForm((current) => ({ ...current, bomId: event.target.value }))
                      }
                      className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink"
                    >
                      <option value="">Choose a BOM</option>
                      {boms.map((bom) => (
                        <option key={bom.id} value={bom.id}>
                          {productName(bom.finishedProductId)} — {bom.version}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Output quantity">
                    {(c) => (
                      <Input
                        {...c}
                        type="number"
                        min={1}
                        value={runForm.outputQuantity}
                        onChange={(event) =>
                          setRunForm((current) => ({
                            ...current,
                            outputQuantity: Number(event.target.value),
                          }))
                        }
                      />
                    )}
                  </Field>
                  <Field label="Wastage">
                    {(c) => (
                      <Input
                        {...c}
                        type="number"
                        min={0}
                        value={runForm.wastage}
                        onChange={(event) =>
                          setRunForm((current) => ({
                            ...current,
                            wastage: Number(event.target.value) || 0,
                          }))
                        }
                      />
                    )}
                  </Field>
                </div>
                <div className="flex justify-end gap-3 border-t border-rail pt-4">
                  <Button type="button" variant="secondary" onClick={() => setProdModal(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={saving}>
                    Run production
                  </Button>
                </div>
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
