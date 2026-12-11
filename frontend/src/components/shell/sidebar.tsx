'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { SessionUser } from '@scms/schemas';
import { Logo } from '@/components/ui/logo';
import { cn } from '@/lib/cn';
import { ORG_TYPE_LABEL, ROLE_LABEL } from '@/lib/labels';
import { visibleNav, type NavItem } from '@/lib/nav-config';

function Item({
  item,
  active,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  onNavigate?: (() => void) | undefined;
}) {
  const Icon = item.icon;
  const base = 'relative flex h-10 items-center gap-3 rounded-sm px-3 text-sm';

  if (item.status === 'soon' || item.href === null) {
    return (
      <div aria-disabled="true" className={cn(base, 'cursor-not-allowed text-spruce-soft/70')}>
        <Icon className="size-4 shrink-0" aria-hidden />
        <span className="truncate">{item.label}</span>
        <span className="ml-auto rounded-[2px] border border-spruce-rail px-1.5 text-[11px] leading-5 text-spruce-soft">
          Soon
        </span>
      </div>
    );
  }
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
    </Link>
  );
}

/** Navigation for one person: only what their role, organization type and permissions allow. */
export function Sidebar({ user, onNavigate }: { user: SessionUser; onNavigate?: () => void }) {
  const pathname = usePathname();
  const groups = visibleNav(user);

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
                    active={item.href !== null && (pathname === item.href || pathname.startsWith(`${item.href}/`))}
                    onNavigate={onNavigate}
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
