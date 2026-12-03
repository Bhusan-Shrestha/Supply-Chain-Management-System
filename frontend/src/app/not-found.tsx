import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/ui/logo';

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6">
      <Logo />
      <h1 className="mt-10 font-display text-5xl">This page is not on the route</h1>
      <p className="mt-3 text-ink-soft">The address may be wrong, or the page may have moved.</p>
      <Button asChild size="lg" className="mt-8 w-fit">
        <Link href="/dashboard">Go to the dashboard</Link>
      </Button>
    </main>
  );
}
