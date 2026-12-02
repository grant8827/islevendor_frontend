import { useCallback, useEffect, useState } from 'react';
import { Undo2 } from 'lucide-react';
import { apiRequest } from '../../api/client.js';
import { useToast } from '../../context/ToastContext.jsx';
import { getSocket } from '../../lib/socket.js';

export const RETURN_REASONS = { DAMAGED: 'Arrived damaged', WRONG_ITEM: 'Wrong item', NOT_AS_DESCRIBED: 'Not as described', CHANGED_MIND: 'Changed their mind', OTHER: 'Other' };
const STATUS = { REQUESTED: 'Waiting for you', APPROVED: 'Approved — on its way back', DECLINED: 'Declined', RECEIVED: 'Back & refunded', CANCELLED: 'Cancelled by the customer' };
const FILTERS = [
  ['', 'All'],
  ['REQUESTED', 'To decide'],
  ['APPROVED', 'Coming back'],
  ['RECEIVED', 'Refunded'],
];

/**
 * A business's return requests (backend-node modules/settlement): customers
 * ask within 7 days of delivery; the business approves or declines; once the
 * item is back, it confirms and the customer is refunded the item cost —
 * never the delivery cost.
 */
export default function ReturnsPanel({ kind, id }) {
  const { notify } = useToast();
  const [filter, setFilter] = useState('REQUESTED');
  const [rows, setRows] = useState(null);
  const [declining, setDeclining] = useState(null); // { id, reason }
  const [restock, setRestock] = useState({});
  const [busy, setBusy] = useState(null);

  const load = useCallback(() => {
    apiRequest(`/returns/by/${kind}/${id}${filter ? `?status=${filter}` : ''}`)
      .then((r) => setRows(r.returns))
      .catch((err) => notify(err.message));
  }, [kind, id, filter, notify]);
  useEffect(load, [load]);
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return undefined;
    socket.on('RETURN_REQUESTED', load);
    socket.on('RETURN_UPDATED', load);
    return () => {
      socket.off('RETURN_REQUESTED', load);
      socket.off('RETURN_UPDATED', load);
    };
  }, [load]);

  async function act(returnId, path, body, done) {
    setBusy(returnId);
    try {
      await apiRequest(`/returns/${returnId}/${path}`, { method: 'POST', body });
      notify(done);
      setDeclining(null);
      load();
    } catch (err) {
      notify(err.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className="flex items-center gap-2 mb-1">
        <Undo2 className="w-5 h-5 text-primary" />
        <h2 className="font-bold text-navy text-lg">Returns</h2>
      </div>
      <p className="text-xs text-slate-500 mb-4">
        Customers can ask within 7 days of delivery and bring the item back to you. When it’s back, confirm it here: they’re refunded the item cost, not the delivery.
      </p>
      <div className="flex gap-2 mb-4">
        {FILTERS.map(([v, l]) => (
          <button key={v} type="button" onClick={() => setFilter(v)} className={`text-xs font-bold px-3 py-1.5 rounded-lg border ${filter === v ? 'bg-navy text-white border-navy' : 'bg-white text-slate-600 border-slate-300'}`}>
            {l}
          </button>
        ))}
      </div>
      {!rows && <p className="text-sm text-slate-500">Loading…</p>}
      {rows?.length === 0 && <p className="text-sm text-slate-500">No returns here.</p>}
      <div className="grid md:grid-cols-2 gap-4">
        {rows?.map((r) => (
          <div key={r.id} className="bg-white border border-slate-200 shadow-sm rounded-xl p-4 space-y-2 text-sm">
            <div className="flex justify-between gap-2 text-xs text-slate-500">
              <span className="font-mono">{r.order.shipmentNumber ?? `#${r.order.id.slice(0, 8)}`}</span>
              <span className="px-2 py-0.5 rounded border bg-slate-50 border-slate-200">{STATUS[r.status]}</span>
            </div>
            <ul className="text-slate-900">
              {r.order.items.map((i) => (
                <li key={i.id}>
                  <span className="font-bold">{i.quantity} ×</span> {i.title}
                </li>
              ))}
            </ul>
            <p className="text-xs text-slate-600">
              <strong>{RETURN_REASONS[r.reason]}</strong>
              {r.note ? ` — “${r.note}”` : ''}
            </p>
            <p className="text-xs text-slate-500">
              {r.customer.fullName} · {r.customer.phoneNumber} · asked {new Date(r.createdAt).toLocaleDateString()}
            </p>
            {r.status === 'DECLINED' && <p className="text-xs text-slate-500">You declined: {r.declineReason}</p>}
            {r.status === 'RECEIVED' && <p className="text-xs text-emerald-700">Refunded J${Number(r.refundJmd).toLocaleString()}</p>}

            {r.status === 'REQUESTED' &&
              (declining?.id === r.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    act(r.id, 'decide', { approve: false, reason: declining.reason }, 'Declined — the customer has been told why.');
                  }}
                  className="space-y-2"
                >
                  <input required minLength={3} maxLength={500} placeholder="Why? (the customer sees this)" className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs" value={declining.reason} onChange={(e) => setDeclining((d) => ({ ...d, reason: e.target.value }))} />
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setDeclining(null)} className="flex-1 bg-slate-100 text-slate-700 text-xs font-bold py-2 rounded-lg">
                      Cancel
                    </button>
                    <button type="submit" disabled={busy === r.id} className="flex-1 bg-red-600 text-white text-xs font-bold py-2 rounded-lg">
                      Decline
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex gap-2">
                  <button type="button" disabled={busy === r.id} onClick={() => act(r.id, 'decide', { approve: true }, 'Approved — the customer can bring it back.')} className="flex-1 btn-primary text-xs font-bold py-2 rounded-lg">
                    Approve
                  </button>
                  <button type="button" onClick={() => setDeclining({ id: r.id, reason: '' })} className="flex-1 bg-slate-100 text-slate-700 text-xs font-bold py-2 rounded-lg">
                    Decline
                  </button>
                </div>
              ))}

            {r.status === 'APPROVED' && (
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" checked={Boolean(restock[r.id])} onChange={(e) => setRestock((s) => ({ ...s, [r.id]: e.target.checked }))} /> Put the items back in stock
                </label>
                <button
                  type="button"
                  disabled={busy === r.id}
                  onClick={() => window.confirm('It’s back with you? The customer will be refunded the item cost.') && act(r.id, 'received', { restock: Boolean(restock[r.id]) }, 'Refunded the item cost.')}
                  className="w-full btn-primary text-xs font-bold py-2 rounded-lg disabled:opacity-50"
                >
                  It’s back — refund the item cost
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
