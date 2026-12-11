'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import { Building, Edit, MapPin, Save, Search, X } from 'lucide-react';
import { ORG_TYPES, PROVINCES, type Address } from '@scms/schemas';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Sheet, SheetBody, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { useDistricts } from '@/features/reference/use-reference';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';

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

const addressFieldsSchema = z.object({
  province: z.string(),
  districtId: z.string(),
  localLevelId: z.string(),
  ward: z.string(),
  tole: z.string(),
  houseNo: z.string(),
  landmark: z.string(),
  postalCode: z.string(),
});

const emptyAddress = {
  province: '',
  districtId: '',
  localLevelId: '',
  ward: '',
  tole: '',
  houseNo: '',
  landmark: '',
  postalCode: '',
};

const editOrgSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
    type: z.enum(ORG_TYPES),
    panVat: z.string().trim().min(1, 'PAN/VAT is required').max(60),
    mobile: z.string().trim().max(30).optional(),
    address: addressFieldsSchema,
  })
  .superRefine(({ address }, ctx) => {
    const entries = Object.entries(address);
    const touched = entries.some(([, value]) => value.trim() !== '');
    if (!touched) return;

    const required: Array<[keyof typeof address, string]> = [
      ['province', 'Choose a province'],
      ['districtId', 'Choose a district'],
      ['localLevelId', 'Enter the municipality or rural municipality'],
      ['ward', 'Enter the ward number'],
      ['tole', 'Enter the tole or street'],
    ];
    for (const [key, message] of required) {
      if (!address[key].trim()) {
        ctx.addIssue({ code: 'custom', path: ['address', key], message });
      }
    }
    if (address.ward.trim()) {
      const ward = Number(address.ward);
      if (!Number.isInteger(ward) || ward < 1 || ward > 40) {
        ctx.addIssue({
          code: 'custom',
          path: ['address', 'ward'],
          message: 'Ward must be a whole number between 1 and 40',
        });
      }
    }
  });

type EditOrgInput = z.infer<typeof editOrgSchema>;

const TYPE_LABEL: Record<string, string> = {
  manufacturer: 'Manufacturer',
  wholesaler: 'Wholesaler',
  retailer: 'Retailer',
};

