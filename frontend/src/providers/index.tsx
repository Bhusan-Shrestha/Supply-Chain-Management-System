'use client';

import type { ReactNode } from 'react';
import '@/lib/zod-messages';
import { AuthProvider } from './auth';
import { QueryProvider } from './query';
import { ThemeWatcher } from './theme';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryProvider>
      <AuthProvider>
        <ThemeWatcher />
        {children}
      </AuthProvider>
    </QueryProvider>
  );
}
