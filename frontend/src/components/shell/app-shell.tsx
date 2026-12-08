'use client';

import type { ReactNode } from 'react';
import { useAuth, useUser } from '@/providers/auth';
import { AppSkeleton } from '@/features/auth/guards';
import { MobileNav } from './mobile-nav';
import { Sidebar } from './sidebar';
import { ThemeMenu } from './theme-menu';
import { UserMenu } from './user-menu';
import { NotificationMenu } from './notification-menu';

/** Inner shell that requires authentication — only rendered when signed in. */
function AppShellInner({ children }: { children: ReactNode }) {
  const user = useUser();
  return (
    <div className="md:grid md:grid-cols-[17rem_1fr]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-sm focus:bg-signal focus:px-4 focus:py-2 focus:font-medium focus:text-signal-ink"
      >
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-dvh md:block">
        <Sidebar user={user} />
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-rail bg-paper/90 px-3 backdrop-blur md:px-8">
          <MobileNav user={user} />
          <div className="ml-auto flex items-center gap-3">
            <ThemeMenu />
            <NotificationMenu />
            <UserMenu user={user} />
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-[1200px] px-4 py-8 md:px-8 md:py-10">
          {children}
        </main>
      </div>
    </div>
  );
}

/** Fixed sidebar on wide screens, a drawer on narrow ones, content on flat sheets. */
export function AppShell({ children }: { children: ReactNode }) {
  const { state } = useAuth();

  if (state.status !== 'authenticated') {
    return <AppSkeleton />;
  }

  return <AppShellInner>{children}</AppShellInner>;
}
