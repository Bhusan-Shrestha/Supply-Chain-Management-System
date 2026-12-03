'use client';

import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import { MapPin, Plus, X } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { SheetBody, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { useCan } from '@/providers/auth';
import { api } from '@/lib/api';
import { ApiError } from '@/lib/problem';
import { PROVINCES } from '@scms/schemas';
import { useDistricts, useLocalLevels } from '@/features/reference/use-reference';

/** Fields the backend accepts (identity-service /api/v1/addresses). */
const backendAddressSchema = z.object({
  province: z.enum(PROVINCES),
  districtId: z.string().uuid(),
  localLevelId: z.string().uuid(),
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
  address: backendAddressSchema,
  createdAt: z.string(),
});

const defaultAddresses = new Map<string, boolean>();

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
  const localLevels = useLocalLevels(districtId || undefined);

  const loadAddresses = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const res = await api.get('/addresses', z.array(addressRecordSchema));
      setAddresses(res.map((record) => ({
        ...record.address,
        id: record.id,
        label: record.name,
        isDefault: defaultAddresses.get(record.id) ?? false,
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
      address: backendValues,
    };
    try {
      const isDefaultFlag = Boolean(isDefault);
      if (editId) {
        await api.put(`/addresses/${editId}`, payload);
        defaultAddresses.set(editId, isDefaultFlag);
        setAddresses((prev) =>
          prev.map((a) => {
            if (a.id === editId) {
              return { ...a, ...backendValues, label, isDefault: isDefaultFlag };
            }
            return a;
          }),
        );
        setEditId(null);
      } else {
        const created = await api.post('/addresses', payload, addressRecordSchema);
        defaultAddresses.set(created.id, isDefaultFlag);
        setAddresses((prev) => [
          {
            ...created.address,
            id: created.id,
            label: created.name,
            isDefault: isDefaultFlag,
            createdAt: created.createdAt,
          },
          ...prev,
        ]);
      }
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
    try {
      await api.delete(`/addresses/${id}`);
      setAddresses((prev) => prev.filter((a) => a.id !== id));
      defaultAddresses.delete(id);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err.userMessage);
      else setFailure(err instanceof Error ? err.message : 'Failed to delete address');
    }
  };

  const setDefault = (id: string) => {
    setAddresses((prev) =>
      prev.map((a) => {
        const isDefault = a.id === id;
        defaultAddresses.set(a.id, isDefault);
        return { ...a, isDefault };
      }),
    );
  };

  return (
    <div>
      <PageHeader
        title="Addresses"
        description="Manage your delivery and billing addresses."
        actions={
          canManage && (
            <Button onClick={() => setModalOpen(true)}>
              <Plus className="mr-1.5 size-4" /> Add address
            </Button>
          )
        }
      />

      {failure && <Alert tone="danger">{failure}</Alert>}

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-soft">Loading addresses...</div>
      ) : addresses.length === 0 ? (
        <EmptyState icon={MapPin} title="No addresses saved">
          Add your delivery addresses to speed up checkout.
        </EmptyState>
      ) : (
        <div className="rounded-sm border border-rail bg-surface divide-y divide-rail">
          {addresses.map((address) => (
            <div key={address.id} className="p-5">
              <div className="flex items-start justify-between gap-3 mb-2">
                <div>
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
                    {address.tole}, Ward {address.ward}, Local Level {address.localLevelId}, District {address.districtId}
                    {address.landmark ? ` (${address.landmark})` : ''}
                    {address.postalCode ? ` · ${address.postalCode}` : ''}
                    {', ' + address.province}
                  </p>
                </div>
                <div className="flex gap-2">
                  {canManage && (
                    <Button size="sm" variant="secondary" onClick={() => edit(address)}>
                      Edit
                    </Button>
                  )}
                  {canManage && (
                    <Button size="sm" variant="secondary" onClick={() => setDefault(address.id)} disabled={address.isDefault}>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-sm border border-rail-strong bg-surface shadow-xl">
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
                <Field label="Label (e.g. Home, Office)">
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
                  <Field label="Local level" error={errors.localLevelId?.message}>
                    {(c) => (
                      <select
                        {...c}
                        {...register('localLevelId')}
                        disabled={!districtId || localLevels.isFetching}
                        className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink"
                        required
                      >
                        <option value="">
                          {localLevels.isFetching ? 'Loading local levels' : 'Choose a local level'}
                        </option>
                        {localLevels.data?.map((level) => (
                          <option key={level.id} value={level.id}>{level.name}</option>
                        ))}
                      </select>
                    )}
                  </Field>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Ward" error={errors.ward?.message}>
                    {(c) => (
                      <Input {...c} {...register('ward')} type="number" min={1} max={40} placeholder="5" required />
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
                <Field label="Postal Code (optional)">
                  {(c) => (
                    <Input {...c} {...register('postalCode')} placeholder="e.g. 44600" />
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
