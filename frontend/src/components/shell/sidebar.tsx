'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { SessionUser } from '@scms/schemas';
import { Logo } from '@/components/ui/logo';
import { cn } from '@/lib/cn';
import { ORG_TYPE_LABEL, ROLE_LABEL } from '@/lib/labels';
import { visibleNav, type NavItem } from '@/lib/nav-config';
import { useLive } from '@/providers/live';

function Item({
  item,
  active,
  onNavigate,
  unseen,
}: {
  item: NavItem;
  active: boolean;
  unseen: number;
  onNavigate?: (() => void) | undefined;
}) {
  const Icon = item.icon;
  const base = 'relative flex h-10 items-center gap-3 rounded-sm px-3 text-sm';

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(
        base,
        'font-medium outline-offset-0 focus-visible:outline-signal',
        active
          ? 'bg-spruce-raised text-spruce-ink'
          : 'text-spruce-ink/85 hover:bg-spruce-raised hover:text-spruce-ink',
      )}
    >
      {active && (
        <span
          aria-hidden
          className="absolute inset-y-1.5 left-0 w-[3px] rounded-r-[2px] bg-signal"
        />
      )}
      <Icon className="size-4 shrink-0" aria-hidden />
      <span className="truncate">{item.label}</span>
      {unseen > 0 && (
        <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1.5 text-[11px] font-bold text-white" aria-label={`${unseen} unseen`}>
          {unseen > 99 ? '99+' : unseen}
        </span>
      )}
    </Link>
  );
}

/** Navigation for one person: only what their role, organization type and permissions allow. */
export function Sidebar({ user, onNavigate }: { user: SessionUser; onNavigate?: () => void }) {
  const pathname = usePathname();
  const groups = visibleNav(user);
  const badges: Record<string, number> = useLive().badges;

  return (
    <div className="flex h-full flex-col border-r border-spruce-rail bg-spruce text-spruce-ink">
      <div className="px-5 pb-4 pt-6">
        <Logo />
      </div>

      <div className="mx-3 rounded-sm border border-spruce-rail px-3 py-2.5">
        <p className="truncate text-sm font-medium">
          {user.organization?.name ?? ROLE_LABEL[user.kind]}
        </p>
        <p className="truncate text-xs text-spruce-soft">
          {user.organization
            ? ORG_TYPE_LABEL[user.organization.type]
            : 'Whole platform'}
        </p>
      </div>

      <nav aria-label="Main" className="mt-4 flex-1 no-scrollbar overflow-y-auto px-3 pb-6">
        {groups.map((group) => (
          <div key={group.id} className="mt-5 first:mt-0">
            {group.label && (
              <p className="mb-1 px-3 text-xs font-medium text-spruce-soft">{group.label}</p>
            )}
            <ul className="space-y-0.5">
              {group.items.map((item) => (
                <li key={item.id}>
                  <Item
                    item={item}
                    active={pathname === item.href || pathname.startsWith(`${item.href}/`)}
                    onNavigate={onNavigate}
                    unseen={badges[item.id] ?? 0}
                  />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );
}
