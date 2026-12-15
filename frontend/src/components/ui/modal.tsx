'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { useRef, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * The pop-up every form opens in: a sheet at the bottom on phones, centred on wider screens.
 * Escape closes it, focus stays inside, and a stray click outside does not throw away typing.
 */
export function Modal({ label, onClose, className, children }: { label: ReactNode; onClose: () => void; className?: string; children: ReactNode }) {
  const content = useRef<HTMLDivElement>(null);
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[1px] sm:items-center sm:p-4">
          <Dialog.Content
            ref={content}
            aria-describedby={undefined}
            onInteractOutside={(event) => event.preventDefault()}
            // Start in the first box to fill in, not on the close button.
            onOpenAutoFocus={(event) => {
              const first = content.current?.querySelector<HTMLElement>('input:not([type=hidden]):not([type=file]):not(:disabled), select:not(:disabled), textarea');
              if (!first) return;
              event.preventDefault();
              first.focus();
            }}
            className={cn('w-full max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-2xl border border-rail-strong bg-surface shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-md', className)}
          >
            <Dialog.Title className="sr-only">{label}</Dialog.Title>
            {children}
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
