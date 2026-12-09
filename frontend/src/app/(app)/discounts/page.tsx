'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import { Plus, Search, Edit, X } from 'lucide-react';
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

const discountsResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      organizationId: z.string(),
      name: z.string(),
      description: z.string().nullable(),
      type: z.string(),
      value: z.string(),
      active: z.boolean(),
      createdAt: z.string(),
    }),
  ),
  meta: z.object({ total: z.number(), page: z.number(), limit: z.number() }),
});

type Discount = z.infer<typeof discountsResponseSchema>['data'][number];

const createDiscountSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().max(500).optional(),
  type: z.enum(['percentage', 'fixed']),
  value: z.string().regex(/^\d+(\.\d{1,2})?$/),
});

type CreateDiscountInput = z.input<typeof createDiscountSchema>;

function DiscountsContent() {
  const [discounts, setDiscounts] = useState<Discount[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const canManage = useCan('discount.manage');

  const discountForm = useForm<CreateDiscountInput>({
    resolver: zodResolver(createDiscountSchema),
    defaultValues: { name: '', description: '', type: 'percentage', value: '0' },
    mode: 'onTouched',
  });

  const { register, handleSubmit, reset, formState, setValue } = discountForm;
  const { errors, isSubmitting } = formState;

  const loadDiscounts = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const res = await api.get('/discounts?limit=100', discountsResponseSchema);
      setDiscounts(res.data);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDiscounts();
  }, [loadDiscounts]);

  const filtered = useMemo(() => {
    if (!search.trim()) return discounts;
    const q = search.toLowerCase();
    return discounts.filter((d) => d.name.toLowerCase().includes(q));
  }, [discounts, search]);

  const onSave = handleSubmit(async (values) => {
    setFormError(null);
    setCreating(true);
    try {
      if (editingId) {
        await api.put(`/discounts/${editingId}`, values);
        setEditingId(null);
      } else {
        await api.post('/discounts', values);
      }
      reset();
      setModalOpen(false);
      await loadDiscounts();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to save discount');
    } finally {
      setCreating(false);
    }
  });

  const edit = (discount: Discount) => {
    setEditingId(discount.id);
    setValue('name', discount.name);
    setValue('description', discount.description ?? '');
    setValue('type', discount.type as 'percentage' | 'fixed');
    setValue('value', discount.value);
    setModalOpen(true);
  };

  const remove = async (id: string) => {
    if (!window.confirm('Delete this discount?')) return;
    try {
      await api.delete(`/discounts/${id}`);
      await loadDiscounts();
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    }
  };

  return (
    <div>
      <PageHeader
        title="Discounts"
        description="Create and manage discounts for your organization."
        actions={
          canManage ? (
            <Button onClick={() => { setEditingId(null); reset(); setModalOpen(true); }}>
              <Plus className="mr-1.5 size-4" /> Add discount
            </Button>
          ) : undefined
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
            placeholder="Search by name..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">{filtered.length} discount{filtered.length !== 1 ? 's' : ''}</p>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-soft">Loading discounts...</div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={Plus} title="No discounts">
          Create your first discount.
        </EmptyState>
      ) : (
        <div className="rounded-sm border border-rail bg-surface divide-y divide-rail">
          {filtered.map((d) => (
            <div key={d.id} className="p-4">
              <div className="flex items-start justify-between gap-3 mb-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-ink">{d.name}</span>
                    <Badge tone="neutral" className="text-xs">
                      {d.type === 'percentage' ? `${d.value}%` : `NPR ${d.value}`}
                    </Badge>
                  </div>
                  {d.description && <p className="text-sm text-ink-soft">{d.description}</p>}
                  <p className="text-xs text-ink-soft font-mono">{d.id}</p>
                </div>
                <div className="flex items-end gap-2">
                  <Badge tone={d.active ? 'ok' : 'neutral'} className="text-xs">
                    {d.active ? 'Active' : 'Inactive'}
                  </Badge>
                  {canManage && (
                    <Button size="sm" variant="secondary" onClick={() => edit(d)}>
                      <Edit className="mr-1 size-3" /> Edit
                    </Button>
                  )}
                  {canManage && (
                    <Button size="sm" variant="danger" onClick={() => remove(d.id)}>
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
                <SheetTitle>{editingId ? 'Edit Discount' : 'Add Discount'}</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  {editingId ? 'Update the discount details below.' : 'Create a new discount.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => { setModalOpen(false); setEditingId(null); reset(); }}
                className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </SheetHeader>

            <SheetBody>
              {formError && <Alert tone="danger" className="mb-4">{formError}</Alert>}
              <form onSubmit={onSave} noValidate className="space-y-4">
                <Field label="Discount name" error={errors.name?.message}>
                  {(c) => <Input {...c} {...register('name')} placeholder="e.g. Festive 10% off" required />}
                </Field>
                <Field label="Description (optional)" error={errors.description?.message}>
                  {(c) => <Input {...c} {...register('description')} placeholder="Details of the discount" />}
                </Field>
                <Field label="Type" error={errors.type?.message}>
                  {(c) => (
                    <select {...c} {...register('type')} className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink">
                      <option value="percentage">Percentage</option>
                      <option value="fixed">Fixed amount</option>
                    </select>
                  )}
                </Field>
                <Field label="Value" error={errors.value?.message}>
                  {(c) => (
                    <Input
                      {...c}
                      {...register('value')}
                      type="number"
                      step="0.01"
                      placeholder="10"
                      required
                    />
                  )}
                </Field>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => { setModalOpen(false); setEditingId(null); reset(); }}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={isSubmitting || creating}>
                    {editingId ? 'Save changes' : 'Create discount'}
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

export default function DiscountsPage() {
  return (
    <RequirePermission anyOf={['discount.manage']}>
      <DiscountsContent />
    </RequirePermission>
  );
}
