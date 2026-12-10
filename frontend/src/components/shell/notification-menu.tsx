'use client';

import { Bell, X } from 'lucide-react';
import { useEffect, useState } from 'react';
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
import { Badge } from '@/components/ui/badge';
import { api } from '@/lib/api';
import { notificationListQuery, type Notification } from '@scms/schemas';
import { z } from 'zod';

const notificationsResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      organizationId: z.string(),
      userId: z.string().nullable(),
      title: z.string(),
      message: z.string(),
      read: z.boolean(),
      createdAt: z.string(),
    }),
  ),
  meta: z.object({ total: z.number(), page: z.number(), limit: z.number() }),
});

export function NotificationMenu() {
  const router = useRouter();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/notifications?limit=10`, notificationsResponseSchema);
      setNotifications(res.data);
      setUnreadCount(res.data.filter((n) => !n.read).length);
    } catch {
      setNotifications([]);
      setUnreadCount(0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadNotifications();
  }, []);

  const markAsRead = async (id: string) => {
    try {
      await api.post(`/notifications/${id}/read`, undefined, undefined);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read: true } : n)),
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // Ignore errors
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-12 w-12 rounded-full whitespace-nowrap relative"
          aria-label="Notifications"
        >
          <Bell className="size-5" aria-hidden />
          {unreadCount > 0 && (
            <span className="absolute top-1 right-1 size-2.5 rounded-full bg-danger text-surface text-[10px] font-bold flex items-center justify-center">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-0">
        <DropdownMenuLabel className="px-4 py-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-ink">Notifications</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                router.replace('/notifications');
              }}
            >
              View all
            </Button>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {loading ? (
          <div className="p-4 text-center text-sm text-ink-soft">Loading…</div>
        ) : notifications.length === 0 ? (
          <div className="p-4 text-center text-sm text-ink-soft">
            No new notifications
          </div>
        ) : (
          <div className="max-h-60 no-scrollbar overflow-y-auto">
            {notifications.map((n) => (
              <DropdownMenuItem
                key={n.id}
                className={`px-4 py-3 ${
                  n.read ? 'bg-surface/50 text-ink-soft' : 'bg-signal-soft text-ink'
                }`}
                onSelect={() => {
                  void markAsRead(n.id);
                  router.replace('/notifications');
                }}
              >
                <div className="flex justify-between items-start mb-1">
                  <span className="text-sm font-medium">{n.title}</span>
                  <span className="text-xs text-ink-faint">
                    {new Date(n.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <p className="text-xs">{n.message}</p>
              </DropdownMenuItem>
            ))}
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
