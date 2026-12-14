'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Bell, CheckCheck, CheckCircle2, ExternalLink, Search } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { ListSkeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Sheet } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { notificationsResponseSchema, type NotificationItem } from '@/features/notifications/schemas';
import { api } from '@/lib/api';
import { formatDateTime, timeAgo } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useLiveRefresh } from '@/providers/live';

// Each section is the screen its notifications link to.
const SECTIONS = [['', 'All'], ['/orders', 'Orders'], ['/chat', 'Chat'], ['/returns', 'Returns'], ['/claims', 'Claims'], ['/reviews', 'Reviews']] as const;

function NotificationsContent() {
  const [section, setSection] = useState('');
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [onlyUnread, setOnlyUnread] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems((await api.get('/notifications?limit=100', notificationsResponseSchema)).data);
    } catch (err) {
      setFailure(err instanceof ApiError ? err.userMessage : 'Unable to load notifications');
    } finally {
      setLoading(false);
    }
  }, []);
  useLiveRefresh(load);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 30_000);
    return () => clearInterval(timer);
  }, [load]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((n) => (!section || n.link?.startsWith(section)) && (!onlyUnread || !n.read) && (!q || n.title.toLowerCase().includes(q) || n.message.toLowerCase().includes(q)));
  }, [items, search, onlyUnread, section]);
  const unread = items.filter((n) => !n.read).length;

  const markRead = async (id: string) => {
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    await api.post(`/notifications/${id}/read`, {}).catch(() => undefined);
  };
  const markAll = async () => {
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    await api.post('/notifications/read-all', {}).catch(() => undefined);
  };

  return (
    <div>
      <PageHeader
        title="Notifications"
        description="New orders, decisions and deliveries from your suppliers and buyers."
        actions={unread > 0 ? <Button variant="secondary" onClick={() => void markAll()}><CheckCheck className="mr-1.5 size-4" /> Mark all read</Button> : undefined}
      />
      {failure && <Alert tone="danger" className="mb-4">{failure}</Alert>}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search notifications…"
            aria-label="Search notifications"
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <Button size="sm" variant={onlyUnread ? 'primary' : 'secondary'} onClick={() => setOnlyUnread((v) => !v)}>
          Unread only ({unread})
        </Button>
      </div>

      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Sections">
        {SECTIONS.map(([path, label]) => {
          const waiting = items.filter((n) => !n.read && (!path || n.link?.startsWith(path))).length;
          return (
            <Button key={label} size="sm" variant={section === path ? 'primary' : 'secondary'} aria-pressed={section === path} onClick={() => setSection(path)}>
              {label}{waiting > 0 ? ` (${waiting})` : ''}
            </Button>
          );
        })}
      </div>

      {loading ? (
        <ListSkeleton label="Loading notifications…" />
      ) : shown.length === 0 ? (
        <EmptyState icon={Bell} title={items.length === 0 ? 'Nothing yet' : 'No matching notifications'}>
          {items.length === 0 ? 'When someone orders from you or answers your order, it shows up here.' : 'Try a different search.'}
        </EmptyState>
      ) : (
        <Sheet className="divide-y divide-rail overflow-hidden">
          {shown.map((n) => (
            <div key={n.id} className={`flex flex-col gap-2 p-4 sm:flex-row sm:items-start sm:justify-between ${n.read ? '' : 'border-l-2 border-signal bg-signal-soft/60'}`}>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-ink">{n.title}</span>
                  {!n.read && <Badge tone="info">New</Badge>}
                </div>
                <p className="mt-1 text-sm leading-relaxed text-ink-soft">{n.message}</p>
                <p className="mt-1 text-xs text-ink-faint" title={formatDateTime(n.createdAt)}>{timeAgo(n.createdAt)}</p>
              </div>
              <div className="flex shrink-0 gap-2">
                {n.link && (
                  <Button size="sm" asChild>
                    <Link href={n.link as never} onClick={() => void markRead(n.id)}>
                      <ExternalLink className="mr-1 size-3.5" /> Open
                    </Link>
                  </Button>
                )}
                {!n.read ? (
                  <Button size="sm" variant="secondary" onClick={() => void markRead(n.id)}>Mark read</Button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs text-ink-faint"><CheckCircle2 className="size-3.5" /> Read</span>
                )}
              </div>
            </div>
          ))}
        </Sheet>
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
