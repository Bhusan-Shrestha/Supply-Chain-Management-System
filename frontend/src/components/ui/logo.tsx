import { cn } from '@/lib/cn';

/** Two stops on a dashed route: where goods start, and where they are going. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" className={cn('size-7', className)} aria-hidden>
      <rect x="2" y="3" width="8" height="8" rx="1" fill="currentColor" />
      <rect x="18" y="17" width="8" height="8" rx="1" fill="var(--signal)" />
      <path
        d="M6 11v10h12"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeDasharray="3 3"
      />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className="font-display text-2xl">SCMS</span>
    </span>
  );
}
