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
import { publicApi } from '@/lib/api';
import { ORG_TYPE_BLURB, ORG_TYPE_LABEL } from '@/lib/labels';
import { ApiError } from '@/lib/problem';
import { useDistricts, useLocalLevels } from '@/features/reference/use-reference';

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
    mode: 'onTouched',
  });
  const { register, handleSubmit, setValue, setError, watch, formState } = form;
  const { errors, isSubmitting } = formState;
  const orgErrors = errors.organization;
  const addressErrors = orgErrors?.address;

  const province = watch('organization.address.province');
  const districtId = watch('organization.address.districtId');
  const localLevelId = watch('organization.address.localLevelId');
  const districts = useDistricts(province);
  const localLevels = useLocalLevels(districtId || undefined);
  const selectedLevel = localLevels.data?.find((l) => l.id === localLevelId);

  const onSubmit = handleSubmit(
    async ({ organization, admin: { confirmPassword: _repeat, ...admin } }) => {
      setFailure(null);
      if (selectedLevel && organization.address.ward > selectedLevel.wardCount) {
        setError('organization.address.ward', {
          message: `${selectedLevel.name} has ${selectedLevel.wardCount} wards`,
        });
        return;
      }
      try {
        const res = await publicApi.post(
          '/auth/register/organization',
          { organization, admin },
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
        {done.emailDeliveryFailed ? (
          <>
            <p className="mt-3 text-ink-soft">
              Your organization registration was received, but we could not send the confirmation
              email to <strong className="text-ink">{done.email}</strong>. Please request a new
              verification email below.
            </p>
            <ResendVerifyEmail email={done.email} />
          </>
        ) : (
          <p className="mt-3 text-ink-soft">
            The platform team will review it. You can sign in once your organization is approved, and
            we will send a confirmation link to the administrator&apos;s email.
          </p>
        )}
        <Button asChild size="lg" className="mt-6">
          <Link href="/login">Back to sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <div>
      <h1 className="font-display text-4xl">Register your organization</h1>
      <p className="mt-2 text-ink-soft">
        You will be the administrator. After approval you can add your team and decide what each
        person can do.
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
                    setValue('organization.address.province', value as typeof PROVINCES[number]);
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
                  disabled={!districts.data || districts.isFetching}
                  value={watch('organization.address.districtId') || ''}
                  onValueChange={(value) => {
                    setValue('organization.address.districtId', value);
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

          {(districts.isError || localLevels.isError) && (
            <Alert tone="warning">
              <span>The list of places could not be loaded. </span>
              <button
                type="button"
                className="font-medium underline underline-offset-4"
                onClick={() =>
                  void (districts.isError ? districts.refetch() : localLevels.refetch())
                }
              >
                Try again
              </button>
            </Alert>
          )}

          <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
            <Field
              label="Municipality or rural municipality"
              error={addressErrors?.localLevelId?.message}
            >
              {(c) => (
                <Select
                  {...c}
                  disabled={!districtId || localLevels.isFetching}
                  value={watch('organization.address.localLevelId') || ''}
                  onValueChange={(value) => {
                    setValue('organization.address.localLevelId', value);
                    setValue('organization.address.ward', EMPTY);
                  }}
                >
                  <option value="">{localLevels.isFetching ? 'Loading' : 'Choose one'}</option>
                  {localLevels.data?.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field
              label="Ward"
              hint={selectedLevel ? `1 to ${selectedLevel.wardCount}` : undefined}
              error={addressErrors?.ward?.message}
            >
              {(c) => (
                <Input
                  {...c}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={selectedLevel?.wardCount ?? 40}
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
        </fieldset>

        <Button type="submit" size="lg" className="w-full sm:w-auto" loading={isSubmitting}>
          {isSubmitting ? 'Sending registration' : 'Send registration'}
        </Button>
      </form>

      <p className="mt-6 text-sm text-ink-soft">
        Already registered?{' '}
        <Link href="/login" className="font-medium text-ink underline underline-offset-4">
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
