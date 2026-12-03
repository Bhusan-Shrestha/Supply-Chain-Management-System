'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import { ArrowRight, Plus, Search, X } from 'lucide-react';
import { createUnitConversionSchema, type UnitConversion } from '@scms/schemas';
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

const unitConversionsResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      organizationId: z.string(),
      fromUnit: z.string(),
      toUnit: z.string(),
      factor: z.number(),
      active: z.boolean(),
      createdAt: z.string(),
    }),
  ),
});

type FormInput = z.input<typeof createUnitConversionSchema>;

function UnitConversionsContent() {
  const [conversions, setConversions] = useState<UnitConversion[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const canCreate = useCan('product.create');

  const form = useForm<FormInput>({
    resolver: zodResolver(createUnitConversionSchema),
    defaultValues: {
      fromUnit: 'piece',
      toUnit: 'sack',
      factor: 1,
      active: true,
    },
    mode: 'onTouched',
  });

  const { register, handleSubmit, reset, formState } = form;
  const { errors, isSubmitting } = formState;

  const loadUnitConversions = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const res = await api.get('/unit-conversions?limit=100', unitConversionsResponseSchema);
      setConversions(res.data);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUnitConversions();
  }, [loadUnitConversions]);

  const filteredConversions = useMemo(() => {
    if (!search.trim()) return conversions;
    const q = search.toLowerCase();
    return conversions.filter(
      (c) =>
        c.fromUnit.toLowerCase().includes(q) || c.toUnit.toLowerCase().includes(q),
    );
  }, [conversions, search]);

  const onAddUnitConversion = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api.post('/unit-conversions', values);
      reset();
      setModalOpen(false);
      await loadUnitConversions();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to create unit conversion');
    }
  });

  return (
    <div>
      <PageHeader
        title="Unit Conversions"
        description="Convert quantities between units of measure (e.g., pieces to sacks, kilograms to grams)."
        actions={
          canCreate ? (
            <Button onClick={() => setModalOpen(true)}>
              <Plus className="mr-1.5 size-4" /> Add conversion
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
            placeholder="Search by unit name..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">
          Showing <span className="font-semibold text-ink">{filteredConversions.length}</span> conversions
        </p>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-soft">Loading unit conversions...</div>
      ) : filteredConversions.length === 0 ? (
        <EmptyState
          icon={ArrowRight}
          title={search ? 'No matching conversions' : 'No unit conversions configured'}
          action={
            canCreate && !search ? (
              <Button onClick={() => setModalOpen(true)}>Add your first conversion</Button>
            ) : undefined
          }
        >
          {search ? 'Try adjusting your search.' : 'Unit conversion rules will appear here once created.'}
        </EmptyState>
      ) : (
        <Sheet className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">From Unit</th>
                  <th className="px-5 py-3.5">To Unit</th>
                  <th className="px-5 py-3.5 text-right">Factor</th>
                  <th className="px-5 py-3.5">State</th>
                  <th className="px-5 py-3.5">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {filteredConversions.map((c) => (
                  <tr key={c.id} className="transition-colors hover:bg-sunken/20">
                    <td className="whitespace-nowrap px-5 py-3.5 font-medium text-ink">
                      {c.fromUnit}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-medium text-ink">
                      {c.toUnit}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right font-medium text-ink">
                      {c.factor.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      {c.active ? <Badge tone="ok" dot>Active</Badge> : <Badge tone="neutral">Inactive</Badge>}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">
                      {new Date(c.createdAt).toLocaleDateString()}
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
                <SheetTitle>Add Unit Conversion</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  Define how many of the target unit equal one of the source unit.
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
              <form onSubmit={onAddUnitConversion} noValidate className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="From Unit" error={errors.fromUnit?.message}>
                    {(c) => (
                      <Input
                        {...c}
                        placeholder="e.g. piece"
                        {...register('fromUnit')}
                      />
                    )}
                  </Field>
                  <Field label="To Unit" error={errors.toUnit?.message}>
                    {(c) => (
                      <Input
                        {...c}
                        placeholder="e.g. sack"
                        {...register('toUnit')}
                      />
                    )}
                  </Field>
                </div>
                <Field label="Conversion Factor" error={errors.factor?.message}>
                  {(c) => (
                    <Input
                      {...c}
                      type="number"
                      step="0.0001"
                      placeholder="e.g. 50.0000"
                      {...register('factor', { valueAsNumber: true })}
                    />
                  )}
                </Field>
                <label className="flex items-center gap-2 text-sm text-ink-soft">
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--signal)]"
                    {...register('active')}
                  />
                  <span>Active conversion</span>
                </label>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={isSubmitting}>
                    {isSubmitting ? 'Saving...' : 'Create conversion'}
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

export default function UnitConversionsPage() {
  return (
    <RequirePermission anyOf={['product.view', 'product.create']}>
      <UnitConversionsContent />
    </RequirePermission>
  );
}
