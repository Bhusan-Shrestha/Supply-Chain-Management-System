'use client';

import { useCallback, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import { Edit2, MapPin, Plus, X } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { ListSkeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { SheetBody, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { useCan } from '@/providers/auth';
import { confirmAction } from '@/components/ui/confirm';
import { api, publicApi } from '@/lib/api';
import { ApiError } from '@/lib/problem';
import { PROVINCES, districtListSchema, uuidSchema } from '@scms/schemas';
import { useDistricts } from '@/features/reference/use-reference';

/** Fields the backend accepts (identity-service /api/v1/addresses). */
const backendAddressSchema = z.object({
  province: z.enum(PROVINCES),
  districtId: uuidSchema,
  localLevelId: z.string().min(1, 'Enter a municipality or rural municipality').max(100),
  ward: z.number().int().min(1).max(40),
  tole: z.string().min(1).max(120),
  houseNo: z.string().max(20).optional(),
  landmark: z.string().max(120).optional(),
  postalCode: z.string().regex(/^\d{5}$/).optional(),
});

type BackendAddressInput = z.input<typeof backendAddressSchema>;

type StoredAddress = BackendAddressInput & {
  id: string;
  label: string;
  isDefault: boolean;
  createdAt: string;
};

const addressRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  panVat: z.string().nullable(),
  mobile: z.string().nullable(),
  address: backendAddressSchema.extend({ isDefault: z.boolean().optional() }),
  createdAt: z.string(),
});

const addressFormSchema = z.object({
  label: z.string().min(1).max(100),
  ...backendAddressSchema.shape,
  isDefault: z.boolean().default(false),
});

type AddressInput = z.input<typeof addressFormSchema>;

function AddressesContent() {
  const [addresses, setAddresses] = useState<StoredAddress[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const canManage = useCan('address.manage');

  const addressForm = useForm<AddressInput>({
    resolver: zodResolver(addressFormSchema),
    defaultValues: {
      label: '',
      province: 'Bagmati',
      districtId: '',
      localLevelId: '',
      ward: 5,
      tole: '',
      houseNo: '',
      landmark: '',
      postalCode: '',
      isDefault: false,
    },
    mode: 'onTouched',
  });

  const { register, handleSubmit, reset, setValue, formState } = addressForm;
  const { errors, isSubmitting } = formState;
  const province = addressForm.watch('province');
  const districtId = addressForm.watch('districtId');
  const districts = useDistricts(province);
  // Every district, to name the saved addresses (which may be in different provinces).
  const allDistricts = useQuery({
    queryKey: ['reference', 'districts', 'all'],
    queryFn: ({ signal }) => publicApi.get('/reference/districts', districtListSchema, { signal }),
    staleTime: Infinity,
  });
  const districtName = (id: string) => allDistricts.data?.find((d) => d.id === id)?.name;

  const loadAddresses = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const res = await api.get('/addresses', z.array(addressRecordSchema));
      setAddresses(res.map((record) => ({
        ...record.address,
        id: record.id,
        label: record.name,
        isDefault: record.address.isDefault ?? false,
        createdAt: record.createdAt,
      })));
    } catch (err) {
      if (err instanceof ApiError) setFailure(err.userMessage);
      else setFailure(err instanceof Error ? err.message : 'Failed to load addresses');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAddresses();
  }, [loadAddresses]);

  const onSave = handleSubmit(async (values) => {
    setFormError(null);
    const { label, isDefault, ...backendValues } = values;
    const payload = {
      name: label,
      type: 'delivery',
      panVat: null,
      mobile: null,
      address: { ...backendValues, isDefault: Boolean(isDefault) },
    };
    try {
      if (editId) await api.put(`/addresses/${editId}`, payload);
      else await api.post('/addresses', payload);
      await loadAddresses();
      setEditId(null);
      reset();
      setModalOpen(false);
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to save address');
    }
  });

  const edit = (address: StoredAddress) => {
    setEditId(address.id);
    setValue('label', address.label);
    setValue('province', address.province);
    setValue('districtId', address.districtId);
    setValue('localLevelId', address.localLevelId);
    setValue('ward', address.ward);
    setValue('tole', address.tole);
    setValue('houseNo', address.houseNo ?? '');
    setValue('landmark', address.landmark ?? '');
    setValue('postalCode', address.postalCode ?? '');
    setValue('isDefault', address.isDefault);
    setModalOpen(true);
  };

  const remove = async (id: string) => {
    if (!(await confirmAction({ title: 'Delete this address?', message: 'This cannot be undone.', action: 'Delete' }))) return;
    try {
      await api.delete(`/addresses/${id}`);
      setAddresses((prev) => prev.filter((a) => a.id !== id));
    } catch (err) {
      if (err instanceof ApiError) setFailure(err.userMessage);
      else setFailure(err instanceof Error ? err.message : 'Failed to delete address');
    }
  };

  const setDefault = async (address: StoredAddress) => {
    const { id, label, createdAt: _createdAt, ...fields } = address;
    try {
      await api.put(`/addresses/${id}`, { name: label, type: 'delivery', panVat: null, mobile: null, address: { ...fields, isDefault: true } });
      await loadAddresses();
    } catch (err) {
      setFailure(err instanceof ApiError ? err.userMessage : 'Failed to set the default address');
    }
  };

  const openAdd = () => {
    setEditId(null);
    setFormError(null);
    reset();
    setModalOpen(true);
  };

  return (
    <div>
      <PageHeader
        title="Addresses"
        description="Manage your delivery and billing addresses."
        actions={
          canManage && (
            <Button onClick={openAdd}>
              <Plus className="mr-1.5 size-4" /> Add address
            </Button>
          )
        }
      />

      {failure && <Alert tone="danger">{failure}</Alert>}

      {loading ? (
        <ListSkeleton label="Loading addresses..." />
      ) : addresses.length === 0 ? (
        <EmptyState icon={MapPin} title="No addresses saved">
          Add your delivery addresses to speed up checkout.
        </EmptyState>
      ) : (
        <div className="rounded-sm border border-rail bg-surface divide-y divide-rail">
          {addresses.map((address) => (
            <div key={address.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3 mb-2">
                <div className="min-w-0 flex-1 basis-60">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-ink">{address.label || address.tole}</span>
                    {address.isDefault && (
                      <Badge tone="ok">
                        Default
                      </Badge>
                    )}
                  </div>
                  <p className="text-sm text-ink-soft leading-relaxed">
                    {address.houseNo ? `${address.houseNo}, ` : ''}
                    {address.tole}, Ward {address.ward}, {address.localLevelId}, {districtName(address.districtId) ?? 'District'}
                    {address.landmark ? ` (${address.landmark})` : ''}
                    {address.postalCode ? ` · ${address.postalCode}` : ''}
                    {', ' + address.province}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {canManage && (
                    <Button size="sm" variant="secondary" onClick={() => edit(address)}>
                      <Edit2 className="mr-1 size-3" /> Edit
                    </Button>
                  )}
                  {canManage && (
                    <Button size="sm" variant="secondary" onClick={() => void setDefault(address)} disabled={address.isDefault}>
                      {address.isDefault ? 'Default' : 'Set default'}
                    </Button>
                  )}
                  {canManage && (
                    <Button size="sm" variant="danger" onClick={() => remove(address.id)}>
                      Delete
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[1px] sm:items-center sm:p-4">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-2xl border border-rail-strong bg-surface shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-md">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>{editId ? 'Edit Address' : 'Add Address'}</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  Save a delivery or billing address for faster checkout.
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
              <form onSubmit={onSave} noValidate className="space-y-4">
                <Field label="Label (e.g. Home, Office)" error={errors.label?.message}>
                  {(c) => (
                    <Input {...c} {...register('label')} placeholder="Home" required />
                  )}
                </Field>
                <Field label="Province" error={errors.province?.message}>
                  {(c) => (
                    <select
                      {...c}
                      {...register('province', {
                        onChange: () => {
                          setValue('districtId', '');
                          setValue('localLevelId', '');
                        },
                      })}
                      className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink"
                    >
                      {PROVINCES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="District" error={errors.districtId?.message}>
                    {(c) => (
                      <select
                        {...c}
                        {...register('districtId', {
                          onChange: () => setValue('localLevelId', ''),
                        })}
                        disabled={districts.isFetching}
                        className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink"
                        required
                      >
                        <option value="">
                          {districts.isFetching ? 'Loading districts' : 'Choose a district'}
                        </option>
                        {districts.data?.map((district) => (
                          <option key={district.id} value={district.id}>{district.name}</option>
                        ))}
                      </select>
                    )}
                  </Field>
                  <Field label="Municipality or rural municipality" hint="Type the name, e.g. Kathmandu Metropolitan City" error={errors.localLevelId?.message}>
                    {(c) => (
                      <Input {...c} {...register('localLevelId')} placeholder="e.g. Kathmandu Metropolitan City" required />
                    )}
                  </Field>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Ward" error={errors.ward?.message}>
                    {(c) => (
                      <Input {...c} {...register('ward', { valueAsNumber: true })} type="number" min={1} max={40} placeholder="5" required />
                    )}
                  </Field>
                  <Field label="Tole / Neighborhood" error={errors.tole?.message}>
                    {(c) => (
                      <Input {...c} {...register('tole')} placeholder="e.g. New Baneshwor" required />
                    )}
                  </Field>
                </div>
                <Field label="House No (optional)">
                  {(c) => (
                    <Input {...c} {...register('houseNo')} placeholder="e.g. 45" />
                  )}
                </Field>
                <Field label="Landmark (optional)">
                  {(c) => (
                    <Input {...c} {...register('landmark')} placeholder="e.g. Near Bhatbhateni" />
                  )}
                </Field>
                <Field label="Postal Code (optional)" error={errors.postalCode?.message}>
                  {(c) => (
                    <Input {...c} {...register('postalCode', { setValueAs: (v: string) => v || undefined })} placeholder="e.g. 44600" />
                  )}
                </Field>
                <label className="flex items-center gap-2 text-sm text-ink-soft">
                  <input
                    type="checkbox"
                    {...register('isDefault')}
                    className="size-4 accent-[var(--signal)]"
                  />
                  <span>Set as default address</span>
                </label>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={isSubmitting}>
                    Save address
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

export default function AddressesPage() {
  return (
    <RequirePermission anyOf={['address.manage']}>
      <AddressesContent />
    </RequirePermission>
  );
}
