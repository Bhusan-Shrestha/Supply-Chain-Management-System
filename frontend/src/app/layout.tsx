import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import Script from 'next/script';
import type { ReactNode } from 'react';
import { Providers } from '@/providers';
import { THEME_SCRIPT } from '@/providers/theme';
import { ConfirmHost } from '@/components/ui/confirm';
import { Toaster } from '@/components/ui/toaster';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'SCMS', template: '%s · SCMS' },
  description:
    'Orders, stock, and shipments for manufacturers, wholesalers, and retailers.',
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7f9fc' },
    { media: '(prefers-color-scheme: dark)', color: '#0f1114' },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <Script id="theme-init" nonce={nonce} strategy="beforeInteractive">
          {THEME_SCRIPT}
        </Script>
      </head>
      <body>
        <Providers>{children}</Providers>
        <Toaster />
        <ConfirmHost />
      </body>
    </html>
  );
}
