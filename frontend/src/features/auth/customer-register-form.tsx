'use client';

import { zodResolver } from '@/lib/zod-resolver';
import { CircleCheck } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  accountFields,
  passwordContainsPersonalData,
  registrationResponseSchema,
} from '@scms/schemas';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PasswordInput, PasswordRequirements } from '@/components/ui/password-input';
import { publicApi } from '@/lib/api';
import { ApiError } from '@/lib/problem';

/** The shared account rules plus the repeat-password check, which only the form needs. */
export const customerFormSchema = accountFields
  .extend({ confirmPassword: z.string().min(1, 'Repeat your password') })
  .superRefine((v, ctx) => {
    if (v.password !== v.confirmPassword) {
      ctx.addIssue({
        code: 'custom',
        path: ['confirmPassword'],
        message: 'The passwords do not match',
      });
    }
    if (passwordContainsPersonalData(v.password, { email: v.email, name: v.name })) {
      ctx.addIssue({
        code: 'custom',
        path: ['password'],
        message: 'Do not use your name or email in your password',
      });
    }
  });

type Input = z.input<typeof customerFormSchema>;
type Output = z.output<typeof customerFormSchema>;

export function CustomerRegisterForm() {
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [done, setDone] = useState<{ email: string; verify: boolean; emailDeliveryFailed?: boolean } | null>(null);

  const form = useForm<Input, unknown, Output>({
    resolver: zodResolver(customerFormSchema),
    defaultValues: { name: '', email: '', mobile: '', password: '', confirmPassword: '' },
    mode: 'onTouched',
  });
  const { register, handleSubmit, setError, watch, formState } = form;
  const { errors, isSubmitting } = formState;

  const onSubmit = handleSubmit(async ({ confirmPassword: _repeat, ...body }) => {
    setFailure(null);
    try {
      const res = await publicApi.post('/auth/register/customer', body, registrationResponseSchema);
      setDone({ email: body.email, verify: res.emailVerificationRequired, emailDeliveryFailed: res.emailDeliveryFailed });
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      if (err.code === 'email_taken') {
        setError('email', {
          message: 'An account with this email already exists. Sign in instead.',
        });
        return;
      }
      for (const [field, message] of Object.entries(err.fieldErrors())) {
        if (field in body) setError(field as keyof Input, { message });
      }
      setFailure(err);
    }
  });

  if (done) {
    return (
      <div>
        <CircleCheck className="size-9 text-ok" aria-hidden />
        <h1 className="mt-4 font-display text-4xl">Your account is ready</h1>
        {done.verify && done.emailDeliveryFailed ? (
          <>
            <p className="mt-3 text-ink-soft">
              Your account was created, but we could not send the confirmation email to{' '}
              <strong className="text-ink">{done.email}</strong>. Please request a new verification
              email below.
            </p>
            <ResendVerifyEmail email={done.email} />
          </>
        ) : done.verify ? (
          <>
            <p className="mt-3 text-ink-soft">
              We sent a confirmation link to <strong className="text-ink">{done.email}</strong>.
              Open it to confirm your email, then sign in.
            </p>
          </>
        ) : (
          <p className="mt-3 text-ink-soft">You can sign in now.</p>
        )}
        <Button asChild size="lg" className="mt-6">
          <Link href="/login">Go to sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <div>
      <h1 className="font-display text-4xl">Create a customer account</h1>
      <p className="mt-2 text-ink-soft">Order from retailers and follow your deliveries.</p>

      {failure && (
        <Alert
          tone="danger"
          className="mt-6"
          reference={failure.status === 0 || failure.status >= 500 ? failure.requestId : undefined}
        >
          {failure.userMessage}
        </Alert>
      )}

      <form onSubmit={onSubmit} noValidate method="post" className="mt-6 space-y-4">
        <Field label="Full name" error={errors.name?.message}>
          {(c) => <Input {...c} autoComplete="name" autoFocus {...register('name')} />}
        </Field>
        <Field label="Email" error={errors.email?.message}>
          {(c) => (
            <Input
              {...c}
              type="email"
              inputMode="email"
              autoComplete="email"
              {...register('email')}
            />
          )}
        </Field>
        <Field
          label="Mobile number"
          hint="A Nepal mobile number, for example 98XXXXXXXX."
          error={errors.mobile?.message}
        >
          {(c) => (
            <Input
              {...c}
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              {...register('mobile')}
            />
          )}
        </Field>
        <Field label="Password" error={errors.password?.message}>
          {(c) => <PasswordInput {...c} autoComplete="new-password" {...register('password')} />}
        </Field>
        <PasswordRequirements value={watch('password')} />
        <Field label="Repeat password" error={errors.confirmPassword?.message}>
          {(c) => (
            <PasswordInput {...c} autoComplete="new-password" {...register('confirmPassword')} />
          )}
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
          {isSubmitting ? 'Creating account' : 'Create account'}
        </Button>
      </form>

      <p className="mt-6 text-sm text-ink-soft">
        Already have an account?{' '}
        <Link href="/login" className="font-medium text-ink underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </div>
  );
}

/** Small form to re-request a verification email for an address. */
function ResendVerifyEmail({ email }: { email: string }) {
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setSending(true);
    try {
      await publicApi.post('/auth/request-verify-email', { email });
      setSent(true);
    } catch (error) {
      setErr(error instanceof ApiError ? error.userMessage : 'Could not resend verification email.');
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <p className="mt-4 text-sm text-ok">
        A new verification email has been sent to <strong className="text-ink">{email}</strong>.
      </p>
    );
  }

  return (
    <>
      {err && (
        <Alert tone="danger" className="mt-3">
          {err}
        </Alert>
      )}
      <form onSubmit={onSubmit} className="mt-4 space-y-2" noValidate>
        <Button type="submit" size="sm" loading={sending} disabled={sending}>
          {sending ? 'Sending…' : 'Resend verification email'}
        </Button>
      </form>
    </>
  );
}
