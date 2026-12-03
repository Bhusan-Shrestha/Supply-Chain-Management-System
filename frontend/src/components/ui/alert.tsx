import { cva, type VariantProps } from 'class-variance-authority';
import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

const alert = cva('flex gap-3 rounded-sm border-l-4 px-4 py-3 text-sm', {
  variants: {
    tone: {
      info: 'border-info bg-info-soft',
      success: 'border-ok bg-ok-soft',
      warning: 'border-warn bg-warn-soft',
      danger: 'border-danger bg-danger-soft',
    },
  },
  defaultVariants: { tone: 'info' },
});

const icons = {
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  danger: CircleAlert,
} as const;
const iconColor = {
  info: 'text-info',
  success: 'text-ok',
  warning: 'text-warn',
  danger: 'text-danger',
} as const;

export function Alert({
  tone = 'info',
  title,
  reference,
  children,
  className,
}: VariantProps<typeof alert> & {
  title?: string;
  /** A request ID the person can quote to support. */
  reference?: string | undefined;
  children?: ReactNode;
  className?: string;
}) {
  const kind = tone ?? 'info';
  const Icon = icons[kind];
  return (
    <div role={kind === 'danger' ? 'alert' : 'status'} className={cn(alert({ tone }), className)}>
      <Icon className={cn('mt-0.5 size-4 shrink-0', iconColor[kind])} aria-hidden />
      <div className="min-w-0 space-y-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="text-ink">{children}</div>}
        {reference && (
          <p className="text-xs text-ink-soft">
            Reference: <code className="select-all">{reference}</code>
          </p>
        )}
      </div>
    </div>
  );
}
