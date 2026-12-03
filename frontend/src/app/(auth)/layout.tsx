import type { ReactNode } from 'react';
import { AuthShell } from '@/features/auth/auth-shell';
import { RedirectIfAuthenticated } from '@/features/auth/guards';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <RedirectIfAuthenticated>
      <AuthShell>{children}</AuthShell>
    </RedirectIfAuthenticated>
  );
}
