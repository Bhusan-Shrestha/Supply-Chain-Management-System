'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { Plus, Search, KeyRound, Users, X } from 'lucide-react';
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

const groupsResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      organizationId: z.string(),
      name: z.string(),
      permissions: z.array(z.string()),
    }),
  ),
});

const createGroupSchema = z.object({
  name: z.string().trim().min(2).max(100),
  permissions: z.array(z.string()).min(1),
});

type Group = z.infer<typeof groupsResponseSchema>['items'][number];

function GroupsContent() {
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const canCreate = useCan('group.manage');
  const canView = useCan('group.view');

  const loadGroups = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const res = await api.get('/groups', groupsResponseSchema);
      setGroups(res.items);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadGroups();
  }, [loadGroups]);

  const filtered = useMemo(() => {
    if (!search.trim()) return groups;
    const q = search.toLowerCase();
    return groups.filter((g) => g.name.toLowerCase().includes(q));
  }, [groups, search]);

  const onCreate = (values: z.infer<typeof createGroupSchema>) => {
    setFormError(null);
    void api
      .post('/groups', values)
      .then(() => {
        setModalOpen(false);
        return loadGroups();
      })
      .catch((err) => {
        if (err instanceof ApiError) setFormError(err.userMessage);
        else setFormError('Unable to create group');
      });
  };

  return (
    <div>
      <PageHeader
        title="Groups and permissions"
        description="Create groups and assign organization permissions to them."
        actions={
          <div className="flex flex-wrap gap-2">
            {canCreate && (
              <Button onClick={() => setModalOpen(true)}>
                <Plus className="mr-1.5 size-4" /> Add group
              </Button>
            )}
          </div>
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
            placeholder="Search by group name..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">
          Showing <span className="font-semibold text-ink">{filtered.length}</span> groups
        </p>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-soft">Loading groups...</div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={KeyRound}
          title={search ? 'No matching groups' : 'No groups yet'}
          action={
            canCreate && !search ? (
              <Button onClick={() => setModalOpen(true)}>Create your first group</Button>
            ) : undefined
          }
        >
          {search ? 'Try adjusting your search.' : 'Groups you create will appear here.'}
        </EmptyState>
      ) : (
        <Sheet className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">Group name</th>
                  <th className="px-5 py-3.5">Permissions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {filtered.map((g) => (
                  <tr key={g.id} className="transition-colors hover:bg-sunken/20">
                    <td className="whitespace-nowrap px-5 py-3.5 font-medium text-ink">{g.name}</td>
                    <td className="px-5 py-3.5">
                      <div className="flex flex-wrap gap-1">
                        {g.permissions.slice(0, 4).map((p) => (
                          <Badge key={p} tone="neutral" className="text-[10px]">
                            {p}
                          </Badge>
                        ))}
                        {g.permissions.length > 4 && (
                          <Badge tone="neutral" className="text-[10px]">
                            +{g.permissions.length - 4}
                          </Badge>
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
          <div className="w-full max-w-lg rounded-sm border border-rail-strong bg-surface shadow-xl">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>Add group</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  Name a group and assign the permissions its members should hold.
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
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const fd = new FormData(e.currentTarget);
                  onCreate({
                    name: fd.get('name') as string,
                    permissions: (fd.get('permissions') as string).split(',').map((s) => s.trim()).filter(Boolean),
                  });
                }}
                noValidate
                className="space-y-4"
              >
                <Field label="Group name">
                  {(c) => <Input {...c} placeholder="e.g. Warehouse staff" name="name" required />}
                </Field>
                <Field label="Permissions (comma-separated)">
                  {(c) => (
                    <Input
                      {...c}
                      placeholder="e.g. inventory.view, stock.adjust, order.view"
                      name="permissions"
                      className="text-xs font-mono"
                      required
                    />
                  )}
                </Field>
                <p className="text-xs text-ink-soft">
                  Use permission keys from the catalog. Platform-only keys cannot be assigned here.
                </p>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit">Create group</Button>
                </SheetFooter>
              </form>
            </SheetBody>
          </div>
        </div>
      )}
    </div>
  );
}

export default function GroupsPage() {
  return (
    <RequirePermission anyOf={['group.view', 'group.manage']}>
      <GroupsContent />
    </RequirePermission>
  );
}
