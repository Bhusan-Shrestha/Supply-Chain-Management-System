'use client';

import { useCallback, useState } from 'react';
import { z } from 'zod';
import { Key, Mail, Phone, Save } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { api } from '@/lib/api';
import { ApiError } from '@/lib/problem';
import { useAuth, useUser } from '@/providers/auth';

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password'),
  newPassword: z.string().min(10, 'New password must be at least 10 characters').max(128),
  confirmPassword: z.string(),
}).refine((data) => data.newPassword === data.confirmPassword, {
  message: "Passwords don't match",
  path: ['confirmPassword'],
});

const profileSchema = z.object({
  name: z.string().min(1, 'Enter your name').max(120),
  email: z.string().email('Enter a valid email'),
  phone: z.string().min(10, 'Phone number is required').max(30),
});

export default function AccountPage() {
  const user = useUser();
  const { login } = useAuth();
  const [activeTab, setActiveTab] = useState<'password' | 'profile'>('profile');
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const onChangePassword = useCallback(async (values: z.infer<typeof changePasswordSchema>) => {
    setFailure(null);
    setSuccess(null);
    setLoading(true);
    try {
      await api.post('/me/password', {
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      setSuccess('Password changed successfully. Please sign in again on all devices.');
      setTimeout(() => {
        // Sessions revoked by backend
      }, 1000);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else setFailure(new ApiError({ status: 0, code: 'unknown', title: 'Unable to change password' }));
    } finally {
      setLoading(false);
    }
  }, []);

  const onUpdateProfile = useCallback(async (values: z.infer<typeof profileSchema>) => {
    setFailure(null);
    setSuccess(null);
    setLoading(true);
    try {
      await api.put('/me', {
        name: values.name,
        email: values.email,
        phone: values.phone ?? null,
      });
      setSuccess('Profile updated successfully.');
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else setFailure(new ApiError({ status: 0, code: 'unknown', title: 'Unable to update profile' }));
    } finally {
      setLoading(false);
    }
  }, [user.id]);

  return (
    <>
      <PageHeader title="Account" description="Manage your account details." />

      <div className="grid gap-6 lg:grid-cols-4">
        {/* Left column - Profile info */}
        <div className="lg:col-span-1">
          <div className="rounded-sm border border-rail bg-surface p-6">
            <h3 className="mb-4 text-sm font-semibold text-ink">Profile</h3>
            <dl className="divide-y divide-rail space-y-4">
              <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
                <dt className="text-sm text-ink-soft">Name</dt>
                <dd className="text-sm font-medium text-ink">{user.name}</dd>
              </div>
              <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
                <dt className="text-sm text-ink-soft">Email</dt>
                <dd className="text-sm font-medium text-ink">{user.email}</dd>
              </div>
              {user.phone && (
                <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
                  <dt className="text-sm text-ink-soft">Phone</dt>
                  <dd className="text-sm font-medium text-ink">{user.phone}</dd>
                </div>
              )}
              <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
                <dt className="text-sm text-ink-soft">Role</dt>
                <dd className="text-sm font-medium text-ink">{user.kind}</dd>
              </div>
              {user.organization && (
                <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
                  <dt className="text-sm text-ink-soft">Organization</dt>
                  <dd className="text-sm font-medium text-ink">{user.organization.name}</dd>
                </div>
              )}
            </dl>
          </div>
        </div>

        {/* Right column - Settings tabs */}
        <div className="lg:col-span-3">
          <div className="flex flex-col gap-1 mb-6">
            <Button
              variant={activeTab === 'profile' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setActiveTab('profile')}
              className="w-full text-left"
            >
              <ShieldCheck className="mr-2 size-4" /> Profile
            </Button>
            <Button
              variant={activeTab === 'password' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setActiveTab('password')}
              className="w-full text-left"
            >
              <Key className="mr-2 size-4" /> Change Password
            </Button>
          </div>

          {activeTab === 'password' ? (
            <div className="rounded-sm border border-rail bg-surface p-6">
              <h3 className="mb-3 text-sm font-semibold text-ink">Change Password</h3>
              <p className="mb-4 text-xs text-ink-soft">
                Enter your current password and a new password to secure your account.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const fd = new FormData(e.currentTarget);
                  onChangePassword({
                    currentPassword: fd.get('currentPassword') as string,
                    newPassword: fd.get('newPassword') as string,
                    confirmPassword: fd.get('confirmPassword') as string,
                  });
                }}
                noValidate
                className="space-y-4"
              >
                {failure && <Alert tone="danger">{failure.userMessage}</Alert>}
                {success && <Alert tone="success">{success}</Alert>}
                <Field label="Current Password" error={failure?.code === 'invalid_current_password' ? 'Current password is incorrect' : undefined}>
                  {(c) => <PasswordInput {...c} name="currentPassword" placeholder="Current password" required />}
                </Field>
                <Field label="New Password">
                  {(c) => <PasswordInput {...c} name="newPassword" placeholder="At least 10 characters" required />}
                </Field>
                <Field label="Confirm New Password">
                  {(c) => <PasswordInput {...c} name="confirmPassword" placeholder="Confirm your new password" required />}
                </Field>
                <div className="flex justify-end gap-3">
                  <Button type="button" variant="secondary">Cancel</Button>
                  <Button type="submit" loading={loading}>
                    <Save className="mr-2 size-4" /> Change password
                  </Button>
                </div>
              </form>
            </div>
          ) : (
            <div className="rounded-sm border border-rail bg-surface p-6">
              <h3 className="mb-3 text-sm font-semibold text-ink">Profile</h3>
              <p className="mb-4 text-xs text-ink-soft">
                Update your name, email, and phone number.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const fd = new FormData(e.currentTarget);
                  onUpdateProfile({
                    name: fd.get('name') as string,
                    email: fd.get('email') as string,
                    phone: fd.get('phone') as string || undefined,
                  });
                }}
                noValidate
                className="space-y-4"
              >
                {failure && <Alert tone="danger">{failure.userMessage}</Alert>}
                {success && <Alert tone="success">{success}</Alert>}
                <Field label="Full Name">
                  {(c) => <Input {...c} name="name" defaultValue={user.name} placeholder="e.g. Sita Sharma" required />}
                </Field>
                <Field label="Email Address">
                  {(c) => <Input {...c} type="email" name="email" defaultValue={user.email} placeholder="you@example.com" required />}
                </Field>
                <Field label="Phone Number">
                  {(c) => (
                    <Input {...c} type="tel" name="phone" defaultValue={user.phone ?? ''} placeholder="+977 98xxxxxxxx" required />
                  )}
                </Field>
                <p className="text-xs text-ink-soft">
                  Changing your email may require re-verification. Changing your password will sign you out of all devices.
                </p>
                <div className="flex justify-end gap-3">
                  <Button type="button" variant="secondary">Cancel</Button>
                  <Button type="submit" loading={loading}>
                    <Save className="mr-2 size-4" /> Save changes
                  </Button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
