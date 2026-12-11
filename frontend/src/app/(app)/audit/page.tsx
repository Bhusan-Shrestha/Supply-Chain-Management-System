'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { FileClock, Search } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { ListSkeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { Sheet } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { ApiError } from '@/lib/problem';

const auditEventSchema = z.object({
  id: z.string(),
  organizationId: z.string().nullable().optional(),
  actorId: z.string().nullable().optional(),
  actorName: z.string().nullable().optional(),
  action: z.string(),
  resourceType: z.string(),
  resourceId: z.string().nullable().optional(),
  oldValue: z.string().nullable().optional(),
  newValue: z.string().nullable().optional(),
  ipAddress: z.string().nullable().optional(),
  createdAt: z.string(),
});

const auditResponseSchema = z.object({
  data: z.array(auditEventSchema),
  meta: z.object({
    total: z.number(),
    hasMore: z.boolean(),
    nextCursor: z.string().nullable().optional(),
  }),
});

type AuditEvent = z.infer<typeof auditEventSchema>;

function AuditContent() {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [failure, setFailure] = useState<ApiError | null>(null);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const res = await api.get('/audit-events?limit=100', auditResponseSchema);
      setEvents(res.data);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const filtered = useMemo(() => {
    if (!search.trim()) return events;
    const q = search.toLowerCase();
    return events.filter(
      (e) =>
        e.action.toLowerCase().includes(q) ||
        (e.actorName ?? '').toLowerCase().includes(q) ||
        e.resourceType.toLowerCase().includes(q),
    );
  }, [events, search]);

  return (
    <div>
      <PageHeader
        title="Audit log"
        description="Every recorded action in your organization, newest first."
      />

      {failure && (
        <Alert tone="danger" className="mb-6">
          {failure.userMessage}
        </Alert>
      )}

      <div className="mb-6 flex items-center justify-between gap-4">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by action, actor or resource..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">
          Showing <span className="font-semibold text-ink">{filtered.length}</span> events
        </p>
      </div>

      {loading ? (
        <ListSkeleton label="Loading audit log..." />
      ) : filtered.length === 0 ? (
        <EmptyState icon={FileClock} title={search ? 'No matching events' : 'No audit events yet'}>
          {search
            ? 'Try adjusting your search.'
            : 'Actions taken in your organization will appear here automatically.'}
        </EmptyState>
      ) : (
        <Sheet className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">Actor</th>
                  <th className="px-5 py-3.5">Action</th>
                  <th className="px-5 py-3.5">Resource</th>
                  <th className="px-5 py-3.5">IP address</th>
                  <th className="px-5 py-3.5">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {filtered.map((event) => (
                  <tr key={event.id} className="transition-colors hover:bg-sunken/20">
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">
                      {event.actorName ?? 'System'}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-medium text-ink">
                      {event.action}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-ink-soft">
                      <span className="uppercase">{event.resourceType}</span>
                      {event.resourceId && (
                        <span className="ml-2 font-mono text-ink-faint">
                          {event.resourceId.slice(0, 8)}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs text-ink-soft">
                      {event.ipAddress ?? '—'}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">
                      {formatDateTime(event.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Sheet>
      )}
    </div>
  );
}

export default function AuditPage() {
  return (
    <RequirePermission anyOf={['audit.view']}>
      <AuditContent />
    </RequirePermission>
  );
}
