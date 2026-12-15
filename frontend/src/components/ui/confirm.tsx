'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';

type Ask = { title: string; message?: string; action: string };
type Pending = Ask & { answer: (yes: boolean) => void };

let show: ((pending: Pending) => void) | null = null;

/** The app's own "are you sure?", used in place of the browser's popup. Resolves true only on the action button. */
export function confirmAction(ask: Ask): Promise<boolean> {
  return new Promise((answer) => (show ? show({ ...ask, answer }) : answer(false)));
}

/** Mounted once, in the root layout. */
export function ConfirmHost() {
  const [pending, setPending] = useState<Pending | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    show = setPending;
    return () => {
      show = null;
    };
  }, []);

  const close = (yes: boolean) => {
    pending?.answer(yes);
    setPending(null);
  };

  if (!pending) return null;
  return (
    <Dialog.Root open onOpenChange={(open) => !open && close(false)}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/55" />
        <Dialog.Content
          {...(pending.message ? {} : { 'aria-describedby': undefined })}
          // Focus starts on Cancel, so pressing Enter by habit never deletes anything.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            cancel.current?.focus();
          }}
          className="fixed left-1/2 top-1/2 z-[60] max-h-[92dvh] w-[min(26rem,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-md border border-rail-strong bg-surface p-6 shadow-overlay"
        >
          <Dialog.Title className="font-display text-xl text-ink">{pending.title}</Dialog.Title>
          {pending.message && <Dialog.Description className="mt-2 text-sm text-ink-soft">{pending.message}</Dialog.Description>}
          <div className="mt-6 flex justify-end gap-3">
            <Button ref={cancel} variant="secondary" onClick={() => close(false)}>Cancel</Button>
            <Button variant="danger" onClick={() => close(true)}>{pending.action}</Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
