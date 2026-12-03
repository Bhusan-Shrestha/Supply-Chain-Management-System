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

const userSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  name: z.string(),
  email: z.string(),
  permissions: z.array(z.string()),
  active: z.boolean(),
});

const usersResponseSchema = z.object({
  items: z.array(userSchema),
});

const createUserSchema = z.strictObject({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  permissions: z.array(z.string()).default([]),
});

type User = z.infer<typeof userSchema>;

function UsersContent() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');

  const canLock = useCan('platform.user.lock');

  const load = async () => {
    setLoading(true);
    setFailure(null);
    try {
      const response = await api.get('/users', usersResponseSchema);
      setUsers(response.items);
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
      await api.post('/users', { name, email, permissions: [] }, createUserSchema);
      setName('');
      setEmail('');
      await load();
    } catch (error) {
      if (error instanceof ApiError) setFormError(error.userMessage);
      else setFormError('Unable to create user');
    }
  };

  const lockUser = async (id: string) => {
    // Platform user lock would be a separate endpoint; for now refresh
    await load();
  };

  return (
    <>
      <PageHeader
        title="Users"
        description="Manage platform users and account access."
      />
      {failure && (
        <Alert tone="danger" className="mb-6" reference={failure.requestId}>
          {failure.userMessage}
        </Alert>
      )}
      <div className="mb-6 flex flex-wrap gap-2">
        {canLock && (
          <form onSubmit={onCreate} noValidate className="flex flex-wrap gap-2 max-w-md">
            <Field label="Name">
              {({ id }) => (
                <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" />
              )}
            </Field>
            <Field label="Email">
              {({ id }) => (
                <Input id={id} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
              )}
            </Field>
            <Button type="submit" loading={creating} disabled={creating || !name || !email}>
              Add user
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
              <th className="px-5 py-3 font-medium">Email</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 font-medium">Permissions</th>
              <th className="px-5 py-3 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-rail">
            {users.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-5 py-8 text-center text-ink-soft">
                  No users found.
                </td>
              </tr>
            ) : (
              users.map((user) => (
                <tr key={user.id} className="transition-colors hover:bg-sunken/20">
                  <td className="px-5 py-4 font-medium">{user.name}</td>
                  <td className="px-5 py-4 font-mono text-xs text-ink-soft">{user.email}</td>
                  <td className="px-5 py-4">
                    <Badge tone="ok" dot>Active</Badge>
                  </td>
                  <td className="px-5 py-4 text-xs text-ink-soft max-w-xs truncate">
                    {user.permissions.join(', ') || '—'}
                  </td>
                  <td className="px-5 py-4 text-right">
                    {canLock && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void lockUser(user.id)}
                        disabled={creating}
                      >
                        Manage access
                      </Button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function UsersPage() {
  return (
    <RequirePermission anyOf={['platform.user.lock']}>
      <UsersContent />
    </RequirePermission>
  );
}
