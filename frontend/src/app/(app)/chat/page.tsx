'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, Bell, MessageSquare, Package, Search, Send, X } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { ProductThumb } from '@/components/product-thumb';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Sheet } from '@/components/ui/sheet';
import { z } from 'zod';
import {
  chatProductSchema,
  conversationsSchema,
  messagesSchema,
  peopleSchema,
  type ChatProduct,
  type Message,
  type Person,
} from '@/features/chat/api';
import { ProductCard, ProductPreview } from '@/features/chat/product-link';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDateTime, formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useUser } from '@/providers/auth';

// shortcut: polling, not a socket. Move to server-sent events if chat traffic grows.
// The API allows 300 requests a minute per address, so keep these modest.
const MESSAGES_MS = 5000;
const CONVERSATIONS_MS = 15000;

const input = 'h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-faint focus:border-signal focus:outline-none';

const message = (err: unknown) => (err instanceof ApiError ? err.userMessage : 'Something went wrong. Please try again.');

/** Runs `task` now and every few seconds while the tab is visible. */
function usePoll(task: () => Promise<void>, everyMs: number) {
  useEffect(() => {
    void task();
    const timer = window.setInterval(() => document.visibilityState === 'visible' && void task(), everyMs);
    return () => window.clearInterval(timer);
  }, [task, everyMs]);
}

