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

/** Text line skeleton for headings, titles and labels. */
export function SkeletonText({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      aria-hidden
      className={cn('h-4 bg-sunken rounded-sm motion-safe:animate-pulse', className)}
      {...props}
    />
  );
}

/** Circular skeleton for avatars, status dots and profile images. */
export function SkeletonCircle({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      aria-hidden
      className={cn('size-10 rounded-full bg-sunken motion-safe:animate-pulse', className)}
      {...props}
    />
  );
}

/** Button-width skeleton for submit, save and action buttons. */
export function SkeletonButton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      aria-hidden
      className={cn('h-10 w-32 rounded-sm bg-sunken motion-safe:animate-pulse', className)}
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
