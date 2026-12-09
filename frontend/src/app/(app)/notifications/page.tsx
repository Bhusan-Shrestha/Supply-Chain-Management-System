'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { Bell, Search, CheckCircle2, X } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';
import { RequirePermission } from '@/features/auth/guards';

const notificationsResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      userId: z.string().nullable(),
      title: z.string(),
      message: z.string(),
      read: z.boolean(),
      createdAt: z.string(),
    }),
  ),
  meta: z.object({ total: z.number(), page: z.number(), limit: z.number() }),
});

type Notification = z.infer<typeof notificationsResponseSchema>['data'][number];

function NotificationsContent() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [search, setSearch] = useState('');
  const [workingId, setWorkingId] = useState<string | null>(null);
  const canView = useCan('dashboard.view');

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const res = await api.get(
        `/notifications?limit=100${search ? `&search=${encodeURIComponent(search)}` : ''}`,
        notificationsResponseSchema,
      );
      const data = Array.isArray(res) ? res : res.data;
      setNotifications(data);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const filtered = useMemo(() => {
    if (!search.trim()) return notifications;
    const q = search.toLowerCase();
    return notifications.filter(
      (n) => n.title.toLowerCase().includes(q) || n.message.toLowerCase().includes(q),
    );
  }, [notifications, search]);

  const markRead = async (id: string) => {
    setWorkingId(id);
    try {
      await api.post(`/notifications/${id}/read`, {});
      await loadNotifications();
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    } finally {
      setWorkingId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Notifications"
        description="Alerts and updates about your orders and account activity."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setSearch('')}>
              Clear filter
            </Button>
          </div>
        }
      />

      {failure && <Alert tone="danger">{failure.userMessage}</Alert>}

      <div className="mb-6 flex items-center justify-between gap-4">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title or message..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">
          {filtered.filter((n) => !n.read).length} unread · {filtered.length} total
        </p>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-soft">Loading notifications...</div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={Bell} title="No notifications">
          You have no notifications yet.
        </EmptyState>
      ) : (
        <div className="rounded-sm border border-rail bg-surface divide-y divide-rail">
          {filtered.map((notification) => (
            <div
              key={notification.id}
              className={`p-4 hover:bg-sunken/20 transition-colors cursor-pointer ${
                !notification.read ? 'bg-signal/10 border-l-2 border-signal' : ''
              }`}
              onClick={() => !notification.read && void markRead(notification.id)}
            >
              <div className="flex items-start justify-between gap-3 mb-2">
                <div className="flex items-center gap-2">
                  {!notification.read && <Bell size={16} className="text-signal shrink-0" />}
                  <span className="font-medium text-ink">{notification.title}</span>
                  <span className="ml-auto text-xs text-ink-soft font-mono">
                    {formatDateTime(notification.createdAt)}
                  </span>
                </div>
                {!notification.read && (
                  <Badge tone="neutral" className="text-xs">
                    Unread
                  </Badge>
                )}
              </div>
              <p className="text-sm text-ink-soft leading-relaxed">{notification.message}</p>
              {notification.read ? (
                <div className="mt-3 flex items-center gap-2 text-xs">
                  <CheckCircle2 size={14} className="text-ok shrink-0" />
                  <span className="text-ink-soft">Marked as read</span>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function NotificationsPage() {
  return (
    <RequirePermission anyOf={['dashboard.view', 'notification.view']}>
      <NotificationsContent />
    </RequirePermission>
  );
}
