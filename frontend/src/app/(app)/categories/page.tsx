'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import { Edit2, LayoutGrid, Plus, Search, Trash2, X } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { ListSkeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Sheet, SheetBody, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { api } from '@/lib/api';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';
import { useLiveRefresh } from '@/providers/live';

const categoriesResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      description: z.string().nullable(),
      mine: z.boolean().default(false),
      organizationName: z.string().nullable().optional(),
      createdAt: z.string(),
    }),
  ),
  meta: z.object({ total: z.number(), page: z.number(), limit: z.number() }),
});

type Category = z.infer<typeof categoriesResponseSchema>['data'][number];

const createCategorySchema = z.object({
  name: z.string().min(2).max(120),
  description: z.string().max(500).optional(),
});

type CreateCategoryInput = z.input<typeof createCategorySchema>;

function CategoriesContent() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const canView = useCan('product.view');
  const canCreate = useCan('product.create');
  const canUpdate = useCan('product.update');
  const canDelete = useCan('product.delete');

  const catForm = useForm<CreateCategoryInput>({
    resolver: zodResolver(createCategorySchema),
    defaultValues: { name: '', description: '' },
    mode: 'onTouched',
  });

  const { register, handleSubmit, reset, formState } = catForm;
  const { errors, isSubmitting } = formState;

  const loadCats = useCallback(async () => {
    setFailure(null);
    try {
      const res = await api.get(
        '/categories',
        categoriesResponseSchema,
      );
      const data = Array.isArray(res) ? res : res.data;
      setCategories(data);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    } finally {
      setLoading(false);
    }
  }, []);
  useLiveRefresh(loadCats);

  useEffect(() => {
    void loadCats();
  }, [loadCats]);

  const filtered = useMemo(() => {
    if (!search.trim()) return categories;
    const q = search.toLowerCase();
    return categories.filter((c) => c.name.toLowerCase().includes(q) || (c.description ?? '').toLowerCase().includes(q));
  }, [categories, search]);

  const onCreate = handleSubmit(async (values) => {
    setFormError(null);
    setCreating(true);
    try {
      if (editingId) await api.put(`/categories/${editingId}`, { name: values.name, description: values.description?.trim() ? values.description : null });
      else await api.post('/categories', values);
      reset({ name: '', description: '' });
      setEditingId(null);
      setModalOpen(false);
      await loadCats();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to create category');
    } finally {
      setCreating(false);
    }
  });

  const startEdit = (cat: Category) => {
    setEditingId(cat.id);
    setFormError(null);
    reset({ name: cat.name, description: cat.description ?? '' });
    setModalOpen(true);
  };

  const remove = async (cat: Category) => {
    if (!window.confirm(`Delete the category "${cat.name}"? Products keep existing, but lose this category.`)) return;
    try {
      await api.delete(`/categories/${cat.id}`);
      await loadCats();
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    }
  };

  return (
    <div>
      <PageHeader
        title="Categories"
        description="Manage product categories."
        actions={
          canCreate && (
            <Button onClick={() => { setEditingId(null); reset({ name: '', description: '' }); setFormError(null); setModalOpen(true); }}>
              <Plus className="mr-1.5 size-4" /> Add category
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
            placeholder="Search by name..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">{filtered.length} category{filtered.length !== 1 ? 'ies' : ''}</p>
      </div>

      {loading ? (
        <ListSkeleton label="Loading categories..." />
      ) : filtered.length === 0 ? (
        <EmptyState icon={LayoutGrid} title="No categories">
          Add your first product category.
        </EmptyState>
      ) : (
        <div className="rounded-sm border border-rail bg-surface divide-y divide-rail">
          {filtered.map((cat) => (
            <div key={cat.id} className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="font-medium text-ink">{cat.name}</span>
                  {cat.description && (
                    <p className="text-sm text-ink-soft mt-1">{cat.description}</p>
                  )}
                  {!cat.mine && (
                    <p className="mt-1 text-xs text-ink-faint">
                      {cat.organizationName ? `Added by ${cat.organizationName}. Only they can edit or delete it.` : 'Shared category'}
                    </p>
                  )}
                </div>
                {cat.mine && (canUpdate || canDelete) && (
                  <div className="flex shrink-0 gap-2">
                    {canUpdate && (
                      <Button size="sm" variant="secondary" onClick={() => startEdit(cat)}>
                        <Edit2 className="mr-1 size-3" /> Edit
                      </Button>
                    )}
                    {canDelete && (
                      <Button size="sm" variant="danger" onClick={() => void remove(cat)}>
                        <Trash2 className="mr-1 size-3" /> Delete
                      </Button>
                    )}
                  </div>
                )}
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
                <SheetTitle>{editingId ? 'Edit category' : 'Add category'}</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">{editingId ? 'Change the name or description.' : 'Create a new product category.'}</p>
              </div>
              <button
                type="button"
                onClick={() => { setModalOpen(false); setEditingId(null); }}
                className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </SheetHeader>

            <SheetBody>
              {formError && <Alert tone="danger" className="mb-4">{formError}</Alert>}
              <form onSubmit={onCreate} noValidate className="space-y-4">
                <Field label="Category name">
                  {(c) => (
                    <Input {...c} {...register('name')} placeholder="e.g. Grains & Cereals" required />
                  )}
                </Field>
                <Field label="Description (optional)">
                  {(c) => (
                    <Input {...c} {...register('description')} placeholder="Describe this category" />
                  )}
                </Field>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={isSubmitting || creating}>
                    {editingId ? 'Save changes' : 'Create category'}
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

export default function CategoriesPage() {
  return (
    <RequirePermission anyOf={['product.view', 'product.create']}>
      <CategoriesContent />
    </RequirePermission>
  );
}
