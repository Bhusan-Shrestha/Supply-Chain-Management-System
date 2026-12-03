'use client';

import { useEffect, useState } from 'react';
import { z } from 'zod';
import Link from 'next/link';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { publicApi } from '@/lib/api';
import { ApiError } from '@/lib/problem';

const resetPasswordSchema = z.strictObject({
  token: z.string().min(1),
  password: z.string().min(10, 'Password must be at least 10 characters.').max(128),
});

export default function ResetPasswordPage() {
  const [token, setToken] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      setToken(params.get('token') ?? '');
    }
  }, []);

  const [password, setPassword] = useState('');
  const [resetting, setResetting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!token) {
      setErrorMsg('Missing reset token. Please request a new reset link.');
      return;
    }
    if (password.length < 10) {
      setErrorMsg('Password must be at least 10 characters.');
      return;
    }
    setResetting(true);
    try {
      await publicApi.post('/auth/reset-password', { token, password });
      setDone(true);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.userMessage : 'Unable to reset password.');
    } finally {
      setResetting(false);
    }
  };

  useEffect(() => {
    if (!token) {
      setErrorMsg('Missing reset token. Please request a new reset link.');
    }
  }, [token]);

  if (done) {
    return (
      <div className="max-w-md mx-auto py-12">
        <h1 className="font-display text-4xl">Password reset</h1>
        <p className="mt-2 text-ink-soft">Your password has been reset successfully.</p>
        <Button
          asChild
          variant="secondary"
          className="mt-8 w-full"
        >
          <Link href="/login">Sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto py-12">
      <h1 className="font-display text-4xl">Reset password</h1>
      <p className="mt-2 text-ink-soft">Enter your new password.</p>

      {errorMsg && (
        <Alert tone="danger" className="mt-6">
          {errorMsg}
        </Alert>
      )}

      {!token && (
        <Alert tone="info" className="mt-6">
          No reset token was provided. Please use the link from your reset email, or
          <Link
            href="/forgot-password"
            className="font-medium text-ink underline underline-offset-4 hover:text-spruce dark:hover:text-signal"
          >
            request a new one
          </Link>
          .
        </Alert>
      )}

      <form method="post" onSubmit={onSubmit} noValidate className="mt-6 space-y-4" disabled={!token}>
        <Field label="New password" error={password.length > 0 && password.length < 10 ? 'Password must be at least 10 characters.' : undefined}>
          {({ id }) => (
            <PasswordInput
              id={id}
              autoComplete="new-password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </Field>
        <Button
          type="submit"
          size="lg"
          className="w-full"
          loading={resetting}
          disabled={resetting || !token || password.length < 10}
        >
          {resetting ? 'Resetting…' : 'Reset password'}
        </Button>
      </form>

      <p className="mt-6 text-sm text-ink-soft">
        Remember your password?{' '}
        <Link
          href="/login"
          className="font-medium text-ink underline underline-offset-4 hover:text-spruce dark:hover:text-signal"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
