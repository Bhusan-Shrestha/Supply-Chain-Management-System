'use client';

import { useEffect } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // The browser console is the only log a front end has until error reporting is added.
    // eslint-disable-next-line no-console
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6">
      <h1 className="font-display text-4xl">Something went wrong</h1>
      <Alert tone="danger" className="mt-6" reference={error.digest}>
        This page could not be shown. Try again, and share the reference below if it keeps
        happening.
      </Alert>
      <Button className="mt-6 w-fit" onClick={reset}>
        Try again
      </Button>
    </main>
  );
}
