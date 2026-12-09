'use client';

import { z } from 'zod';
import { useCallback, useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';
import type { OrgType } from '@scms/schemas';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/shell/page-header';
import { Sheet, SheetBody } from '@/components/ui/sheet';
import { api } from '@/lib/api';
import { ApiError } from '@/lib/problem';
import { RequirePermission } from '@/features/auth/guards';
import { useCan } from '@/providers/auth';

const organizationSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  type: z.enum(['manufacturer', 'wholesaler', 'retailer']),
  panVat: z.string(),
  mobile: z.string().nullable(),
  status: z.enum(['pending', 'approved', 'rejected', 'suspended']),
  createdAt: z.string(),
});
const organizationsResponseSchema = z.object({
  items: z.array(organizationSchema),
  meta: z.object({ total: z.number() }),
});
const decisionResponseSchema = z.object({
  id: z.uuid(),
  status: organizationSchema.shape.status,
});
type Organization = z.infer<typeof organizationSchema>;

const typeLabels: Record<OrgType, string> = {
  manufacturer: 'Manufacturer',
  wholesaler: 'Wholesaler',
  retailer: 'Retailer',
};

function OrganizationsContent() {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const canReview = useCan('platform.organization.review');

  const load = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const response = await api.get('/organizations', organizationsResponseSchema);
      setOrganizations(response.items);
    } catch (error) {
      if (error instanceof ApiError) setFailure(error);
      else throw error;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function decide(id: string, decision: 'approve' | 'reject') {
    setWorkingId(id);
    setFailure(null);
    try {
      const response = await api.post(
        `/organizations/${id}/decision`,
        { decision },
        decisionResponseSchema,
      );
      setOrganizations((current) =>
        current.map((organization) =>
          organization.id === response.id ? { ...organization, status: response.status } : organization,
        ),
      );
    } catch (error) {
      if (error instanceof ApiError) setFailure(error);
      else throw error;
    } finally {
      setWorkingId(null);
    }
  }

  return (
    <>
      <PageHeader
        title="Master administrator"
        description="Review organization registrations and manage platform access."
      />
      {failure && (
        <Alert
          tone="danger"
          className="mb-6"
          reference={failure.status === 0 || failure.status >= 500 ? failure.requestId : undefined}
        >
          {failure.userMessage}
        </Alert>
      )}
      <Sheet>
        {loading ? (
          <SheetBody>
            <p className="text-sm text-ink-soft" role="status">Loading organizations...</p>
          </SheetBody>
        ) : organizations.length === 0 ? (
          <EmptyState icon={Building2} title="No organizations found" className="py-16">
            New organization registrations will appear here for review.
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] text-left text-sm">
              <thead className="border-b border-rail bg-sunken text-xs uppercase tracking-wide text-ink-faint">
                <tr>
                  <th className="px-5 py-3 font-medium">Organization</th>
                  <th className="px-5 py-3 font-medium">Type</th>
                  <th className="px-5 py-3 font-medium">PAN / VAT</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {organizations.map((organization) => (
                  <tr key={organization.id}>
                    <td className="px-5 py-4">
                      <p className="font-medium">{organization.name}</p>
                      <p className="text-xs text-ink-faint">{organization.mobile}</p>
                    </td>
                    <td className="px-5 py-4">{typeLabels[organization.type]}</td>
                    <td className="px-5 py-4 identifier">{organization.panVat}</td>
                    <td className="px-5 py-4 capitalize">{organization.status}</td>
                    <td className="px-5 py-4">
                      {organization.status === 'pending' && canReview ? (
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            loading={workingId === organization.id}
                            onClick={() => void decide(organization.id, 'approve')}
                          >
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            loading={workingId === organization.id}
                            onClick={() => void decide(organization.id, 'reject')}
                          >
                            Reject
                          </Button>
                        </div>
                      ) : (
                        <span className="block text-right text-xs text-ink-faint">No action</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Sheet>
    </>
  );
}

export default function OrganizationsPage() {
  return (
    <RequirePermission anyOf={['platform.organization.view']}>
      <OrganizationsContent />
    </RequirePermission>
  );
}
