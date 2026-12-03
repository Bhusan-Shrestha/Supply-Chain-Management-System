'use client';

import { useEffect, useState } from 'react';
import { z } from 'zod';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { ApiError } from '@/lib/problem';
import { RequirePermission } from '@/features/auth/guards';
import { useCan } from '@/providers/auth';

const categorySchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  active: z.boolean(),
  createdAt: z.string(),
});

const categoriesResponseSchema = z.array(categorySchema);

const createCategorySchema = z.strictObject({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().optional(),
  active: z.boolean().default(true),
});

type Category = z.infer<typeof categorySchema>;

function CategoriesContent() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  const canManage = useCan('platform.category.manage');

  const load = async () => {
    setLoading(true);
    setFailure(null);
    try {
      const response = await api.get('/categories', categoriesResponseSchema);
      setCategories(response);
    } catch (error) {
      if (error instanceof ApiError) setFailure(error);
      else throw error;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const onCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      await api.post('/categories', { name, description, active: true }, createCategorySchema);
      setName('');
      setDescription('');
      await load();
    } catch (error) {
      if (error instanceof ApiError) setFormError(error.userMessage);
      else setFormError('Unable to create category');
    }
  };

  return (
    <>
      <PageHeader
        title="Categories"
        description="Manage product categories across the platform."
      />
      {failure && (
        <Alert tone="danger" className="mb-6" reference={failure.requestId}>
          {failure.userMessage}
        </Alert>
      )}
      <div className="mb-6 flex flex-wrap gap-2">
        {canManage && (
          <form onSubmit={onCreate} noValidate className="flex flex-wrap gap-2 max-w-md">
            <Field label="Name">
              {({ id }) => (
                <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="Category name" />
              )}
            </Field>
            <Field label="Description (optional)">
              {({ id }) => (
                <Input id={id} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description" />
              )}
            </Field>
            <Button type="submit" loading={creating} disabled={creating || !name}>
              Add category
            </Button>
          </form>
        )}
        <Button variant="secondary" onClick={() => void load()}>
          Refresh
        </Button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[44rem] text-left text-sm">
          <thead className="border-b border-rail bg-sunken text-xs uppercase tracking-wide text-ink-faint">
            <tr>
              <th className="px-5 py-3 font-medium">Name</th>
              <th className="px-5 py-3 font-medium">Description</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-rail">
            {categories.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-5 py-8 text-center text-ink-soft">
                  No categories found.
                </td>
              </tr>
            ) : (
              categories.map((category) => (
                <tr key={category.id} className="transition-colors hover:bg-sunken/20">
                  <td className="px-5 py-4 font-medium">{category.name}</td>
                  <td className="px-5 py-4 text-ink-soft">{category.description ?? '—'}</td>
                  <td className="px-5 py-4">
                    <Badge tone={category.active ? 'ok' : 'neutral'} dot>
                      {category.active ? 'Active' : 'Inactive'}
                    </Badge>
                  </td>
                  <td className="px-5 py-4 text-right"></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function CategoriesPage() {
  return (
    <RequirePermission anyOf={['platform.category.manage']}>
      <CategoriesContent />
    </RequirePermission>
  );
}