export default function ChatPage() {
  const me = useUser();
  const params = useSearchParams();
  const [conversations, setConversations] = useState<z.infer<typeof conversationsSchema>>([]);
  const [search, setSearch] = useState('');
  const [peer, setPeer] = useState<Person | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [attached, setAttached] = useState<ChatProduct | null>(null);
  const [picker, setPicker] = useState(false);
  const [productSearch, setProductSearch] = useState('');
  const [choices, setChoices] = useState<ChatProduct[]>([]);
  const [preview, setPreview] = useState<ChatProduct | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const [alerts, setAlerts] = useState<NotificationPermission>('denied');
  useEffect(() => {
    if ('Notification' in window) setAlerts(Notification.permission);
  }, []);

  // Arriving from "Chat" on a product or an order: open the person at that company, with the product attached.
  const shared = params.get('product');
  const company = params.get('org');
  useEffect(() => {
    if (!shared && !company) return;
    const start = async () => {
      let organizationId = company;
      if (shared) {
        const product = await api.get(`/chat/products/${shared}`, chatProductSchema);
        setAttached(product);
        organizationId = product.mine ? null : product.organizationId;
      }
      if (!organizationId) return;
      const [people, earlier] = await Promise.all([
        api.get(`/chat/people?organization=${organizationId}`, peopleSchema),
        api.get('/chat/conversations', conversationsSchema),
      ]);
      const contact = earlier.find((c) => people.some((p) => p.id === c.id)) ?? people[0];
      if (contact) setPeer(contact);
      else setFailure('Nobody at this company can receive messages yet.');
    };
    start().catch((err) => setFailure(message(err)));
  }, [shared, company]);

  usePoll(
    useCallback(async () => {
      try {
        setConversations(await api.get('/chat/conversations', conversationsSchema));
      } catch (err) {
        setFailure(message(err));
      }
    }, []),
    CONVERSATIONS_MS,
  );

  const peerId = peer?.id;
  // A slow answer for the previous chat must not land in the one now open.
  const openPeer = useRef(peerId);
  openPeer.current = peerId;
  usePoll(
    useCallback(async () => {
      if (!peerId) return;
      try {
        const next = await api.get(`/chat/messages/${peerId}`, messagesSchema);
        if (openPeer.current === peerId) setMessages(next);
      } catch (err) {
        setFailure(message(err));
      }
    }, [peerId]),
    MESSAGES_MS,
  );

  useEffect(() => {
    if (!picker) return;
    const timer = window.setTimeout(() => {
      api
        .get(`/chat/products?search=${encodeURIComponent(productSearch)}`, z.array(chatProductSchema))
        .then(setChoices)
        .catch((err) => setFailure(message(err)));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [picker, productSearch]);

  const lastId = messages.at(-1)?.id;
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [lastId]);

  const open = (person: Person) => {
    if (person.id === peer?.id) return;
    setMessages([]);
    setFailure(null);
    setPeer(person);
  };

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!peer || sending || (!draft.trim() && !attached)) return;
    setSending(true);
    setFailure(null);
    try {
      await api.post(`/chat/messages/${peer.id}`, { body: draft.trim(), productId: attached?.id ?? null });
      setDraft('');
      setAttached(null);
      const next = await api.get(`/chat/messages/${peer.id}`, messagesSchema);
      if (openPeer.current === peer.id) setMessages(next);
    } catch (err) {
      setFailure(message(err));
    } finally {
      setSending(false);
    }
  };

  const q = search.trim().toLowerCase();
  const shownConversations = conversations.filter((c) => !q || `${c.name} ${c.organizationName ?? ''}`.toLowerCase().includes(q));

  const row = (p: Person, extra?: { text: string; unread: number }) => (
    <li key={p.id}>
      <button
        type="button"
        onClick={() => open(p)}
        aria-pressed={peer?.id === p.id}
        className={cn('flex w-full items-center justify-between gap-2 rounded-md p-3 text-left', peer?.id === p.id ? 'bg-signal-soft' : 'hover:bg-sunken')}
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-ink">{p.name}</span>
          <span className="block truncate text-xs text-ink-soft">
            {extra?.text ?? `${p.organizationName ?? ''} · ${p.organizationType ?? ''}`}
          </span>
        </span>
        {extra && extra.unread > 0 && peer?.id !== p.id && <Badge tone="info">{extra.unread}</Badge>}
      </button>
    </li>
  );

  return (
    <div>
      <PageHeader
        title="Chat"
        description="Your conversations with suppliers and buyers."
        actions={
          alerts === 'default' ? (
            <Button variant="secondary" onClick={() => void Notification.requestPermission().then(setAlerts)}>
              <Bell className="mr-1.5 size-4" /> Turn on desktop alerts
            </Button>
          ) : undefined
        }
      />
      {failure && <Alert tone="danger" className="mb-4">{failure}</Alert>}
      {attached && !peer && <Alert tone="success" className="mb-4">Choose who to send “{attached.name}” to.</Alert>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <Sheet className={cn('p-3', peer && 'hidden lg:block')}>
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search your chats…" aria-label="Search your chats" className={cn(input, 'pl-9')} />
          </div>
          <ul className="max-h-[65dvh] space-y-1 overflow-y-auto">
            {shownConversations.map((c) => row(c, { text: c.body || 'Shared a product', unread: c.unread }))}
            {shownConversations.length === 0 && (
              <li className="p-3 text-sm text-ink-soft">
                {q ? 'No chats match.' : 'No chats yet. Start one with the Chat button on a product or an order.'}
              </li>
            )}
          </ul>
        </Sheet>

        <Sheet className={cn('flex h-[70dvh] flex-col', !peer && 'hidden lg:flex')}>
          {!peer ? (
            <EmptyState icon={MessageSquare} title="Choose a chat">
              Pick a conversation on the left.
            </EmptyState>
          ) : (
            <>
              <div className="flex items-center gap-2 border-b border-rail p-3">
                <button type="button" onClick={() => setPeer(null)} aria-label="Back to people" className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken lg:hidden">
                  <ArrowLeft className="size-4" />
                </button>
                <div>
                  <p className="text-sm font-semibold text-ink">{peer.name}</p>
                  <p className="text-xs text-ink-soft">{peer.organizationName}</p>
                </div>
              </div>

              <ol className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
                {messages.map((m) => {
                  const mine = m.senderId === me.id;
                  return (
                    <li key={m.id} className={cn('flex flex-col', mine ? 'items-end' : 'items-start')}>
                      <div className={cn('w-fit max-w-[85%] space-y-2 rounded-lg px-3 py-2 text-sm sm:max-w-[70%]', mine ? 'bg-signal text-signal-ink' : 'bg-sunken text-ink')}>
                        {m.productId && <div className="w-60 max-w-full"><ProductCard productId={m.productId} onOpen={setPreview} /></div>}
                        {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                      </div>
                      <span className="mt-0.5 text-[11px] text-ink-faint">{formatDateTime(m.createdAt)}</span>
                    </li>
                  );
                })}
                <div ref={end} />
              </ol>

              {picker && (
                <div className="border-t border-rail p-3">
                  <input type="search" autoFocus value={productSearch} onChange={(e) => setProductSearch(e.target.value)} placeholder="Search a product to share…" aria-label="Search products to share" className={input} />
                  <ul className="mt-2 max-h-48 overflow-y-auto">
                    {choices.map((p) => (
                      <li key={p.id}>
                        <button type="button" onClick={() => { setAttached(p); setPicker(false); }} className="flex w-full items-center gap-3 rounded-sm p-2 text-left hover:bg-sunken">
                          <ProductThumb productId={p.id} />
                          <span className="text-sm text-ink">{p.name} <span className="text-ink-soft">· {formatNpr(p.price)}</span></span>
                        </button>
                      </li>
                    ))}
                    {choices.length === 0 && <li className="p-2 text-sm text-ink-soft">No products found.</li>}
                  </ul>
                </div>
              )}

              <form onSubmit={send} className="border-t border-rail p-3">
                {attached && (
                  <div className="mb-2 flex items-center justify-between gap-2 rounded-sm bg-sunken px-3 py-2 text-sm text-ink">
                    <span className="truncate">Sharing: {attached.name}</span>
                    <button type="button" onClick={() => setAttached(null)} aria-label="Remove product"><X className="size-4" /></button>
                  </div>
                )}
                <div className="flex gap-2">
                  <Button type="button" variant="secondary" onClick={() => setPicker((v) => !v)} aria-label="Share a product" aria-expanded={picker}>
                    <Package className="size-4" />
                  </Button>
                  <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={2000} placeholder="Write a message…" aria-label="Message" className={input} />
                  <Button type="submit" loading={sending} aria-label="Send">
                    <Send className="size-4" />
                  </Button>
                </div>
              </form>
            </>
          )}
        </Sheet>
      </div>

      {preview && <ProductPreview product={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}
