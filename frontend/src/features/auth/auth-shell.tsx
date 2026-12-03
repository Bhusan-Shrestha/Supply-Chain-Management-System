import type { ReactNode } from 'react';
import { Logo } from '@/components/ui/logo';
import { cn } from '@/lib/cn';

const STOPS = [
  {
    label: 'Manufacturer',
    text: 'Makes the goods. Sells to wholesalers and to other manufacturers.',
  },
  { label: 'Wholesaler', text: 'Buys in bulk and supplies retailers.' },
  { label: 'Retailer', text: 'Keeps the shelves stocked and sells to customers.' },
  { label: 'Customer', text: 'Orders from any retailer and follows the delivery.' },
];

/**
 * Sign-in and sign-up frame. The panel on the left explains the product's supply chain scope.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:h-dvh lg:grid-cols-[5fr_6fr]">
      <aside className="hidden flex-col bg-spruce p-12 text-spruce-ink lg:flex xl:p-16">
        <Logo />
        <div className="my-auto max-w-md py-12">
          <h2 className="font-display text-5xl xl:text-6xl">
            Every order, tracked from manufacturer to customer.
          </h2>
          <p className="mt-5 text-lg text-spruce-soft">
            Orders, stock, shipments and payments for the whole chain, in one place.
          </p>
          <ol className="relative mt-12" aria-label="How goods move through SCMS">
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

      <main id="main" className="flex min-h-0 flex-col overflow-y-auto">
        <header className="px-6 py-5 lg:hidden">
          <Logo className="text-ink" />
        </header>
        <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-start px-6 pb-12 pt-4 lg:justify-center lg:py-12">
          {children}
        </div>
        <footer className="flex justify-center gap-4 px-6 pb-6 text-xs text-ink-faint">
          <a className="underline" href="/privacy">
            Privacy policy
          </a>
          <a className="underline" href="/terms">
            Terms and conditions
          </a>
        </footer>
      </main>
    </div>
  );
}
