import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../api/client.js';
import { useToast } from '../../context/ToastContext.jsx';

const REASONS = { CUSTOMER_UNAVAILABLE: 'customer unavailable', WRONG_ADDRESS: 'wrong address', REFUSED: 'refused', UNSAFE_LOCATION: 'unsafe location', DAMAGED: 'damaged', OTHER: 'other' };

// Admin → Disputes: failed IsleDash deliveries waiting on a decision
// (backend-node modules/settlement). The vendor disputed paying the driver,
// or hasn't settled yet. IsleVendor makes the final call: pay the driver
// (the customer gets the item cost back) or refund everything.
export default function DisputesPanel() {
  const { notify } = useToast();
  const [orders, setOrders] = useState(null);
  const [deciding, setDeciding] = useState(null); // { orderId, payDriver, reason }

  const load = useCallback(() => {
    apiRequest('/admin/settlements')
      .then((r) => setOrders(r.orders))
      .catch((err) => notify(err.message));
  }, [notify]);
  useEffect(load, [load]);

  async function submit(e) {
    e.preventDefault();
    try {
      await apiRequest(`/admin/orders/${deciding.orderId}/settle-failed`, { method: 'POST', body: { payDriver: deciding.payDriver, reason: deciding.reason } });
      notify(deciding.payDriver ? 'Driver paid; the customer is refunded the item cost.' : 'Refunded in full; the driver isn’t paid.');
      setDeciding(null);
      load();
    } catch (err) {
      notify(err.message);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-bold text-navy text-lg">Failed-delivery disputes</h2>
        <p className="text-xs text-slate-500">Packages that came back. Disputed ones need your decision; the rest are waiting for the seller.</p>
      </div>
      {!orders && <p className="text-sm text-slate-500">Loading…</p>}
      {orders?.length === 0 && <p className="text-sm text-slate-500">Nothing waiting.</p>}
      {orders?.map((o) => (
        <div key={o.id} className="bg-white border border-slate-200 shadow-sm rounded-xl p-4 text-xs space-y-2">
          <div className="flex flex-wrap justify-between gap-2">
            <p className="font-bold text-slate-900">
              {o.shipmentNumber ?? `#${o.id.slice(0, 8)}`} · {o.shop?.shopName ?? o.warehouse?.name} → {o.customer.fullName}
            </p>
            <span className={`px-2 py-0.5 rounded border ${o.failedSettlement === 'DISPUTED' ? 'bg-amber-100 text-amber-800 border-amber-300' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>
              {o.failedSettlement === 'DISPUTED' ? 'Disputed by the seller' : 'Waiting for the seller'}
            </span>
          </div>
          <p className="text-slate-600">
            Driver {o.driver?.fullName ?? '—'} · {o.deliveryAttempts} {o.deliveryAttempts === 1 ? 'attempt' : 'attempts'} · {REASONS[o.deliveryFailureReason] ?? '—'} · fee J${Number(o.driverFeeJmd).toLocaleString()}
          </p>
          {o.failedSettlementNote && <p className="text-amber-800">Seller: “{o.failedSettlementNote}”</p>}
          <details>
            <summary className="cursor-pointer text-slate-500">Timeline</summary>
            <ul className="mt-1 space-y-0.5 text-slate-600">
              {o.trackingEvents.map((e, i) => (
                <li key={i}>
                  {new Date(e.createdAt).toLocaleString()} — {e.note ?? e.status.replaceAll('_', ' ').toLowerCase()}
                </li>
              ))}
            </ul>
          </details>
          {deciding?.orderId === o.id ? (
            <form onSubmit={submit} className="space-y-2">
              <p className="font-bold">{deciding.payDriver ? 'Pay the driver; refund the customer the item cost' : 'Don’t pay the driver; refund the customer everything'}</p>
              <textarea required minLength={5} maxLength={500} rows={2} placeholder="Reason (kept in the audit log)" className="w-full border border-slate-300 rounded-lg px-2 py-1.5" value={deciding.reason} onChange={(e) => setDeciding((d) => ({ ...d, reason: e.target.value }))} />
              <div className="flex gap-2">
                <button type="button" onClick={() => setDeciding(null)} className="bg-slate-100 text-slate-700 font-bold px-3 py-2 rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="btn-primary font-bold px-3 py-2 rounded-lg">
                  Confirm
                </button>
              </div>
            </form>
          ) : (
            <div className="flex gap-2">
              <button type="button" onClick={() => setDeciding({ orderId: o.id, payDriver: true, reason: '' })} className="btn-primary font-bold px-3 py-2 rounded-lg">
                Pay the driver
              </button>
              <button type="button" onClick={() => setDeciding({ orderId: o.id, payDriver: false, reason: '' })} className="bg-slate-100 text-slate-700 font-bold px-3 py-2 rounded-lg">
                Refund everything
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
