import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

export function Separator({ className, ...props }: ComponentProps<'hr'>) {
  return (
    <hr
      className={cn(
        '-mx-1 h-px bg-rail border-0 my-1',
        className,
      )}
      {...props}
    />
  );
}
