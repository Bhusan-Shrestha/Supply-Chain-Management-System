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

const forgotPasswordSchema = z.strictObject({
  email: z.string().email('Enter a valid email address.'),
});

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!forgotPasswordSchema.safeParse({ email }).success) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    setSending(true);
    try {
      await publicApi.post('/auth/forgot-password', { email });
      setSent(true);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.userMessage : 'Unable to send reset link.');
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <div className="max-w-md mx-auto py-12">
        <h1 className="font-display text-4xl">Check your email</h1>
        <p className="mt-2 text-ink-soft">
          If an account exists for that email, we sent a password reset link. It expires shortly.
        </p>
        <Button
          asChild
          variant="secondary"
          className="mt-8 w-full"
        >
          <Link href="/login">Back to sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto py-12">
      <h1 className="font-display text-4xl">Forgot password</h1>
      <p className="mt-2 text-ink-soft">Enter your email and we’ll send a reset link.</p>

      {errorMsg && (
        <Alert tone="danger" className="mt-6">
          {errorMsg}
        </Alert>
      )}

      <form method="post" onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
        <Field label="Email" error={errorMsg ? 'Please enter a valid email address.' : undefined}>
          {({ id }) => (
            <Input
              id={id}
              type="email"
              inputMode="email"
              autoComplete="email"
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={sending} disabled={sending}>
          {sending ? 'Sending…' : 'Send reset link'}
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
