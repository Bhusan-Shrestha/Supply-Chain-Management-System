'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import { Download, FileSpreadsheet, FileText, Search, Trash2, X } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { ListSkeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { Sheet, SheetBody, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { confirmAction } from '@/components/ui/confirm';
import { api, downloadFile } from '@/lib/api';
import { formatDateTime, formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';
import { useLiveRefresh } from '@/providers/live';

const summarySchema = z.object({
  counts: z.object({
    productCount: z.number(),
    totalOrders: z.number(),
    activeOrders: z.number(),
    completedOrders: z.number(),
  }),
  stock: z.object({ totalAvailable: z.number(), stockValue: z.string(), lowStock: z.number(), outOfStock: z.number() }),
  revenue: z.object({ totalOrderValue: z.string(), currentMonth: z.string() }),
});

const exportsResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      type: z.string(),
      reportType: z.string(),
      status: z.string(),
      fileName: z.string().nullable().optional(),
      error: z.string().nullable().optional(),
      createdAt: z.string(),
    }),
  ),
});
type ExportJob = z.infer<typeof exportsResponseSchema>['items'][number];

const createExportSchema = z.object({
  type: z.enum(['pdf', 'excel'], { message: 'Choose a format' }),
  reportType: z.enum(['orders', 'inventory'], { message: 'Choose a report' }),
});
type ExportForm = z.input<typeof createExportSchema>;

const STATUS_TONE = { pending: 'neutral', processing: 'info', completed: 'ok', failed: 'danger' } as const;
const REPORT_LABEL: Record<string, string> = { orders: 'Orders', inventory: 'Inventory' };
const FORMAT_LABEL: Record<string, string> = { pdf: 'PDF', excel: 'Excel' };

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <Sheet className="p-4">
      <p className="text-xs font-medium uppercase tracking-wider text-ink-soft">{label}</p>
      <p className="mt-1 font-display text-2xl font-semibold text-ink">{value}</p>
      {hint && <p className="text-xs text-ink-faint">{hint}</p>}
    </Sheet>
  );
}

