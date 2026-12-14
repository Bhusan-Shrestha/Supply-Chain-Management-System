'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/providers/auth';

export function HomeAuthLinks() {
  const { state } = useAuth();
  if (state.status === 'authenticated') {
    return (
      <Button size="sm" asChild>
        <Link href="/dashboard">Open dashboard</Link>
      </Button>
    );
  }
  return (
    <>
      <Button size="sm" variant="secondary" asChild>
        <Link href="/login">Sign in</Link>
      </Button>
      <Button size="sm" asChild>
        <Link href="/register">Sign up</Link>
      </Button>
    </>
  );
}
