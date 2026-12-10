'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import { Building, Edit, Plus, Search, X } from 'lucide-react';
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

const ORG_TYPES = ['manufacturer', 'wholesaler', 'retailer'] as const;

const organizationsResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      type: z.string(),
      panVat: z.string().nullable(),
      mobile: z.string().nullable(),
      status: z.string(),
      createdAt: z.string(),
    }),
  ),
  meta: z.object({ total: z.number(), page: z.number(), limit: z.number() }),
});

type Organization = z.infer<typeof organizationsResponseSchema>['data'][number];

const createOrgSchema = z.object({
  name: z.string().min(2).max(120),
  type: z.enum(ORG_TYPES),
  panVat: z.string().optional(),
  mobile: z.string().optional(),
});

type CreateOrgInput = z.input<typeof createOrgSchema>;

const TYPE_LABEL: Record<string, string> = {
  manufacturer: 'Manufacturer',
  wholesaler: 'Wholesaler',
  retailer: 'Retailer',
};

const STATUS_BADGE: Record<string, string> = {
  active: 'ok',
  pending: 'neutral',
  approved: 'ok',
  rejected: 'danger',
  suspended: 'danger',
};

function OrganizationsContent() {
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editingOrgId, setEditingOrgId] = useState<string | null>(null);
  const canView = useCan('org.view');
  const canCreate = useCan('org.update');

  const orgForm = useForm<CreateOrgInput>({
    resolver: zodResolver(createOrgSchema),
    defaultValues: { name: '', type: 'retailer', panVat: '', mobile: '' },
    mode: 'onTouched',
  });

  const { register, handleSubmit, reset, formState } = orgForm;
  const { errors, isSubmitting } = formState;

  const loadOrgs = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const res = await api.get(
        '/organizations',
        organizationsResponseSchema,
      );
      const data = Array.isArray(res) ? res : res.data;
      setOrgs(data);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrgs();
  }, [loadOrgs]);

  const filtered = useMemo(() => {
    if (!search.trim()) return orgs;
    const q = search.toLowerCase();
    return orgs.filter((o) => o.name.toLowerCase().includes(q) || o.type.toLowerCase().includes(q));
  }, [orgs, search]);

  const onCreate = handleSubmit(async (values) => {
    setFormError(null);
    setCreating(true);
    try {
      await api.post('/organizations/register', values);
      reset();
      setModalOpen(false);
      await loadOrgs();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to register organization');
    } finally {
      setCreating(false);
    }
  });

  const onUpdate = async (id: string, values: z.infer<typeof createOrgSchema>) => {
    setFormError(null);
    try {
      await api.put(`/organizations/${id}`, values);
      setEditingOrgId(null);
      setModalOpen(false);
      await loadOrgs();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to update organization');
    }
  };

  const decide = async (id: string, decision: 'approve' | 'reject') => {
    try {
      await api.post(`/organizations/${id}/decision`, { decision });
      await loadOrgs();
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    }
  };

  return (
    <div>
      <PageHeader
        title="Organizations"
        description="View and manage organizations on the platform."
        actions={
          canCreate && (
            <Button onClick={() => setModalOpen(true)}>
              <Plus className="mr-1.5 size-4" /> Register org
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
            placeholder="Search by name or type..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">
          {filtered.length} organization{filtered.length !== 1 ? 's' : ''}
        </p>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-soft">Loading organizations...</div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={Building} title="No organizations">
          Register your first organization to get started.
        </EmptyState>
      ) : (
        <Sheet className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">Name</th>
                  <th className="px-5 py-3.5">Type</th>
                  <th className="px-5 py-3.5">PAN/VAT</th>
                  <th className="px-5 py-3.5">Mobile</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Created</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {filtered.map((org) => (
                  <tr key={org.id} className="transition-colors hover:bg-sunken/20">
                    <td className="px-5 py-3.5 font-medium text-ink">
                      {org.name}
                      <Badge tone="neutral" className="ml-2 text-xs">
                        {TYPE_LABEL[org.type] ?? org.type}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-ink-soft font-mono">
                      {org.id}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-ink-soft">
                      {org.panVat || '—'}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-ink-soft">
                      {org.mobile || '—'}
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge tone={(STATUS_BADGE[org.status] ?? 'neutral') as any} className="text-xs">
                        {org.status}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-ink-soft">
                      {formatDateTime(org.createdAt)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="flex gap-2">
                        {canCreate && org.status !== 'pending' && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setEditingOrgId(org.id);
                              orgForm.reset({
                                name: org.name,
                                type: (org.type as any) ?? 'retailer',
                                panVat: org.panVat ?? '',
                                mobile: org.mobile ?? '',
                              });
                              setModalOpen(true);
                            }}
                          >
                            <Edit className="mr-1 size-3" /> Edit
                          </Button>
                        )}
                      </div>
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
          <div className="w-full max-w-md rounded-sm border border-rail-strong bg-surface shadow-xl">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>{editingOrgId ? 'Edit Organization' : 'Register Organization'}</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  {editingOrgId
                    ? 'Update the organization details below.'
                    : 'Register a new organization on the platform.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => { setModalOpen(false); setEditingOrgId(null); }}
                className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </SheetHeader>

            <SheetBody>
              {formError && <Alert tone="danger" className="mb-4">{formError}</Alert>}
              <form
                onSubmit={handleSubmit(async (values) => {
                  if (editingOrgId) {
                    await onUpdate(editingOrgId, values);
                  } else {
                    setFormError(null);
                    setCreating(true);
                    try {
                      await api.post('/organizations/register', values);
                      reset();
                      setModalOpen(false);
                      await loadOrgs();
                    } catch (err) {
                      if (err instanceof ApiError) setFormError(err.userMessage);
                      else setFormError('Unable to register organization');
                    } finally {
                      setCreating(false);
                    }
                  }
                })}
                noValidate
                className="space-y-4"
              >
                <Field label="Organization name">
                  {(c) => (
                    <Input {...c} {...register('name')} placeholder="e.g. Himalayan Traders" required />
                  )}
                </Field>
                <Field label="Organization type">
                  {(c) => (
                    <select {...c} {...register('type')} className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink">
                      {ORG_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {TYPE_LABEL[t]}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label="PAN/VAT (optional)">
                  {(c) => (
                    <Input {...c} {...register('panVat')} placeholder="e.g. 123456789" />
                  )}
                </Field>
                <Field label="Mobile (optional)">
                  {(c) => (
                    <Input {...c} {...register('mobile')} placeholder="+9779800000000" />
                  )}
                </Field>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => { setModalOpen(false); setEditingOrgId(null); }}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={isSubmitting || creating}>
                    {editingOrgId ? 'Save changes' : 'Register organization'}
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

export default function OrganizationsPage() {
  return (
    <RequirePermission anyOf={['org.view', 'org.update']}>
      <OrganizationsContent />
    </RequirePermission>
  );
}
