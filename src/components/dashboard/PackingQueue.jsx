import { useCallback, useEffect, useState } from 'react';
import { ClipboardList, Printer, Truck, PackageCheck, Store, CarFront, Undo2, XCircle } from 'lucide-react';
import ReportFailedDeliveryModal, { FAILURE_REASONS } from './ReportFailedDeliveryModal.jsx';
import { apiRequest } from '../../api/client.js';
import { useToast } from '../../context/ToastContext.jsx';
import { printOrderLabel } from '../../lib/printLabel.js';
import { itemsOf } from '../../lib/orderItems.js';
import OpenInMaps from '../OpenInMaps.jsx';
import OrderPackagesPanel from './OrderPackagesPanel.jsx';
import PickupScheduleModal from './PickupScheduleModal.jsx';

const METHOD = {
  ISLEDASH: { label: 'IsleDash', icon: Truck, ready: 'Mark Boxed & Ready for Pickup' },
  SELLER_DELIVERY: { label: 'Your delivery', icon: CarFront, ready: 'Mark Packed & Ready to Deliver', complete: 'Mark Delivered' },
  PICKUP: { label: 'Customer pickup', icon: Store, ready: 'Mark Ready for Collection', complete: 'Mark Collected' },
};

/**
 * The warehouse/shop packing queue: paid orders waiting to be boxed, and
 * ready ones waiting for the customer to collect, the seller's own delivery,
 * or an IsleDash driver. An IsleDash order's packages each get a label here
 * (OrderPackagesPanel); it stays until the driver has scanned and collected
 * every package.
 *
 * `ordersEndpoint` is the business's GET .../orders route; `seller` is what
 * the printed label shows as the sender; `shareOf(order)` is the money line
 * this business sees on each card.
 */
