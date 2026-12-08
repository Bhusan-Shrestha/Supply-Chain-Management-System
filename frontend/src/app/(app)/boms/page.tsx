'use client';

import { useEffect, useState } from 'react';
import { z } from 'zod';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';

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

const bomsResponseSchema = z.object({
  data: z.array(bomSchema),
  items: z.array(bomSchema),
  meta: z.object({ total: z.number(), page: z.number(), limit: z.number() }),
});

const createBomSchema = z.strictObject({
  finishedProductId: z.string().uuid(),
  version: z.string().min(1).max(50),
  lines: z.array(
    z.strictObject({
      componentProductId: z.string().uuid(),
      quantity: z.number().int().positive(),
    }),
  ).min(1),
});

type Bom = z.infer<typeof bomSchema>;

export default async function BomPage() {
  const canManageBom = useCan('bom.manage');

  const [boms, setBoms] = useState<Bom[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [finishedProductId, setFinishedProductId] = useState('');
  const [version, setVersion] = useState('');
  const [lines, setLines] = useState<{ componentProductId: string; quantity: number }[]>([]);
  const [lineProductId, setLineProductId] = useState('');
  const [lineQuantity, setLineQuantity] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await api.get('/boms', bomsResponseSchema);
        if (!cancelled) setBoms(res.data ?? res.items ?? []);
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Failed to load BOMs');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, []);

  const addLine = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(undefined);
    if (!lineProductId || !lineQuantity) return;
    const qty = Number(lineQuantity);
    if (!qty || qty <= 0) {
      setFormError('Quantity must be a positive number');
      return;
    }
    setLines((prev) => [...prev, { componentProductId: lineProductId, quantity: qty }]);
    setLineProductId('');
    setLineQuantity('');
  };

  const removeLine = (index: number) => {
    setLines((prev) => prev.filter((_, i) => i !== index));
  };

  const onCreateBom = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(undefined);
    if (!finishedProductId || !version || lines.length === 0) {
      setFormError('Please fill finished product ID, version, and add at least one component line.');
      return;
    }
    try {
      await api.post('/boms', { finishedProductId, version, lines });
      setFinishedProductId('');
      setVersion('');
      setLines([]);
      const res = await api.get('/boms', bomsResponseSchema);
      setBoms(res.data ?? res.items ?? []);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.userMessage : 'Unable to create BOM');
    }
  };

  if (loading) return <div className="py-12 text-center text-sm text-ink-soft">Loading BOMs...</div>;
  if (errorMsg) return <Alert tone="danger">{errorMsg}</Alert>;

  return (
    <div>
      <PageHeader
        title="Bill of Materials"
        description="Define product recipes and component requirements for production."
        actions={
          <div className="flex flex-wrap gap-2">
            {canManageBom && (
              <Button onClick={() => window.location.reload()}>Refresh</Button>
            )}
          </div>
        }
      />

      {boms.length === 0 ? (
        <EmptyState
          icon={null as any}
          title="No BOMs configured"
        >
          Create your first bill of materials to define product components.
        </EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {boms.map((bom) => (
            <div key={bom.id} className="rounded-sm border border-rail bg-surface p-5">
              <h3 className="text-sm font-semibold text-ink">{bom.version}</h3>
              <p className="text-xs text-ink-soft mb-1 font-mono">{bom.finishedProductId}</p>
              <div className="flex items-baseline gap-2 mb-3">
                <span className="text-sm font-medium text-ink">{bom.lines.length}</span>
                <span className="text-xs text-ink-soft">components</span>
              </div>
              <Badge
                tone={bom.active ? 'ok' : 'neutral'}
              >
                {bom.active ? 'Active' : 'Inactive'}
              </Badge>
              <div className="mt-4 text-xs text-ink-soft">
                Created: {new Date(bom.createdAt).toLocaleDateString()}
              </div>
            </div>
          ))}
        </div>
      )}

      {canManageBom && (
        <div className="mt-8 rounded-sm border border-rail bg-surface p-5">
          <h3 className="text-sm font-semibold text-ink mb-4">Create BOM</h3>
          <form onSubmit={onCreateBom} noValidate className="space-y-3 max-w-md">
            <Field label="Finished Product ID" error={formError}>
              {({ id }) => (
                <Input
                  id={id}
                  value={finishedProductId}
                  onChange={(e) => setFinishedProductId(e.target.value)}
                  placeholder="Product UUID"
                  required
                />
              )}
            </Field>
            <Field label="Version">
              {({ id }) => (
                <Input
                  id={id}
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                  placeholder="e.g. v1.0"
                  required
                />
              )}
            </Field>

            <h4 className="text-xs font-semibold text-ink-soft mb-2 mt-4">Component Lines</h4>
            <div className="space-y-2">
              {lines.map((line, index) => (
                <div key={index} className="flex gap-2">
                  <Field label={`Component ${index + 1} ID`}>
                    {({ id }) => (
                      <Input
                        id={id}
                        value={line.componentProductId}
                        onChange={(e) => {
                          const next = [...lines];
                          const current = next[index];
                          if (current) current.componentProductId = e.target.value;
                          setLines(next);
                        }}
                        placeholder="Component UUID"
                      />
                    )}
                  </Field>
                  <Field label="Qty">
                    {({ id }) => (
                      <Input
                        id={id}
                        value={line.quantity}
                        onChange={(e) => {
                          const next = [...lines];
                          const current = next[index];
                          if (current) current.quantity = Number(e.target.value) || 0;
                          setLines(next);
                        }}
                        type="number"
                        placeholder="1"
                      />
                    )}
                  </Field>
                  <Button type="button" size="sm" variant="danger" onClick={() => removeLine(index)}>
                    Remove
                  </Button>
                </div>
              ))}
              <form onSubmit={addLine} noValidate className="flex gap-2">
                <Field label="Component ID">
                  {({ id }) => (
                    <Input
                      id={id}
                      value={lineProductId}
                      onChange={(e) => setLineProductId(e.target.value)}
                      placeholder="Component UUID"
                    />
                  )}
                </Field>
                <Field label="Qty">
                  {({ id }) => (
                    <Input
                      id={id}
                      value={lineQuantity}
                      onChange={(e) => setLineQuantity(e.target.value)}
                      type="number"
                      placeholder="1"
                    />
                  )}
                </Field>
                <Button type="submit" size="sm">+ Add line</Button>
              </form>
            </div>

            <Button type="submit" loading={creating} disabled={creating || !finishedProductId || !version || lines.length === 0}>
              Create BOM
            </Button>
          </form>
        </div>
      )}
    </div>
  );
}
