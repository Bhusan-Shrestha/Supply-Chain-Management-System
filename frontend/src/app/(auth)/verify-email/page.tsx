'use client';

import { useEffect, useState } from 'react';
import { z } from 'zod';
import Link from 'next/link';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { publicApi } from '@/lib/api';
import { ApiError } from '@/lib/problem';

const verifyEmailSchema = z.strictObject({
  token: z.string().min(1),
});

export default function VerifyEmailPage() {
  const [token, setToken] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      setToken(params.get('token') ?? '');
    }
  }, []);

  useEffect(() => {
    if (!token) {
      setErrorMsg('No verification token provided. Please check your email or request a new one.');
    }
  }, [token]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!token) {
      setErrorMsg('Missing verification token.');
      return;
    }
    setVerifying(true);
    try {
      await publicApi.post('/auth/verify-email', { token });
      setDone(true);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.userMessage : 'Unable to verify email.');
    } finally {
      setVerifying(false);
    }
  };

  if (done) {
    return (
      <div className="max-w-md mx-auto py-12">
        <h1 className="font-display text-4xl">Email verified</h1>
        <p className="mt-2 text-ink-soft">Your email address has been verified. You can now sign in.</p>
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
      <h1 className="font-display text-4xl">Verify email</h1>
      <p className="mt-2 text-ink-soft">Enter the verification token from your email.</p>

      {errorMsg && (
        <Alert tone="danger" className="mt-6">
          {errorMsg}
        </Alert>
      )}

      <form method="post" onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
        <Field label="Verification token" error={!token ? 'Missing token.' : undefined}>
          {({ id }) => (
            <Input
              id={id}
              autoFocus
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Paste your token here"
            />
          )}
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={verifying} disabled={verifying || !token}>
          {verifying ? 'Verifying…' : 'Verify email'}
        </Button>
      </form>

      <p className="mt-6 text-sm text-ink-soft">
        Already verified?{' '}
        <Link
          href="/login"
          className="font-medium text-ink underline underline-offset-4 hover:text-spruce dark:hover:text-signal"
        >
          Sign in
        </Link>
      </p>
      <p className="mt-2 text-sm text-ink-soft">
        Didn't receive a token?{' '}
        <Link
          href="/forgot-password"
          className="font-medium text-ink underline underline-offset-4 hover:text-spruce dark:hover:text-signal"
        >
          Request password reset
        </Link>
      </p>
    </div>
  );
}
