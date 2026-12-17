import { useCallback, useEffect, useRef, useState } from 'react';
import { MapPin, MessageSquarePlus, Navigation, Package, Phone, ScanLine, Snowflake, Wifi, WifiOff, XCircle, Zap } from 'lucide-react';
import { apiRequest } from '../../api/client.js';
import JobBoard from './JobBoard.jsx';
import ReportFailedDeliveryModal from '../../components/dashboard/ReportFailedDeliveryModal.jsx';
import { getDeliveries } from '../../api/drivers.js';
import { getSocket, disconnectSocket } from '../../lib/socket.js';
import OpenInMaps from '../../components/OpenInMaps.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import JobOfferModal from './JobOfferModal.jsx';
import MarkDeliveredModal from './MarkDeliveredModal.jsx';
import PostTrackingNoteModal from './PostTrackingNoteModal.jsx';
import DriverPackageList from './DriverPackageList.jsx';
import HandoverModal from './HandoverModal.jsx';
import ReturnTripActions from './ReturnTripActions.jsx';

// How often a device's location is re-sent while online — matches the
// interval assumed server-side (see dispatch.gateway.ts's driver:heartbeat
// comment, "device transmits lat/lng every ~10s while online").
const HEARTBEAT_INTERVAL_MS = 10_000;

const SUB_TABS = [
  { key: 'jobs', label: 'Job board' },
  { key: 'delivery', label: 'Delivery' },
  { key: 'delivered', label: 'Delivered' },
];

