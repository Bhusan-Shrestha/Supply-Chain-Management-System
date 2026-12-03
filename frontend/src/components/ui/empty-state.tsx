import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** An empty screen says what belongs here and what to do about it. */
export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-start gap-3 px-5 py-8 sm:items-center sm:text-center',
        className,
      )}
    >
      <span className="grid size-11 place-items-center rounded-sm bg-sunken text-ink-soft">
        <Icon className="size-5" aria-hidden />
      </span>
      <h3 className="font-display text-lg">{title}</h3>
      {children && <p className="max-w-md text-sm text-ink-soft">{children}</p>}
      {action}
    </div>
  );
}
