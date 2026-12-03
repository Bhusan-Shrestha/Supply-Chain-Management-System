'use client';

import { useEffect, useState } from 'react';
import { z } from 'zod';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { api } from '@/lib/api';
import { ApiError } from '@/lib/problem';
import { RequirePermission } from '@/features/auth/guards';
import { useCan } from '@/providers/auth';

const auditEventSchema = z.object({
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
});

const auditEventsResponseSchema = z.object({
  data: z.array(auditEventSchema),
});

type AuditEvent = z.infer<typeof auditEventSchema>;

function AuditContent() {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<ApiError | null>(null);

  const canView = useCan('platform.audit.view');

  const load = async () => {
    setLoading(true);
    setFailure(null);
    try {
      const response = await api.get('/audit-events', auditEventsResponseSchema);
      setEvents(response.data);
    } catch (error) {
      if (error instanceof ApiError) setFailure(error);
      else throw error;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <>
      <PageHeader
        title="Platform audit log"
        description="Review platform-level administrative actions and events."
      />
      {failure && (
        <Alert tone="danger" className="mb-6" reference={failure.requestId}>
          {failure.userMessage}
        </Alert>
      )}
      <Button variant="secondary" onClick={() => void load()}>
        Refresh
      </Button>

      <div className="overflow-x-auto mt-6">
        <table className="w-full min-w-[44rem] text-left text-sm">
          <thead className="border-b border-rail bg-sunken text-xs uppercase tracking-wide text-ink-faint">
            <tr>
              <th className="px-5 py-3 font-medium">Actor</th>
              <th className="px-5 py-3 font-medium">Action</th>
              <th className="px-5 py-3 font-medium">Resource</th>
              <th className="px-5 py-3 font-medium">Date</th>
              <th className="px-5 py-3 text-right font-medium">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-rail">
            {events.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-5 py-8 text-center text-ink-soft">
                  No audit events found.
                </td>
              </tr>
            ) : (
              events.map((event) => (
                <tr key={event.id} className="transition-colors hover:bg-sunken/20">
                  <td className="px-5 py-4 font-medium text-ink-soft">{event.actorName}</td>
                  <td className="px-5 py-4 font-mono text-xs">{event.action}</td>
                  <td className="px-5 py-4 font-mono text-xs">{event.resourceType}</td>
                  <td className="px-5 py-4 text-xs text-ink-soft">
                    {new Date(event.createdAt).toLocaleDateString()}
                  </td>
                  <td className="px-5 py-4 text-right">
                    <Badge tone="info" dot>View</Badge>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function AuditPage() {
  return (
    <RequirePermission anyOf={['platform.audit.view']}>
      <AuditContent />
    </RequirePermission>
  );
}
