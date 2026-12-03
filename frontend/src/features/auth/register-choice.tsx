import { Building2, ChevronRight, ShoppingBag } from 'lucide-react';
import Link from 'next/link';
import type { Route } from 'next';
import type { LucideIcon } from 'lucide-react';

function Choice({
  href,
  icon: Icon,
  title,
  children,
}: {
  href: Route;
  icon: LucideIcon;
  title: string;
  children: string;
}) {
  return (
    <Link
      href={href}
      className="group flex items-start gap-4 rounded-sm border border-rail-strong bg-surface p-5 transition-colors hover:border-ink"
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-sm bg-spruce text-spruce-ink">
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-xl">{title}</span>
        <span className="mt-1 block text-sm text-ink-soft">{children}</span>
      </span>
      <ChevronRight
        className="mt-3 size-5 shrink-0 text-ink-faint transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
        aria-hidden
      />
    </Link>
  );
}

export function RegisterChoice() {
  return (
    <div>
      <h1 className="font-display text-4xl">Create your account</h1>
      <p className="mt-2 text-ink-soft">Choose how you will use SCMS.</p>
      <div className="mt-6 space-y-3">
        <Choice href="/register/organization" icon={Building2} title="Organization">
          A manufacturer, wholesaler or retailer. The platform team approves new organizations
          before the first sign-in.
        </Choice>
        <Choice href="/register/customer" icon={ShoppingBag} title="Customer">
          Order from retailers and follow your deliveries. Ready as soon as you confirm your email.
        </Choice>
      </div>
      <p className="mt-6 text-sm text-ink-soft">
        Already have an account?{' '}
        <Link href="/login" className="font-medium text-ink underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </div>
  );
}
