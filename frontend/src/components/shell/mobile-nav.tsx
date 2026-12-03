'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import type { SessionUser } from '@scms/schemas';
import { Button } from '@/components/ui/button';
import { Sidebar } from './sidebar';

/** The sidebar as a drawer on small screens. Radix handles focus trapping and Escape. */
export function MobileNav({ user }: { user: SessionUser }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu">
          <Menu className="size-5" aria-hidden />
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-spruce/60 md:hidden" />
        <Dialog.Content
          className="fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] shadow-overlay md:hidden"
          aria-describedby={undefined}
        >
          <Dialog.Title className="sr-only">Main menu</Dialog.Title>
          <Sidebar user={user} onNavigate={() => setOpen(false)} />
          <Dialog.Close asChild>
            <Button
              variant="onSpruce"
              size="icon"
              className="absolute right-2 top-4"
              aria-label="Close menu"
            >
              <X className="size-5" aria-hidden />
            </Button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
