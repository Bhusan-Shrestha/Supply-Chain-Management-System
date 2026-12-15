'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { publicApi } from '@/lib/api';
import { ApiError } from '@/lib/problem';

export default function VerifyEmailPage() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'verify' | 'resend' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [known, setKnown] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const given = params.get('email') ?? '';
    setEmail(given);
    setKnown(Boolean(given));
    if (params.get('sent') === '0') setErrorMsg('You are registered, but the email could not be sent. Press “Send a new code”.');
  }, []);

  const send = async (action: 'verify' | 'resend') => {
    setErrorMsg(null);
    setNotice(null);
    setBusy(action);
    try {
      if (action === 'verify') {
        await publicApi.post('/auth/verify-email', { email, code });
        setDone(true);
      } else {
        await publicApi.post('/auth/request-verify-email', { email });
        setCode('');
        setNotice('A new code is on its way. The earlier one no longer works.');
      }
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.userMessage : 'Something went wrong. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  if (done) {
    return (
      <div className="mx-auto max-w-md py-12">
        <h1 className="font-display text-4xl">Email verified</h1>
        <p className="mt-2 text-ink-soft">Your email address has been verified. You can now sign in.</p>
        <Button asChild size="lg" className="mt-8 w-full">
          <Link href="/login">Sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md py-12">
      <h1 className="font-display text-4xl">Verify email</h1>
      <p className="mt-2 break-words text-ink-soft">
        Enter the 6-digit code we emailed {known ? <strong className="text-ink">{email}</strong> : 'you'}. It lasts one hour.{' '}
        {known && (
          <button type="button" className="font-medium text-ink underline underline-offset-4 hover:text-signal" onClick={() => setKnown(false)}>
            Change email
          </button>
        )}
      </p>

      {errorMsg && (
        <Alert tone="danger" className="mt-6">
          {errorMsg}
        </Alert>
      )}
      {notice && (
        <Alert tone="success" className="mt-6">
          {notice}
        </Alert>
      )}

      <form
        method="post"
        noValidate
        className="mt-6 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void send('verify');
        }}
      >
        {!known && (
          <Field label="Email address">
            {({ id }) => (
              <Input id={id} type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            )}
          </Field>
        )}
        <Field label="Code">
          {({ id }) => (
            <Input
              id={id}
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              className="text-center font-mono text-2xl tracking-[0.5em]"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
            />
          )}
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={busy === 'verify'} disabled={busy !== null || !email || code.length !== 6}>
          Verify email
        </Button>
        <Button type="button" variant="secondary" className="w-full" loading={busy === 'resend'} disabled={busy !== null || !email} onClick={() => void send('resend')}>
          Send a new code
        </Button>
      </form>

      <p className="mt-6 text-sm text-ink-soft">
        Already verified?{' '}
        <Link href="/login" className="font-medium text-ink underline underline-offset-4 hover:text-signal">
          Sign in
        </Link>
      </p>
    </div>
  );
}
