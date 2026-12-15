import Link from 'next/link';
import { cn } from '@/lib/cn';

export function LegalLinks({ className }: { className?: string }) {
  return (
    <nav aria-label="Legal" className={cn('flex flex-wrap justify-center gap-x-4 gap-y-1', className)}>
      <Link href="/privacy" className="underline hover:text-ink">Privacy Policy</Link>
      <Link href="/terms" className="underline hover:text-ink">Terms of Service</Link>
    </nav>
  );
}
