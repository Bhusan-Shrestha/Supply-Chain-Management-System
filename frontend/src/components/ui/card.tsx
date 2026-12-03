import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

const card = cva(
  'rounded-sm border border-rail bg-surface text-ink shadow-sm',
  {
    variants: {
      variant: {
        default: 'border-rail bg-surface',
        raised: 'border-rail-strong bg-surface shadow-overlay',
        outlined: 'border-rail-strong bg-transparent',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

export function Card({
  className,
  variant,
  ...props
}: ComponentProps<'div'> & VariantProps<typeof card>) {
  return <div className={cn(card({ variant }), className)} {...props} />;
}

export function CardHeader({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('flex flex-col space-y-1.5 p-5', className)} {...props} />;
}

export function CardTitle({ className, ...props }: ComponentProps<'h3'>) {
  return (
    <h3 className={cn('font-display text-lg font-semibold leading-none tracking-tight', className)} {...props} />
  );
}

export function CardDescription({ className, ...props }: ComponentProps<'p'>) {
  return (
    <p className={cn('text-sm text-ink-soft', className)} {...props} />
  );
}

export function CardContent({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('p-5 pt-0', className)} {...props} />;
}

export function CardFooter({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div className={cn('mt-auto flex items-center gap-2 p-5 pt-0', className)} {...props} />
  );
}
