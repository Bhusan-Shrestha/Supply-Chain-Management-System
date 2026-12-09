'use client';

import { zodResolver } from '@/lib/zod-resolver';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { loginRequestSchema } from '@scms/schemas';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { env } from '@/lib/env';
import { MOCK_ACCOUNTS, MOCK_PASSWORD } from '@/lib/mock-accounts';
import { publicApi } from '@/lib/api';
import { ApiError } from '@/lib/problem';
import { safeNextPath } from '@/lib/safe-next';
import { useAuth } from '@/providers/auth';

type Input = z.input<typeof loginRequestSchema>;

export function LoginForm() {
  const { login } = useAuth();
  const router = useRouter();
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [resending, setResending] = useState(false);
  const [resendSent, setResendSent] = useState(false);
  const [resendError, setResendError] = useState<string | null>(null);
  const nextPath =
    typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('next');
  const signingInForMasterAdministration = nextPath === '/master-administrator';

  const form = useForm<Input, unknown>({
    resolver: zodResolver(loginRequestSchema),
    defaultValues: { email: '', password: '', rememberMe: false },
    mode: 'onTouched',
  });
  const { register, handleSubmit, setValue, getValues, formState } = form;
  const { errors, isSubmitting } = formState;

  const finishSignIn = (email: string, rememberMe?: boolean) => {
    try {
      if (rememberMe) {
        localStorage.setItem('scms_remembered_email', email);
      } else {
        localStorage.removeItem('scms_remembered_email');
      }
    } catch {
      // Ignore localStorage error
    }
    const next = new URLSearchParams(window.location.search).get('next');
    router.replace(safeNextPath(next));
  };

  useEffect(() => {
    try {
      const savedEmail = localStorage.getItem('scms_remembered_email');
      if (savedEmail) {
        setValue('email', savedEmail);
        setValue('rememberMe', true);
      }
    } catch {
      // Ignore if localStorage is inaccessible
    }
  }, [setValue]);

  const onResendVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setResendError(null);
    const email = getValues('email');
    if (!email) {
      setResendError('Please enter your email address.');
      return;
    }
    setResending(true);
    try {
      await publicApi.post('/auth/request-verify-email', { email });
      setResendSent(true);
    } catch (err) {
      setResendError(err instanceof ApiError ? err.userMessage : 'Unable to resend verification email.');
    } finally {
      setResending(false);
    }
  };

  const onSubmit = handleSubmit(async (values) => {
    setFailure(null);
    try {
      await login(values.email, values.password, values.rememberMe);
      finishSignIn(values.email, values.rememberMe);
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      setFailure(err);
    }
  });

  const isEmailNotVerified = failure?.code === 'email_not_verified';

  return (
    <div>
      <h1 className="font-display text-4xl">Sign in</h1>
      <p className="mt-2 text-ink-soft">
        Use the account your organization set up for you, or your customer account.
      </p>
      {signingInForMasterAdministration && (
        <Alert tone="info" className="mt-6">
          Sign in with the platform administrator account to review and accept organization registrations.
        </Alert>
      )}

      {failure && !isEmailNotVerified && (
        <Alert
          tone="danger"
          className="mt-6"
          reference={failure.status === 0 || failure.status >= 500 ? failure.requestId : undefined}
        >
          {failure.userMessage}
        </Alert>
      )}

      {isEmailNotVerified && (
        <>
          <Alert tone="warning" className="mt-6">
            {failure?.userMessage}
          </Alert>
          {resendSent ? (
            <p className="mt-4 text-sm text-ok">
              A new verification email has been sent to{' '}
              <strong className="text-ink">{getValues('email')}</strong>. Check your inbox.
            </p>
          ) : (
            <form onSubmit={onResendVerify} noValidate className="mt-4 space-y-2">
              <Field label="Email address" error={!getValues('email') ? 'Required to resend.' : undefined}>
                {({ id }) => (
                  <Input
                    id={id}
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    value={getValues('email')}
                    onChange={(e) => setValue('email', e.target.value)}
                    placeholder="you@example.com"
                  />
                )}
              </Field>
              {resendError && (
                <Alert tone="danger" className="mt-2">
                  {resendError}
                </Alert>
              )}
              <Button type="submit" size="sm" loading={resending} disabled={resending || !getValues('email')}>
                {resending ? 'Sending…' : 'Resend verification email'}
              </Button>
            </form>
          )}
        </>
      )}

      <form onSubmit={onSubmit} noValidate method="post" className="mt-6 space-y-4">
          <Field label="Email" error={errors.email?.message}>
            {(c) => (
              <Input
                {...c}
                type="email"
                inputMode="email"
                autoComplete="username"
                autoFocus
                {...register('email')}
              />
            )}
          </Field>
          <Field label="Password" error={errors.password?.message}>
            {(c) => (
              <PasswordInput {...c} autoComplete="current-password" {...register('password')} />
            )}
          </Field>
          <label htmlFor="rememberMe" className="flex items-center gap-2 text-sm text-ink-soft cursor-pointer">
            <input
              id="rememberMe"
              type="checkbox"
              className="size-4 accent-[var(--signal)]"
              {...register('rememberMe')}
            />
            <span>Remember me on this device</span>
          </label>
          <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
            {isSubmitting ? 'Signing in' : 'Sign in'}
          </Button>
        </form>

      <p className="mt-6 text-sm text-ink-soft">
        New to SCMS?{' '}
        <Link
          href="/register"
          className="font-medium text-ink underline underline-offset-4 hover:text-spruce dark:hover:text-signal"
        >
          Create an account
        </Link>
      </p>

      {env.mockAuth && (
        <section
          aria-label="Demo accounts"
          className="mt-8 rounded-sm border border-dashed border-rail-strong p-4"
        >
          <p className="text-sm font-medium">Demo accounts</p>
          <p className="mt-1 text-xs text-ink-soft">
            Mock sign-in for exploring the screens without a backend. Pick one to fill the form.
          </p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {MOCK_ACCOUNTS.map((a) => (
              <li key={a.email}>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setValue('email', a.email, { shouldValidate: true });
                    setValue('password', MOCK_PASSWORD, { shouldValidate: true });
                  }}
                >
                  {a.label}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
