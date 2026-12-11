import { useCallback, useEffect, useState } from 'react';
import { MessageSquare } from 'lucide-react';
import { apiRequest } from '../../api/client.js';
import { getSocket } from '../../lib/socket.js';
import OrderChat from './OrderChat.jsx';

const when = (d) => {
  const date = new Date(d);
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString('en-JM', { timeStyle: 'short' })
    : date.toLocaleDateString('en-JM', { dateStyle: 'medium' });
};

/**
 * Every order chat you're in, latest first — the same inbox for customers,
 * drivers, sellers (shop or warehouse team) and resellers. New chats start
 * from an order ("Message" on the order); this is where replies come in.
 */
export default function MessagesPanel({ heading = 'Order messages', intro }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [open, setOpen] = useState(null);

  const load = useCallback(
    () =>
      apiRequest('/messages/inbox')
        .then((r) => setItems(r.items))
        .catch((err) => setError(err.message)),
    [],
  );

  useEffect(() => {
    load();
    const socket = getSocket();
    socket?.on('ORDER_MESSAGE', load);
    return () => socket?.off('ORDER_MESSAGE', load);
  }, [load]);

  return (
    <div className="max-w-3xl">
      <h2 className="font-bold text-navy text-lg mb-1">{heading}</h2>
      <p className="text-sm text-slate-500 mb-4">{intro ?? 'Private chats about your orders. To start one, open the order and press Message.'}</p>

      {error && <p className="text-sm text-red-700">{error}</p>}
      {items === null && !error && <p className="text-sm text-slate-500">Loading…</p>}
      {items?.length === 0 && (
        <div className="card p-8 text-center">
          <MessageSquare className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm text-slate-500">No messages yet.</p>
        </div>
      )}

      {items?.length > 0 && (
        <div className="card divide-y divide-slate-100 overflow-hidden">
          {items.map((t) => (
            <button
              key={`${t.orderId}-${t.as}-${t.with}-${t.driverUserId ?? ''}`}
              type="button"
              onClick={() => setOpen(t)}
              className="w-full text-left px-5 py-3.5 hover:bg-surface transition flex items-start gap-3"
            >
              <div className="w-9 h-9 rounded-full bg-secondary/10 text-secondary font-bold flex items-center justify-center shrink-0">
                {t.withName.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className={`text-sm truncate ${t.unread ? 'font-black text-slate-900' : 'font-bold text-slate-800'}`}>
                    {t.withName} <span className="font-normal text-slate-500">· {t.withLabel}</span>
                  </p>
                  <span className="text-[11px] text-slate-400 shrink-0">{when(t.lastMessage.at)}</span>
                </div>
                <p className="text-[11px] text-slate-500">{t.shipmentNumber ? `Order ${t.shipmentNumber}` : `Order #${t.orderId.slice(0, 8)}`}</p>
                <p className={`text-xs truncate mt-0.5 ${t.unread ? 'text-slate-900' : 'text-slate-500'}`}>
                  {t.lastMessage.mine && 'You: '}
                  {t.lastMessage.body}
                </p>
              </div>
              {t.unread > 0 && <span className="bg-red-600 text-white rounded-full text-[11px] font-bold px-2 py-0.5 shrink-0">{t.unread}</span>}
            </button>
          ))}
        </div>
      )}

      {open && (
        <OrderChat
          orderId={open.orderId}
          start={{ as: open.as, with: open.with, driver: open.driverUserId && !open.canSend ? open.driverUserId : undefined }}
          onClose={() => {
            setOpen(null);
            load();
          }}
        />
      )}
    </div>
  );
}
