'use client';

import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { Alert } from '@/components/ui/alert';

const STEPS = ['Pending', 'Approved', 'Processing', 'Shipped', 'Received', 'Completed'] as const;
const STEP_HELP: Record<string, string> = {
  Payment: 'Not paid yet. The supplier sees the order after payment',
  Pending: 'Waiting for the supplier to accept',
  Approved: 'Accepted by the supplier',
  Processing: 'Being packed',
  Shipped: 'On its way',
  Received: 'Buyer confirmed receipt',
  Completed: 'Done',
};

/**
 * A line from Pending to Completed that fills as the order moves, ticking each step it passes.
 * While the first payment is still due, a Payment step comes first: the supplier cannot see the order yet.
 */
export function OrderProgress({ status, awaitingPayment = false }: { status: string; awaitingPayment?: boolean }) {
  const unpaid = awaitingPayment && status === 'Pending';
  const steps: readonly string[] = unpaid ? ['Payment', ...STEPS] : STEPS;
  const index = unpaid ? 0 : steps.indexOf(status);
  // Starts empty and moves to the real step after the first paint, so the line is seen travelling.
  const [reached, setReached] = useState(0);
  useEffect(() => {
    const frame = window.setTimeout(() => setReached(Math.max(0, index)), 80);
    return () => window.clearTimeout(frame);
  }, [index]);

  if (status === 'Rejected' || status === 'Cancelled') {
    return <Alert tone="danger">This order was {status.toLowerCase()}. Any reserved stock was released.</Alert>;
  }

  return (
    <div className="relative">
      {/* Runs between the centres of the first and last circles. */}
      <div aria-hidden className="absolute top-[14px] h-1 rounded-full bg-rail" style={{ left: `${50 / steps.length}%`, right: `${50 / steps.length}%` }}>
        <div className="h-full rounded-full bg-signal transition-[width] duration-1000 ease-out" style={{ width: `${(reached / (steps.length - 1)) * 100}%` }} />
      </div>
      <ol className="relative grid" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }} aria-label="Order progress">
        {steps.map((step, i) => {
          const done = i < reached || (status === 'Completed' && i === reached);
          const current = i === reached && !done;
          return (
            <li key={step} className="flex min-w-0 flex-col items-center gap-1.5 text-center" aria-current={i === index ? 'step' : undefined}>
              <span
                className={`grid size-8 place-items-center rounded-full border-2 text-xs font-semibold transition-colors duration-500 ${
                  done ? 'border-signal bg-signal text-signal-ink' : current ? 'border-signal bg-signal-soft text-signal ring-4 ring-signal-soft' : 'border-rail-strong bg-surface text-ink-faint'
                }`}
              >
                {done ? <Check className="size-4" aria-hidden /> : i + 1}
              </span>
              <span className={`break-words text-[10px] font-medium sm:text-xs ${done || current ? 'text-ink' : 'text-ink-faint'}`}>{step}</span>
              {i === index && status !== 'Completed' && <span className="hidden text-[11px] text-ink-soft sm:block">{STEP_HELP[step]}</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
