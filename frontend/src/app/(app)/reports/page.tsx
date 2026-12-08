'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { BarChart, Download, FileText, Search, X } from 'lucide-react';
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
import { formatDateTime, formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';

const dashboardsResponseSchema = z.array(
  z.object({
    id: z.string(),
    organizationId: z.string(),
    period: z.string(),
    startDate: z.string(),
    endDate: z.string(),
    totalOrders: z.number(),
    totalRevenue: z.string(),
    totalProfit: z.string(),
    totalCustomers: z.number(),
    totalProducts: z.number(),
    createdAt: z.string(),
  }),
);

type Dashboard = z.infer<typeof dashboardsResponseSchema>[number];

const exportsResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      organizationId: z.string(),
      type: z.string(),
      reportType: z.string(),
      status: z.string(),
      downloadUrl: z.string().optional(),
      createdAt: z.string(),
    }),
  ),
  meta: z.object({ total: z.number(), page: z.number(), limit: z.number() }),
});

type Export = z.infer<typeof exportsResponseSchema>['items'][number];


const createExportSchema = z.object({
  organizationId: z.string().uuid(),
  type: z.enum(['pdf', 'excel']),
  reportType: z.enum(['orders', 'inventory', 'customers']),
});

type Dashboard = z.infer<typeof dashboardsResponseSchema>['data'][number];
type Export = z.infer<typeof exportsResponseSchema>['data'][number];

type BadgeTone = 'neutral' | 'ok' | 'warn' | 'danger' | 'info' | 'signal';
const STATUS_BADGE: Record<string, BadgeTone> = {
  pending: 'neutral',
  processing: 'info',
  completed: 'ok',
  failed: 'danger',
};

function ReportsContent() {
  const [dashboards, setDashboards] = useState<Dashboard[]>([]);
  const [exports, setExports] = useState<Export[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const canView = useCan('dashboard.view');
  const canExport = useCan('report.export');

  const loadDashboards = useCallback(async () => {
    try {
      const res = await api.get('/dashboards?limit=50', dashboardsResponseSchema);
      setDashboards(res);
    } catch {
      setDashboards([]);
    }
  }, []);

  const loadExports = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const res = await api.get(
        `/exports?limit=50${search ? `&search=${encodeURIComponent(search)}` : ''}`,
        exportsResponseSchema,
      );
      setExports(res.items);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else throw err;
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    void loadDashboards();
    void loadExports();
  }, [loadDashboards, loadExports]);

  const filtered = useMemo(() => {
    if (!search.trim()) return exports;
    const q = search.toLowerCase();
    return exports.filter(
      (e) => e.reportType.toLowerCase().includes(q) || e.status.toLowerCase().includes(q),
    );
  }, [exports, search]);

  const onExport = (values: z.infer<typeof createExportSchema>) => {
    setFormError(null);
    void api
      .post('/exports', values)
      .then(() => {
        setModalOpen(false);
        return loadExports();
      })
      .catch((err) => {
        if (err instanceof ApiError) setFormError(err.userMessage);
        else setFormError('Unable to create export');
      });
  };

  return (
    <div>
      <PageHeader
        title="Reports"
        description="View dashboard snapshots and order, inventory, and customer exports."
        actions={
          <div className="flex flex-wrap gap-2">
            {canExport && (
              <Button onClick={() => setModalOpen(true)}>
                <Download className="mr-1.5 size-4" /> Export report
              </Button>
            )}
          </div>
        }
      />

      {failure && <Alert tone="danger" className="mb-6">{failure.userMessage}</Alert>}

      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {dashboards.map((d) => (
          <Sheet key={d.id} className="p-4">
            <p className="text-xs font-medium uppercase tracking-wider text-ink-soft">
              {d.period} · {formatDateTime(d.createdAt)}
            </p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <div>
                <p className="text-xs text-ink-soft">Orders</p>
                <p className="font-semibold text-ink">{d.totalOrders}</p>
              </div>
              <div>
                <p className="text-xs text-ink-soft">Revenue</p>
                <p className="font-semibold text-ink">{formatNpr(d.totalRevenue)}</p>
              </div>
              <div>
                <p className="text-xs text-ink-soft">Customers</p>
                <p className="font-semibold text-ink">{d.totalCustomers}</p>
              </div>
              <div>
                <p className="text-xs text-ink-soft">Products</p>
                <p className="font-semibold text-ink">{d.totalProducts}</p>
              </div>
            </div>
          </Sheet>
        ))}
        {dashboards.length === 0 && canView && (
          <Sheet className="p-4 text-center text-sm text-ink-soft">
            No dashboard snapshots yet.
          </Sheet>
        )}
      </div>

      <div className="mb-6 flex items-center justify-between gap-4">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by report type or status..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">
          Showing <span className="font-semibold text-ink">{filtered.length}</span> export jobs
        </p>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-soft">Loading exports...</div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={search ? 'No matching exports' : 'No exports yet'}
          action={
            canExport && !search ? (
              <Button onClick={() => setModalOpen(true)}>Create your first export</Button>
            ) : undefined
          }
        >
          {search ? 'Try adjusting your search.' : 'Export jobs you create will appear here.'}
        </EmptyState>
      ) : (
        <Sheet className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">Type</th>
                  <th className="px-5 py-3.5">Report</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Created</th>
                  <th className="px-5 py-3.5 text-right">Download</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {filtered.map((e) => (
                  <tr key={e.id} className="transition-colors hover:bg-sunken/20">
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs text-ink-soft uppercase">
                      {e.type}
                    </td>
                    <td className="px-5 py-3.5 text-ink-soft">{e.reportType}</td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <Badge tone={STATUS_BADGE[e.status] ?? 'neutral'}>{e.status}</Badge>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">
                      {formatDateTime(e.createdAt)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right">
                      {e.downloadUrl ? (
                        <a
                          href={e.downloadUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm text-signal underline underline-offset-4"
                        >
                          Download
                        </a>
                      ) : (
                        <span className="text-xs text-ink-soft">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Sheet>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg rounded-sm border border-rail-strong bg-surface shadow-xl">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>Export report</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  Generate a downloadable report of your data.
                </p>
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
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const fd = new FormData(e.currentTarget);
                  onExport({
                    organizationId: fd.get('organizationId') as string,
                    type: fd.get('type') as any,
                    reportType: fd.get('reportType') as any,
                  });
                }}
                noValidate
                className="space-y-4"
              >
                <Field label="Organization ID">
                  {(c) => (
                    <Input {...c} placeholder="Organization UUID" name="organizationId" required />
                  )}
                </Field>
                <Field label="Format">
                  {(c) => (
                    <select {...c} name="type" required className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink">
                      <option value="pdf">PDF</option>
                      <option value="excel">Excel</option>
                    </select>
                  )}
                </Field>
                <Field label="Report type">
                  {(c) => (
                    <select {...c} name="reportType" required className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink">
                      <option value="orders">Orders</option>
                      <option value="inventory">Inventory</option>
                      <option value="customers">Customers</option>
                    </select>
                  )}
                </Field>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit">Create export</Button>
                </SheetFooter>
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
