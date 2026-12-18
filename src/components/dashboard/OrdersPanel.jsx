import { useEffect, useMemo, useState } from 'react';
import { ClipboardList, KeyRound, MapPinned, MessageSquare, Search, Undo2 } from 'lucide-react';
import { apiRequest } from '../../api/client.js';
import StarRating from '../marketplace/StarRating.jsx';
import RefundOrderModal from './RefundOrderModal.jsx';
import OrderTrackingList from './OrderTrackingList.jsx';
import ProofOfDeliveryModal from '../ProofOfDeliveryModal.jsx';
import OrderChat from '../messages/OrderChat.jsx';
import { itemsList, itemsOf } from '../../lib/orderItems.js';
import { useToast } from '../../context/ToastContext.jsx';
import { getSocket } from '../../lib/socket.js';

const SUBTABS = [
  { key: 'order', label: 'Order', icon: ClipboardList },
  { key: 'tracking', label: 'Tracking', icon: MapPinned },
];

// Same short form as the Packing Queue's "Order #" (see PackingQueuePanel.jsx)
// — the full UUID is overkill for a human to read or search by.
const orderNumberOf = (o) => o.id.slice(0, 8);

// Refunding only makes sense once money has actually moved (ledger legs
// exist) and hasn't already been reversed or written off.
const REFUNDABLE_STATUSES = ['PACKING', 'READY_FOR_PICKUP', 'PICKED_UP', 'DELIVERED', 'DELIVERY_FAILED', 'RETURNED'];

const STATUS_STYLES = {
  AWAITING_PAYMENT: 'bg-slate-100 text-slate-600 border-slate-200',
  PACKING: 'bg-amber-100 text-amber-700 border-amber-300',
  READY_FOR_PICKUP: 'bg-amber-100 text-amber-700 border-amber-300',
  PICKED_UP: 'bg-secondary/10 text-secondary border-secondary/30',
  DELIVERED: 'bg-primary/10 text-primary-dark border-primary/30',
  CANCELLED: 'bg-red-100 text-red-700 border-red-300',
  REFUNDED: 'bg-red-100 text-red-700 border-red-300',
  DELIVERY_FAILED: 'bg-red-100 text-red-700 border-red-300',
  RETURNED: 'bg-slate-100 text-slate-700 border-slate-300',
};

/**
 * Seller-side "every order, one row each" view — shared across the
 * warehouse, shop, and reseller dashboards, each passing its own
 * `endpoint` (their existing GET .../orders route, called with no ?status
 * filter so it returns full history rather than just the packing queue).
 * Each row shows the rating/feedback the buyer left, if any.
 *
 * `refundEndpoint`, when passed (warehouse and shop dashboards only — see
 * warehouse.routes.ts / shop.routes.ts's POST .../orders/:orderId/refund),
 * adds a Refund action per eligible row. Omitted entirely for the reseller
 * dashboard, which isn't allowed to issue refunds.
 */
