'use client';

import type { ReactNode } from 'react';
import '@/lib/zod-messages';
import { AuthProvider } from './auth';
import { QueryProvider } from './query';
import { ThemeProvider } from './theme';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryProvider>
      <AuthProvider>
        <ThemeProvider>{children}</ThemeProvider>
      </AuthProvider>
    </QueryProvider>
  );
}
