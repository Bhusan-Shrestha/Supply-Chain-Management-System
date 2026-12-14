'use client';

import { useState } from 'react';
import { z } from 'zod';
import { KeyRound, Save, UserRound } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PasswordInput, PasswordRequirements } from '@/components/ui/password-input';
import { Sheet } from '@/components/ui/sheet';
import { DeleteAccount } from '@/features/auth/delete-account';
import { api, publicApi } from '@/lib/api';
import { cn } from '@/lib/cn';
import { ORG_TYPE_LABEL, ROLE_LABEL } from '@/lib/labels';
import { ApiError } from '@/lib/problem';
import { useAuth, useUser } from '@/providers/auth';

const profileSchema = z.object({
  name: z.string().trim().min(1, 'Enter your name').max(120),
  email: z.string().trim().email('Enter a valid email'),
  phone: z.string().trim().min(1, 'Enter your phone number').max(30),
});

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: z.string().min(10, 'New password must be at least 10 characters').max(128),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords don't match",
    path: ['confirmPassword'],
  });

type Tab = 'profile' | 'password';

function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form');
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

export default function AccountPage() {
  const user = useUser();
  const { logout, refresh } = useAuth();
  const [tab, setTab] = useState<Tab>('profile');
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [phone, setPhone] = useState(user.phone ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const initials = user.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  const resetProfile = () => {
    setName(user.name);
    setEmail(user.email);
    setPhone(user.phone ?? '');
    setErrors({});
    setFailure(null);
    setSuccess(null);
  };

  const resetPassword = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setErrors({});
    setFailure(null);
    setSuccess(null);
  };

  const switchTab = (next: Tab) => {
    setTab(next);
    setErrors({});
    setFailure(null);
    setSuccess(null);
  };

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrors({});
    setFailure(null);
    setSuccess(null);

    const parsed = profileSchema.safeParse({ name, email, phone });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }

    const emailChanged = parsed.data.email.toLowerCase() !== user.email.toLowerCase();
    if (emailChanged && !currentPassword) {
      setErrors({ currentPassword: 'Enter your current password to change your email' });
      return;
    }

    setSavingProfile(true);
    try {
      await api.put('/me', {
        name: parsed.data.name,
        email: parsed.data.email,
        phone: parsed.data.phone,
        ...(emailChanged && { currentPassword }),
      });
      setCurrentPassword('');
      await refresh();
      setSuccess('Your profile has been updated.');
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else setFailure(new ApiError({ status: 0, code: 'unknown', title: 'Unable to update profile' }));
    } finally {
      setSavingProfile(false);
    }
  };

  const [sendingReset, setSendingReset] = useState(false);
  const sendReset = async () => {
    if (!user) return;
    setFailure(null);
    setSendingReset(true);
    try {
      await publicApi.post('/auth/forgot-password', { email: user.email });
      setSuccess(`We emailed a reset link to ${user.email}. It works once, for one hour.`);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    } finally {
      setSendingReset(false);
    }
  };

  const savePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrors({});
    setFailure(null);
    setSuccess(null);

    const parsed = passwordSchema.safeParse({ currentPassword, newPassword, confirmPassword });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }

    setSavingPassword(true);
    try {
      await api.post('/me/password', {
        currentPassword: parsed.data.currentPassword,
        newPassword: parsed.data.newPassword,
      });
      setSuccess('Password changed. Signing you out of all devices...');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      window.setTimeout(() => void logout(), 1200);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else setFailure(new ApiError({ status: 0, code: 'unknown', title: 'Unable to change password' }));
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Account"
        description="Manage your profile details and sign-in security."
      />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Sheet className="p-6">
          <div className="flex items-center gap-4">
            <span className="grid size-14 shrink-0 place-items-center rounded-full bg-signal font-display text-lg text-signal-ink">
              {initials || 'U'}
            </span>
            <div className="min-w-0">
              <p className="truncate font-display text-xl text-ink">{user.name}</p>
              <p className="mt-0.5 break-words text-sm text-ink-soft">{user.email}</p>
            </div>
          </div>

          <dl className="mt-6 space-y-4 border-t border-rail pt-6 text-sm">
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-ink-soft">Role</dt>
              <dd className="text-right font-medium text-ink">
                {ROLE_LABEL[user.kind] ?? user.kind}
              </dd>
            </div>
            {user.organization && (
              <>
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="shrink-0 text-ink-soft">Organization</dt>
                  <dd className="text-right font-medium text-ink">{user.organization.name}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="shrink-0 text-ink-soft">Organization type</dt>
                  <dd className="text-right font-medium text-ink">
                    {ORG_TYPE_LABEL[user.organization.type] ?? user.organization.type}
                  </dd>
                </div>
              </>
            )}
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-ink-soft">Phone</dt>
              <dd className="text-right font-medium text-ink">{user.phone ?? 'Not added'}</dd>
            </div>
          </dl>
        </Sheet>

        <Sheet>
          <div
            role="tablist"
            aria-label="Account settings"
            className="flex gap-6 border-b border-rail px-6 pt-4"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'profile'}
              onClick={() => switchTab('profile')}
              className={cn(
                '-mb-px flex items-center gap-2 border-b-2 px-1 pb-3 text-sm font-medium transition-colors',
                tab === 'profile'
                  ? 'border-signal text-ink'
                  : 'border-transparent text-ink-soft hover:text-ink',
              )}
            >
              <UserRound className="size-4" aria-hidden /> Profile
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'password'}
              onClick={() => switchTab('password')}
              className={cn(
                '-mb-px flex items-center gap-2 border-b-2 px-1 pb-3 text-sm font-medium transition-colors',
                tab === 'password'
                  ? 'border-signal text-ink'
                  : 'border-transparent text-ink-soft hover:text-ink',
              )}
            >
              <KeyRound className="size-4" aria-hidden /> Password
            </button>
          </div>

          <div className="p-6">
            {failure && (
              <Alert
                tone="danger"
                className="mb-5"
                reference={
                  failure.status === 0 || failure.status >= 500 ? failure.requestId : undefined
                }
              >
                {failure.userMessage}
              </Alert>
            )}
            {success && (
              <Alert tone="success" className="mb-5">
                {success}
              </Alert>
            )}

            {tab === 'profile' ? (
              <form onSubmit={saveProfile} noValidate className="space-y-5">
                <div>
                  <h2 className="font-display text-xl text-ink">Profile details</h2>
                  <p className="mt-1 text-sm text-ink-soft">
                    This is how you appear to your organization.
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Full name" error={errors.name}>
                    {(c) => (
                      <Input
                        {...c}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        autoComplete="name"
                      />
                    )}
                  </Field>
                  <Field label="Phone number" error={errors.phone}>
                    {(c) => (
                      <Input
                        {...c}
                        type="tel"
                        inputMode="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+977 98xxxxxxxx"
                        autoComplete="tel"
                      />
                    )}
                  </Field>
                </div>

                <Field
                  label="Email address"
                  hint="Changing your email changes how you sign in."
                  error={errors.email}
                >
                  {(c) => (
                    <Input
                      {...c}
                      type="email"
                      inputMode="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="email"
                    />
                  )}
                </Field>

                {email.trim().toLowerCase() !== user.email.toLowerCase() && (
                  <Field label="Current password" error={errors.currentPassword}>
                    {(c) => (
                      <PasswordInput
                        {...c}
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        autoComplete="current-password"
                      />
                    )}
                  </Field>
                )}

                <div className="flex flex-col-reverse gap-3 border-t border-rail pt-5 sm:flex-row sm:justify-end">
                  <Button type="button" variant="secondary" onClick={resetProfile}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={savingProfile}>
                    <Save className="size-4" aria-hidden /> Save changes
                  </Button>
                </div>
              </form>
            ) : (
              <form onSubmit={savePassword} noValidate className="space-y-5">
                <div>
                  <h2 className="font-display text-xl text-ink">Change password</h2>
                  <p className="mt-1 text-sm text-ink-soft">
                    Changing your password signs you out of every device. If you signed up with Google,
                    use “Forgot password?” below to set one.
                  </p>
                </div>

                <Field label="Current password" error={errors.currentPassword}>
                  {(c) => (
                    <PasswordInput
                      {...c}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      autoComplete="current-password"
                    />
                  )}
                </Field>

                <div>
                  <Field label="New password" error={errors.newPassword}>
                    {(c) => (
                      <PasswordInput
                        {...c}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        autoComplete="new-password"
                      />
                    )}
                  </Field>
                  <PasswordRequirements value={newPassword} />
                </div>

                <Field label="Repeat new password" error={errors.confirmPassword}>
                  {(c) => (
                    <PasswordInput
                      {...c}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      autoComplete="new-password"
                    />
                  )}
                </Field>

                <div className="flex flex-col-reverse gap-3 border-t border-rail pt-5 sm:flex-row sm:justify-end">
                  <Button type="button" variant="ghost" className="sm:mr-auto" loading={sendingReset} onClick={() => void sendReset()}>
                    Forgot password?
                  </Button>
                  <Button type="button" variant="secondary" onClick={resetPassword}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={savingPassword}>
                    <KeyRound className="size-4" aria-hidden /> Change password
                  </Button>
                </div>
              </form>
            )}
          </div>
        </Sheet>
      </div>

      <DeleteAccount />
    </>
  );
}
