import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

/** A flat white sheet on the paper background, like a document on a desk. */
export function Sheet({ className, ...props }: ComponentProps<'section'>) {
  return (
    <section className={cn('rounded-sm border border-rail bg-surface', className)} {...props} />
  );
}

export function SheetHeader({ className, ...props }: ComponentProps<'header'>) {
  return <header className={cn('border-b border-rail px-5 py-4', className)} {...props} />;
}

export function SheetTitle({ className, ...props }: ComponentProps<'h2'>) {
  return <h2 className={cn('font-display text-xl', className)} {...props} />;
}

export function SheetDescription({ className, ...props }: ComponentProps<'p'>) {
  return <p className={cn('mt-1 text-sm text-ink-soft', className)} {...props} />;
}

export function SheetBody({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('p-5', className)} {...props} />;
}

export function SheetFooter({ className, ...props }: ComponentProps<'footer'>) {
  return <footer className={cn('border-t border-rail px-5 py-3', className)} {...props} />;
}
