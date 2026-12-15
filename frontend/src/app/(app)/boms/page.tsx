'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { Package, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { ProductThumb } from '@/components/product-thumb';
import { Alert } from '@/components/ui/alert';
import { ListSkeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Sheet, SheetBody, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { confirmAction } from '@/components/ui/confirm';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useLiveRefresh } from '@/providers/live';

const productSchema = z.object({
  id: z.string(),
  sku: z.string(),
  name: z.string(),
  unit: z.string(),
});

const productsResponseSchema = z.object({
  data: z.array(productSchema),
});

const bomLineSchema = z.object({
  componentProductId: z.string(),
  quantity: z.number(),
});

const bomSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  finishedProductId: z.string(),
  version: z.string(),
  lines: z.array(bomLineSchema),
  active: z.boolean(),
  createdAt: z.string(),
});

const bomsResponseSchema = z.object({
  data: z.array(bomSchema),
  items: z.array(bomSchema).optional(),
  meta: z.object({ total: z.number() }).loose(),
});

type Product = z.infer<typeof productSchema>;
type Bom = z.infer<typeof bomSchema>;

interface DraftLine {
  componentProductId: string;
  quantity: string;
}

function BomsContent() {
  const [boms, setBoms] = useState<Bom[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [finishedProductId, setFinishedProductId] = useState('');
  const [version, setVersion] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([{ componentProductId: '', quantity: '1' }]);

  const removeBom = async (id: string) => {
    if (!(await confirmAction({ title: 'Delete this bill of materials?', message: 'This cannot be undone.', action: 'Delete' }))) return;
    try {
      await api.delete(`/boms/${id}`);
      await loadData();
    } catch (err) {
      setFailure(err instanceof ApiError ? err : new ApiError({ status: 0, code: 'unknown', title: 'Unable to delete the BOM' }));
    }
  };

  const loadData = useCallback(async () => {
    setFailure(null);
    try {
      const [bomResult, productResult] = await Promise.all([
        api.get('/boms', bomsResponseSchema),
        api.get('/products?limit=100', productsResponseSchema),
      ]);
      setBoms(bomResult.data ?? bomResult.items ?? []);
      setProducts(productResult.data);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else setFailure(new ApiError({ status: 0, code: 'unknown', title: 'Unable to load BOMs' }));
    } finally {
      setLoading(false);
    }
  }, []);
  useLiveRefresh(loadData);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const productById = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products],
  );

  const productLabel = (productId: string) => {
    const product = productById.get(productId);
    return product ? `${product.name} (${product.sku})` : 'Unknown product';
  };

  const filtered = useMemo(() => {
    if (!search.trim()) return boms;
    const q = search.toLowerCase();
    return boms.filter(
      (bom) =>
        productLabel(bom.finishedProductId).toLowerCase().includes(q) ||
        bom.version.toLowerCase().includes(q) ||
        bom.lines.some((line) => productLabel(line.componentProductId).toLowerCase().includes(q)),
    );
    // productLabel reads productById, so it is part of the dependency set.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boms, search, productById]);

  const activeCount = boms.filter((bom) => bom.active).length;
  const lineCount = boms.reduce((total, bom) => total + bom.lines.length, 0);

  const openForm = () => {
    setFormError(null);
    setSuccess(null);
    setFinishedProductId('');
    setVersion('');
    setLines([{ componentProductId: '', quantity: '1' }]);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setFormError(null);
  };

  const updateLine = (index: number, patch: Partial<DraftLine>) => {
    setLines((current) =>
      current.map((line, lineIndex) => (lineIndex === index ? { ...line, ...patch } : line)),
    );
  };

  const addLine = () => {
    setLines((current) => [...current, { componentProductId: '', quantity: '1' }]);
  };

  const removeLine = (index: number) => {
    setLines((current) => current.filter((_, lineIndex) => lineIndex !== index));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    if (!finishedProductId) {
      setFormError('Choose the finished product this BOM produces.');
      return;
    }
    if (!version.trim()) {
      setFormError('Enter a version for this BOM, for example v1.0.');
      return;
    }

    const cleaned = lines.filter(
      (line) => line.componentProductId || line.quantity.trim() !== '',
    );
    if (cleaned.length === 0) {
      setFormError('Add at least one component line.');
      return;
    }

    const componentIds = new Set<string>();
    const payloadLines: { componentProductId: string; quantity: number }[] = [];

    for (const [index, line] of cleaned.entries()) {
      if (!line.componentProductId) {
        setFormError(`Choose a component for line ${index + 1}.`);
        return;
      }
      if (line.componentProductId === finishedProductId) {
        setFormError('The finished product cannot also be one of its components.');
        return;
      }
      if (componentIds.has(line.componentProductId)) {
        setFormError('Each component can appear only once. Combine the quantities instead.');
        return;
      }
      const quantity = Number(line.quantity);
      if (!Number.isInteger(quantity) || quantity <= 0) {
        setFormError(`Enter a whole-number quantity greater than zero on line ${index + 1}.`);
        return;
      }
      componentIds.add(line.componentProductId);
      payloadLines.push({ componentProductId: line.componentProductId, quantity });
    }

    setSaving(true);
    try {
      await api.post('/boms', {
        finishedProductId,
        version: version.trim(),
        lines: payloadLines,
      });
      closeForm();
      setSuccess('BOM created.');
      await loadData();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to create BOM');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Bill of Materials"
        description="Define what each finished product is made of, so production and stock planning know the components and quantities required."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void loadData()} loading={loading}>
              <RefreshCw className="size-4" aria-hidden /> Refresh
            </Button>
            <Button onClick={openForm}>
              <Plus className="size-4" aria-hidden /> Create BOM
            </Button>
          </div>
        }
      />

      {failure && (
        <Alert tone="danger" className="mb-6">
          {failure.userMessage}
        </Alert>
      )}
      {success && (
        <Alert tone="success" className="mb-6">
          {success}
        </Alert>
      )}

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <SummaryTile label="Bills of materials" value={boms.length} />
        <SummaryTile label="Active" value={activeCount} />
        <SummaryTile label="Component lines" value={lineCount} />
      </div>

      {boms.length > 0 && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="relative w-full max-w-sm">
            <Input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by product, SKU or version..."
              aria-label="Search bills of materials"
              className="w-full"
            />
          </div>
          <p className="text-xs text-ink-soft">
            Showing <span className="font-semibold text-ink">{filtered.length}</span> of{' '}
            {boms.length}
          </p>
        </div>
      )}

      {loading ? (
        <ListSkeleton label="Loading bills of materials..." />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Package}
          title={search ? 'No matching BOMs' : 'No BOMs configured'}
          action={!search ? <Button onClick={openForm}>Create your first BOM</Button> : undefined}
        >
          {search
            ? 'Try a different product name, SKU or version.'
            : 'A BOM lists the components and quantities needed to make one unit of a finished product.'}
        </EmptyState>
      ) : (
        <Sheet className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">Finished product</th>
                  <th className="px-5 py-3.5">Version</th>
                  <th className="px-5 py-3.5">Components</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Created</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {filtered.map((bom) => (
                  <tr key={bom.id} className="align-top transition-colors hover:bg-sunken/20">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <ProductThumb productId={bom.finishedProductId} />
                        <div>
                          <div className="font-medium text-ink">
                            {productById.get(bom.finishedProductId)?.name ?? 'Unknown product'}
                          </div>
                          <div className="mt-0.5 font-mono text-xs text-ink-soft">
                            {productById.get(bom.finishedProductId)?.sku ?? '—'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 text-ink-soft">{bom.version}</td>
                    <td className="px-5 py-4">
                      {bom.lines.length === 0 ? (
                        <span className="text-xs text-ink-faint">No components</span>
                      ) : (
                        <div className="flex max-w-xl flex-wrap gap-1.5">
                          {bom.lines.map((line, index) => (
                            <span
                              key={`${line.componentProductId}-${index}`}
                              className="inline-flex items-center gap-1.5 rounded-sm bg-sunken px-2 py-1 text-xs text-ink"
                            >
                              <ProductThumb productId={line.componentProductId} className="size-6" />
                              {productById.get(line.componentProductId)?.name ?? 'Unknown product'}
                              <span className="font-semibold text-ink-soft">× {line.quantity}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-4">
                      {bom.active ? (
                        <Badge tone="ok" dot>
                          Active
                        </Badge>
                      ) : (
                        <Badge tone="neutral">Inactive</Badge>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 text-xs text-ink-soft">
                      {formatDateTime(bom.createdAt)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 text-right">
                      <Button size="sm" variant="danger" onClick={() => void removeBom(bom.id)}>
                        <Trash2 className="size-3.5" aria-hidden /> Delete
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Sheet>
      )}

      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[1px] sm:items-center sm:p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeForm();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-bom-title"
            className="flex max-h-[90dvh] w-full max-w-2xl flex-col rounded-sm border border-rail-strong bg-surface shadow-xl"
          >
            <SheetHeader className="flex shrink-0 flex-row items-start justify-between gap-4">
              <div>
                <SheetTitle id="create-bom-title">Create BOM</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  List the components and quantities needed to make one unit of the finished
                  product.
                </p>
              </div>
              <button
                type="button"
                onClick={closeForm}
                className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink"
                aria-label="Close"
              >
                <X className="size-4" aria-hidden />
              </button>
            </SheetHeader>

            <SheetBody className="min-h-0 flex-1 overflow-y-auto">
              {formError && (
                <Alert tone="danger" className="mb-4">
                  {formError}
                </Alert>
              )}

              {products.length === 0 ? (
                <Alert tone="warning">
                  There are no products in your catalog yet. Add products first, then create a BOM.
                </Alert>
              ) : (
                <form id="create-bom-form" onSubmit={submit} noValidate className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
                    <Field label="Finished product">
                      {(control) => (
                        <Select
                          {...control}
                          value={finishedProductId}
                          onChange={(event) => setFinishedProductId(event.target.value)}
                          required
                        >
                          <option value="">Choose a product</option>
                          {products.map((product) => (
                            <option key={product.id} value={product.id}>
                              {product.name} ({product.sku})
                            </option>
                          ))}
                        </Select>
                      )}
                    </Field>
                    <Field label="Version" hint="e.g. v1.0">
                      {(control) => (
                        <Input
                          {...control}
                          value={version}
                          onChange={(event) => setVersion(event.target.value)}
                          placeholder="v1.0"
                          maxLength={30}
                          required
                        />
                      )}
                    </Field>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-end justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-medium text-ink">Components</h3>
                        <p className="mt-0.5 text-xs text-ink-soft">
                          One row per component. Quantities are for one finished unit.
                        </p>
                      </div>
                      <Button type="button" size="sm" variant="secondary" onClick={addLine}>
                        <Plus className="size-3.5" aria-hidden /> Add component
                      </Button>
                    </div>

                    <div className="space-y-2">
                      {lines.map((line, index) => (
                        <div
                          key={index}
                          className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_7rem_auto]"
                        >
                          <Field label={`Component ${index + 1}`}>
                            {(control) => (
                              <Select
                                {...control}
                                value={line.componentProductId}
                                onChange={(event) =>
                                  updateLine(index, { componentProductId: event.target.value })
                                }
                              >
                                <option value="">Choose a component</option>
                                {products
                                  .filter(
                                    (product) =>
                                      product.id !== finishedProductId &&
                                      (product.id === line.componentProductId ||
                                        !lines.some(
                                          (other, otherIndex) =>
                                            otherIndex !== index &&
                                            other.componentProductId === product.id,
                                        )),
                                  )
                                  .map((product) => (
                                    <option key={product.id} value={product.id}>
                                      {product.name} ({product.sku})
                                    </option>
                                  ))}
                              </Select>
                            )}
                          </Field>
                          <Field label="Quantity">
                            {(control) => (
                              <Input
                                {...control}
                                type="number"
                                inputMode="numeric"
                                min={1}
                                step={1}
                                value={line.quantity}
                                onChange={(event) =>
                                  updateLine(index, { quantity: event.target.value })
                                }
                                required
                              />
                            )}
                          </Field>
                          <Button
                            type="button"
                            variant="danger"
                            size="icon"
                            onClick={() => removeLine(index)}
                            disabled={lines.length === 1}
                            aria-label={`Remove component ${index + 1}`}
                          >
                            <Trash2 className="size-4" aria-hidden />
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                </form>
              )}
            </SheetBody>

            <SheetFooter className="flex shrink-0 justify-end gap-3 border-t border-rail">
              <Button type="button" variant="secondary" onClick={closeForm}>
                Cancel
              </Button>
              <Button
                type="submit"
                form="create-bom-form"
                loading={saving}
                disabled={products.length === 0}
              >
                Create BOM
              </Button>
            </SheetFooter>
          </div>
        </div>
      )}
    </div>
  );
}

function SummaryTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-sm border border-rail bg-surface px-5 py-4">
      <p className="text-xs uppercase tracking-wide text-ink-soft">{label}</p>
      <p className="mt-1 font-display text-3xl text-ink">{value}</p>
    </div>
  );
}

export default function BomPage() {
  return (
    <RequirePermission anyOf={['bom.manage']}>
      <BomsContent />
    </RequirePermission>
  );
}
