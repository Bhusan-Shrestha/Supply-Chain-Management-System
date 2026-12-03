import { cn } from '@/lib/cn';
import { initials } from '@/lib/format';

export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-8 shrink-0 place-items-center rounded-full bg-spruce text-xs font-semibold text-spruce-ink',
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