function ReportsContent() {
  const [summary, setSummary] = useState<z.infer<typeof summarySchema> | null>(null);
  const [exportsList, setExportsList] = useState<ExportJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const canView = useCan('dashboard.view');
  const canExport = useCan('report.export');

  const form = useForm<ExportForm>({
    resolver: zodResolver(createExportSchema),
    defaultValues: { type: undefined, reportType: undefined },
    mode: 'onTouched',
  });
  const { register, handleSubmit, reset, formState } = form;

  const load = useCallback(async () => {
    setFailure(null);
    try {
      if (canView) setSummary(await api.get('/dashboards/organization', summarySchema));
      if (canExport) setExportsList((await api.get('/exports?limit=100', exportsResponseSchema)).items);
    } catch (err) {
      setFailure(err instanceof ApiError ? err.userMessage : 'Unable to load reports');
    } finally {
      setLoading(false);
    }
  }, [canView, canExport]);
  useLiveRefresh(load);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return exportsList;
    return exportsList.filter((e) =>
      [e.reportType, e.type, e.status, e.fileName ?? ''].some((v) => v.toLowerCase().includes(q)),
    );
  }, [exportsList, search]);

  const onExport = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const created = await api.post('/exports', values, z.object({ id: z.string(), status: z.string() }));
      setModalOpen(false);
      reset();
      await load();
      if (created.status === 'completed') await download(created.id, `${values.reportType}-report`);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.userMessage : 'Unable to create the export');
    }
  });

  const download = async (id: string, name: string) => {
    setBusyId(id);
    try {
      await downloadFile(`/exports/${id}/download`, name);
    } catch (err) {
      setFailure(err instanceof ApiError ? err.userMessage : 'Unable to download the file');
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (job: ExportJob) => {
    if (!(await confirmAction({ title: 'Delete this report file?', action: 'Delete' }))) return;
    setBusyId(job.id);
    try {
      await api.delete(`/exports/${job.id}`);
      await load();
    } catch (err) {
      setFailure(err instanceof ApiError ? err.userMessage : 'Unable to delete the export');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Reports"
        description="Live numbers for your organization, and downloadable PDF or Excel reports."
        actions={
          canExport ? (
            <Button
              onClick={() => {
                setFormError(null);
                reset();
                setModalOpen(true);
              }}
            >
              <Download className="mr-1.5 size-4" /> Export report
            </Button>
          ) : undefined
        }
      />

      {failure && <Alert tone="danger" className="mb-6">{failure}</Alert>}

      {summary && (
        <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Orders" value={summary.counts.totalOrders} hint={`${summary.counts.activeOrders} active`} />
          <Stat label="Order value" value={formatNpr(summary.revenue.totalOrderValue)} hint={`This month ${formatNpr(summary.revenue.currentMonth)}`} />
          <Stat label="Products" value={summary.counts.productCount} hint={`${summary.stock.totalAvailable} units available`} />
          <Stat label="Stock value" value={formatNpr(summary.stock.stockValue)} hint={`${summary.stock.lowStock} low, ${summary.stock.outOfStock} out`} />
        </div>
      )}

      {canExport && (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by report, format or status..."
                aria-label="Search reports"
                className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
              />
            </div>
            <p className="text-xs text-ink-soft">
              <span className="font-semibold text-ink">{filtered.length}</span> report files
            </p>
          </div>

          {loading ? (
            <ListSkeleton label="Loading reports…" />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={FileText}
              title={search ? 'No matching reports' : 'No reports yet'}
              action={!search ? <Button onClick={() => setModalOpen(true)}>Create your first report</Button> : undefined}
            >
              {search ? 'Try a different search.' : 'Reports you export will be kept here for download.'}
            </EmptyState>
          ) : (
            <Sheet className="overflow-hidden">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                  <tr>
                    <th className="px-5 py-3.5">Report</th>
                    <th className="px-5 py-3.5">Format</th>
                    <th className="px-5 py-3.5">Status</th>
                    <th className="px-5 py-3.5">Created</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rail">
                  {filtered.map((job) => (
                    <tr key={job.id} className="hover:bg-sunken/20">
                      <td className="px-5 py-3.5 font-medium text-ink">{REPORT_LABEL[job.reportType] ?? job.reportType}</td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-ink-soft">
                        <span className="inline-flex items-center gap-1.5">
                          {job.type === 'excel' ? <FileSpreadsheet className="size-4" aria-hidden /> : <FileText className="size-4" aria-hidden />}
                          {FORMAT_LABEL[job.type] ?? job.type}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <Badge tone={STATUS_TONE[job.status as keyof typeof STATUS_TONE] ?? 'neutral'}>{job.status}</Badge>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">{formatDateTime(job.createdAt)}</td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="flex justify-end gap-2">
                          {job.status === 'completed' && (
                            <Button size="sm" variant="secondary" loading={busyId === job.id} onClick={() => void download(job.id, job.fileName ?? 'report')}>
                              <Download className="mr-1 size-3.5" /> Download
                            </Button>
                          )}
                          <Button size="sm" variant="danger" disabled={busyId === job.id} onClick={() => void remove(job)}>
                            <Trash2 className="mr-1 size-3.5" /> Delete
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Sheet>
          )}
        </>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[1px] sm:items-center sm:p-4">
          <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-rail-strong bg-surface shadow-2xl sm:rounded-md">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>Export report</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">The file is created now and kept here for download.</p>
              </div>
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink" aria-label="Close">
                <X className="size-4" />
              </button>
            </SheetHeader>
            <SheetBody>
              {formError && <Alert tone="danger" className="mb-4">{formError}</Alert>}
              <form onSubmit={onExport} noValidate className="space-y-4">
                <Field label="Report" error={formState.errors.reportType?.message}>
                  {(c) => (
                    <Select {...c} {...register('reportType')} defaultValue="">
                      <option value="" disabled>Choose a report…</option>
                      <option value="orders">Orders (sold and bought)</option>
                      <option value="inventory">Inventory (stock per product)</option>
                    </Select>
                  )}
                </Field>
                <Field label="Format" error={formState.errors.type?.message}>
                  {(c) => (
                    <Select {...c} {...register('type')} defaultValue="">
                      <option value="" disabled>Choose a format…</option>
                      <option value="pdf">PDF</option>
                      <option value="excel">Excel (.xlsx)</option>
                    </Select>
                  )}
                </Field>
                <div className="flex justify-end gap-3 border-t border-rail pt-4">
                  <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
                  <Button type="submit" loading={formState.isSubmitting}>Create and download</Button>
                </div>
              </form>
            </SheetBody>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ReportsPage() {
  return (
    <RequirePermission anyOf={['dashboard.view', 'report.view', 'report.export']}>
      <ReportsContent />
    </RequirePermission>
  );
}
