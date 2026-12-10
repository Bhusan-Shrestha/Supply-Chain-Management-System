'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import { Building, Edit, Plus, Save, Search, X } from 'lucide-react';
import type { Address } from '@scms/schemas';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Sheet } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { useDistricts } from '@/features/reference/use-reference';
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
      address: z.record(z.string(), z.unknown()).nullable().optional(),
      status: z.string(),
      createdAt: z.string(),
    }),
  ),
  meta: z.object({ total: z.number(), page: z.number(), limit: z.number() }),
});

type Organization = z.infer<typeof organizationsResponseSchema>['data'][number];

const createOrgSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  type: z.enum(ORG_TYPES),
  panVat: z.string().trim().min(1, 'PAN/VAT is required').max(60),
  mobile: z.string().trim().max(30).optional(),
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

const STATUS_LABEL: Record<string, string> = {
  active: 'Active',
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  suspended: 'Suspended',
};

const EMPTY_FORM: CreateOrgInput = { name: '', type: 'retailer', panVat: '', mobile: '' };

function OrganizationsContent() {
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingOrgId, setEditingOrgId] = useState<string | null>(null);
  const formRef = useRef<HTMLElement | null>(null);
  const canManage = useCan('org.update');

  const orgForm = useForm<CreateOrgInput>({
    resolver: zodResolver(createOrgSchema),
    defaultValues: EMPTY_FORM,
    mode: 'onTouched',
  });

  const { register, handleSubmit, reset, formState } = orgForm;
  const { errors, isSubmitting } = formState;

  const loadOrgs = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const res = await api.get('/organizations', organizationsResponseSchema);
      setOrgs(res.data);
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
    return orgs.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        o.type.toLowerCase().includes(q) ||
        (o.panVat ?? '').toLowerCase().includes(q),
    );
  }, [orgs, search]);

  const openForm = () => {
    setFormOpen(true);
    setFormError(null);
    window.setTimeout(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditingOrgId(null);
    setFormError(null);
    reset(EMPTY_FORM);
  };

  const saveOrganization = handleSubmit(async (values) => {
    setFormError(null);
    setSuccess(null);
    setCreating(true);
    try {
      if (editingOrgId) {
        await api.put(`/organizations/${editingOrgId}`, values);
        setSuccess('Organization updated.');
      } else {
        const result = await api.post<{ status?: string }>('/organizations/register', values);
        setSuccess(
          result?.status === 'existing'
            ? 'An organization with this PAN/VAT already exists.'
            : 'Organization registered. It is pending approval.',
        );
      }
      closeForm();
      await loadOrgs();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to save organization');
    } finally {
      setCreating(false);
    }
  });

  const startEdit = (org: Organization) => {
    setEditingOrgId(org.id);
    setFormError(null);
    setSuccess(null);
    reset({
      name: org.name,
      type: org.type as (typeof ORG_TYPES)[number],
      panVat: org.panVat ?? '',
      mobile: org.mobile ?? '',
    });
    openForm();
  };

  const decide = async (id: string, status: 'approved' | 'rejected') => {
    try {
      await api.post(`/organizations/${id}/decision`, { status });
      await loadOrgs();
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    }
  };

  const isEditing = editingOrgId !== null;

  return (
    <div>
      <PageHeader
        title="Organizations"
        description="Review organization profiles and register new organizations."
        actions={
          canManage ? (
            <Button onClick={formOpen ? closeForm : openForm}>
              {formOpen ? <X className="size-4" aria-hidden /> : <Plus className="size-4" aria-hidden />}
              {formOpen ? 'Close form' : 'Register organization'}
            </Button>
          ) : undefined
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

      {canManage && formOpen && (
        <section ref={formRef} className="mb-8 scroll-mt-6 border-b border-rail pb-8">
          <div className="mb-5">
            <h2 className="font-display text-2xl text-ink">
              {isEditing ? 'Edit organization' : 'Register organization'}
            </h2>
            <p className="mt-1 text-sm text-ink-soft">
              {isEditing
                ? 'Update the details below. Changes are visible to everyone in the organization.'
                : 'New organizations start as pending until a platform administrator approves them.'}
            </p>
          </div>

          {formError && (
            <Alert tone="danger" className="mb-4">
              {formError}
            </Alert>
          )}

          <form onSubmit={saveOrganization} noValidate className="grid gap-4 sm:grid-cols-2">
            <Field label="Organization name" error={errors.name?.message}>
              {(c) => (
                <Input {...c} {...register('name')} placeholder="e.g. Himalayan Traders" required />
              )}
            </Field>
            <Field label="Organization type" error={errors.type?.message}>
              {(c) => (
                <select
                  {...c}
                  {...register('type')}
                  className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink"
                >
                  {ORG_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {TYPE_LABEL[type]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="PAN or VAT number" error={errors.panVat?.message}>
              {(c) => (
                <Input {...c} {...register('panVat')} placeholder="e.g. 123456789" required />
              )}
            </Field>
            <Field label="Mobile number" optional error={errors.mobile?.message}>
              {(c) => (
                <Input {...c} {...register('mobile')} placeholder="+977 98xxxxxxxx" />
              )}
            </Field>

            <div className="flex flex-col-reverse gap-3 border-t border-rail pt-5 sm:col-span-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="secondary" onClick={closeForm}>
                Cancel
              </Button>
              <Button type="submit" loading={isSubmitting || creating}>
                {isEditing ? (
                  <>
                    <Save className="size-4" aria-hidden /> Save changes
                  </>
                ) : (
                  <>
                    <Plus className="size-4" aria-hidden /> Register organization
                  </>
                )}
              </Button>
            </div>
          </form>
        </section>
      )}

      {orgs.length > 1 && (
        <div className="mb-6 flex items-center justify-between gap-4">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, type or PAN/VAT..."
              className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
            />
          </div>
          <p className="text-xs text-ink-soft">
            {filtered.length} organization{filtered.length !== 1 ? 's' : ''}
          </p>
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-soft">Loading organizations...</div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={Building} title={search ? 'No matching organizations' : 'No organizations'}>
          {search ? 'Try adjusting your search.' : 'Register an organization to get started.'}
        </EmptyState>
      ) : (
        <div className="space-y-4">
          {filtered.map((org) => (
            <Sheet key={org.id} className="overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-rail p-6">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-2xl text-ink">{org.name}</h2>
                    <Badge tone={(STATUS_BADGE[org.status] ?? 'neutral') as never}>
                      {STATUS_LABEL[org.status] ?? org.status}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-ink-soft">
                    {TYPE_LABEL[org.type] ?? org.type} · Added {formatDateTime(org.createdAt)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {canManage && org.status !== 'pending' && (
                    <Button size="sm" variant="secondary" onClick={() => startEdit(org)}>
                      <Edit className="size-3.5" aria-hidden /> Edit
                    </Button>
                  )}
                  {canManage && org.status === 'pending' && (
                    <>
                      <Button size="sm" variant="secondary" onClick={() => decide(org.id, 'approved')}>
                        Approve
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => decide(org.id, 'rejected')}>
                        Reject
                      </Button>
                    </>
                  )}
                </div>
              </div>

              <div className="grid gap-6 p-6 sm:grid-cols-2 lg:grid-cols-3">
                <Detail label="PAN / VAT" value={org.panVat || '—'} />
                <Detail label="Mobile" value={org.mobile || '—'} />
                <Detail label="Organization ID" value={org.id} mono />
                <div className="sm:col-span-2 lg:col-span-3">
                  <p className="text-xs uppercase tracking-wide text-ink-soft">Address</p>
                  <div className="mt-2">
                    <AddressDetails address={org.address} />
                  </div>
                </div>
              </div>
            </Sheet>
          ))}
        </div>
      )}
    </div>
  );
}

function AddressDetails({ address }: { address: Record<string, unknown> | null | undefined }) {
  const province =
    typeof address?.province === 'string' ? (address.province as Address['province']) : '';
  const districtId = typeof address?.districtId === 'string' ? address.districtId : undefined;
  const districts = useDistricts(province);
  const districtName = districts.data?.find((district) => district.id === districtId)?.name;

  const read = (key: string): string => {
    const value = address?.[key];
    return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  };

  const entries: [string, string][] = [
    ['Province', province],
    ['District', districtName ?? (districts.isFetching ? 'Loading…' : '')],
    ['Municipality', read('localLevelId')],
    ['Ward', read('ward')],
    ['Tole or street', read('tole')],
    ['House number', read('houseNo')],
    ['Landmark', read('landmark')],
    ['Postal code', read('postalCode')],
  ];
  const present = entries.filter(([, value]) => value);

  if (present.length === 0) {
    return <p className="text-sm text-ink-soft">No address recorded.</p>;
  }

  return (
    <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {present.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs text-ink-soft">{label}</dt>
          <dd className="mt-0.5 text-sm text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Detail({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-ink-soft">{label}</p>
      <p className={mono ? 'mt-1 break-all font-mono text-xs text-ink' : 'mt-1 text-sm text-ink'}>
        {value}
      </p>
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
