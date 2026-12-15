'use client';

import { useEffect, useRef, useState } from 'react';
import { Bot, Send, Trash2, X } from 'lucide-react';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { ApiError } from '@/lib/problem';

// The model writes **bold**; show it as bold text instead of asterisks.
const bold = (text: string) => text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));

const history = z.object({ data: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string() })) });
type Message = z.infer<typeof history>['data'][number];

/** A floating chat with the read-only assistant. It only knows this organization's own orders, products, stock and credit. */
export function AssistantWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || loaded) return;
    api.get('/assistant/messages', history).then((r) => { setMessages(r.data); setLoaded(true); }).catch(() => setLoaded(true));
  }, [open, loaded]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [messages, busy, open]);

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    const message = text.trim();
    if (!message || busy) return;
    setText('');
    setFailure(null);
    setMessages((m) => [...m, { role: 'user', content: message }]);
    setBusy(true);
    try {
      const { reply } = await api.post('/assistant/messages', { message }, z.object({ reply: z.string() }));
      setMessages((m) => [...m, { role: 'assistant', content: reply }]);
    } catch (err) {
      // A 5xx normally hides its text; for the assistant the reason ("not set up") is worth showing.
      setFailure(err instanceof ApiError && err.status === 503 ? 'The assistant is not set up yet.' : err instanceof ApiError ? err.userMessage : 'The assistant could not answer. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    await api.delete('/assistant/messages').catch(() => undefined);
    setMessages([]);
  };

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} aria-label="Open the assistant"
        className="fixed bottom-4 right-4 z-40 flex size-12 items-center justify-center rounded-full bg-signal text-signal-ink shadow-lg hover:opacity-90">
        <Bot className="size-5" />
      </button>
    );
  }

  return (
    <section aria-label="Assistant" className="fixed inset-x-2 bottom-2 z-40 flex h-[min(34rem,calc(100dvh-1rem))] flex-col rounded-md border border-rail-strong bg-surface shadow-2xl sm:inset-x-auto sm:bottom-4 sm:right-4 sm:w-96">
      <header className="flex items-center justify-between gap-2 border-b border-rail px-4 py-3">
        <div>
          <h2 className="font-display text-base text-ink">Assistant</h2>
          <p className="text-xs text-ink-soft">Answers about your own orders, products, stock and credit.</p>
        </div>
        <div className="flex gap-1">
          <button type="button" onClick={() => void clear()} aria-label="Clear the conversation" className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken"><Trash2 className="size-4" /></button>
          <button type="button" onClick={() => setOpen(false)} aria-label="Close the assistant" className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken"><X className="size-4" /></button>
        </div>
      </header>
      <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm" aria-live="polite">
        {messages.length === 0 && loaded && <p className="text-ink-soft">Try: &quot;Which of my orders are still pending?&quot; or &quot;How much credit have I used?&quot;</p>}
        {messages.map((m, i) => (
          <div key={i} className={m.role === 'user' ? 'ml-8 rounded-md bg-signal-soft px-3 py-2 text-ink' : 'mr-8 rounded-md bg-sunken px-3 py-2 text-ink'}>
            <p className="whitespace-pre-wrap break-words">{bold(m.content)}</p>
          </div>
        ))}
        {busy && <p className="text-ink-soft">Thinking…</p>}
        {failure && <p className="text-danger">{failure}</p>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => void send(e)} className="flex gap-2 border-t border-rail p-3">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Ask about your business…" aria-label="Your question"
          className="h-10 min-w-0 flex-1 rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink focus:border-signal focus:outline-none" />
        <Button type="submit" disabled={busy || !text.trim()} aria-label="Send"><Send className="size-4" /></Button>
      </form>
    </section>
  );
}
