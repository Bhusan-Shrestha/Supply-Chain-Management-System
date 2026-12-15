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
import { GoogleButton } from '@/features/auth/google-button';
import { ApiError } from '@/lib/problem';
import { safeNextPath } from '@/lib/safe-next';
import { useAuth } from '@/providers/auth';

type Input = z.input<typeof loginRequestSchema>;

export function LoginForm() {
  const { login, loginWithGoogle } = useAuth();
  const router = useRouter();
  const [failure, setFailure] = useState<ApiError | null>(null);
  const nextPath =
    typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('next');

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
      await login(values.email, values.password, values.rememberMe);
      finishSignIn(values.email, values.rememberMe);
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      setFailure(err);
    }
  });

  const onGoogle = async (credential: string) => {
    setFailure(null);
    try {
      const rememberMe = getValues('rememberMe');
      await loginWithGoogle(credential, rememberMe);
      router.replace(safeNextPath(nextPath));
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      setFailure(err);
    }
  };

  const isEmailNotVerified = failure?.code === 'email_not_verified';

  return (
    <div>
      <h1 className="font-display text-4xl">Sign in</h1>
      <p className="mt-2 text-ink-soft">
        Use the account your organization set up for you.
      </p>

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
          <Button asChild variant="secondary" className="mt-3 w-full">
            <Link href={`/verify-email?email=${encodeURIComponent(getValues('email'))}` as never}>Enter verification code</Link>
          </Button>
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
          <p className="-mt-2 text-right text-sm">
            <Link href="/forgot-password" className="font-medium text-ink underline underline-offset-4 hover:text-signal">
              Forgot password?
            </Link>
          </p>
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

      <div className="mt-4">
        <GoogleButton
          className="before:text-sm before:text-ink-soft before:content-['or']"
          onCredential={(credential) => void onGoogle(credential)}
        />
      </div>

      <p className="mt-6 text-sm text-ink-soft">
        New to SCMS?{' '}
        <Link
          href="/register"
          className="font-medium text-ink underline underline-offset-4 hover:text-signal"
        >
          Create an account
        </Link>
      </p>

    </div>
  );
}
