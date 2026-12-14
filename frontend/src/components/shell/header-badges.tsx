'use client';

import Link from 'next/link';
import type { SessionUser } from '@scms/schemas';
import { Button } from '@/components/ui/button';
import { visibleNav } from '@/lib/nav-config';
import { useLive } from '@/providers/live';

/** Chat and Orders in the top bar, joined by any other section with something unseen. */
export function HeaderBadges({ user }: { user: SessionUser }) {
  const badges: Record<string, number> = useLive().badges;
  const items = visibleNav(user)
    .flatMap((group) => group.items)
    .filter((item) => item.id === 'chat' || item.id === 'orders' || (badges[item.id] ?? 0) > 0);
  return items.map(({ id, href, label, icon: Icon }) => {
    const unseen = badges[id] ?? 0;
    return (
      <Button key={id} variant="ghost" size="icon" className="relative rounded-full" asChild>
        <Link href={href} aria-label={unseen > 0 ? `${label}, ${unseen} unseen` : label} title={label}>
          <Icon className="size-5" aria-hidden />
          {unseen > 0 && (
            <span className="absolute right-0.5 top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold leading-none text-white">
              {unseen > 9 ? '9+' : unseen}
            </span>
          )}
        </Link>
      </Button>
    );
  });
}
