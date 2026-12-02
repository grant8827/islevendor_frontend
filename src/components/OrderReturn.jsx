import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { KeyRound, MapPin, Truck, Undo2 } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';
import { RETURN_REASONS } from './dashboard/ReturnsPanel.jsx';

const STATUS = {
  REQUESTED: 'Return requested — waiting for the seller',
  APPROVED: 'Return approved — bring it back',
  DECLINED: 'The seller declined the return',
  RECEIVED: 'Returned and refunded',
  CANCELLED: 'Return cancelled',
};

/**
 * A customer's return for a delivered order (backend-node modules/settlement):
 * ask within 7 days, the seller decides, bring it back, get the item cost
 * refunded (not the delivery). `order` is a row of GET /orders/mine.
 */
export default function OrderReturn({ order, onChanged }) {
  const { notify } = useToast();
  const [asking, setAsking] = useState(false);
  const [form, setForm] = useState({ reason: 'DAMAGED', note: '' });
  const [details, setDetails] = useState(null);
  const [busy, setBusy] = useState(false);
  const [quote, setQuote] = useState(null); // an IsleDash return pickup's price
  const request = order.returnRequest;
  const open = order.returnableUntil && new Date(order.returnableUntil) > new Date();
  const canAsk = open && (!request || request.status === 'CANCELLED');

  // Where to bring it, once approved.
  useEffect(() => {
    if (request?.status !== 'APPROVED') return;
    apiRequest(`/orders/${order.id}/returns`)
      .then((r) => setDetails(r.request))
      .catch(() => setDetails(null));
  }, [order.id, request?.status]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest(`/orders/${order.id}/returns`, { method: 'POST', body: { reason: form.reason, note: form.note || undefined } });
      notify('Return requested — the seller will reply.');
      setAsking(false);
      onChanged();
    } catch (err) {
      notify(err.message);
    } finally {
      setBusy(false);
    }
  }

  // An IsleDash driver collects it instead (backend lib/returnTrips.ts):
  // see the price, then pay by card like any order.
  async function priceIsleDash() {
    try {
      setQuote(await apiRequest(`/returns/${request.id}/isledash-quote`));
    } catch (err) {
      notify(err.message);
    }
  }
  async function bookIsleDash() {
    setBusy(true);
    try {
      const { payment } = await apiRequest(`/returns/${request.id}/isledash-pickup`, { method: 'POST' });
      if (payment.checkoutUrl) window.location.href = payment.checkoutUrl;
      else window.location.href = `/payment/${payment.id}`;
    } catch (err) {
      notify(err.message);
      setBusy(false);
    }
  }

  async function cancel() {
    if (!window.confirm('Cancel this return?')) return;
    try {
      await apiRequest(`/returns/${request.id}/cancel`, { method: 'POST' });
      onChanged();
    } catch (err) {
      notify(err.message);
    }
  }

  if (!canAsk && (!request || request.status === 'CANCELLED')) return null;
  return (
    <div className="mb-3 text-xs">
      {request && request.status !== 'CANCELLED' && (
        <div className="border border-slate-200 rounded-lg p-3 space-y-1">
          <p className="font-bold text-navy flex items-center gap-1.5">
            <Undo2 className="w-4 h-4" /> {STATUS[request.status]}
          </p>
          <p className="text-slate-500">Reason: {RETURN_REASONS[request.reason]}</p>
          {request.status === 'DECLINED' && request.declineReason && <p className="text-slate-600">“{request.declineReason}”</p>}
          {request.status === 'RECEIVED' && request.refundJmd && <p className="text-emerald-700">Refunded J${Number(request.refundJmd).toLocaleString()} (the item cost — delivery isn’t refunded).</p>}
          {request.status === 'APPROVED' && details?.pickup && (
            <ReturnPickupStatus pickup={details.pickup} />
          )}
          {request.status === 'APPROVED' && details && (!details.pickup || ['DELIVERY_FAILED', 'REFUNDED', 'CANCELLED'].includes(details.pickup.status)) && (
            <div className="pt-1">
              {!quote ? (
                <button type="button" onClick={priceIsleDash} className="font-bold text-primary hover:underline flex items-center gap-1">
                  <Truck className="w-3.5 h-3.5" /> Or have an IsleDash driver collect it…
                </button>
              ) : quote.available ? (
                <button type="button" disabled={busy} onClick={bookIsleDash} className="btn-primary font-bold px-3 py-1.5 rounded-lg disabled:opacity-50">
                  Book an IsleDash pickup — J${Number(quote.feeJmd).toLocaleString()}
                </button>
              ) : (
                <span className="text-slate-500">{quote.reason}</span>
              )}
            </div>
          )}
          {request.status === 'APPROVED' && details?.dropOff && !(details.pickup && ['AWAITING_PAYMENT', 'READY_FOR_PICKUP', 'PICKED_UP'].includes(details.pickup.status)) && (
            <p className="text-slate-700 flex items-start gap-1">
              <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>
                Bring it to <strong>{details.dropOff.name}</strong>, {details.dropOff.address}
                {details.dropOff.parish ? `, ${details.dropOff.parish}` : ''}
                {details.dropOff.openingHours ? ` (${details.dropOff.openingHours})` : ''}. You’re refunded the item cost once they have it.
              </span>
            </p>
          )}
          {['REQUESTED', 'APPROVED'].includes(request.status) && (
            <button type="button" onClick={cancel} className="font-bold text-slate-500 hover:underline">
              Cancel the return
            </button>
          )}
        </div>
      )}
      {canAsk && !asking && (
        <button type="button" onClick={() => setAsking(true)} className="font-bold text-primary hover:underline flex items-center gap-1">
          <Undo2 className="w-3.5 h-3.5" /> Return this order (until {new Date(order.returnableUntil).toLocaleDateString('en-JM', { day: 'numeric', month: 'short' })})
        </button>
      )}
      {asking && (
        <form onSubmit={submit} className="border border-slate-300 rounded-lg p-3 space-y-2">
          <p className="font-bold text-navy">Return this order</p>
          <select className="w-full border border-slate-300 rounded-lg px-2 py-1.5" value={form.reason} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}>
            {Object.entries(RETURN_REASONS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <textarea rows={2} maxLength={1000} placeholder="Tell the seller more (optional)" className="w-full border border-slate-300 rounded-lg px-2 py-1.5" value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} />
          <p className="text-slate-500">If the seller approves, you bring it back to them and get the item cost refunded. The delivery cost isn’t refunded.</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setAsking(false)} className="flex-1 bg-slate-100 text-slate-700 font-bold py-2 rounded-lg">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="flex-1 btn-primary font-bold py-2 rounded-lg disabled:opacity-50">
              Ask to return it
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

/** Where a paid IsleDash return pickup is, and the code to give the driver. */
function ReturnPickupStatus({ pickup }) {
  switch (pickup.status) {
    case 'AWAITING_PAYMENT':
      return (
        <p className="text-slate-700">
          IsleDash pickup booked — J${Number(pickup.feeJmd).toLocaleString()} to pay.{' '}
          {pickup.checkoutPaymentId && (
            <Link to={`/payment/${pickup.checkoutPaymentId}`} className="font-bold text-primary hover:underline">
              Pay now
            </Link>
          )}
        </p>
      );
    case 'READY_FOR_PICKUP':
      return (
        <div className="text-slate-700">
          <p className="flex items-center gap-1">
            <Truck className="w-3.5 h-3.5" /> An IsleDash driver will collect it.
          </p>
          {pickup.code ? (
            <p className="flex items-center gap-1 mt-1">
              <KeyRound className="w-3.5 h-3.5" /> Your return code: <span className="font-mono text-base font-black tracking-widest">{pickup.code}</span> — give it to the driver.
            </p>
          ) : (
            pickup.locked && <p className="text-red-700">The code is locked after wrong tries — contact IsleVendor.</p>
          )}
        </div>
      );
    case 'PICKED_UP':
      return <p className="text-slate-700">Collected — on its way back to the seller. You’re refunded the item cost once they have it.</p>;
    case 'DELIVERY_FAILED':
      return <p className="text-amber-800">The driver couldn’t collect it. IsleVendor will sort out the pickup fee; you can book again or bring it yourself.</p>;
    default:
      return null;
  }
}
