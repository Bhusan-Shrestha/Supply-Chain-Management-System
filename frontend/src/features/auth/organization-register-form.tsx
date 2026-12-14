'use client';

import { zodResolver } from '@/lib/zod-resolver';
import { CircleCheck } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  ORG_TYPES,
  PROVINCES,
  accountFields,
  organizationDetailsFields,
  passwordContainsPersonalData,
  registrationResponseSchema,
} from '@scms/schemas';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PasswordInput, PasswordRequirements } from '@/components/ui/password-input';
import { Select } from '@/components/ui/select';
import { GoogleButton } from '@/features/auth/google-button';
import { publicApi } from '@/lib/api';
import { ORG_TYPE_BLURB, ORG_TYPE_LABEL } from '@/lib/labels';
import { ApiError } from '@/lib/problem';
import { useDistricts } from '@/features/reference/use-reference';

export const organizationFormSchema = z
  .strictObject({
    organization: organizationDetailsFields,
    admin: accountFields.extend({ confirmPassword: z.string().min(1, 'Repeat your password') }),
  })
  .superRefine(({ admin }, ctx) => {
    if (admin.password !== admin.confirmPassword) {
      ctx.addIssue({
        code: 'custom',
        path: ['admin', 'confirmPassword'],
        message: 'The passwords do not match',
      });
    }
    if (passwordContainsPersonalData(admin.password, { email: admin.email, name: admin.name })) {
      ctx.addIssue({
        code: 'custom',
        path: ['admin', 'password'],
        message: 'Do not use your name or email in your password',
      });
    }
  });

type Input = z.input<typeof organizationFormSchema>;
type Output = z.output<typeof organizationFormSchema>;

const EMPTY = '' as never;

