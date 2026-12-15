'use client';

import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { PasswordInput } from '@/components/ui/password-input';
import { Sheet } from '@/components/ui/sheet';
import { api } from '@/lib/api';
import { ApiError } from '@/lib/problem';
import { useAuth } from '@/providers/auth';

export function DeleteAccount() {
  const { logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const remove = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!password) return setFailure('Enter your password');
    setBusy(true);
    setFailure(null);
    try {
      await api.post('/me/delete', { password });
      await logout();
      window.location.assign('/');
    } catch (err) {
      setFailure(err instanceof ApiError ? err.userMessage : 'Unable to delete your account');
      setBusy(false);
    }
  };

  return (
    <Sheet className="mt-6 p-6">
      <h2 className="font-display text-xl text-ink">Delete account</h2>
      <p className="mt-1 max-w-2xl text-sm text-ink-soft">
        This deletes your name, email and phone and signs you out everywhere. It cannot be undone. Past orders stay
        for your trading partners. If you are the only person in your organization, it is closed and its products
        leave the marketplace.
      </p>
      {!open ? (
        <Button variant="danger" className="mt-4" onClick={() => setOpen(true)}>
          <Trash2 className="mr-1 size-4" aria-hidden /> Delete my account
        </Button>
      ) : (
        <form onSubmit={remove} noValidate className="mt-4 max-w-sm space-y-3">
          {failure && <Alert tone="danger">{failure}</Alert>}
          <Field label="Your password" hint="Signed up with Google? Use “Forgot password” to set one first.">
            {(c) => <PasswordInput {...c} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />}
          </Field>
          <div className="flex gap-3">
            <Button type="button" variant="secondary" onClick={() => { setOpen(false); setPassword(''); setFailure(null); }}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={busy}>
              Delete permanently
            </Button>
          </div>
        </form>
      )}
    </Sheet>
  );
}
