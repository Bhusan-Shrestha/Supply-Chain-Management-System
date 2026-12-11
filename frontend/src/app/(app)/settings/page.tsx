'use client';

import { useCallback, useState } from 'react';
import { z } from 'zod';
import { Key, Mail, Phone, Save, ShieldCheck } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { Sheet, SheetBody, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { RequireAuth } from '@/features/auth/guards';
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
  phone: z.string().trim().min(1, 'Enter your phone number').max(30, 'Phone number too long'),
});

function SettingsPageContent() {
  const user = useUser();
  const { login } = useAuth();
  const [activeTab, setActiveTab] = useState<'password' | 'profile'>('profile');
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const passwordFormSchema = changePasswordSchema;
  const profileFormSchema = profileSchema;
  // Server-side field errors, keyed by input name, so the inputs can show them.
  const fieldErrors = failure?.fieldErrors() ?? {};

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
      // Log out after password change since all sessions are revoked
      setTimeout(() => {
        // We can't directly call logout from here without useAuth logout,
        // but the backend revokes all sessions, so next API call will 401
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
        phone: values.phone,
      });
      setSuccess('Profile updated successfully.');
      // Refresh user data
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else setFailure(new ApiError({ status: 0, code: 'unknown', title: 'Unable to update profile' }));
    } finally {
      setLoading(false);
    }
  }, []);

  return (
    <div>
      <PageHeader
        title="Settings"
        description="Manage your account password, email, and phone number."
      />

      <div className="grid gap-6 lg:grid-cols-4">
        {/* Tabs */}
        <div className="lg:col-span-1">
          <div className="flex flex-col gap-1">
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
        </div>

        {/* Content */}
        <div className="lg:col-span-3">
          {activeTab === 'password' ? (
            <div className="rounded-sm border border-rail bg-surface p-6">
              <SheetHeader className="pb-4 border-b border-rail">
                <SheetTitle>Change Password</SheetTitle>
                <p className="text-sm text-ink-soft">
                  Enter your current password and a new password to secure your account.
                </p>
              </SheetHeader>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const fd = new FormData(e.currentTarget);
                  void onChangePassword({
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
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary">Cancel</Button>
                  <Button type="submit" loading={loading}>
                    <Save className="mr-2 size-4" /> Change password
                  </Button>
                </SheetFooter>
              </form>
            </div>
          ) : (
            <div className="rounded-sm border border-rail bg-surface p-6">
              <SheetHeader className="pb-4 border-b border-rail">
                <SheetTitle>Profile</SheetTitle>
                <p className="text-sm text-ink-soft">
                  Update your name, email, and phone number.
                </p>
              </SheetHeader>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const fd = new FormData(e.currentTarget);
                  void onUpdateProfile({
                    name: fd.get('name') as string,
                    email: fd.get('email') as string,
                    phone: fd.get('phone') as string,
                  });
                }}
                noValidate
                className="space-y-4"
              >
                {failure && <Alert tone="danger">{failure.userMessage}</Alert>}
                {success && <Alert tone="success">{success}</Alert>}
                <Field label="Full Name" error={fieldErrors.name}>
                  {(c) => <Input {...c} name="name" defaultValue={user.name} placeholder="e.g. Sita Sharma" required />}
                </Field>
                <Field label="Email Address" error={fieldErrors.email}>
                  {(c) => <Input {...c} type="email" name="email" defaultValue={user.email} placeholder="you@example.com" required />}
                </Field>
                <Field label="Phone Number" error={fieldErrors.phone}>
                  {(c) => (
                    <Input {...c} type="tel" name="phone" defaultValue={user.phone ?? ''} placeholder="+977 98xxxxxxxx" required />
                  )}
                </Field>
                <p className="text-xs text-ink-soft">
                  Changing your email may require re-verification. Changing your password will sign you out of all devices.
                </p>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary">Cancel</Button>
                  <Button type="submit" loading={loading}>
                    <Save className="mr-2 size-4" /> Save changes
                  </Button>
                </SheetFooter>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <RequireAuth>
      <SettingsPageContent />
    </RequireAuth>
  );
}
