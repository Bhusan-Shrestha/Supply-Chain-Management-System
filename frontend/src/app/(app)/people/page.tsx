'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import {
  Edit2 as EditIcon,
  Plus,
  Search,
  Trash2,
  UserCog,
  Users,
  X,
} from 'lucide-react';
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

const usersResponseSchema = z.array(
  z.object({
    id: z.string(),
    organizationId: z.string(),
    name: z.string(),
    email: z.string(),
    permissions: z.array(z.string()),
    active: z.boolean(),
  }),
);

type User = z.infer<typeof usersResponseSchema>[number];

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  permissions: z.array(z.string()).default([]),
});

function PeopleContent() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const canCreate = useCan('user.create');
  const canView = useCan('user.view');
  const canUpdate = useCan('user.update');
  const canDeactivate = useCan('user.deactivate');

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const res = await api.get('/users', usersResponseSchema);
      setUsers(res);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const filtered = useMemo(() => {
    if (!search.trim()) return users;
    const q = search.toLowerCase();
    return users.filter((u) => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q));
  }, [users, search]);

  const onCreate = (values: z.infer<typeof createUserSchema>) => {
    setFormError(null);
    void api
      .post('/users', values)
      .then(() => {
        setModalOpen(false);
        return loadUsers();
      })
      .catch((err) => {
        if (err instanceof ApiError) setFormError(err.userMessage);
        else setFormError('Unable to create user');
      });
  };

  const onUpdateUser = (values: z.infer<typeof createUserSchema> & { active: boolean }) => {
    setFormError(null);
    if (!editingUserId) return;
    void api
      .put(`/users/${editingUserId}`, {
        name: values.name,
        email: values.email,
        permissions: values.permissions,
      })
      .then(() => {
        setEditingUserId(null);
        setModalOpen(false);
        return loadUsers();
      })
      .catch((err) => {
        if (err instanceof ApiError) setFormError(err.userMessage);
        else setFormError('Unable to update user');
      });
  };

  const toggleUserActive = async (id: string, currentlyActive: boolean) => {
    const action = currentlyActive ? 'deactivate' : 'activate';
    try {
      await api.post(`/users/${id}/${action}`, {});
      await loadUsers();
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    }
  };

  const editUser = (user: User) => {
    setEditingUserId(user.id);
    setModalOpen(true);
  };

  return (
    <div>
      <PageHeader
        title="People"
        description="Add team members to your organization and assign permissions."
        actions={
          <div className="flex flex-wrap gap-2">
            {canCreate && (
              <Button onClick={() => { setEditingUserId(null); setModalOpen(true); }}>
                <Plus className="mr-1.5 size-4" /> Add user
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
            placeholder="Search by name or email..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">
          Showing <span className="font-semibold text-ink">{filtered.length}</span> people
        </p>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-soft">Loading people...</div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title={search ? 'No matching people' : 'No team members yet'}
          action={
            canCreate && !search ? (
              <Button onClick={() => { setEditingUserId(null); setModalOpen(true); }}>
                Add your first team member
              </Button>
            ) : undefined
          }
        >
          {search ? 'Try adjusting your search.' : 'People you add will appear here.'}
        </EmptyState>
      ) : (
        <Sheet className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">Name</th>
                  <th className="px-5 py-3.5">Email</th>
                  <th className="px-5 py-3.5">Permissions</th>
                  <th className="px-5 py-3.5">State</th>
                  {canUpdate || canDeactivate ? <th className="px-5 py-3.5 text-right">Action</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {filtered.map((u) => (
                  <tr key={u.id} className="transition-colors hover:bg-sunken/20">
                    <td className="whitespace-nowrap px-5 py-3.5 font-medium text-ink">{u.name}</td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">{u.email}</td>
                    <td className="px-5 py-3.5">
                      <div className="flex flex-wrap gap-1">
                        {u.permissions.slice(0, 3).map((p) => (
                          <Badge key={p} tone="neutral" className="text-[10px]">
                            {p}
                          </Badge>
                        ))}
                        {u.permissions.length > 3 && (
                          <Badge tone="neutral" className="text-[10px]">
                            +{u.permissions.length - 3}
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <Badge tone={u.active ? 'ok' : 'neutral'}>{u.active ? 'Active' : 'Inactive'}</Badge>
                    </td>
                    {canUpdate || canDeactivate ? (
                      <td className="whitespace-nowrap px-5 py-3.5 text-right">
                        <div className="flex gap-2 justify-end">
                          {canUpdate && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => editUser(u)}
                            >
                              <EditIcon className="mr-1 size-3" /> Edit
                            </Button>
                          )}
                          {canDeactivate && (
                            <Button
                              size="sm"
                              variant={u.active ? 'secondary' : 'secondary'}
                              onClick={() => toggleUserActive(u.id, u.active)}
                            >
                              {u.active ? 'Deactivate' : 'Activate'}
                            </Button>
                          )}
                        </div>
                      </td>
                    ) : null}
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
                <SheetTitle>{editingUserId ? 'Edit team member' : 'Add team member'}</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  {editingUserId
                    ? 'Update the team member details below.'
                    : 'Invite a person to your organization with permissions.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => { setModalOpen(false); setEditingUserId(null); }}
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
                  const values = {
                    name: fd.get('name') as string,
                    email: fd.get('email') as string,
                    permissions: (fd.get('permissions') as string).split(',').map((s) => s.trim()).filter(Boolean),
                    active: fd.get('active') === 'on',
                  };
                  if (editingUserId) {
                    onUpdateUser(values);
                  } else {
                    onCreate({ name: values.name, email: values.email, permissions: values.permissions });
                  }
                }}
                noValidate
                className="space-y-4"
              >
                <Field label="Full name">
                  {(c) => <Input {...c} placeholder="e.g. Samira Shrestha" name="name" required />}
                </Field>
                <Field label="Email">
                  {(c) => (
                    <Input {...c} type="email" placeholder="e.g. samira@example.com" name="email" required />
                  )}
                </Field>
                <Field label="Permissions (comma-separated)">
                  {(c) => (
                    <Input
                      {...c}
                      placeholder="e.g. order.view, inventory.view"
                      name="permissions"
                      className="text-xs font-mono"
                      defaultValue={editingUserId ? filtered.find((u) => u.id === editingUserId)?.permissions.join(', ') : ''}
                    />
                  )}
                </Field>
                {editingUserId && (
                  <label className="flex items-center gap-2 text-sm text-ink-soft">
                    <input
                      type="checkbox"
                      name="active"
                      className="size-4 accent-[var(--signal)]"
                      defaultChecked={filtered.find((u) => u.id === editingUserId)?.active ?? true}
                    />
                    <span>Active</span>
                  </label>
                )}
                <p className="text-xs text-ink-soft">
                  Permission keys come from your organization's groups. Ask an administrator if unsure.
                </p>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => { setModalOpen(false); setEditingUserId(null); }}>
                    Cancel
                  </Button>
                  <Button type="submit">
                    {editingUserId ? 'Save changes' : 'Add user'}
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

export default function PeoplePage() {
  return (
    <RequirePermission anyOf={['user.view', 'user.create']}>
      <PeopleContent />
    </RequirePermission>
  );
}
