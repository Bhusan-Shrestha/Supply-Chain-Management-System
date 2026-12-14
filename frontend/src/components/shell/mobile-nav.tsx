'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import type { SessionUser } from '@scms/schemas';
import { Button } from '@/components/ui/button';
import { Sidebar } from './sidebar';
import { useLive } from '@/providers/live';

/** The sidebar as a drawer on small screens. Radix handles focus trapping and Escape. */
export function MobileNav({ user }: { user: SessionUser }) {
  const [open, setOpen] = useState(false);
  const { orders, chat, reviews } = useLive().badges;
  const unseen = orders + chat + reviews;
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button variant="ghost" size="icon" className="relative lg:hidden" aria-label={unseen ? `Open menu, ${unseen} unseen` : 'Open menu'}>
          <Menu className="size-5" aria-hidden />
          {unseen > 0 && <span aria-hidden className="absolute right-1.5 top-1.5 size-2.5 rounded-full bg-danger" />}
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/55 lg:hidden" />
        <Dialog.Content
          className="fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] shadow-overlay lg:hidden"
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
