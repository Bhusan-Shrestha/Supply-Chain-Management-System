'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import { Plus, Search, Warehouse as WarehouseIcon, X } from 'lucide-react';
import { createWarehouseSchema, type Warehouse } from '@scms/schemas';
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
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';

const locationsResponseSchema = z.array(
  z.object({
    id: z.string(),
    organizationId: z.string(),
    name: z.string(),
    code: z.string(),
    location: z.string().nullable(),
    capacity: z.number().nullable(),
    active: z.boolean(),
    createdAt: z.string(),
  }),
);

type FormInput = z.input<typeof createWarehouseSchema>;

function LocationsContent() {
  const [locations, setLocations] = useState<Warehouse[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const canManage = useCan('warehouse.manage');

  const form = useForm<FormInput>({
    resolver: zodResolver(createWarehouseSchema),
    defaultValues: {
      name: '',
      code: '',
      location: '',
      capacity: undefined,
      active: true,
    },
    mode: 'onTouched',
  });

  const { register, handleSubmit, reset, formState } = form;
  const { errors, isSubmitting } = formState;

  const loadLocations = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const res = await api.get('/warehouses', locationsResponseSchema);
      setLocations(res.map((location) => ({
        ...location,
        location: location.location ?? undefined,
        capacity: location.capacity ?? undefined,
      })));
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLocations();
  }, [loadLocations]);

  const filteredLocations = useMemo(() => {
    if (!search.trim()) return locations;
    const q = search.toLowerCase();
    return locations.filter(
      (l) => l.name.toLowerCase().includes(q) || l.code.toLowerCase().includes(q),
    );
  }, [locations, search]);

  const onAddLocation = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api.post('/warehouses', values);
      reset();
      setModalOpen(false);
      await loadLocations();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to create location');
    }
  });

  return (
    <div>
      <PageHeader
        title="Locations & Depots"
        description="Manage storage locations and warehouse codes for your organization's inventory."
        actions={
          canManage ? (
            <Button onClick={() => setModalOpen(true)}>
              <Plus className="mr-1.5 size-4" /> Add location
            </Button>
          ) : undefined
        }
      />

      {failure && (
        <Alert tone="danger" className="mb-6">{failure.userMessage}</Alert>
      )}

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or code..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">
          Showing <span className="font-semibold text-ink">{filteredLocations.length}</span> locations
        </p>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-soft">Loading locations...</div>
      ) : filteredLocations.length === 0 ? (
        <EmptyState
          icon={WarehouseIcon}
          title={search ? 'No matching locations' : 'No locations configured'}
          action={
            canManage && !search ? (
              <Button onClick={() => setModalOpen(true)}>Add your first location</Button>
            ) : undefined
          }
        >
          {search ? 'Try adjusting your search.' : 'Storage locations will appear here once created.'}
        </EmptyState>
      ) : (
        <Sheet className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">Code</th>
                  <th className="px-5 py-3.5">Name</th>
                  <th className="px-5 py-3.5">Location</th>
                  <th className="px-5 py-3.5">State</th>
                  <th className="px-5 py-3.5">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {filteredLocations.map((loc) => (
                  <tr key={loc.id} className="transition-colors hover:bg-sunken/20">
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs font-bold text-ink">
                      {loc.code}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-medium text-ink">
                      {loc.name}
                    </td>
                    <td className="px-5 py-3.5 text-ink-soft">{loc.location ?? '—'}</td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      {loc.active ? <Badge tone="ok" dot>Active</Badge> : <Badge tone="neutral">Inactive</Badge>}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">
                      {new Date(loc.createdAt).toLocaleDateString()}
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
                <SheetTitle>Add Location</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  Register a storage location or depot code for your organization.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink"
                aria-label="Close modal"
              >
                <X className="size-4" />
              </button>
            </SheetHeader>

            <SheetBody>
              {formError && <Alert tone="danger" className="mb-4">{formError}</Alert>}
              <form onSubmit={onAddLocation} noValidate className="space-y-4">
                <Field label="Location Name" error={errors.name?.message}>
                  {(c) => (
                    <Input
                      {...c}
                      placeholder="e.g. Biratnagar Regional Hub"
                      {...register('name')}
                    />
                  )}
                </Field>
                <Field label="Location Code" error={errors.code?.message}>
                  {(c) => (
                    <Input
                      {...c}
                      placeholder="e.g. BRT-01"
                      className="font-mono uppercase"
                      {...register('code')}
                    />
                  )}
                </Field>
                <Field label="Physical Location (optional)" error={errors.location?.message}>
                  {(c) => (
                    <Input
                      {...c}
                      placeholder="e.g. Ward 4, Industrial Area, Biratnagar"
                      {...register('location')}
                    />
                  )}
                </Field>
                <Field label="Storage Capacity (optional)" error={errors.capacity?.message}>
                  {(c) => (
                    <Input
                      {...c}
                      type="number"
                      placeholder="e.g. 10000"
                      {...register('capacity', { valueAsNumber: true })}
                    />
                  )}
                </Field>
                <label className="flex items-center gap-2 text-sm text-ink-soft">
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--signal)]"
                    {...register('active')}
                  />
                  <span>Active location</span>
                </label>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={isSubmitting}>
                    {isSubmitting ? 'Saving...' : 'Create location'}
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

export default function LocationsPage() {
  return (
    <RequirePermission anyOf={['warehouse.view', 'warehouse.manage']}>
      <LocationsContent />
    </RequirePermission>
  );
}
