import { CircleAlert } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface FieldControlProps {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
  /** Set unless the field is optional. FormGuard shows the red message under an empty required control. */
  required?: true;
}

/**
 * Label, hint and error around one control, wired together for screen readers. The control is
 * passed as a function so it receives the ids it must carry.
 */
export function Field({
  label,
  hint,
  error,
  optional,
  className,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | undefined;
  optional?: boolean;
  className?: string;
  children: (control: FieldControlProps) => ReactNode;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ');
  const control: FieldControlProps = { id };
  if (!optional && !/optional/i.test(label)) control.required = true;
  if (describedBy) control['aria-describedby'] = describedBy;
  if (error) control['aria-invalid'] = true;

  return (
    <div className={className}>
      <label
        htmlFor={id}
        className="mb-1.5 flex items-baseline justify-between gap-3 text-sm font-medium"
      >
        <span>{label}</span>
        {optional && <span className="text-xs font-normal text-ink-faint">optional</span>}
      </label>
      {children(control)}
      {hint && (
        <p id={hintId} className="mt-1.5 text-xs text-ink-soft">
          {hint}
        </p>
      )}
      {error && (
        <p
          id={errorId}
          aria-live="polite"
          className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-danger"
        >
          <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      )}
    </div>
  );
}

export const controlClasses = cn(
  'h-11 w-full rounded-sm border border-rail-strong bg-surface px-3 text-base text-ink sm:h-10 sm:text-sm',
  'placeholder:text-ink-faint hover:border-ink-faint',
  'aria-[invalid=true]:border-danger disabled:cursor-not-allowed disabled:bg-sunken disabled:opacity-60',
);