export default function PackingQueue({ ordersEndpoint, seller, shareOf, showReseller = false }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null); // order id with a request in flight
  const [failingOrderId, setFailingOrderId] = useState(null);
  const [courierFor, setCourierFor] = useState(null); // { orderId, courierName, trackingNumber, trackingUrl }
  const [restock, setRestock] = useState({}); // order id -> put the items back in stock
  const [scheduling, setScheduling] = useState(null); // { order, mode: 'ready' | 'reschedule' }
  const [quotes, setQuotes] = useState(null); // the business's couriers, priced for courierFor's order
  const [disputing, setDisputing] = useState(null); // { orderId, note }
  const { notify } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    // Failed deliveries too: the business confirms when the package is back.
    Promise.all([
      apiRequest(`${ordersEndpoint}?status=PACKING`),
      apiRequest(`${ordersEndpoint}?status=READY_FOR_PICKUP`),
      apiRequest(`${ordersEndpoint}?status=DELIVERY_FAILED`),
      apiRequest(`${ordersEndpoint}?status=RETURNED`),
    ])
      // Returned IsleDash deliveries wait here until the driver's pay is settled.
      .then(([packing, ready, failed, returned]) =>
        setOrders([...returned.filter((o) => ['PENDING_VENDOR', 'DISPUTED'].includes(o.failedSettlement)), ...failed, ...packing, ...ready]),
      )
      .catch((err) => notify(err.message))
      .finally(() => setLoading(false));
  }, [ordersEndpoint, notify]);

  useEffect(load, [load]);

  async function act(order, action) {
    setBusy(order.id);
    try {
      const result = await apiRequest(`/dispatch/orders/${order.id}/${action}`, { method: 'POST' });
      if (action === 'complete') notify(order.deliveryMethod === 'PICKUP' ? 'Marked as collected.' : 'Marked as delivered.');
      else if (order.deliveryMethod === 'ISLEDASH') notify(result.dispatched ? 'Boxed & offered to your drivers!' : result.reason);
      else notify(order.deliveryMethod === 'PICKUP' ? "Ready — we'll keep it here until the customer collects." : 'Ready to go out with your delivery.');
      load();
    } catch (err) {
      notify(err.message);
    } finally {
      setBusy(null);
    }
  }

  async function markReturned(order) {
    setBusy(order.id);
    try {
      await apiRequest(`/dispatch/orders/${order.id}/returned`, { method: 'POST', body: { restock: Boolean(restock[order.id]) } });
      notify(restock[order.id] ? 'Returned and put back in stock.' : 'Marked as returned.');
      load();
    } catch (err) {
      notify(err.message);
    } finally {
      setBusy(null);
    }
  }

  // A failed IsleDash delivery that came back: pay the driver and refund the
  // customer the item cost, or dispute it for IsleVendor to decide.
  async function settle(order, decision, note) {
    setBusy(order.id);
    try {
      await apiRequest(`/dispatch/orders/${order.id}/settle-failed`, { method: 'POST', body: { decision, ...(note ? { note } : {}) } });
      notify(decision === 'APPROVE' ? 'Driver paid; the customer is refunded the item cost.' : 'Sent to IsleVendor to decide.');
      setDisputing(null);
      load();
    } catch (err) {
      notify(err.message);
    } finally {
      setBusy(null);
    }
  }

  // An IsleDash pickup taken back to packing, before the driver scans anything.
  async function takeBack(order) {
    if (!window.confirm('Take this order back to packing? Drivers stop seeing it until you mark it ready again.')) return;
    setBusy(order.id);
    try {
      await apiRequest(`/dispatch/orders/${order.id}/cancel-pickup`, { method: 'POST' });
      notify('Back to packing.');
      load();
    } catch (err) {
      notify(err.message);
    } finally {
      setBusy(null);
    }
  }

  function openCourier(order) {
    setCourierFor({
      orderId: order.id,
      courierName: order.courierName ?? '',
      courierProviderId: order.courierProviderId ?? '',
      trackingNumber: order.trackingNumber ?? '',
      trackingUrl: order.trackingUrl ?? '',
      courierCostJmd: order.courierCostJmd == null ? '' : String(Number(order.courierCostJmd)),
    });
    setQuotes(null);
    apiRequest(`/dispatch/orders/${order.id}/courier-quotes`)
      .then((r) => setQuotes(r.quotes))
      .catch(() => setQuotes([]));
  }

  // Picking a saved courier fills its name and, if empty, its estimated cost.
  function pickCourier(id) {
    const q = quotes?.find((x) => x.courierProviderId === id);
    setCourierFor((c) => ({
      ...c,
      courierProviderId: id,
      courierName: q ? q.companyName : c.courierName,
      courierCostJmd: q?.feeJmd && c.courierCostJmd === '' ? String(Number(q.feeJmd)) : c.courierCostJmd,
    }));
  }

  async function saveCourier(e) {
    e.preventDefault();
    try {
      await apiRequest(`/dispatch/orders/${courierFor.orderId}/courier`, {
        method: 'PUT',
        body: {
          courierName: courierFor.courierName,
          trackingNumber: courierFor.trackingNumber || null,
          trackingUrl: courierFor.trackingUrl || null,
          courierCostJmd: courierFor.courierCostJmd === '' ? null : Number(courierFor.courierCostJmd),
          courierProviderId: courierFor.courierProviderId || null,
        },
      });
      notify('Courier details saved — the customer can see them.');
      setCourierFor(null);
      load();
    } catch (err) {
      notify(err.message);
    }
  }

  const reasonLabel = (key) => FAILURE_REASONS.find(([k]) => k === key)?.[1] ?? key;

  return (
    <div>
      <div className="flex items-center gap-2 mb-6">
        <ClipboardList className="w-5 h-5 text-primary" />
        <div>
          <h2 className="font-bold text-navy text-lg">Packing Queue</h2>
          <p className="text-xs text-slate-500">Paid orders to box up, and pickups or your own deliveries waiting to be completed.</p>
        </div>
      </div>

      {loading && <p className="text-sm text-slate-500">Loading…</p>}
      {!loading && orders.length === 0 && <p className="text-sm text-slate-500">Nothing to pack right now.</p>}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {orders.map((order) => {
          const method = METHOD[order.deliveryMethod] ?? METHOD.ISLEDASH;
          const isReady = order.status === 'READY_FOR_PICKUP';
          const MethodIcon = method.icon;
          if (order.status === 'RETURNED') {
            return (
              <div key={order.id} className="bg-white border border-amber-200 shadow-sm p-4 rounded-xl space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span>Order #{order.id.slice(0, 8)}</span>
                  <span className="px-2 py-0.5 rounded border bg-amber-100 text-amber-800 border-amber-300">{order.failedSettlement === 'DISPUTED' ? 'With IsleVendor' : 'Settle the delivery'}</span>
                </div>
                <ul className="text-sm text-slate-900 space-y-0.5">
                  {itemsOf(order).map((item) => (
                    <li key={item.id}>
                      <span className="font-bold">{item.quantity} ×</span> {item.title}
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-slate-600">
                  The driver couldn’t deliver it{order.deliveryAttempts > 1 ? ` after ${order.deliveryAttempts} tries` : ''} ({reasonLabel(order.deliveryFailureReason)}) and brought it back.
                </p>
                {order.failedSettlement === 'DISPUTED' ? (
                  <p className="text-xs text-slate-500">You disputed paying the driver: “{order.failedSettlementNote}”. IsleVendor will decide.</p>
                ) : disputing?.orderId === order.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      settle(order, 'DISPUTE', disputing.note);
                    }}
                    className="space-y-2"
                  >
                    <textarea
                      required
                      minLength={5}
                      maxLength={500}
                      rows={2}
                      placeholder="Why shouldn’t the driver be paid?"
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs"
                      value={disputing.note}
                      onChange={(e) => setDisputing((d) => ({ ...d, note: e.target.value }))}
                    />
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setDisputing(null)} className="flex-1 bg-slate-100 text-slate-700 text-xs font-bold py-2 rounded-lg">
                        Cancel
                      </button>
                      <button type="submit" disabled={busy === order.id} className="flex-1 bg-amber-600 text-white text-xs font-bold py-2 rounded-lg disabled:opacity-50">
                        Send to IsleVendor
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs text-slate-500">Paying the driver refunds the customer the item cost — not the delivery.</p>
                    <button
                      type="button"
                      disabled={busy === order.id}
                      onClick={() => window.confirm('Pay the driver the delivery fee and refund the customer the item cost?') && settle(order, 'APPROVE')}
                      className="w-full btn-primary text-xs font-bold py-2.5 rounded-lg disabled:opacity-50"
                    >
                      Pay the driver &amp; refund the item
                    </button>
                    <button type="button" onClick={() => setDisputing({ orderId: order.id, note: '' })} className="w-full text-xs font-bold text-amber-700 hover:underline">
                      The driver shouldn’t be paid — dispute
                    </button>
                  </div>
                )}
              </div>
            );
          }
          if (order.status === 'DELIVERY_FAILED') {
            return (
              <div key={order.id} className="bg-white border border-red-200 shadow-sm p-4 rounded-xl space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span>Order #{order.id.slice(0, 8)}</span>
                  <span className="px-2 py-0.5 rounded border bg-red-100 text-red-700 border-red-300">Delivery failed</span>
                </div>
                <ul className="text-sm text-slate-900 space-y-0.5">
                  {itemsOf(order).map((item) => (
                    <li key={item.id}>
                      <span className="font-bold">{item.quantity} ×</span> {item.title}
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-red-700">
                  {reasonLabel(order.deliveryFailureReason)}
                  {order.deliveryFailureNote ? ` — ${order.deliveryFailureNote}` : ''}
                </p>
                <p className="text-xs text-slate-500">
                  {order.deliveryMethod === 'ISLEDASH' ? 'The driver is bringing it back.' : 'Bring it back from your delivery.'} The money stays held; refund from Orders if you need to.
                </p>
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" checked={Boolean(restock[order.id])} onChange={(e) => setRestock((r) => ({ ...r, [order.id]: e.target.checked }))} />
                  Put the items back in stock
                </label>
                <button
                  type="button"
                  disabled={busy === order.id}
                  onClick={() => markReturned(order)}
                  className="w-full flex items-center justify-center gap-2 btn-primary text-xs font-bold py-2.5 rounded-lg transition disabled:opacity-50"
                >
                  <Undo2 className="w-4 h-4" /> We have it back
                </button>
              </div>
            );
          }
          return (
            <div key={order.id} className="bg-white border border-slate-200 shadow-sm p-4 rounded-xl space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                <span>Order #{order.id.slice(0, 8)}</span>
                <span className="flex items-center gap-1.5">
                  <span className="flex items-center gap-1 bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-300">
                    <MethodIcon className="w-3.5 h-3.5" /> {method.label}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded border ${
                      isReady ? 'bg-sky-100 text-sky-700 border-sky-300' : 'bg-amber-100 text-amber-700 border-amber-300'
                    }`}
                  >
                    {isReady ? 'Ready' : 'Needs Packing'}
                  </span>
                </span>
              </div>
              <ul className="text-sm text-slate-900 space-y-0.5">
                {itemsOf(order).map((item) => (
                  <li key={item.id}>
                    <span className="font-bold">{item.quantity} ×</span> {item.title}
                  </li>
                ))}
              </ul>
              {showReseller && order.resellerStore && <p className="text-xs text-slate-500">Sold via {order.resellerStore.storeName}</p>}
              <p className="text-xs text-slate-500">
                {order.deliveryMethod === 'PICKUP' ? order.deliveryAddress : `Deliver to: ${order.deliveryAddress}`}
              </p>
              <OpenInMaps order={order} className="text-xs" />
              {order.customer && (
                <p className="text-xs text-slate-500">
                  Customer: {order.customer.fullName} · {order.customer.phoneNumber}
                </p>
              )}
              <p className="text-xs text-slate-500">{shareOf(order)}</p>
              {order.deliveryMethod === 'SELLER_DELIVERY' && (
                <div className="text-xs text-slate-600 flex flex-wrap items-center gap-2">
                  {order.courierName ? (
                    <span>
                      Sent with <strong>{order.courierName}</strong>
                      {order.trackingNumber && ` · ${order.trackingNumber}`}
                    </span>
                  ) : (
                    <span className="text-slate-400">Using a courier? Add its tracking for the customer.</span>
                  )}
                  <button type="button" onClick={() => openCourier(order)} className="font-bold text-primary hover:underline">
                    {order.courierName ? 'Edit' : 'Add courier'}
                  </button>
                  {isReady && (
                    <button type="button" onClick={() => setFailingOrderId(order.id)} className="font-bold text-red-700 hover:underline flex items-center gap-1">
                      <XCircle className="w-3.5 h-3.5" /> Couldn't deliver
                    </button>
                  )}
                </div>
              )}
              {order.deliveryMethod === 'ISLEDASH' && <OrderPackagesPanel order={order} onChanged={load} />}
              {order.deliveryMethod === 'ISLEDASH' && isReady ? (
                <div className="text-xs text-slate-600 space-y-1.5">
                  <p>
                    {order.pickupWindowStart
                      ? `Pickup scheduled ${new Date(order.pickupWindowStart).toLocaleString('en-JM', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}–${new Date(order.pickupWindowEnd).toLocaleTimeString('en-JM', { hour: 'numeric', minute: '2-digit' })}. `
                      : 'Offered to your drivers. '}
                    The driver scans every package here, then confirms the pickup.
                  </p>
                  <div className="flex gap-3">
                    <button type="button" onClick={() => setScheduling({ order, mode: 'reschedule' })} className="font-bold text-primary hover:underline">
                      Change pickup
                    </button>
                    <button type="button" disabled={busy === order.id} onClick={() => takeBack(order)} className="font-bold text-slate-600 hover:underline">
                      Take back to packing
                    </button>
                  </div>
                </div>
              ) : (
              <div className="flex gap-2">
                {order.deliveryMethod !== 'ISLEDASH' && (
                  <button
                    type="button"
                    onClick={() => printOrderLabel({ order, seller })}
                    className="flex items-center justify-center gap-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold py-2.5 px-3 rounded-lg transition shrink-0"
                  >
                    <Printer className="w-4 h-4" />
                    Print Label
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy === order.id}
                  // IsleDash: choose where and when the driver collects it first.
                  onClick={() => (order.deliveryMethod === 'ISLEDASH' && !isReady ? setScheduling({ order, mode: 'ready' }) : act(order, isReady ? 'complete' : 'ready'))}
                  className="flex-1 flex items-center justify-center gap-2 btn-primary text-xs font-bold py-2.5 rounded-lg transition disabled:opacity-50"
                >
                  {isReady ? <PackageCheck className="w-4 h-4" /> : <MethodIcon className="w-4 h-4" />}
                  {isReady ? method.complete : method.ready}
                </button>
              </div>
              )}
            </div>
          );
        })}
      </div>

      {failingOrderId && (
        <ReportFailedDeliveryModal
          orderId={failingOrderId}
          onClose={() => setFailingOrderId(null)}
          onReported={() => {
            setFailingOrderId(null);
            notify('Reported. Confirm here when the package is back with you.');
            load();
          }}
        />
      )}
      {scheduling && (
        <PickupScheduleModal
          order={scheduling.order}
          mode={scheduling.mode}
          onClose={() => setScheduling(null)}
          onDone={(result) => {
            setScheduling(null);
            if (scheduling.mode === 'ready') notify(result.dispatched ? 'Boxed & offered to your drivers!' : result.reason);
            else notify('Pickup updated — your driver has been told.');
            load();
          }}
        />
      )}
      {courierFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60" onClick={() => setCourierFor(null)} />
          <form onSubmit={saveCourier} className="relative bg-white border border-slate-200 shadow-xl rounded-2xl w-full max-w-sm p-6 space-y-3 text-sm">
            <h2 className="font-bold text-navy text-lg">Courier details</h2>
            {quotes?.length > 0 && (
              <label className="block text-xs text-slate-500">
                One of your couriers
                <select className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm mt-1" value={courierFor.courierProviderId} onChange={(e) => pickCourier(e.target.value)}>
                  <option value="">Someone else</option>
                  {quotes.map((q) => (
                    <option key={q.courierProviderId} value={q.courierProviderId}>
                      {q.companyName}
                      {q.feeJmd ? ` — about J$${Number(q.feeJmd).toLocaleString()}` : q.reason ? ` — ${q.reason}` : ''}
                    </option>
                  ))}
                </select>
                {courierFor.courierProviderId && quotes.find((q) => q.courierProviderId === courierFor.courierProviderId)?.hasTrackingLink && (
                  <span className="block mt-1 text-[11px] text-slate-400">The tracking link is filled in from the tracking number.</span>
                )}
              </label>
            )}
            {[
              ['courierName', 'Courier', true, 'e.g. Knutsford Express'],
              ['trackingNumber', 'Tracking number', false, ''],
              ['trackingUrl', 'Tracking link', false, 'https://…'],
              ['courierCostJmd', 'What you paid them (J$, optional, for your report)', false, ''],
            ].map(([field, label, required, placeholder]) => (
              <label key={field} className="block text-xs text-slate-500">
                {label}
                <input
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm mt-1"
                  type={field === 'trackingUrl' ? 'url' : field === 'courierCostJmd' ? 'number' : 'text'}
                  min={field === 'courierCostJmd' ? '0' : undefined}
                  required={required}
                  placeholder={placeholder}
                  value={courierFor[field]}
                  onChange={(e) => setCourierFor((c) => ({ ...c, [field]: e.target.value }))}
                />
              </label>
            ))}
            <div className="flex gap-2">
              <button type="button" onClick={() => setCourierFor(null)} className="flex-1 bg-slate-100 text-slate-700 text-xs font-bold py-2.5 rounded-lg">
                Cancel
              </button>
              <button type="submit" className="flex-1 btn-primary text-xs font-bold py-2.5 rounded-lg">
                Save
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