export default function OrdersPanel({ endpoint, showSeller = false, refundEndpoint, canResetCode = false }) {
  const [subTab, setSubTab] = useState('order');
  const [proofOf, setProofOf] = useState(null);
  const [orders, setOrders] = useState(null);
  const [search, setSearch] = useState('');
  const [refundingOrder, setRefundingOrder] = useState(null);
  const [chatOrder, setChatOrder] = useState(null);

  useEffect(() => {
    setOrders(null);
    setSearch('');
    apiRequest(endpoint).then(setOrders);
  }, [endpoint]);

  // A code locking at the door (or being reset) shows without a refresh.
  useEffect(() => {
    if (!canResetCode) return undefined;
    const socket = getSocket();
    if (!socket) return undefined;
    const reload = () => apiRequest(endpoint).then(setOrders).catch(() => {});
    socket.on('PACKAGES_UPDATED', reload);
    return () => socket.off('PACKAGES_UPDATED', reload);
  }, [canResetCode, endpoint]);

  const { notify } = useToast();
  const [resetting, setResetting] = useState(null);
  // After 5 wrong codes the driver calls the vendor, who sends the customer
  // a new code (backend-node POST /dispatch/orders/:id/delivery-code/reset).
  async function resetCode(order) {
    setResetting(order.id);
    try {
      const { texted } = await apiRequest(`/dispatch/orders/${order.id}/delivery-code/reset`, { method: 'POST' });
      notify(texted ? 'New code sent to the customer by text — tell the driver to ask them for it.' : 'New code is on the customer’s order page — tell the driver to ask them for it.');
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, deliveryCodeLockedAt: null } : o)));
    } catch (err) {
      notify(err.message);
    } finally {
      setResetting(null);
    }
  }
  const lockedOrders = canResetCode ? (orders ?? []).filter((o) => o.status === 'PICKED_UP' && o.deliveryCodeLockedAt) : [];

  function handleRefunded(updatedOrder) {
    setOrders((prev) => prev.map((o) => (o.id === updatedOrder.id ? { ...o, ...updatedOrder } : o)));
    setRefundingOrder(null);
  }

  const itemTitleOf = (o) => itemsList(o);

  const filteredOrders = useMemo(() => {
    if (!orders) return orders;
    const q = search.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter((o) =>
      [orderNumberOf(o), itemTitleOf(o), o.resellerStore?.storeName, o.status.replaceAll('_', ' ')]
        .filter(Boolean)
        .some((field) => field.toLowerCase().includes(q)),
    );
  }, [orders, search]);

  return (
    <div>
      <h2 className="font-bold text-navy text-lg mb-4">Orders</h2>

      {lockedOrders.map((o) => (
        <div key={o.id} className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 space-y-2">
          <p className="flex gap-2">
            <KeyRound className="w-4 h-4 shrink-0" />
            <span>
              <strong>Delivery code locked — order #{orderNumberOf(o)}</strong>
              {o.driver && <> ({o.driver.fullName})</>}. The driver entered a wrong code 5 times at the door. Reset it to send the customer a new code; the driver asks them for it and carries on. You won’t see the code.
            </span>
          </p>
          <button
            type="button"
            disabled={resetting === o.id}
            onClick={() => resetCode(o)}
            className="btn-primary text-xs font-bold px-3 py-2 rounded-lg transition disabled:opacity-40"
          >
            {resetting === o.id ? 'Resetting…' : 'Reset code & send the customer a new one'}
          </button>
        </div>
      ))}

      <div className="flex gap-1 border-b border-slate-200 mb-6">
        {SUBTABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setSubTab(key)}
            className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-bold border-b-2 transition ${
              subTab === key ? 'border-primary text-navy' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>

      {orders === null && <p className="text-sm text-slate-500">Loading…</p>}
      {orders?.length === 0 && <p className="text-sm text-slate-500">No orders yet.</p>}

      {orders?.length > 0 && (
        <>
          <div className="relative mb-4 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by order #, item, or seller…"
              className="w-full bg-white border border-slate-300 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-secondary/20 focus:border-secondary"
            />
          </div>

          {filteredOrders.length === 0 ? (
            <p className="text-sm text-slate-500">No orders match “{search}”.</p>
          ) : subTab === 'tracking' ? (
            <OrderTrackingList orders={filteredOrders} />
          ) : (
            <div className="card overflow-hidden">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="table-header-row uppercase">
                  <tr>
                    <th className="px-5 py-3">Order #</th>
                    <th className="px-5 py-3">Item</th>
                    {showSeller && <th className="px-5 py-3">Sold Via</th>}
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Amount</th>
                    <th className="px-5 py-3">Proof</th>
                    <th className="px-5 py-3">Rating</th>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-5 py-3">Chat</th>
                    {refundEndpoint && <th className="px-5 py-3">Refund</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredOrders.map((o) => (
                    <tr key={o.id} className="hover:bg-surface transition">
                      <td className="px-5 py-3 font-mono text-slate-500">#{orderNumberOf(o)}</td>
                      <td className="px-5 py-3 text-slate-900">
                        {itemsOf(o).map((item) => (
                          <p key={item.id} className="font-bold">
                            {item.quantity > 1 && <span className="font-normal text-slate-500">{item.quantity} × </span>}
                            {item.title}
                          </p>
                        ))}
                      </td>
                      {showSeller && <td className="px-5 py-3">{o.resellerStore?.storeName ?? '—'}</td>}
                      <td className="px-5 py-3">
                        <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ${STATUS_STYLES[o.status] || STATUS_STYLES.AWAITING_PAYMENT}`}>
                          {o.status.replaceAll('_', ' ')}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-slate-900">J${Number(o.totalPaidJmd).toLocaleString()}</td>
                      <td className="px-5 py-3">
                        {o.proofOfDeliveryImageUrl ? (
                          <a href={o.proofOfDeliveryImageUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2">
                            <img
                              src={o.proofOfDeliveryImageUrl}
                              alt="Proof of delivery"
                              className="w-9 h-9 object-cover rounded-md border border-slate-200"
                            />
                            {/* The automatic check couldn't see the person or ID the driver said the photo shows. */}
                            {o.proofOfDeliveryCheck === 'FLAGGED' && (
                              <span title={o.proofOfDeliveryNote ?? ''} className="text-[10px] font-bold uppercase text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                                Check photo
                              </span>
                            )}
                          </a>
                        ) : o.status === 'DELIVERED' && o.shipmentNumber ? (
                          // Delivered with the customer's code and signature.
                          <button type="button" onClick={() => setProofOf(o.id)} className="font-bold text-primary hover:underline">
                            Receipt
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3">
                        {o.ratings?.length ? (
                          <StarRating value={o.ratings.reduce((sum, r) => sum + r.rating, 0) / o.ratings.length} size="w-3.5 h-3.5" />
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-slate-500">{new Date(o.createdAt).toLocaleDateString()}</td>
                      <td className="px-5 py-3">
                        {/* Customer, driver, seller or reseller — whoever the order has. */}
                        {o.status === 'AWAITING_PAYMENT' ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setChatOrder(o)}
                            className="flex items-center gap-1 text-[10px] font-bold uppercase text-secondary hover:text-secondary-dark"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            Message
                          </button>
                        )}
                      </td>
                      {refundEndpoint && (
                        <td className="px-5 py-3">
                          {REFUNDABLE_STATUSES.includes(o.status) ? (
                            <button
                              type="button"
                              onClick={() => setRefundingOrder(o)}
                              className="flex items-center gap-1 text-[10px] font-bold uppercase text-red-600 hover:text-red-700"
                            >
                              <Undo2 className="w-3.5 h-3.5" />
                              Refund
                            </button>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {refundingOrder && (
        <RefundOrderModal
          endpoint={refundEndpoint(refundingOrder.id)}
          orderNumber={orderNumberOf(refundingOrder)}
          onClose={() => setRefundingOrder(null)}
          onRefunded={handleRefunded}
        />
      )}
      {proofOf && <ProofOfDeliveryModal orderId={proofOf} onClose={() => setProofOf(null)} />}
      {chatOrder && <OrderChat orderId={chatOrder.id} title={`Order #${orderNumberOf(chatOrder)} · ${itemsList(chatOrder)}`} onClose={() => setChatOrder(null)} />}
    </div>
  );
}
