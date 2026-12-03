'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import { Download, Plus, Search, X } from 'lucide-react';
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

const exportsResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      type: z.string(),
      reportType: z.string(),
      status: z.string(),
      downloadUrl: z.string().nullable(),
      createdAt: z.string(),
    }),
  ),
  meta: z.object({ total: z.number(), page: z.number(), limit: z.number() }),
});

type Export = z.infer<typeof exportsResponseSchema>['data'][number];

const createExportSchema = z.object({
  type: z.enum(['orders', 'products', 'stock', 'customers']),
  reportType: z.enum(['monthly', 'quarterly', 'yearly']),
});

type CreateExportInput = z.input<typeof createExportSchema>;

const STATUS_BADGE: Record<string, string> = {
  pending: 'neutral',
  completed: 'ok',
  failed: 'danger',
};

const TYPE_LABEL: Record<string, string> = {
  orders: 'Orders',
  products: 'Products',
  stock: 'Stock',
  customers: 'Customers',
};

const REPORT_LABEL: Record<string, string> = {
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  yearly: 'Yearly',
};

function ExportsContent() {
  const [exports, setExports] = useState<Export[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const canView = useCan('dashboard.view');
  const canCreate = useCan('report.export');

  const exportForm = useForm<CreateExportInput>({
    resolver: zodResolver(createExportSchema),
    defaultValues: { type: 'orders', reportType: 'monthly' },
    mode: 'onTouched',
  });

  const { register, handleSubmit, reset, formState } = exportForm;
  const { errors, isSubmitting } = formState;

  const loadExports = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const res = await api.get(
        '/exports',
        exportsResponseSchema,
      );
      const data = Array.isArray(res) ? res : res.data;
      setExports(data);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadExports();
  }, [loadExports]);

  const filtered = useMemo(() => {
    if (!search.trim()) return exports;
    const q = search.toLowerCase();
    return exports.filter(
      (e) => e.type.toLowerCase().includes(q) || e.status.toLowerCase().includes(q),
    );
  }, [exports, search]);

  const onCreate = handleSubmit(async (values) => {
    setFormError(null);
    setCreating(true);
    try {
      await api.post('/exports', values);
      reset();
      setModalOpen(false);
      await loadExports();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to create export');
    } finally {
      setCreating(false);
    }
  });

  const download = (url: string | null) => {
    if (url) window.open(url, '_blank');
  };

  return (
    <div>
      <PageHeader
        title="Exports"
        description="Generate and download reports for orders, products, stock and customers."
        actions={
          canCreate && (
            <Button onClick={() => setModalOpen(true)}>
              <Plus className="mr-1.5 size-4" /> New export
            </Button>
          )
        }
      />

      {failure && <Alert tone="danger">{failure.userMessage}</Alert>}

      <div className="mb-6 flex items-center justify-between gap-4">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by type or status..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">{filtered.length} export{filtered.length !== 1 ? 's' : ''}</p>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-soft">Loading exports...</div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={Download} title="No exports">
          Generate your first report export.
        </EmptyState>
      ) : (
        <div className="rounded-sm border border-rail bg-surface divide-y divide-rail">
          {filtered.map((exp) => (
            <div key={exp.id} className="p-4">
              <div className="flex items-start justify-between gap-3 mb-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-ink">{TYPE_LABEL[exp.type] ?? exp.type}</span>
                    <span className="text-xs text-ink-soft">· {REPORT_LABEL[exp.reportType] ?? exp.reportType}</span>
                  </div>
                  <p className="text-sm text-ink-soft font-mono">{exp.id.slice(0, 8)}</p>
                  <p className="text-sm text-ink-soft">{formatDateTime(exp.createdAt)}</p>
                </div>
                <div className="flex items-end gap-2">
                  <Badge tone={(STATUS_BADGE[exp.status] ?? 'neutral') as 'signal' | 'info' | 'danger' | 'neutral' | 'ok' | 'warn'} className="text-xs">
                    {exp.status}
                  </Badge>
                  {exp.downloadUrl && (
                    <Button size="sm" variant="secondary" onClick={() => void download(exp.downloadUrl)}>
                      Download
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-sm border border-rail-strong bg-surface shadow-xl">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>New Export</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">Generate a data export report.</p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </SheetHeader>

            <SheetBody>
              {formError && <Alert tone="danger" className="mb-4">{formError}</Alert>}
              <form onSubmit={onCreate} noValidate className="space-y-4">
                <Field label="Export type">
                  {(c) => (
                    <select {...c} {...register('type')} className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink">
                      <option value="orders">Orders</option>
                      <option value="products">Products</option>
                      <option value="stock">Stock</option>
                      <option value="customers">Customers</option>
                    </select>
                  )}
                </Field>
                <Field label="Report period">
                  {(c) => (
                    <select {...c} {...register('reportType')} className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink">
                      <option value="monthly">Monthly</option>
                      <option value="quarterly">Quarterly</option>
                      <option value="yearly">Yearly</option>
                    </select>
                  )}
                </Field>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={isSubmitting || creating}>
                    Generate export
                  </Button>
                </SheetFooter>
              </form>
            </SheetBody>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ExportsPage() {
  return (
    <RequirePermission anyOf={['dashboard.view', 'report.export']}>
      <ExportsContent />
    </RequirePermission>
  );
}
