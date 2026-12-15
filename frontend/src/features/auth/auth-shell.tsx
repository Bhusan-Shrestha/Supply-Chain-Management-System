import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Logo } from '@/components/ui/logo';
import { LegalLinks } from '@/features/legal/legal-links';
import { cn } from '@/lib/cn';

const STOPS = [
  {
    label: 'Manufacturer',
    text: 'Makes the goods. Sells to wholesalers and to other manufacturers.',
  },
  { label: 'Wholesaler', text: 'Buys in bulk and supplies retailers.' },
  { label: 'Retailer', text: 'Keeps the shelves stocked.' },
];

/**
 * Sign-in and sign-up frame. The panel on the left explains the product's supply chain scope.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative grid h-dvh overflow-hidden lg:grid-cols-[5fr_6fr]">
      <aside className="hidden min-h-0 flex-col border-r border-spruce-rail bg-spruce p-8 text-spruce-ink lg:flex 2xl:p-12">
        <Logo />
        <div className="my-auto max-w-md py-8 2xl:py-12">
          <h2 className="font-display text-4xl xl:text-5xl 2xl:text-6xl">
            Every order, tracked from manufacturer to retailer.
          </h2>
          <p className="mt-5 text-lg text-spruce-soft">
            Orders, stock, and shipments for the whole chain, in one place.
          </p>
          <ol className="relative mt-8 2xl:mt-12" aria-label="How goods move through SCMS">
            <span
              aria-hidden
              className="absolute bottom-3 left-[6px] top-3 border-l-2 border-dashed border-spruce-soft/50"
            />
            {STOPS.map((stop, i) => {
              const last = i === STOPS.length - 1;
              return (
                <li
                  key={stop.label}
                  className="relative pb-8 pl-9 last:pb-0"
                >
                  <span
                    aria-hidden
                    className={cn(
                      'absolute left-0 top-2 size-[14px] rounded-[2px] border-2',
                      last ? 'border-signal bg-signal' : 'border-spruce-ink bg-spruce',
                    )}
                  />
                  <p className="font-display text-2xl">{stop.label}</p>
                  <p className="text-spruce-soft">{stop.text}</p>
                </li>
              );
            })}
          </ol>
        </div>
      </aside>

      <main id="main" className="no-scrollbar flex min-h-0 flex-col overflow-y-auto">
        <header className="flex items-center justify-between px-6 py-5">
          <Link href="/" aria-label="SCMS home" className="lg:invisible">
            <Logo className="text-ink" />
          </Link>
          <Link href="/" className="flex items-center gap-1.5 text-sm font-medium text-ink-soft hover:text-ink">
            <ArrowLeft className="size-4" aria-hidden /> Back to home
          </Link>
        </header>
        <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-start px-6 pb-12 pt-4 lg:justify-center lg:py-12">
          {children}
        </div>
        <footer className="px-6 py-4 text-xs text-ink-faint">
          <LegalLinks />
        </footer>
      </main>
    </div>
  );
}
