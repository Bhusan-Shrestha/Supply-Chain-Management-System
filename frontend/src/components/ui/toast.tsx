'use client';

import { X } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface ToastProps {
  id: string;
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  variant?: 'default' | 'destructive';
}

type ToastVariant = 'default' | 'destructive';

const variantStyles: Record<ToastVariant, string> = {
  default: 'border-rail bg-surface text-ink shadow-overlay',
  destructive: 'border-danger bg-danger text-surface shadow-overlay',
};

/** A single toast item. Animated open/closed via the parent's `open` state. */
export function Toast({
  className,
  title,
  description,
  action,
  open = true,
  onOpenChange,
  variant = 'default',
  ...props
}: ToastProps & Omit<ComponentProps<'div'>, 'title' | 'description'>) {
  if (!open) return null;
  const style = variantStyles[variant as ToastVariant] ?? variantStyles.default;
  return (
    <div
      className={cn(
        'flex flex-col items-start justify-between space-y-2 rounded-sm border px-4 py-3 text-sm shadow-sm animate-in fade-in slide-in-from-top-4 duration-200',
        style,
        className,
      )}
      {...props}
    >
      {title && <h3 className="font-semibold leading-none">{title}</h3>}
      {description && <p className="text-ink-soft leading-none">{description}</p>}
      {action && <div className="mt-2 flex items-center gap-2">{action}</div>}
      <button
        type="button"
        onClick={() => onOpenChange?.(false)}
        className="size-4 opacity-50 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none"
        aria-label="Dismiss"
      >
        <span className="sr-only">Dismiss</span>
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
