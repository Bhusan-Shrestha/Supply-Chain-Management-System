'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { FileClock, Search, X } from 'lucide-react';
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

const auditResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      organizationId: z.string(),
      actorId: z.string(),
      actorName: z.string(),
      action: z.string(),
      resourceType: z.string(),
      resourceId: z.string().nullable(),
      oldValue: z.string().nullable(),
      newValue: z.string().nullable(),
      ipAddress: z.string().nullable(),
      createdAt: z.string(),
    }),
  ),
  meta: z.object({ total: z.number(), page: z.number(), limit: z.number() }),
});

const createAuditEventSchema = z.object({
  organizationId: z.string().uuid().optional(),
  actorId: z.string().uuid().optional(),
  actorName: z.string().trim().min(2).max(120),
  action: z.string().trim().min(2).max(100),
  resourceType: z.string().trim().min(2).max(100),
  resourceId: z.string().uuid().nullable().optional(),
  oldValue: z.string().trim().max(500).optional(),
  newValue: z.string().trim().max(500).optional(),
  ipAddress: z.string().trim().max(45).optional(),
});

type AuditEvent = z.infer<typeof auditResponseSchema>['data'][number];

function AuditContent() {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const canView = useCan('audit.view');
  const canCreate = useCan('audit.view');

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const res = await api.get(
        `/audit-events?limit=100${search ? `&search=${encodeURIComponent(search)}` : ''}`,
        auditResponseSchema,
      );
      setEvents(res.data);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else throw err;
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const filtered = useMemo(() => {
    if (!search.trim()) return events;
    const q = search.toLowerCase();
    return events.filter(
      (e) =>
        e.action.toLowerCase().includes(q) ||
        e.actorName.toLowerCase().includes(q) ||
        e.resourceType.toLowerCase().includes(q),
    );
  }, [events, search]);

  const onCreate = (values: z.infer<typeof createAuditEventSchema>) => {
    setFormError(null);
    void api
      .post('/audit-events', values)
      .then(() => {
        setModalOpen(false);
        return loadEvents();
      })
      .catch((err) => {
        if (err instanceof ApiError) setFormError(err.userMessage);
        else setFormError('Unable to record audit event');
      });
  };

  return (
    <div>
      <PageHeader
        title="Audit log"
        description="View and record organization audit events."
        actions={
          <div className="flex flex-wrap gap-2">
            {canCreate && (
              <Button onClick={() => setModalOpen(true)}>
                <FileClock className="mr-1.5 size-4" /> Record event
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
            placeholder="Search by action, actor or resource..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">
          Showing <span className="font-semibold text-ink">{filtered.length}</span> events
        </p>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-soft">Loading audit log...</div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={FileClock}
          title={search ? 'No matching events' : 'No audit events yet'}
          action={
            canCreate && !search ? (
              <Button onClick={() => setModalOpen(true)}>Record your first event</Button>
            ) : undefined
          }
        >
          {search ? 'Try adjusting your search.' : 'Audit events you record will appear here.'}
        </EmptyState>
      ) : (
        <Sheet className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">Actor</th>
                  <th className="px-5 py-3.5">Action</th>
                  <th className="px-5 py-3.5">Resource type</th>
                  <th className="px-5 py-3.5">Resource ID</th>
                  <th className="px-5 py-3.5">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {filtered.map((e) => (
                  <tr key={e.id} className="transition-colors hover:bg-sunken/20">
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">{e.actorName}</td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-medium text-ink">{e.action}</td>
                    <td className="px-5 py-3.5 text-xs text-ink-soft uppercase">{e.resourceType}</td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs text-ink-soft">
                      {e.resourceId ?? '—'}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">
                      {formatDateTime(e.createdAt)}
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
                <SheetTitle>Record audit event</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  Log an action taken on a resource for traceability.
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
                  onCreate({
                    organizationId: fd.get('organizationId') as string || undefined,
                    actorId: fd.get('actorId') as string || undefined,
                    actorName: fd.get('actorName') as string,
                    action: fd.get('action') as string,
                    resourceType: fd.get('resourceType') as string,
                    resourceId: fd.get('resourceId') as string || null,
                    oldValue: fd.get('oldValue') as string || undefined,
                    newValue: fd.get('newValue') as string || undefined,
                    ipAddress: fd.get('ipAddress') as string || undefined,
                  });
                }}
                noValidate
                className="space-y-4"
              >
                <Field label="Organization ID (optional)">
                  {(c) => <Input {...c} placeholder="Organization UUID" name="organizationId" />}
                </Field>
                <Field label="Actor ID (optional)">
                  {(c) => <Input {...c} placeholder="Actor UUID" name="actorId" />}
                </Field>
                <Field label="Actor name">
                  {(c) => <Input {...c} placeholder="e.g. Samira Shrestha" name="actorName" required />}
                </Field>
                <Field label="Action">
                  {(c) => <Input {...c} placeholder="e.g. order.approved" name="action" required />}
                </Field>
                <Field label="Resource type">
                  {(c) => <Input {...c} placeholder="e.g. order" name="resourceType" required />}
                </Field>
                <Field label="Resource ID (optional)">
                  {(c) => <Input {...c} placeholder="Resource UUID" name="resourceId" />}
                </Field>
                <Field label="Old value (optional)">
                  {(c) => <Input {...c} placeholder="Previous value" name="oldValue" />}
                </Field>
                <Field label="New value (optional)">
                  {(c) => <Input {...c} placeholder="New value" name="newValue" />}
                </Field>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit">Record event</Button>
                </SheetFooter>
              </form>
            </SheetBody>
          </div>
        </div>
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
