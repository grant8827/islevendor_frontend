import { useCallback, useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, X } from 'lucide-react';
import { apiRequest } from '../../api/client.js';
import { getSocket } from '../../lib/socket.js';

const time = (d) => new Date(d).toLocaleString('en-JM', { dateStyle: 'medium', timeStyle: 'short' });
const chatKey = (c) => `${c.as}:${c.with}`;

/**
 * Private chats about one order (backend modules/messages). Shows who you
 * can message on this order — the customer, driver, seller or reseller —
 * one two-person chat at a time. `start` picks the chat to open first:
 * `{ with: 'DRIVER' }`, or from the inbox `{ as, with, driver }` (driver:
 * an earlier driver's chat, which is read-only).
 */
export default function OrderChat({ orderId, title, start, onClose }) {
  const [summary, setSummary] = useState(null);
  const [current, setCurrent] = useState(start?.as ? { as: start.as, with: start.with, driver: start.driver } : null);
  const [thread, setThread] = useState(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);

  const loadSummary = useCallback(
    () =>
      apiRequest(`/messages/orders/${orderId}`)
        .then((s) => {
          setSummary(s);
          setCurrent((cur) => {
            if (cur) return cur;
            const first = s.chats.find((c) => c.with === start?.with) ?? s.chats[0];
            return first ? { as: first.as, with: first.with } : null;
          });
        })
        // An earlier driver can't see the order any more, only their own chat.
        .catch(() => setSummary({ chats: [] })),
    [orderId, start?.with],
  );

  const loadThread = useCallback(() => {
    if (!current) return Promise.resolve();
    const q = current.driver ? `?driver=${current.driver}` : '';
    return apiRequest(`/messages/orders/${orderId}/${current.as}/${current.with}${q}`)
      .then((t) => {
        setThread(t);
        setError(null);
      })
      .catch((err) => setError(err.message));
  }, [orderId, current]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    setThread(null);
    loadThread().then(loadSummary);
    // Re-read when a message arrives for this order; poll as a fallback.
    const socket = getSocket();
    const onMessage = (p) => {
      if (p?.orderId === orderId) loadThread().then(loadSummary);
    };
    socket?.on('ORDER_MESSAGE', onMessage);
    const timer = setInterval(loadThread, 20_000);
    return () => {
      socket?.off('ORDER_MESSAGE', onMessage);
      clearInterval(timer);
    };
  }, [loadThread, loadSummary, orderId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [thread?.messages?.length]);

  async function send(e) {
    e.preventDefault();
    const body = draft.trim();
    if (!body || !current) return;
    setSending(true);
    try {
      const message = await apiRequest(`/messages/orders/${orderId}/${current.as}/${current.with}`, { method: 'POST', body: { body } });
      setThread((t) => (t ? { ...t, messages: [...t.messages, message] } : t));
      setDraft('');
      setError(null);
      loadSummary();
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  const chats = summary?.chats ?? [];
  const heading = title ?? (thread?.shipmentNumber ? `Order ${thread.shipmentNumber}` : `Order #${orderId.slice(0, 8)}`);

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-label="Order messages"
        className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl shadow-xl flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2 min-w-0">
            <MessageSquare className="w-5 h-5 text-secondary shrink-0" />
            <div className="min-w-0">
              <h3 className="font-bold text-navy truncate">Messages</h3>
              <p className="text-[11px] text-slate-500 truncate">{heading}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        {chats.length > 1 && (
          <div className="flex gap-1 px-3 pt-3 overflow-x-auto">
            {chats.map((c) => {
              const on = current && !current.driver && chatKey(c) === chatKey(current);
              return (
                <button
                  key={chatKey(c)}
                  type="button"
                  onClick={() => setCurrent({ as: c.as, with: c.with })}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border transition ${
                    on ? 'bg-navy text-white border-navy' : 'bg-white text-slate-600 border-slate-300 hover:border-navy'
                  }`}
                >
                  {c.withLabel}: {c.withName}
                  {c.unread > 0 && <span className="ml-1.5 bg-red-600 text-white rounded-full px-1.5 text-[10px]">{c.unread}</span>}
                </button>
              );
            })}
          </div>
        )}

        {thread && (
          <p className="px-5 pt-3 text-xs text-slate-500">
            Chatting with <span className="font-bold text-slate-800">{thread.withLabel.toLowerCase()} {thread.withName}</span>. Only the two of you see this.
          </p>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-2 min-h-[200px]">
          {summary && chats.length === 0 && !current && <p className="text-sm text-slate-500">There’s no one to message on this order yet.</p>}
          {current && !thread && !error && <p className="text-sm text-slate-500">Loading…</p>}
          {thread?.messages.length === 0 && <p className="text-sm text-slate-500">No messages yet. Say hello.</p>}
          {thread?.messages.map((m) => (
            <div key={m.id} className={`flex ${m.mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[80%] rounded-2xl px-3.5 py-2 ${m.mine ? 'bg-secondary text-white rounded-br-sm' : 'bg-slate-100 text-slate-900 rounded-bl-sm'}`}>
                <p className="text-sm whitespace-pre-wrap break-words">{m.body}</p>
                <p className={`text-[10px] mt-1 ${m.mine ? 'text-white/80' : 'text-slate-500'}`}>
                  {time(m.createdAt)}
                  {m.mine && m.readAt && ' · Seen'}
                </p>
              </div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        {error && <p className="mx-5 mb-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

        {thread && !thread.canSend ? (
          <p className="px-5 py-4 border-t border-slate-200 text-xs text-slate-500">{thread.reason ?? 'This chat is closed.'}</p>
        ) : (
          current && (
            <form onSubmit={send} className="flex gap-2 px-4 py-3 border-t border-slate-200">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) send(e);
                }}
                rows={1}
                maxLength={2000}
                placeholder="Write a message…"
                aria-label="Message"
                className="flex-1 resize-none border border-slate-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-secondary/20 focus:border-secondary"
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                aria-label="Send"
                className="btn-primary rounded-xl px-4 flex items-center gap-1.5 text-sm font-bold disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          )
        )}
      </div>
    </div>
  );
}
