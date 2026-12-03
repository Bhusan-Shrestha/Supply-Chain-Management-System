import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import Script from 'next/script';
import type { ReactNode } from 'react';
import { DemoBanner } from '@/components/shell/demo-banner';
import { Providers } from '@/providers';
import { THEME_SCRIPT } from '@/providers/theme';
import { Toaster } from '@/components/ui/toaster';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'SCMS', template: '%s · SCMS' },
  description:
    'Orders, stock, shipments and payments for manufacturers, wholesalers, retailers and customers.',
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fffafa' },
    { media: '(prefers-color-scheme: dark)', color: '#120309' },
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
        <DemoBanner />
        <Providers>{children}</Providers>
        <Toaster />
      </body>
    </html>
  );
}
