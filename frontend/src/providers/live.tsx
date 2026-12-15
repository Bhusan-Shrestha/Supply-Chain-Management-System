'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { z } from 'zod';
import { useToast } from '@/components/ui/use-toast';
import { api } from '@/lib/api';

const liveSchema = z.object({
  version: z.string(),
  orders: z.number(),
  reviews: z.number(),
  returns: z.number(),
  claims: z.number(),
  chat: z.object({ unread: z.number() }),
  note: z.object({ id: z.string(), title: z.string(), message: z.string(), link: z.string().nullable(), createdAt: z.string() }).nullable(),
});

// shortcut: polling, because the site's proxy does not keep a socket open. 12 of the 300 requests a minute allowed.
const EVERY_MS = 5000;
// A tab nobody is looking at asks less often; desktop alerts still arrive.
const HIDDEN_EVERY_MS = 30_000;

const LiveContext = createContext({ version: '', badges: { orders: 0, chat: 0, reviews: 0, returns: 0, claims: 0 } });
export const useLive = () => useContext(LiveContext);

/** Reloads a screen's data when something has changed on the server. The first load stays with the screen. */
export function useLiveRefresh(reload: () => unknown) {
  const { version } = useLive();
  const seen = useRef(version);
  useEffect(() => {
    if (version === seen.current) return;
    const first = seen.current === '';
    seen.current = version;
    if (!first) void reload();
  }, [version, reload]);
}

export function LiveProvider({ children }: { children: ReactNode }) {
  const { toast } = useToast();
  const pathname = usePathname();
  const [live, setLive] = useState<z.infer<typeof liveSchema> | null>(null);
  const lastNote = useRef<string | null>(null);
  const path = useRef(pathname);
  path.current = pathname;

  useEffect(() => {
    let current = true;
    let last = 0;
    const check = async () => {
      if (document.hidden && Date.now() - last < HIDDEN_EVERY_MS) return;
      last = Date.now();
      try {
        const next = await api.get('/live', liveSchema);
        if (!current) return;
        setLive(next);
        const { note } = next;
        // Announce each arrival once; what was already waiting at sign-in only shows in the bell.
        const at = note?.createdAt ?? '';
        if (note && lastNote.current !== null && at > lastNote.current) {
          if (!(path.current === '/chat' && note.link?.startsWith('/chat'))) toast({ title: note.title, description: note.message });
          if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
            new Notification(note.title, { body: note.message });
          }
        }
        if (lastNote.current === null || at > lastNote.current) lastNote.current = at;
      } catch {
        // Offline or signed out: try again on the next turn.
      }
    };
    void check();
    const timer = window.setInterval(() => void check(), EVERY_MS);
    const wake = () => { if (!document.hidden) void check(); };
    document.addEventListener('visibilitychange', wake);
    return () => {
      current = false;
      document.removeEventListener('visibilitychange', wake);
      window.clearInterval(timer);
    };
  }, [toast]);

  // Opening a screen counts as having seen what it announced.
  const section = (['orders', 'reviews', 'returns', 'claims'] as const).find((s) => pathname.startsWith(`/${s}`)) ?? null;
  const waiting = section ? (live?.[section] ?? 0) : 0;
  useEffect(() => {
    if (section && waiting > 0) void api.post(`/notifications/read-all?section=${section}`, {}).catch(() => undefined);
  }, [section, waiting]);

  return (
    <LiveContext.Provider
      value={{
        version: live?.version ?? '',
        badges: { orders: live?.orders ?? 0, chat: live?.chat.unread ?? 0, reviews: live?.reviews ?? 0, returns: live?.returns ?? 0, claims: live?.claims ?? 0 },
      }}
    >
      {children}
    </LiveContext.Provider>
  );
}
