import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { User, Package, ImageOff, LogOut, MapPin, Zap, KeyRound, FileCheck2, MessageSquare } from 'lucide-react';
import ProofOfDeliveryModal from '../components/ProofOfDeliveryModal.jsx';
import OrderReturn from '../components/OrderReturn.jsx';
import OrderChat from '../components/messages/OrderChat.jsx';
import MessagesPanel from '../components/messages/MessagesPanel.jsx';
import useOrderMessagesUnread from '../components/messages/useOrderMessagesUnread.js';
import { getSocket } from '../lib/socket.js';
import OrderLiveTracking from '../components/OrderLiveTracking.jsx';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import Navbar from '../components/marketplace/Navbar.jsx';
import StarRating from '../components/marketplace/StarRating.jsx';
import AddressFields from '../components/AddressFields.jsx';
import { addressPayload, mapsLink, toAddressForm } from '../lib/address.js';

const fieldClass =
  'w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-secondary/20 focus:border-secondary';

// The saved delivery address: shown, and editable. Checkout fills it in.
function DeliveryAddressPanel() {
  const { notify } = useToast();
  const [saved, setSaved] = useState(undefined);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(toAddressForm(null));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    apiRequest('/auth/address')
      .then(({ address }) => setSaved(address))
      .catch(() => setSaved(null));
  }, []);

  function startEditing() {
    setDraft(toAddressForm(saved));
    setError(null);
    setEditing(true);
  }

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const { address } = await apiRequest('/auth/address', { method: 'PUT', body: addressPayload(draft) });
      setSaved(address);
      setEditing(false);
      notify('Delivery address saved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (saved === undefined) return null;

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-bold text-slate-900 text-lg flex items-center gap-2">
          <MapPin className="w-5 h-5 text-primary" /> Delivery address
        </h2>
        {!editing && (
          <button type="button" onClick={startEditing} className="text-sm font-bold text-navy hover:underline">
            {saved ? 'Change' : 'Add address'}
          </button>
        )}
      </div>

      {editing ? (
        <form onSubmit={save} className="space-y-3">
          <AddressFields value={draft} onChange={setDraft} inputClassName={fieldClass} />
          {error && (
            <p className="text-xs text-red-600" role="alert">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="btn-primary text-sm font-bold px-4 py-2 rounded-lg disabled:opacity-40">
              {saving ? 'Saving…' : 'Save address'}
            </button>
            <button type="button" onClick={() => setEditing(false)} className="text-sm font-bold text-slate-600 px-4 py-2">
              Cancel
            </button>
          </div>
        </form>
      ) : saved ? (
        <div className="text-sm text-slate-700 space-y-1">
          <p className="font-semibold text-slate-900">
            {[saved.addressLine1, saved.addressLine2].filter(Boolean).join(', ')}
          </p>
          <p>
            {saved.town}, {saved.parish}
          </p>
          {saved.landmark && <p className="text-slate-500">Landmark: {saved.landmark}</p>}
          {saved.deliveryInstructions && <p className="text-slate-500">Note: {saved.deliveryInstructions}</p>}
          <p className="text-xs pt-1">
            {saved.location ? (
              <a href={mapsLink(saved.location)} target="_blank" rel="noreferrer" className="text-secondary-dark font-bold hover:underline">
                Location pinned: view on map
              </a>
            ) : (
              <span className="text-slate-500">No map pin yet. Add one so drivers can find you exactly.</span>
            )}
          </p>
        </div>
      ) : (
        <p className="text-sm text-slate-500">No delivery address saved yet. Add one and checkout fills it in for you.</p>
      )}
    </div>
  );
}

const STATUS_LABELS = {
  AWAITING_PAYMENT: 'Awaiting payment',
  PACKING: 'Being packed',
  READY_FOR_PICKUP: 'Ready for pickup',
  PICKED_UP: 'Out for delivery',
  DELIVERED: 'Delivered',
  DELIVERY_FAILED: 'Delivery failed',
  RETURNED: 'Returned to seller',
  CANCELLED: 'Cancelled',
  REFUNDED: 'Refunded',
};

const STATUS_COLORS = {
  AWAITING_PAYMENT: 'bg-slate-100 text-slate-600',
  PACKING: 'bg-amber-100 text-amber-700',
  READY_FOR_PICKUP: 'bg-amber-100 text-amber-700',
  PICKED_UP: 'bg-blue-100 text-blue-700',
  DELIVERED: 'bg-emerald-100 text-emerald-700',
  DELIVERY_FAILED: 'bg-red-100 text-red-700',
  RETURNED: 'bg-slate-100 text-slate-700',
  CANCELLED: 'bg-red-100 text-red-700',
  REFUNDED: 'bg-red-100 text-red-700',
};

// Worth following live: on its way to the customer, or something went wrong.
const TRACKABLE = new Set(['READY_FOR_PICKUP', 'PICKED_UP', 'DELIVERY_FAILED', 'RETURNED']);

function AccountPanel() {
  const { user } = useAuth();
  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
      <h2 className="font-bold text-slate-900 text-lg mb-4">Account Details</h2>
      <dl className="space-y-3 text-sm">
        <div className="flex justify-between border-b border-slate-100 pb-2">
          <dt className="text-slate-500">Name</dt>
          <dd className="font-semibold text-slate-900">{user.fullName}</dd>
        </div>
        <div className="flex justify-between border-b border-slate-100 pb-2">
          <dt className="text-slate-500">Email</dt>
          <dd className="font-semibold text-slate-900">{user.email}</dd>
        </div>
        <div className="flex justify-between border-b border-slate-100 pb-2">
          <dt className="text-slate-500">Phone</dt>
          <dd className="font-semibold text-slate-900">{user.phoneNumber}</dd>
        </div>
        <div className="flex justify-between border-b border-slate-100 pb-2">
          <dt className="text-slate-500">Account type</dt>
          <dd className="font-semibold text-slate-900">{user.role}</dd>
        </div>
        {user.createdAt && (
          <div className="flex justify-between">
            <dt className="text-slate-500">Member since</dt>
            <dd className="font-semibold text-slate-900">
              {new Date(user.createdAt).toLocaleDateString('en-JM', { year: 'numeric', month: 'long', day: 'numeric' })}
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}

// One item in an order, with its own rating once the order is delivered —
// an order can hold several items and each is rated separately.
// Message the driver, seller or reseller about this item's order — whoever
// the order has (order.messaging, from GET /orders/mine).
function MessageButtons({ order, item }) {
  const [chatWith, setChatWith] = useState(null);
  const m = order.messaging;
  if (!m?.open) return null;
  const who = [m.driver && ['DRIVER', 'Message driver'], ['SELLER', 'Message seller'], m.reseller && ['RESELLER', 'Message reseller']].filter(Boolean);
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {who.map(([side, label]) => (
        <button
          key={side}
          type="button"
          onClick={() => setChatWith(side)}
          className="inline-flex items-center gap-1 text-[11px] font-bold text-secondary border border-secondary/40 rounded-full px-2.5 py-1 hover:bg-secondary/5"
        >
          <MessageSquare className="w-3.5 h-3.5" /> {label}
        </button>
      ))}
      {chatWith && <OrderChat orderId={order.id} title={item.title} start={{ with: chatWith }} onClose={() => setChatWith(null)} />}
    </div>
  );
}

function OrderItemRow({ order, item, onRated }) {
  const { notify } = useToast();
  const [rating, setRating] = useState(item.myRating);
  const [commentDraft, setCommentDraft] = useState(item.myComment || '');
  const [savingComment, setSavingComment] = useState(false);
  const rateable = order.status === 'DELIVERED' && item.listingId;

  async function save(body, thanks) {
    try {
      await apiRequest('/ratings', { method: 'POST', body: { orderId: order.id, listingId: item.listingId, ...body } });
      notify(thanks);
      onRated?.();
    } catch (err) {
      notify(err.message);
    }
  }

  async function submitRating(stars) {
    setRating(stars);
    await save({ rating: stars }, 'Thanks for rating this item!');
  }

  async function submitComment(e) {
    e.preventDefault();
    setSavingComment(true);
    await save({ rating, comment: commentDraft }, 'Feedback saved — thanks!');
    setSavingComment(false);
  }

  return (
    <div className="flex items-start gap-3">
      <div className="h-14 w-14 shrink-0 bg-slate-100 rounded-lg flex items-center justify-center overflow-hidden">
        {item.imageUrl ? <img src={item.imageUrl} alt={item.title} className="max-h-full max-w-full object-contain" /> : <ImageOff className="w-5 h-5 text-slate-300" />}
      </div>
      <div className="flex-1 min-w-0">
        {item.listingId ? (
          <Link to={`/product/${item.listingId}`} className="text-sm font-bold text-slate-900 hover:text-secondary transition">
            {item.title}
          </Link>
        ) : (
          <p className="text-sm font-bold text-slate-900">{item.title}</p>
        )}
        <p className="text-xs text-slate-500 mt-0.5">Qty {item.quantity}</p>
        <MessageButtons order={order} item={item} />

        {rateable && (
          <div className="mt-2">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500">{rating ? 'Your rating:' : 'Rate this item:'}</span>
              <StarRating value={rating || 0} interactive onChange={submitRating} size="w-4 h-4" />
            </div>
            {rating && (
              <form onSubmit={submitComment} className="mt-2 flex items-center gap-2">
                <input
                  type="text"
                  value={commentDraft}
                  onChange={(e) => setCommentDraft(e.target.value)}
                  placeholder="Add a comment (optional)…"
                  maxLength={1000}
                  aria-label={`Comment on ${item.title}`}
                  className="flex-1 text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-secondary"
                />
                <button type="submit" disabled={savingComment} className="btn-secondary disabled:opacity-60 text-[11px] px-3 py-1.5 shrink-0">
                  {savingComment ? 'Saving…' : 'Save'}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const DELIVERY_LABELS = { ISLEDASH: 'IsleDash delivery', SELLER_DELIVERY: 'Delivered by the seller', PICKUP: 'Pick up' };
// Where each package is, in the customer's words (backend-node lib/packages.ts).
const PACKAGE_STEPS = {
  PREPARING: 'Being packed',
  LABEL_GENERATED: 'Packed',
  READY_FOR_PICKUP: 'Waiting for the driver',
  PICKUP_SCAN_VERIFIED: 'With the driver',
  PICKED_UP: 'On the way',
  DELIVERY_SCAN_VERIFIED: 'At your door',
  DELIVERED: 'Delivered',
  DELIVERY_FAILED: 'Delivery attempt failed',
  RETURNED: 'Returned to the seller',
  EXCEPTION: 'Delayed at the seller',
};

/** The code the customer gives the driver at the door (backend-node lib/deliveryCode.ts). */
function DeliveryCodeBox({ order }) {
  const { notify } = useToast();
  const { code, locked } = order.deliveryCode;
  async function resend() {
    try {
      const { texted } = await apiRequest(`/dispatch/orders/${order.id}/delivery-code/resend`, { method: 'POST' });
      notify(texted ? 'Sent to your phone.' : 'Your code is shown here — texts aren’t set up yet.');
    } catch (err) {
      notify(err.message);
    }
  }
  return (
    <div className="mb-3 border border-primary/40 bg-primary/5 rounded-lg p-3 text-xs">
      <p className="font-bold text-navy flex items-center gap-1.5">
        <KeyRound className="w-4 h-4" /> Your delivery code
      </p>
      {locked ? (
        <p className="text-red-700 mt-1">Locked after too many wrong tries. Contact IsleVendor for a new code.</p>
      ) : (
        <>
          <p className="font-mono text-2xl font-black tracking-[0.3em] text-slate-900 my-1">{code}</p>
          <p className="text-slate-600">Give it to the IsleDash driver only when your packages arrive, then sign on their phone. Someone receiving for you needs it too.</p>
          <button type="button" onClick={resend} className="mt-1 font-bold text-primary hover:underline">
            Send it to my phone again
          </button>
        </>
      )}
    </div>
  );
}

function OrderRow({ order, onRated }) {
  const [tracking, setTracking] = useState(false);
  const [showProof, setShowProof] = useState(false);
  return (
    <div className="p-5">
      <div className="flex items-start justify-between gap-4 mb-3">
        <div className="min-w-0">
          {order.sellerName && <p className="text-xs font-bold text-slate-700">From {order.sellerName}</p>}
          <p className="text-xs text-slate-500 mt-0.5">
            #{order.id.slice(0, 8)} · {new Date(order.createdAt).toLocaleDateString('en-JM', { year: 'numeric', month: 'short', day: 'numeric' })}
            {order.deliveryMethod && <> · {order.courierName ? `By ${order.courierName}` : DELIVERY_LABELS[order.deliveryMethod]}</>}
            {order.isExpress && (
              <span className="ml-1 inline-flex items-center gap-0.5 text-amber-700 font-bold">
                <Zap className="w-3 h-3" /> Express
              </span>
            )}
          </p>
          {TRACKABLE.has(order.status) && order.deliveryMethod !== 'PICKUP' && (
            <button type="button" onClick={() => setTracking((t) => !t)} className="text-xs font-bold text-primary hover:underline mt-1">
              {tracking ? 'Hide tracking' : 'Track delivery'}
            </button>
          )}
        </div>
        <div className="text-right shrink-0">
          <span className={`inline-block text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded ${STATUS_COLORS[order.status] || 'bg-slate-100 text-slate-600'}`}>
            {STATUS_LABELS[order.status] || order.status}
          </span>
          <p className="text-sm font-black text-slate-900 mt-1.5">J${Number(order.totalPaidJmd).toLocaleString()}</p>
          {order.status === 'AWAITING_PAYMENT' && order.checkoutPaymentId && (
            <Link to={`/payment/${order.checkoutPaymentId}`} className="inline-block mt-2 btn-primary text-[11px] font-bold px-3 py-1.5 rounded-lg">
              Pay now
            </Link>
          )}
        </div>
      </div>
      {tracking && (
        <div className="mb-3">
          <OrderLiveTracking orderId={order.id} />
        </div>
      )}
      {order.deliveryCode && <DeliveryCodeBox order={order} />}
      {order.receiptNumber && (
        <button type="button" onClick={() => setShowProof(true)} className="mb-3 flex items-center gap-1 text-xs font-bold text-primary hover:underline">
          <FileCheck2 className="w-4 h-4" /> Proof of delivery
        </button>
      )}
      {showProof && <ProofOfDeliveryModal orderId={order.id} onClose={() => setShowProof(false)} />}
      <OrderReturn order={order} onChanged={onRated} />
      {order.shipmentNumber && order.packages?.length > 0 && (
        <div className="mb-3 text-xs text-slate-600">
          <p>
            Shipment <span className="font-mono font-bold">{order.shipmentNumber}</span> · {order.packages.length} {order.packages.length === 1 ? 'package' : 'packages'}
          </p>
          {order.packages.length > 1 && (
            <ul className="mt-1 space-y-0.5">
              {order.packages.map((p) => (
                <li key={p.trackingNumber}>
                  <span className="font-mono">{p.trackingNumber}</span> — {PACKAGE_STEPS[p.status] ?? p.status}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="space-y-3">
        {order.items.map((item) => (
          <OrderItemRow key={item.id} order={order} item={item} onRated={onRated} />
        ))}
      </div>
    </div>
  );
}

function OrdersPanel() {
  const [orders, setOrders] = useState(null);

  function load() {
    apiRequest('/orders/mine').then(setOrders);
  }

  useEffect(load, []);

  // Live: a delivery code when the driver collects, and the delivery itself.
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return undefined;
    const events = ['DELIVERY_CODE_ISSUED', 'ORDER_DELIVERED', 'PACKAGES_UPDATED', 'RETURN_UPDATED'];
    events.forEach((e) => socket.on(e, load));
    return () => events.forEach((e) => socket.off(e, load));
  }, []);

  if (orders === null) return <p className="text-sm text-slate-500">Loading…</p>;

  if (orders.length === 0) {
    return (
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-12 text-center">
        <Package className="w-10 h-10 mx-auto text-slate-300 mb-3" />
        <p className="text-sm text-slate-600 mb-4">You haven't placed any orders yet.</p>
        <Link to="/" className="btn-primary inline-flex items-center gap-2 text-sm px-5 py-2.5">
          Browse the marketplace
        </Link>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 divide-y divide-slate-100">
      {orders.map((order) => (
        <OrderRow key={order.id} order={order} onRated={load} />
      ))}
    </div>
  );
}

const TABS = [
  { key: 'account', label: 'Account', icon: User },
  { key: 'orders', label: 'Orders', icon: Package },
  { key: 'messages', label: 'Messages', icon: MessageSquare },
];

export default function AccountPage() {
  const { signOut } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = TABS.some((t) => t.key === searchParams.get('tab')) ? searchParams.get('tab') : 'account';
  const unreadMessages = useOrderMessagesUnread();

  return (
    <div className="min-h-screen bg-surface">
      <Navbar />

      <main className="w-full px-4 sm:px-6 py-8">
        <div className="flex items-center justify-between gap-4 mb-6">
          <h1 className="text-2xl font-black text-slate-900">My Account</h1>
          <button type="button" onClick={signOut} className="flex items-center gap-1.5 text-sm font-bold text-slate-600 hover:text-red-700">
            <LogOut className="w-4 h-4" /> Log out
          </button>
        </div>

        <div className="flex gap-1 border-b border-slate-200 mb-6">
          {TABS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setSearchParams(key === 'account' ? {} : { tab: key })}
              className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-bold border-b-2 transition ${
                activeTab === key ? 'border-primary text-navy' : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
              {key === 'messages' && unreadMessages > 0 && <span className="bg-red-600 text-white rounded-full text-[10px] px-1.5">{unreadMessages}</span>}
            </button>
          ))}
        </div>

        {activeTab === 'account' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <AccountPanel />
            <DeliveryAddressPanel />
          </div>
        )}
        {activeTab === 'orders' && <OrdersPanel />}
        {activeTab === 'messages' && <MessagesPanel heading="Messages" intro="Private chats with drivers and sellers about your orders. To start one, press Message on an item in Orders." />}
      </main>
    </div>
  );
}