const STATUS_BADGE: Record<string, 'ok' | 'neutral' | 'danger'> = {
  active: 'ok',
  approved: 'ok',
  pending: 'neutral',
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

const EMPTY_FORM: EditOrgInput = {
  name: '',
  type: 'retailer',
  panVat: '',
  mobile: '',
  address: emptyAddress,
};

function readAddressValue(address: Record<string, unknown> | null | undefined, key: string): string {
  const value = address?.[key];
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

function OrganizationsContent() {
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [editingOrgId, setEditingOrgId] = useState<string | null>(null);
  const canManage = useCan('org.update');

  const orgForm = useForm<EditOrgInput>({
    resolver: zodResolver(editOrgSchema),
    defaultValues: EMPTY_FORM,
    mode: 'onTouched',
  });

  const { register, handleSubmit, reset, formState, setValue, watch } = orgForm;
  const { errors, isSubmitting } = formState;

  const province = watch('address.province');
  const districtId = watch('address.districtId');
  const districts = useDistricts((province as Address['province']) || '');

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
      (org) =>
        org.name.toLowerCase().includes(q) ||
        org.type.toLowerCase().includes(q) ||
        (org.panVat ?? '').toLowerCase().includes(q),
    );
  }, [orgs, search]);

  const startEdit = (org: Organization) => {
    setEditingOrgId(org.id);
    setFormError(null);
    setSuccess(null);
    reset({
      name: org.name,
      type: org.type as (typeof ORG_TYPES)[number],
      panVat: org.panVat ?? '',
      mobile: org.mobile ?? '',
      address: {
        province: readAddressValue(org.address, 'province'),
        districtId: readAddressValue(org.address, 'districtId'),
        localLevelId: readAddressValue(org.address, 'localLevelId'),
        ward: readAddressValue(org.address, 'ward'),
        tole: readAddressValue(org.address, 'tole'),
        houseNo: readAddressValue(org.address, 'houseNo'),
        landmark: readAddressValue(org.address, 'landmark'),
        postalCode: readAddressValue(org.address, 'postalCode'),
      },
    });
  };

  const closeForm = () => {
    setEditingOrgId(null);
    setFormError(null);
    reset(EMPTY_FORM);
  };

  const saveOrganization = handleSubmit(async (values) => {
    if (!editingOrgId) return;
    setFormError(null);
    setSuccess(null);

    const address = values.address;
    const hasAddress = Object.values(address).some((value) => value.trim() !== '');
    const payload = {
      name: values.name,
      type: values.type,
      panVat: values.panVat,
      mobile: values.mobile?.trim() ? values.mobile.trim() : null,
      address: hasAddress
        ? {
            province: address.province,
            districtId: address.districtId,
            localLevelId: address.localLevelId.trim(),
            ward: Number(address.ward),
            tole: address.tole.trim(),
            ...(address.houseNo.trim() ? { houseNo: address.houseNo.trim() } : {}),
            ...(address.landmark.trim() ? { landmark: address.landmark.trim() } : {}),
            ...(address.postalCode.trim() ? { postalCode: address.postalCode.trim() } : {}),
          }
        : null,
    };

    try {
      await api.put(`/organizations/${editingOrgId}`, payload);
      setSuccess('Organization details updated.');
      closeForm();
      await loadOrgs();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to save organization');
    }
  });

  return (
    <div>
      <PageHeader
        title="Organizations"
        description="Your organization profile, contact details and registered address."
      />

      {failure && <Alert tone="danger" className="mb-6">{failure.userMessage}</Alert>}
      {success && <Alert tone="success" className="mb-6">{success}</Alert>}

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
          {search ? 'Try adjusting your search.' : 'No organization profile is available.'}
        </EmptyState>
      ) : (
        <div className="space-y-4">
          {filtered.map((org) => (
            <Sheet key={org.id} className="overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-rail p-6">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-2xl text-ink">{org.name}</h2>
                    <Badge tone={STATUS_BADGE[org.status] ?? 'neutral'}>
                      {STATUS_LABEL[org.status] ?? org.status}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-ink-soft">
                    {TYPE_LABEL[org.type] ?? org.type} · Added {formatDateTime(org.createdAt)}
                  </p>
                </div>
                {canManage && (
                  <Button size="sm" variant="secondary" onClick={() => startEdit(org)}>
                    <Edit className="size-3.5" aria-hidden /> Edit details
                  </Button>
                )}
              </div>

              <div className="grid gap-6 p-6 sm:grid-cols-2 lg:grid-cols-3">
                <Detail label="PAN / VAT" value={org.panVat || '—'} />
                <Detail label="Mobile" value={org.mobile || '—'} />
                <Detail label="Organization type" value={TYPE_LABEL[org.type] ?? org.type} />
                <div className="sm:col-span-2 lg:col-span-3">
                  <p className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-ink-soft">
                    <MapPin className="size-3.5" aria-hidden /> Address
                  </p>
                  <div className="mt-2">
                    <AddressDetails address={org.address} />
                  </div>
                </div>
              </div>
            </Sheet>
          ))}
        </div>
      )}

      {canManage && editingOrgId && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/40 p-4 backdrop-blur-[1px] sm:items-center">
          <div className="w-full max-w-2xl rounded-sm border border-rail-strong bg-surface shadow-xl">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>Edit organization</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  Update the profile, contact details and registered address.
                </p>
              </div>
              <button
                type="button"
                onClick={closeForm}
                className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </SheetHeader>

            <SheetBody>
              {formError && <Alert tone="danger" className="mb-4">{formError}</Alert>}

              <form onSubmit={saveOrganization} noValidate className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Organization name" error={errors.name?.message}>
                    {(c) => <Input {...c} {...register('name')} placeholder="e.g. Himalayan Traders" />}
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
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="PAN or VAT number" error={errors.panVat?.message}>
                    {(c) => <Input {...c} {...register('panVat')} placeholder="e.g. 123456789" />}
                  </Field>
                  <Field label="Mobile number" optional error={errors.mobile?.message}>
                    {(c) => <Input {...c} type="tel" {...register('mobile')} placeholder="+977 98xxxxxxxx" />}
                  </Field>
                </div>

                <fieldset className="space-y-4 border-t border-rail pt-5">
                  <legend className="text-sm font-semibold text-ink">Registered address</legend>
                  <p className="text-xs text-ink-soft">
                    Fill the address completely, or leave every address field empty to remove it.
                  </p>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Province" error={errors.address?.province?.message}>
                      {(c) => (
                        <Select
                          {...c}
                          value={province || ''}
                          onValueChange={(value) => {
                            setValue('address.province', value);
                            setValue('address.districtId', '');
                          }}
                        >
                          <option value="">Choose a province</option>
                          {PROVINCES.map((name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                        </Select>
                      )}
                    </Field>
                    <Field label="District" error={errors.address?.districtId?.message}>
                      {(c) => (
                        <Select
                          {...c}
                          disabled={!province || !districts.data || districts.isFetching}
                          value={districtId || ''}
                          onValueChange={(value) => setValue('address.districtId', value)}
                        >
                          <option value="">
                            {districts.isFetching ? 'Loading districts' : 'Choose a district'}
                          </option>
                          {districts.data?.map((district) => (
                            <option key={district.id} value={district.id}>
                              {district.name}
                            </option>
                          ))}
                        </Select>
                      )}
                    </Field>
                  </div>

                  {districts.isError && (
                    <Alert tone="warning">
                      <span>The list of districts could not be loaded. </span>
                      <button
                        type="button"
                        className="font-medium underline underline-offset-4"
                        onClick={() => void districts.refetch()}
                      >
                        Try again
                      </button>
                    </Alert>
                  )}

                  <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
                    <Field
                      label="Municipality or rural municipality"
                      hint="For example: Kathmandu Metropolitan City"
                      error={errors.address?.localLevelId?.message}
                    >
                      {(c) => <Input {...c} {...register('address.localLevelId')} />}
                    </Field>
                    <Field label="Ward" hint="1 to 40" error={errors.address?.ward?.message}>
                      {(c) => (
                        <Input {...c} type="number" inputMode="numeric" min={1} max={40} {...register('address.ward')} />
                      )}
                    </Field>
                  </div>

                  <Field label="Tole or street" error={errors.address?.tole?.message}>
                    {(c) => <Input {...c} {...register('address.tole')} />}
                  </Field>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="House number" optional error={errors.address?.houseNo?.message}>
                      {(c) => <Input {...c} {...register('address.houseNo')} />}
                    </Field>
                    <Field label="Landmark" optional error={errors.address?.landmark?.message}>
                      {(c) => <Input {...c} {...register('address.landmark')} />}
                    </Field>
                    <Field label="Postal code" optional error={errors.address?.postalCode?.message}>
                      {(c) => <Input {...c} inputMode="numeric" {...register('address.postalCode')} />}
                    </Field>
                  </div>
                </fieldset>

                <div className="flex justify-end gap-3 border-t border-rail pt-4">
                  <Button type="button" variant="secondary" onClick={closeForm}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={isSubmitting}>
                    <Save className="mr-1.5 size-4" /> Save changes
                  </Button>
                </div>
              </form>
            </SheetBody>
          </div>
        </div>
      )}
    </div>
  );
}

function AddressDetails({ address }: { address: Record<string, unknown> | null | undefined }) {
  const rawProvince = typeof address?.province === 'string' ? address.province : '';
  const province = (PROVINCES as readonly string[]).includes(rawProvince)
    ? (rawProvince as Address['province'])
    : '';
  const districtId = typeof address?.districtId === 'string' ? address.districtId : undefined;
  const districts = useDistricts(province);
  const districtName = districts.data?.find((district) => district.id === districtId)?.name;

  const entries: [string, string][] = [
    ['Province', province],
    ['District', districtName ?? ''],
    ['Municipality', readAddressValue(address, 'localLevelId')],
    ['Ward', readAddressValue(address, 'ward')],
    ['Tole or street', readAddressValue(address, 'tole')],
    ['House number', readAddressValue(address, 'houseNo')],
    ['Landmark', readAddressValue(address, 'landmark')],
    ['Postal code', readAddressValue(address, 'postalCode')],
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

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-ink-soft">{label}</p>
      <p className="mt-1 text-sm text-ink">{value}</p>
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