// Sidebar "Delivery" tab: Delivery (in-progress, accepted) / Delivered
// sub-tabs, a live JOB_OFFER popup while online, and the mark-delivered
// photo flow. Owns the socket connection's lifetime — a driver only needs
// live offers while this panel is mounted, not the whole time they're
// anywhere in the dashboard.
export default function DeliveryPanel({ goOnlineRequest = false, onGoOnlineHandled }) {
  const [subTab, setSubTab] = useState('delivery');
  const [deliveries, setDeliveries] = useState({ inProgress: [], delivered: [] });
  const [loading, setLoading] = useState(true);
  const [online, setOnline] = useState(false);
  // Bumped once the server has saved an online/offline switch, to reload the job board.
  const [onlineSaved, setOnlineSaved] = useState(0);
  const [offer, setOffer] = useState(null); // { orderId, expiresInSeconds }
  const [deliveringOrderId, setDeliveringOrderId] = useState(null);
  const [notingOrderId, setNotingOrderId] = useState(null);
  const [failingOrderId, setFailingOrderId] = useState(null);
  // Orders with packages are handed over with the customer's code and a signature.
  const [handingOver, setHandingOver] = useState(null);
  const heartbeatRef = useRef(null);
  const { notify } = useToast();

  const load = useCallback(() => {
    getDeliveries()
      .then(setDeliveries)
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    const onJobOffer = ({ orderId, expiresInSeconds, express }) => setOffer({ orderId, expiresInSeconds, express });
    const onJobAssigned = ({ orderId }) => {
      setOffer((current) => (current?.orderId === orderId ? null : current));
      notify('Job accepted — go to the seller and scan the package label to pick it up.');
      load();
    };
    const onJobOfferExpired = ({ orderId }) => {
      setOffer((current) => (current?.orderId === orderId ? null : current));
      notify('That offer is no longer available.');
    };
    const onJobOfferTaken = ({ orderId }) => {
      setOffer((current) => (current?.orderId === orderId ? null : current));
    };

    socket.on('JOB_OFFER', onJobOffer);
    socket.on('JOB_ASSIGNED', onJobAssigned);
    socket.on('JOB_OFFER_EXPIRED', onJobOfferExpired);
    socket.on('JOB_OFFER_TAKEN', onJobOfferTaken);

    return () => {
      socket.off('JOB_OFFER', onJobOffer);
      socket.off('JOB_ASSIGNED', onJobAssigned);
      socket.off('JOB_OFFER_EXPIRED', onJobOfferExpired);
      socket.off('JOB_OFFER_TAKEN', onJobOfferTaken);
    };
  }, [load, notify]);

  // Full teardown only when the driver leaves this tab/dashboard — clears
  // the heartbeat timer and drops the socket so a stale connection doesn't
  // linger (a later visit reconnects fresh via getSocket()).
  useEffect(
    () => () => {
      clearInterval(heartbeatRef.current);
      disconnectSocket();
    },
    [],
  );

  // Online, and sending location every 10s. Also used to pick up again when
  // the server says the driver is still online from before: only the driver
  // switches themselves offline, never a logout, a closed tab or a timer.
  const goOnline = useCallback(() => {
    const socket = getSocket();
    if (!socket) return;
    if (!navigator.geolocation) {
      notify("Your browser doesn't support location — can't go online without it.");
      return;
    }

    const sendHeartbeat = () => {
      navigator.geolocation.getCurrentPosition(
        (pos) => socket.emit('driver:heartbeat', { lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => notify('Location permission is needed to go online.'),
        { enableHighAccuracy: true, maximumAge: 10_000, timeout: 8_000 },
      );
    };

    socket.emit('driver:online', true, () => setOnlineSaved((n) => n + 1));
    sendHeartbeat();
    clearInterval(heartbeatRef.current);
    heartbeatRef.current = setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS);
    setOnline(true);
  }, [notify]);

  // Start from the server's answer, not "offline": the driver may have gone
  // online earlier, or on the app. The popup's "Go online" lands here too.
  useEffect(() => {
    let cancelled = false;
    if (goOnlineRequest) {
      goOnline();
      onGoOnlineHandled?.();
      return undefined;
    }
    apiRequest('/driver/summary')
      .then((s) => {
        if (!cancelled && s.isOnline) goOnline();
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // Once, when the panel opens.
  }, []);

  function toggleOnline() {
    if (!online) {
      goOnline();
      return;
    }
    const socket = getSocket();
    if (!socket) return;
    socket.emit('driver:online', false, () => setOnlineSaved((n) => n + 1));
    clearInterval(heartbeatRef.current);
    heartbeatRef.current = null;
    setOnline(false);
    setOffer(null);
  }

  function acceptOffer() {
    const socket = getSocket();
    if (!socket || !offer) return;
    socket.emit('driver:acceptJob', { orderId: offer.orderId });
  }

  const rows = subTab === 'delivery' ? deliveries.inProgress : deliveries.delivered;

  // "On my way" / "Out for delivery": a timeline entry the seller and
  // customer see live; the status itself doesn't change.
  // After a failed attempt, the driver can go back and try again.
  async function retry(orderId) {
    try {
      await apiRequest(`/dispatch/orders/${orderId}/retry`, { method: 'POST' });
      notify('Back on the way — scan each package at the door again.');
      load();
    } catch (err) {
      notify(err.message);
    }
  }

  async function progress(orderId, stage, message) {
    try {
      await apiRequest(`/dispatch/orders/${orderId}/progress`, { method: 'POST', body: { stage } });
      notify(message);
    } catch (err) {
      notify(err.message);
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <Package className="w-5 h-5 text-primary" />
          <div>
            <h2 className="font-bold text-navy text-lg">Delivery</h2>
            <p className="text-xs text-slate-500">
              {online ? 'You stay online until you switch yourself offline.' : "You're offline — you won't get any jobs until you go online."}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={toggleOnline}
          className={`flex items-center gap-2 text-xs font-bold px-4 py-2.5 rounded-lg border transition ${
            online ? 'bg-emerald-100 text-emerald-700 border-emerald-300' : 'bg-slate-100 text-slate-600 border-slate-300'
          }`}
        >
          {online ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
          {online ? 'Online' : 'Go Online'}
        </button>
      </div>

      <div className="flex gap-1 mb-5 border-b border-slate-200">
        {SUB_TABS.map((t) => {
          const count = t.key === 'jobs' ? 0 : t.key === 'delivery' ? deliveries.inProgress.length : deliveries.delivered.length;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setSubTab(t.key)}
              className={`px-4 py-2 text-xs font-bold border-b-2 transition ${
                subTab === t.key ? 'border-primary text-primary' : 'border-transparent text-slate-500 hover:text-navy'
              }`}
            >
              {t.label}
              {count > 0 && <span className="ml-1.5 text-[10px] bg-slate-100 px-1.5 py-0.5 rounded-full">{count}</span>}
            </button>
          );
        })}
      </div>

      {subTab === 'jobs' && (
        <JobBoard
          key={onlineSaved}
          onAccepted={() => {
            load();
            setSubTab('delivery');
          }}
        />
      )}
      {subTab !== 'jobs' && loading && <p className="text-sm text-slate-500">Loading…</p>}
      {subTab !== 'jobs' && !loading && rows.length === 0 && (
        <p className="text-sm text-slate-500">
          {subTab === 'delivery' ? 'No deliveries in progress. Go online to start receiving offers.' : 'No completed deliveries yet.'}
        </p>
      )}

      <div className="space-y-3">
        {subTab !== 'jobs' && rows.map((o) => (
          <div key={o.id} className="bg-white border border-slate-200 shadow-sm p-4 rounded-xl flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="flex-1 min-w-0">
              {subTab === 'delivery' && (
                <span
                  className={`inline-block text-[9px] font-black tracking-wide px-1.5 py-0.5 rounded mb-1 ${
                    o.status === 'READY_FOR_PICKUP' ? 'bg-amber-100 text-amber-700' : o.status === 'DELIVERY_FAILED' ? 'bg-red-100 text-red-700' : 'bg-sky-100 text-sky-700'
                  }`}
                >
                  {o.isReturnTrip ? (o.status === 'READY_FOR_PICKUP' ? 'RETURN TO COLLECT' : 'RETURN ON THE WAY') : o.status === 'READY_FOR_PICKUP' ? 'TO COLLECT' : o.status === 'DELIVERY_FAILED' ? 'RETURN TO SELLER' : 'ON THE WAY'}
                </span>
              )}
              {o.isExpress && (
                <span className="inline-flex items-center gap-0.5 ml-1 bg-amber-500 text-white text-[9px] font-black px-1.5 py-0.5 rounded mb-1">
                  <Zap className="w-3 h-3" /> EXPRESS
                </span>
              )}
              {o.needsRefrigeration && (
                <span className="inline-flex items-center gap-0.5 ml-1 bg-sky-100 text-sky-700 text-[9px] font-black px-1.5 py-0.5 rounded mb-1">
                  <Snowflake className="w-3 h-3" /> KEEP COLD
                </span>
              )}
              <p className="font-bold text-slate-900 text-sm truncate">{o.itemTitle}</p>
              {o.status === 'READY_FOR_PICKUP' && o.pickupFrom && (
                <p className="text-xs font-bold text-navy">
                  Collect from {o.pickupFrom}
                  {o.pickupAddress ? ` · ${o.pickupAddress}` : ''}
                </p>
              )}
              {o.status === 'READY_FOR_PICKUP' && (o.pickupWindowStart || o.pickupContact || o.pickupNotes) && (
                <p className="text-xs text-slate-600">
                  {o.pickupWindowStart &&
                    `Pickup ${new Date(o.pickupWindowStart).toLocaleString('en-JM', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}–${new Date(o.pickupWindowEnd).toLocaleTimeString('en-JM', { hour: 'numeric', minute: '2-digit' })}. `}
                  {o.pickupContact && `Ask for ${[o.pickupContact.name, o.pickupContact.phone].filter(Boolean).join(', ')}. `}
                  {o.pickupNotes}
                </p>
              )}
              <p className="text-xs text-slate-500">{o.sellerName}</p>
              <p className="text-xs text-slate-500 flex items-center gap-1 mt-1">
                <MapPin className="w-3 h-3 shrink-0" /> {o.deliveryAddress}
              </p>
              <OpenInMaps order={o} className="text-xs mt-0.5" />
              <p className="text-xs text-slate-500 flex items-center gap-1">
                <Phone className="w-3 h-3 shrink-0" /> {o.buyerName} · {o.buyerPhone}
              </p>
              {subTab === 'delivery' && <DriverPackageList order={o} onChanged={load} />}
            </div>
            {subTab === 'delivery' && o.isReturnTrip ? (
              <ReturnTripActions order={o} onChanged={load} />
            ) : subTab === 'delivery' && o.status === 'DELIVERY_FAILED' ? (
              <div className="flex flex-col gap-2 shrink-0 max-w-[16rem]">
                <button type="button" onClick={() => retry(o.id)} className="btn-primary text-xs font-bold px-4 py-2.5 rounded-lg">
                  Try the delivery again
                </button>
                <p className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 px-3 py-2.5 rounded-lg">
                  Or take it back to {o.pickupFrom ?? 'the seller'}. They confirm they have it, then settle your pay.
                </p>
              </div>
            ) : subTab === 'delivery' ? (
              <div className="flex flex-wrap gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setNotingOrderId(o.id)}
                  className="flex items-center gap-1.5 text-xs font-bold px-3 py-2.5 rounded-lg border border-slate-300 text-slate-600 hover:text-navy hover:border-navy transition"
                >
                  <MessageSquarePlus className="w-4 h-4" />
                  Post Update
                </button>
                {o.status === 'READY_FOR_PICKUP' && (
                  <button
                    type="button"
                    onClick={() => progress(o.id, 'EN_ROUTE_TO_PICKUP', 'The seller knows you’re on the way.')}
                    className="flex items-center gap-1.5 text-xs font-bold px-3 py-2.5 rounded-lg border border-slate-300 text-slate-600 hover:text-navy hover:border-navy transition"
                  >
                    <Navigation className="w-4 h-4" /> On my way
                  </button>
                )}
                {o.status === 'PICKED_UP' && (
                  <>
                    <button
                      type="button"
                      onClick={() => progress(o.id, 'OUT_FOR_DELIVERY', 'The customer knows it’s on the way.')}
                      className="flex items-center gap-1.5 text-xs font-bold px-3 py-2.5 rounded-lg border border-slate-300 text-slate-600 hover:text-navy hover:border-navy transition"
                    >
                      <Navigation className="w-4 h-4" /> Out for delivery
                    </button>
                    <button
                      type="button"
                      onClick={() => setFailingOrderId(o.id)}
                      className="flex items-center gap-1.5 text-xs font-bold px-3 py-2.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 transition"
                    >
                      <XCircle className="w-4 h-4" /> Couldn't deliver
                    </button>
                  </>
                )}
                {o.status === 'READY_FOR_PICKUP' ? (
                  // Picking up happens by scanning the label's QR code with
                  // the phone's camera (it opens ScanPickupPage), not here.
                  <p className="flex items-center gap-1.5 text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 px-3 py-2.5 rounded-lg max-w-[16rem]">
                    <ScanLine className="w-4 h-4 shrink-0" />{' '}
                    {o.packages?.length > 1 ? 'Scan every package label with your phone camera to pick them up' : 'Scan the package label with your phone camera to pick it up'}
                  </p>
                ) : (
                  o.packages?.length ? (
                    <button
                      type="button"
                      onClick={() => setHandingOver(o)}
                      // Every package scanned at the door first (DriverPackageList).
                      disabled={o.packages.some((p) => p.status !== 'DELIVERY_SCAN_VERIFIED')}
                      title={o.packages.some((p) => p.status !== 'DELIVERY_SCAN_VERIFIED') ? 'Scan every package at the door first' : undefined}
                      className="btn-primary text-xs font-bold px-4 py-2.5 rounded-lg transition disabled:opacity-40"
                    >
                      Hand over — code & signature
                    </button>
                  ) : (
                    <button type="button" onClick={() => setDeliveringOrderId(o.id)} className="btn-primary text-xs font-bold px-4 py-2.5 rounded-lg transition">
                      Mark Delivered
                    </button>
                  )
                )}
              </div>
            ) : (
              <div className="flex items-center gap-3 shrink-0">
                {o.proofOfDeliveryImageUrl && (
                  <a href={o.proofOfDeliveryImageUrl} target="_blank" rel="noreferrer">
                    <img
                      src={o.proofOfDeliveryImageUrl}
                      alt="Proof of delivery"
                      className="w-16 h-16 object-cover rounded-lg border border-slate-200"
                    />
                  </a>
                )}
                <div className="text-xs text-slate-500">
                  {o.proofOfDeliveryType && <p>Photo: {o.proofOfDeliveryType === 'PACKAGE_WITH_ID' ? 'package + ID' : 'package + recipient'}</p>}
                  {o.proofOfDeliveryCheck === 'FLAGGED' && <p className="font-bold text-amber-700">Photo flagged for a check</p>}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {offer && <JobOfferModal offer={offer} onAccept={acceptOffer} onDismiss={() => setOffer(null)} />}
      {deliveringOrderId && (
        <MarkDeliveredModal
          orderId={deliveringOrderId}
          onClose={() => setDeliveringOrderId(null)}
          onDelivered={() => {
            setDeliveringOrderId(null);
            load();
          }}
        />
      )}
      {handingOver && (
        <HandoverModal
          order={handingOver}
          onClose={() => setHandingOver(null)}
          onDone={() => {
            setHandingOver(null);
            load();
          }}
        />
      )}
      {failingOrderId && (
        <ReportFailedDeliveryModal
          orderId={failingOrderId}
          onClose={() => setFailingOrderId(null)}
          onReported={() => {
            setFailingOrderId(null);
            notify('Reported. Take the package back to the seller.');
            load();
          }}
        />
      )}
      {notingOrderId && (
        <PostTrackingNoteModal
          orderId={notingOrderId}
          onClose={() => setNotingOrderId(null)}
          onPosted={() => setNotingOrderId(null)}
        />
      )}
    </div>
  );
}
