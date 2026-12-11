'use client';

import { Bell, CheckCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { notificationsResponseSchema, type NotificationItem } from '@/features/notifications/schemas';

const POLL_MS = 30_000;

/** The bell in the header: unread count, latest alerts, one click to the order they are about. */
export function NotificationMenu() {
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);

  const load = useCallback(async () => {
    try {
      const res = await api.get('/notifications?limit=8', notificationsResponseSchema);
      setItems(res.data);
      setUnread(res.meta.unread ?? res.data.filter((n) => !n.read).length);
    } catch {
      // The bell is a convenience: stay quiet if it cannot load.
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  const open = async (n: NotificationItem) => {
    if (!n.read) {
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      setUnread((c) => Math.max(0, c - 1));
      void api.post(`/notifications/${n.id}/read`, {}).catch(() => undefined);
    }
    router.push((n.link ?? '/notifications') as never);
  };

  const markAll = async () => {
    setItems((prev) => prev.map((x) => ({ ...x, read: true })));
    setUnread(0);
    await api.post('/notifications/read-all', {}).catch(() => undefined);
  };

  return (
    <DropdownMenu onOpenChange={(isOpen) => isOpen && void load()}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative rounded-full" aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}>
          <Bell className="size-5" aria-hidden />
          {unread > 0 && (
            <span className="absolute right-0.5 top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold leading-none text-white">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[min(24rem,calc(100vw-1.5rem))] p-0">
        <DropdownMenuLabel className="px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-ink">Notifications</span>
            <div className="flex gap-1">
              {unread > 0 && (
                <Button variant="ghost" size="sm" onClick={() => void markAll()}>
                  <CheckCheck className="mr-1 size-3.5" /> Mark all read
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={() => router.push('/notifications')}>
                View all
              </Button>
            </div>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {items.length === 0 ? (
          <div className="p-6 text-center text-sm text-ink-soft">You are all caught up.</div>
        ) : (
          <div className="max-h-[60dvh] overflow-y-auto">
            {items.map((n) => (
              <DropdownMenuItem
                key={n.id}
                className={`flex-col items-start gap-1 rounded-none px-4 py-3 ${n.read ? 'text-ink-soft' : 'bg-signal-soft text-ink'}`}
                onSelect={() => void open(n)}
              >
                <div className="flex w-full items-start justify-between gap-3">
                  <span className="text-sm font-medium">{n.title}</span>
                  <span className="shrink-0 text-xs text-ink-faint">{timeAgo(n.createdAt)}</span>
                </div>
                <p className="text-xs leading-relaxed">{n.message}</p>
              </DropdownMenuItem>
            ))}
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
