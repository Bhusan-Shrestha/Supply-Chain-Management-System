import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

/** Base skeleton pulse. Respects prefers-reduced-motion via globals.css. */
export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      aria-hidden
      className={cn('rounded-sm bg-sunken motion-safe:animate-pulse', className)}
      {...props}
    />
  );
}

/** Full-width line skeleton for table rows and list items. */
export function SkeletonLine({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      aria-hidden
      className={cn('h-10 w-full max-w-xs bg-sunken rounded-sm motion-safe:animate-pulse', className)}
      {...props}
    />
  );
}

/** Card-shaped skeleton for dashboards and content cards. */
export function SkeletonCard({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      aria-hidden
      className={cn(
        'rounded-sm border border-rail bg-surface shadow-sm p-5 motion-safe:animate-pulse',
        className,
      )}
      {...props}
    />
  );
}

/** Placeholder rows while a list loads: keeps the page height steady (no jump) and tells screen readers what is loading. */
export function ListSkeleton({ label = 'Loading…', rows = 5 }: { label?: string; rows?: number }) {
  return (
    <div role="status" aria-live="polite" className="space-y-3 py-2">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full" />
      ))}
    </div>
  );
}
