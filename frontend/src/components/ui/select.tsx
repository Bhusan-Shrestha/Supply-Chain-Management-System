import { ChevronDown } from 'lucide-react';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';
import { controlClasses } from './field';

export function Select({
  className,
  children,
  onValueChange,
  ...props
}: ComponentProps<'select'> & { onValueChange?: (value: string) => void }) {
  return (
    <div className="relative">
      <select
        {...props}
        className={cn(controlClasses, 'appearance-none pr-9', className)}
        onChange={(event) => {
          onValueChange?.(event.target.value);
          props.onChange?.(event);
        }}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft"
        aria-hidden
      />
    </div>
  );
}
