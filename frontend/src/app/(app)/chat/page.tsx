'use client';

import { io, type Socket } from 'socket.io-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { MessageSquare, Send, Search, X } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Sheet, SheetBody, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { api } from '@/lib/api';
import { connectSocket, getSocket } from '@/lib/socket';
import { formatDateTime } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan, useUser } from '@/providers/auth';

const messagesResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      orderId: z.string().nullable(),
      organizationId: z.string(),
      reviewer_id: z.string(),
      reviewer_name: z.string(),
      reviewer_type: z.string(),
      message: z.string(),
      created_at: z.string(),
    }),
  ),
});

type Message = z.infer<typeof messagesResponseSchema>['data'][number];

function ChatContent() {
  const user = useUser();
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [orderFilter, setOrderFilter] = useState<string>('');
  const [input, setInput] = useState('');
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [sending, setSending] = useState(false);
  const canChat = useCan('chat.use');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [socket, setSocket] = useState<Socket | null>(null);

  const loadMessages = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const res = await api.get(
        `/chat/messages?limit=100${orderFilter ? `&orderId=${orderFilter}` : ''}`,
        messagesResponseSchema,
      );
      setMessages(res.data);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else throw err;
    } finally {
      setLoading(false);
    }
  }, [orderFilter]);

  useEffect(() => {
    void loadMessages();
  }, [loadMessages]);

  useEffect(() => {
    if (!user) return;

    const socketInstance = connectSocket(user.id);
    setSocket(socketInstance);

    socketInstance.on('connect', () => {
      // eslint-disable-next-line no-console
      console.log('[Socket.IO] Connected:', socketInstance.id);
    });

    socketInstance.on('disconnect', () => {
      // eslint-disable-next-line no-console
      console.log('[Socket.IO] Disconnected');
    });

    socketInstance.on('chat:message', (msg: Message) => {
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [msg, ...prev].sort(
          (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
        );
      });
    });

    return () => {
      socketInstance.disconnect();
    };
  }, [user]);

  useEffect(() => {
    if (!socket) return;
    if (orderFilter) {
      socket.emit('join:order', orderFilter);
    } else {
      socket.emit('leave:order', orderFilter);
    }
  }, [orderFilter, socket]);

  const onSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    setSending(true);
    try {
      await api.post('/chat/messages', {
        order_id: orderFilter || null,
        reviewer_id: user.id,
        reviewer_name: user.name,
        reviewer_type: user.kind,
        message: input.trim(),
      });
      setInput('');
      await loadMessages();
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else setFailure(new ApiError({ status: 0, code: 'network_error', title: 'Network error' }));
    } finally {
      setSending(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Order chat"
        description="Send and read messages tied to an order."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setOrderFilter('')}>
              Clear order filter
            </Button>
          </div>
        }
      />

      {failure && <Alert tone="danger" className="mb-6">{failure.userMessage}</Alert>}

      <div className="mb-6 flex items-center gap-4">
        <Field label="Filter by order ID">
          {(c) => (
            <Input
              {...c}
              value={orderFilter}
              onChange={(e) => setOrderFilter(e.target.value)}
              placeholder="Order UUID"
              name="orderId"
            />
          )}
        </Field>
        <p className="text-xs text-ink-soft">
          {messages.length} message{messages.length === 1 ? '' : 's'}
        </p>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-soft">Loading messages...</div>
      ) : messages.length === 0 ? (
        <EmptyState icon={MessageSquare} title="No messages yet">
          Send a message to start a conversation about an order.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-2 border border-rail rounded-sm bg-surface h-[600px] overflow-hidden">
          <div className="overflow-y-auto p-4 space-y-4" ref={messagesEndRef}>
            {messages.map((m) => (
              <div
                key={m.id}
                className={`max-w-[80%] p-3 rounded-sm text-sm ${
                  m.reviewer_id === user.id ? 'ml-auto bg-signal text-white' : 'bg-sunken text-ink'
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider opacity-70">
                    {m.reviewer_name}
                  </span>
                  <span className="text-[10px] opacity-50">{formatDateTime(m.created_at)}</span>
                </div>
                <p className="break-words">{m.message}</p>
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>
          <form onSubmit={onSend} className="p-3 border-t border-rail bg-surface" noValidate>
            <div className="flex gap-2">
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Type a message..."
                className="flex-1"
              />
              <Button type="submit" disabled={sending || !input.trim()}>
                <Send className="size-4" />
                send
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default function ChatPage() {
  return (
    <RequirePermission anyOf={['chat.use']}>
      <ChatContent />
    </RequirePermission>
  );
}
