'use client';

import type { Route } from 'next';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import type { Permission } from '@scms/schemas';
import { ShieldAlert } from 'lucide-react';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { safeNextPath } from '@/lib/safe-next';
import { useAuth, useCan } from '@/providers/auth';

/** Shown while the session is restored, shaped like the app so nothing jumps when it arrives. */
export function AppSkeleton() {
  return (
    <div className="grid min-h-dvh md:grid-cols-[17rem_1fr]" role="status" aria-label="Loading">
      <div className="hidden bg-spruce p-5 md:block">
        <Skeleton className="h-7 w-24 bg-spruce-raised" />
        <Skeleton className="mt-8 h-9 w-full bg-spruce-raised" />
        <Skeleton className="mt-3 h-9 w-full bg-spruce-raised" />
        <Skeleton className="mt-3 h-9 w-full bg-spruce-raised" />
      </div>
      <div className="p-8">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="mt-6 h-40 w-full max-w-3xl" />
      </div>
    </div>
  );
}

/** Pages inside the app. Anonymous visitors go to sign-in and come back to where they were. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { state } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (state.status === 'anonymous') {
      router.replace(`/login?next=${encodeURIComponent(pathname)}` as Route);
    }
  }, [state.status, pathname, router]);

  if (state.status !== 'authenticated') return <AppSkeleton />;
  return children;
}

/** Sign-in and sign-up pages. A signed-in person has no business here. */
export function RedirectIfAuthenticated({ children }: { children: ReactNode }) {
  const { state } = useAuth();
  const router = useRouter();
  // A reset link must open even where someone is still signed in, for example from the Account page.
  const open = usePathname() === '/reset-password';

  useEffect(() => {
    if (state.status === 'authenticated' && !open) {
      const next = new URLSearchParams(window.location.search).get('next');
      router.replace(safeNextPath(next) as Route);
    }
  }, [state.status, router, open]);

  if (state.status === 'authenticated' && !open) return null;
  return children;
}

export function ForbiddenState() {
  return (
    <EmptyState icon={ShieldAlert} title="You do not have access to this page" className="py-16">
      Ask an administrator in your organization to add the permission, then reload.
    </EmptyState>
  );
}

/** Hides a whole page from people who lack every one of the permissions. */
export function RequirePermission({
  anyOf,
  children,
}: {
  anyOf: Permission[];
  children: ReactNode;
}) {
  const allowed = useCan(...anyOf);
  return allowed ? children : <ForbiddenState />;
}
