'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { PasswordInput } from '@/components/ui/password-input';
import { publicApi } from '@/lib/api';
import { ApiError } from '@/lib/problem';

type State = 'checking' | 'ready' | 'dead' | 'done';

export default function ResetPasswordPage() {
  const [state, setState] = useState<State>('checking');
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [resetting, setResetting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Ask first, so a used or expired link never shows the password form.
  useEffect(() => {
    const found = new URLSearchParams(window.location.search).get('token') ?? '';
    setToken(found);
    if (!found) {
      setState('dead');
      return;
    }
    publicApi
      .post('/auth/reset-password/check', { token: found })
      .then(() => setState('ready'))
      .catch((err) => {
        if (err instanceof ApiError && err.status === 400) {
          setState('dead');
          return;
        }
        // Could not ask (offline, rate limited): let them try; the server checks again on submit.
        setErrorMsg(err instanceof ApiError ? err.userMessage : 'Unable to check this link.');
        setState('ready');
      });
  }, []);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setResetting(true);
    try {
      await publicApi.post('/auth/reset-password', { token, password });
      setState('done');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'invalid_reset_token') setState('dead');
      else setErrorMsg(err instanceof ApiError ? err.userMessage : 'Unable to reset password.');
    } finally {
      setResetting(false);
    }
  };

  if (state === 'checking') {
    return <p className="mx-auto max-w-md py-12 text-ink-soft" role="status">Checking your link…</p>;
  }

  if (state === 'done' || state === 'dead') {
    return (
      <div className="mx-auto max-w-md py-12">
        <h1 className="font-display text-4xl">{state === 'done' ? 'Password reset' : 'Link expired'}</h1>
        <p className="mt-2 text-ink-soft">
          {state === 'done'
            ? 'Your password has been reset successfully.'
            : 'A reset link works once, for one hour. This one was already used, has expired or has been replaced.'}
        </p>
        {state === 'dead' && (
          <Button asChild className="mt-8 w-full">
            <Link href="/forgot-password">Ask for a new link</Link>
          </Button>
        )}
        {/* A full page load, so a session ended by the reset is noticed. */}
        <Button asChild variant="secondary" className="mt-3 w-full">
          <a href="/login">Sign in</a>
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md py-12">
      <h1 className="font-display text-4xl">Reset password</h1>
      <p className="mt-2 text-ink-soft">Enter your new password.</p>

      {errorMsg && (
        <Alert tone="danger" className="mt-6">
          {errorMsg}
        </Alert>
      )}

      <form method="post" onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
        <Field label="New password" error={password.length > 0 && password.length < 10 ? 'Password must be at least 10 characters.' : undefined}>
          {({ id }) => (
            <PasswordInput id={id} autoComplete="new-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
          )}
        </Field>
        <Field label="Repeat new password" error={repeat.length >= password.length && repeat && repeat !== password ? 'The passwords do not match' : undefined}>
          {({ id }) => (
            <PasswordInput id={id} autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
          )}
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={resetting} disabled={resetting || password.length < 10 || repeat !== password}>
          {resetting ? 'Resetting…' : 'Reset password'}
        </Button>
      </form>
    </div>
  );
}
