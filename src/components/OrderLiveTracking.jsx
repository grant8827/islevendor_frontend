import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Navigation } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { getSocket } from '../lib/socket.js';
import { mapsLink } from '../lib/address.js';
import { FAILURE_REASONS } from './dashboard/ReportFailedDeliveryModal.jsx';

const EVENTS = ['ORDER_TRACKING_UPDATE', 'ORDER_DRIVER_ASSIGNED', 'ORDER_DELIVERY_FAILED', 'ORDER_RETURNED', 'ORDER_DELIVERED'];
const REFRESH_MS = 30_000;

// An order's delivery as the customer follows it (GET /orders/:id/live):
// the timeline, an outside courier's tracking, why a delivery failed, and —
// only while an IsleDash driver has it out for delivery — about how far
// away they are. Refreshes on live updates and every 30 seconds.
export default function OrderLiveTracking({ orderId }) {
  const [live, setLive] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    apiRequest(`/orders/${orderId}/live`)
      .then(setLive)
      .catch((err) => setError(err.message));
  }, [orderId]);

  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    const socket = getSocket();
    const onUpdate = (payload) => payload?.orderId === orderId && load();
    EVENTS.forEach((e) => socket?.on(e, onUpdate));
    return () => {
      clearInterval(timer);
      EVENTS.forEach((e) => socket?.off(e, onUpdate));
    };
  }, [load, orderId]);

  if (error) return <p className="text-xs text-red-600">{error}</p>;
  if (!live) return <p className="text-xs text-slate-400">Loading tracking…</p>;
  const reason = live.failure && (FAILURE_REASONS.find(([k]) => k === live.failure.reason)?.[1] ?? live.failure.reason);

  return (
    <div className="bg-surface rounded-lg p-3 text-xs text-slate-600 space-y-2">
      {live.live && (
        <p className="flex items-center gap-1.5 font-bold text-sky-700">
          <Navigation className="w-3.5 h-3.5" />
          {live.driverName ?? 'Your driver'} is about {live.live.distanceKm ? `${live.live.distanceKm} km` : 'on the way'}
          {live.live.etaMinutes && ` — around ${live.live.etaMinutes} min`} away
          <a href={mapsLink(live.live.driverLocation)} target="_blank" rel="noreferrer" className="font-normal text-primary hover:underline ml-1">
            map
          </a>
        </p>
      )}
      {live.courier && (
        <p>
          Sent with <strong>{live.courier.name}</strong>
          {live.courier.trackingNumber && ` · tracking ${live.courier.trackingNumber}`}
          {live.courier.trackingUrl && (
            <a href={live.courier.trackingUrl} target="_blank" rel="noreferrer noopener" className="ml-1.5 inline-flex items-center gap-0.5 text-primary hover:underline">
              Track <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </p>
      )}
      {live.failure && (
        <p className="text-red-700">
          Delivery failed: {reason}
          {live.failure.note ? ` — ${live.failure.note}` : ''}. The seller will be in touch about what happens next.
        </p>
      )}
      <ol className="space-y-0.5">
        {live.events.map((e, i) => (
          <li key={i} className="flex gap-2">
            <span className="text-slate-400 shrink-0">{new Date(e.createdAt).toLocaleString('en-JM', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
            <span>{e.note ?? e.status.replaceAll('_', ' ').toLowerCase()}</span>
          </li>
        ))}
      </ol>
      <p className="text-[11px] text-slate-400">Times are estimates.</p>
    </div>
  );
}
