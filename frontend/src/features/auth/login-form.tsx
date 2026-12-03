'use client';

import { zodResolver } from '@/lib/zod-resolver';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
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
import { ApiError } from '@/lib/problem';
import { safeNextPath } from '@/lib/safe-next';
import { useAuth } from '@/providers/auth';

type Input = z.input<typeof loginRequestSchema>;

export function LoginForm() {
  const { login, verifyTwoFactorLogin } = useAuth();
  const router = useRouter();
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [twoFactorChallenge, setTwoFactorChallenge] = useState<string | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [twoFactorSubmitting, setTwoFactorSubmitting] = useState(false);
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

  const onSubmit = handleSubmit(async (values) => {
    setFailure(null);
    try {
      const result = await login(values.email, values.password, values.rememberMe);
      if (result.status === '2fa_required') {
        setTwoFactorChallenge(result.challenge);
        return;
      }
      finishSignIn(values.email, values.rememberMe);
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      setFailure(err);
    }
  });

  const onVerifyTwoFactor = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!twoFactorChallenge) return;
    setFailure(null);
    setTwoFactorSubmitting(true);
    try {
      await verifyTwoFactorLogin(twoFactorChallenge, twoFactorCode);
      finishSignIn(getValues('email'), getValues('rememberMe'));
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      setFailure(err);
    } finally {
      setTwoFactorSubmitting(false);
    }
  };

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

      {failure && (
        <Alert
          tone="danger"
          className="mt-6"
          reference={failure.status === 0 || failure.status >= 500 ? failure.requestId : undefined}
        >
          {failure.userMessage}
        </Alert>
      )}

      {twoFactorChallenge ? (
        <form method="post" onSubmit={onVerifyTwoFactor} className="mt-6 space-y-4">
          <p className="text-sm text-ink-soft">
            Enter the current six-digit code from your authenticator app.
          </p>
          <Field label="Authenticator code">
            {(c) => (
              <Input
                {...c}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                autoFocus
                required
                value={twoFactorCode}
                onChange={(event) => setTwoFactorCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              />
            )}
          </Field>
          <Button
            type="submit"
            size="lg"
            className="w-full"
            loading={twoFactorSubmitting}
            disabled={twoFactorCode.length !== 6}
          >
            {twoFactorSubmitting ? 'Verifying code' : 'Verify code'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="w-full"
            onClick={() => {
              setTwoFactorChallenge(null);
              setTwoFactorCode('');
            }}
          >
            Back to sign in
          </Button>
        </form>
      ) : (
        <form method="post" onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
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
      )}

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
