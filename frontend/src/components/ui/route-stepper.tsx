import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type StopState = 'done' | 'current' | 'upcoming';
export interface RouteStop {
  id: string;
  label: string;
  description?: ReactNode;
  state: StopState;
}

const stateText: Record<StopState, string> = {
  done: 'done',
  current: 'in progress',
  upcoming: 'not started',
};

function Stop({ state }: { state: StopState }) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-[14px] place-items-center rounded-[2px] border-2',
        state === 'done' && 'border-ink bg-ink text-surface',
        state === 'current' && 'border-signal bg-signal outline-2 outline-offset-2 outline-signal',
        state === 'upcoming' && 'border-rail-strong bg-surface',
      )}
    >
      {state === 'done' && <Check className="size-2.5" strokeWidth={4} />}
    </span>
  );
}

/**
 * Progress along a route: filled stops are behind you, the orange stop is where you are, and
 * the dashed line is road still to travel. The same device later tracks an order through
 * Pending, Approved, Processing, Shipped, Received and Completed.
 */
export function RouteStepper({
  stops,
  orientation = 'vertical',
  className,
  'aria-label': ariaLabel,
}: {
  stops: RouteStop[];
  orientation?: 'vertical' | 'horizontal';
  className?: string;
  'aria-label': string;
}) {
  const vertical = orientation === 'vertical';
  return (
    <ol
      aria-label={ariaLabel}
      className={cn(vertical ? 'flex flex-col' : 'flex items-start', className)}
    >
      {stops.map((stop, i) => {
        const last = i === stops.length - 1;
        const next = stops[i + 1];
        const solid = stop.state === 'done' && next !== undefined;
        const line = cn('border-ink/0', solid ? 'border-ink' : 'border-rail-strong border-dashed');
        return (
          <li
            key={stop.id}
            aria-current={stop.state === 'current' ? 'step' : undefined}
            className={cn('relative', vertical ? 'pb-6 pl-8 last:pb-0' : 'flex-1 pr-4 pt-6')}
          >
            {vertical ? (
              <>
                <span className="absolute left-0 top-1">
                  <Stop state={stop.state} />
                </span>
                {!last && (
                  <span
                    aria-hidden
                    className={cn('absolute bottom-[-2px] left-[6px] top-5 border-l-2', line)}
                  />
                )}
              </>
            ) : (
              <>
                <span className="absolute left-0 top-0">
                  <Stop state={stop.state} />
                </span>
                {!last && (
                  <span
                    aria-hidden
                    className={cn('absolute left-5 right-1 top-[6px] border-t-2', line)}
                  />
                )}
              </>
            )}
            <p className="text-sm font-medium leading-6">
              {stop.label}
              <span className="sr-only"> ({stateText[stop.state]})</span>
            </p>
            {stop.description && <div className="text-sm text-ink-soft">{stop.description}</div>}
          </li>
        );
      })}
    </ol>
  );
}