export function OrganizationRegisterForm() {
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [googleCredential, setGoogleCredential] = useState<string | null>(null);
  const [done, setDone] = useState<{ email: string; emailDeliveryFailed?: boolean } | null>(null);

  const form = useForm<Input, unknown, Output>({
    resolver: zodResolver(organizationFormSchema),
    defaultValues: {
      organization: {
        name: '',
        type: EMPTY,
        panVat: '',
        mobile: '',
        address: {
          province: EMPTY,
          districtId: EMPTY,
          localLevelId: EMPTY,
          ward: EMPTY,
          tole: '',
          houseNo: '',
          landmark: '',
          postalCode: '',
        },
      },
      admin: { name: '', email: '', mobile: '', password: '', confirmPassword: '' },
    },
    // Nothing is judged before the first submit: empty boxes then each say “<label> is required”.
    mode: 'onSubmit',
  });
  const { register, handleSubmit, setValue, setError, watch, formState } = form;
  const { errors, isSubmitting } = formState;
  const orgErrors = errors.organization;
  const addressErrors = orgErrors?.address;

  const province = watch('organization.address.province');
  const districtId = watch('organization.address.districtId');
  const districts = useDistricts(province);

  const fillFromGoogle = (credential: string) => {
    // Only fills the form. The server verifies the token before trusting any of it.
    const payload = credential.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
    const { email, name } = JSON.parse(new TextDecoder().decode(bytes)) as { email: string; name?: string };
    setValue('admin.email', email);
    if (name) setValue('admin.name', name);
    // The server ignores this for Google accounts; it only satisfies the form's password rules.
    const filler = `Gg1!${crypto.randomUUID()}`;
    setValue('admin.password', filler);
    setValue('admin.confirmPassword', filler);
    setGoogleCredential(credential);
  };

  const onSubmit = handleSubmit(
    async ({ organization, admin: { confirmPassword: _repeat, ...admin } }) => {
      setFailure(null);
      try {
        const res = await publicApi.post(
          '/auth/register/organization',
          { organization, admin, ...(googleCredential && { googleCredential }) },
          registrationResponseSchema,
        );
        setDone({ email: admin.email, emailDeliveryFailed: res.emailDeliveryFailed });
      } catch (err) {
        if (!(err instanceof ApiError)) throw err;
        if (err.code === 'email_taken') {
          setError('admin.email', {
            message: 'An account with this email already exists. Sign in instead.',
          });
          return;
        }
        if (err.code === 'pan_vat_taken') {
          setError('organization.panVat', {
            message: 'An organization with this PAN or VAT number is already registered.',
          });
          return;
        }
        for (const [path, message] of Object.entries(err.fieldErrors()))
          setError(path as never, { message });
        setFailure(err);
      }
    },
  );

  if (done) {
    return (
      <div className="max-w-md">
        <CircleCheck className="size-9 text-ok" aria-hidden />
        <h1 className="mt-4 font-display text-4xl">We have your registration</h1>
        {googleCredential ? (
          <p className="mt-3 text-ink-soft">
            Your account is ready. Sign in with Google as <strong className="text-ink">{done.email}</strong>.
          </p>
        ) : done.emailDeliveryFailed ? (
          <>
            <p className="mt-3 text-ink-soft">
              Your organization registration was received, but we could not send the confirmation
              email to <strong className="text-ink">{done.email}</strong>. Please request a new
              code below.
            </p>
            <ResendVerifyEmail email={done.email} />
          </>
        ) : (
          <p className="mt-3 text-ink-soft">
            We emailed a 6-digit code to <strong className="text-ink">{done.email}</strong>. Enter it to
            verify your account, then sign in. The code lasts one hour.
          </p>
        )}
        <div className="mt-6 flex flex-wrap gap-3">
          {!googleCredential && (
            <Button asChild size="lg">
              <Link href={`/verify-email?email=${encodeURIComponent(done.email)}`}>Enter the code</Link>
            </Button>
          )}
          <Button asChild size="lg" variant={googleCredential ? 'primary' : 'secondary'}>
            <Link href="/login">Back to sign in</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <h1 className="font-display text-4xl">Register your organization</h1>
      <p className="mt-2 text-ink-soft">
        You will be the administrator. After you verify your email, you can add your team and
        decide what each person can do.
      </p>

      {failure && (
        <Alert
          tone="danger"
          className="mt-6"
          reference={failure.status === 0 || failure.status >= 500 ? failure.requestId : undefined}
        >
          {failure.userMessage}
        </Alert>
      )}

      <div className="mt-6">
        {googleCredential ? (
          <Alert tone="info">Google account connected. Fill in your organization below.</Alert>
        ) : (
          <GoogleButton text="signup_with" onCredential={fillFromGoogle} />
        )}
      </div>

      <form onSubmit={onSubmit} noValidate className="mt-8 space-y-10">
        <fieldset className="space-y-4">
          <legend className="font-display text-2xl">Organization</legend>

          <Field label="Organization name" error={orgErrors?.name?.message}>
            {(c) => (
              <Input
                {...c}
                autoComplete="organization"
                autoFocus
                {...register('organization.name')}
              />
            )}
          </Field>

          <div
            role="radiogroup"
            aria-labelledby="org-type-label"
            aria-invalid={orgErrors?.type ? true : undefined}
          >
            <p id="org-type-label" className="mb-1.5 text-sm font-medium">
              What does your organization do?
            </p>
            <div className="grid gap-2">
              {ORG_TYPES.map((type) => (
                <label
                  key={type}
                  className="flex cursor-pointer items-start gap-3 rounded-sm border border-rail-strong bg-surface p-3 hover:border-ink-faint has-[:checked]:border-ink has-[:checked]:bg-sunken has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--focus)]"
                >
                  <input
                    type="radio"
                    value={type}
                    required
                    data-label="Organization type"
                    className="mt-1 size-4 accent-[var(--spruce)] dark:accent-[var(--signal)]"
                    {...register('organization.type')}
                  />
                  <span>
                    <span className="block text-sm font-medium">{ORG_TYPE_LABEL[type]}</span>
                    <span className="block text-sm text-ink-soft">{ORG_TYPE_BLURB[type]}</span>
                  </span>
                </label>
              ))}
            </div>
            {orgErrors?.type && (
              <p className="mt-1.5 text-xs font-medium text-danger" aria-live="polite">
                {orgErrors.type.message}
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="PAN or VAT number" hint="9 digits." error={orgErrors?.panVat?.message}>
              {(c) => (
                <Input
                  {...c}
                  inputMode="numeric"
                  autoComplete="off"
                  {...register('organization.panVat')}
                />
              )}
            </Field>
            <Field
              label="Organization phone"
              hint="A Nepal mobile number."
              error={orgErrors?.mobile?.message}
            >
              {(c) => (
                <Input
                  {...c}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  {...register('organization.mobile')}
                />
              )}
            </Field>
          </div>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="font-display text-2xl">Address</legend>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Province" error={addressErrors?.province?.message}>
              {(c) => (
                <Select
                  {...c}
                  autoComplete="address-level1"
                  value={watch('organization.address.province') || ''}
                  onValueChange={(value) => {
                    setValue('organization.address.province', value as typeof PROVINCES[number], { shouldValidate: formState.isSubmitted });
                    setValue('organization.address.districtId', EMPTY);
                    setValue('organization.address.localLevelId', EMPTY);
                    setValue('organization.address.ward', EMPTY);
                  }}
                >
                  <option value="">Choose a province</option>
                  {PROVINCES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </Select>
              )}
            </Field>

            <Field label="District" error={addressErrors?.districtId?.message}>
              {(c) => (
                <Select
                  {...c}
                  disabled={districts.isFetching}
                  value={watch('organization.address.districtId') || ''}
                  onValueChange={(value) => {
                    setValue('organization.address.districtId', value, { shouldValidate: formState.isSubmitted });
                    setValue('organization.address.localLevelId', EMPTY);
                    setValue('organization.address.ward', EMPTY);
                  }}
                >
                  <option value="">
                    {districts.isFetching ? 'Loading districts' : 'Choose a district'}
                  </option>
                  {districts.data?.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>

          {districts.isError && (
            <Alert tone="warning">
              <span>The list of districts could not be loaded. </span>
              <button
                type="button"
                className="font-medium underline underline-offset-4"
                onClick={() => void districts.refetch()}
              >
                Try again
              </button>
            </Alert>
          )}

          <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
            <Field
              label="Municipality or rural municipality"
              hint="Type the name, e.g. Kathmandu Metropolitan City"
              error={addressErrors?.localLevelId?.message}
            >
              {(c) => (
                <Input
                  {...c}
                  autoComplete="address-level2"
                  {...register('organization.address.localLevelId')}
                />
              )}
            </Field>
            <Field
              label="Ward"
              hint="1 to 40"
              error={addressErrors?.ward?.message}
            >
              {(c) => (
                <Input
                  {...c}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={40}
                  {...register('organization.address.ward', { valueAsNumber: true })}
                />
              )}
            </Field>
          </div>

          <Field label="Tole or street" error={addressErrors?.tole?.message}>
            {(c) => (
              <Input
                {...c}
                autoComplete="address-line1"
                {...register('organization.address.tole')}
              />
            )}
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="House number" optional error={addressErrors?.houseNo?.message}>
              {(c) => (
                <Input
                  {...c}
                  {...register('organization.address.houseNo', { setValueAs: blankToUndefined })}
                />
              )}
            </Field>
            <Field
              label="Landmark"
              optional
              error={addressErrors?.landmark?.message}
              className="sm:col-span-1"
            >
              {(c) => (
                <Input
                  {...c}
                  {...register('organization.address.landmark', { setValueAs: blankToUndefined })}
                />
              )}
            </Field>
            <Field label="Postal code" optional error={addressErrors?.postalCode?.message}>
              {(c) => (
                <Input
                  {...c}
                  inputMode="numeric"
                  autoComplete="postal-code"
                  {...register('organization.address.postalCode', { setValueAs: blankToUndefined })}
                />
              )}
            </Field>
          </div>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="font-display text-2xl">Administrator</legend>
          <p className="text-sm text-ink-soft">
            The first person to sign in. They can add everyone else.
          </p>
          <Field label="Full name" error={errors.admin?.name?.message}>
            {(c) => <Input {...c} autoComplete="name" {...register('admin.name')} />}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Email" error={errors.admin?.email?.message}>
              {(c) => (
                <Input
                  {...c}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  readOnly={Boolean(googleCredential)}
                  {...register('admin.email')}
                />
              )}
            </Field>
            <Field label="Mobile number" error={errors.admin?.mobile?.message}>
              {(c) => (
                <Input
                  {...c}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  {...register('admin.mobile')}
                />
              )}
            </Field>
          </div>
          {!googleCredential && (
            <>
              <Field label="Password" error={errors.admin?.password?.message}>
                {(c) => (
                  <PasswordInput {...c} autoComplete="new-password" {...register('admin.password')} />
                )}
              </Field>
              <PasswordRequirements value={watch('admin.password')} />
              <Field label="Repeat password" error={errors.admin?.confirmPassword?.message}>
                {(c) => (
                  <PasswordInput
                    {...c}
                    autoComplete="new-password"
                    {...register('admin.confirmPassword')}
                  />
                )}
              </Field>
            </>
          )}
        </fieldset>

        <Button type="submit" size="lg" className="w-full sm:w-auto" loading={isSubmitting}>
          {isSubmitting ? 'Sending registration' : 'Send registration'}
        </Button>
      </form>

      <p className="mt-6 text-sm text-ink-soft">
        Already have an account?{' '}
        <Link
          href="/login"
          className="font-medium text-ink underline underline-offset-4 hover:text-signal"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}

/** Optional text fields are sent as missing, not as empty strings. */
function blankToUndefined(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

/** Small form to re-request a verification code for an address. */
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
      setErr(error instanceof ApiError ? error.userMessage : 'Could not send a new code.');
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <p className="mt-4 text-sm text-ok">
        A new code has been sent to <strong className="text-ink">{email}</strong>.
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
          {sending ? 'Sending…' : 'Send a new code'}
        </Button>
      </form>
    </>
  );
}
