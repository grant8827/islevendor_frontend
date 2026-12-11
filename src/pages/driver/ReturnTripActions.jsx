import { useState } from 'react';
import { Undo2 } from 'lucide-react';
import { apiRequest } from '../../api/client.js';
import { useToast } from '../../context/ToastContext.jsx';
import { FAILURE_REASONS } from '../../components/dashboard/ReportFailedDeliveryModal.jsx';

/**
 * A paid return pickup (backend lib/returnTrips.ts), for the driver: collect
 * the item from the customer with their return code, then take it to the
 * business, which confirms it's back — that's when the driver is paid.
 */
export default function ReturnTripActions({ order, onChanged }) {
  const { notify } = useToast();
  const [code, setCode] = useState('');
  const [failing, setFailing] = useState(null); // { reason, note }
  const [busy, setBusy] = useState(false);

  async function run(path, body, done) {
    setBusy(true);
    try {
      await apiRequest(`/dispatch/orders/${order.id}/${path}`, { method: 'POST', body });
      notify(done);
      setFailing(null);
      onChanged();
    } catch (err) {
      notify(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (order.status === 'PICKED_UP') {
    return (
      <p className="text-xs font-bold text-sky-800 bg-sky-50 border border-sky-200 px-3 py-2.5 rounded-lg max-w-[16rem] shrink-0">
        <Undo2 className="w-4 h-4 inline mr-1" />
        Take the return to {order.sellerName ?? 'the seller'}. You’re paid when they confirm it’s back.
      </p>
    );
  }
  if (order.status !== 'READY_FOR_PICKUP') return null;
  return (
    <div className="shrink-0 w-full sm:w-64 space-y-2 text-xs">
      {failing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run('collect-failed', { reason: failing.reason, note: failing.note || undefined }, 'Reported — IsleVendor will settle the trip.');
          }}
          className="space-y-1.5"
        >
          <select className="w-full border border-slate-300 rounded-lg px-2 py-1.5" value={failing.reason} onChange={(e) => setFailing((f) => ({ ...f, reason: e.target.value }))}>
            {FAILURE_REASONS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <input maxLength={500} placeholder="What happened" className="w-full border border-slate-300 rounded-lg px-2 py-1.5" value={failing.note} onChange={(e) => setFailing((f) => ({ ...f, note: e.target.value }))} />
          <div className="flex gap-2">
            <button type="button" onClick={() => setFailing(null)} className="flex-1 bg-slate-100 font-bold py-2 rounded-lg">
              Back
            </button>
            <button type="submit" disabled={busy} className="flex-1 bg-red-600 text-white font-bold py-2 rounded-lg">
              Report
            </button>
          </div>
        </form>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run('collect-return', { code }, 'Collected — take it to the seller.');
          }}
          className="space-y-1.5"
        >
          <p className="font-bold text-slate-700">Collect the return — ask for their code</p>
          <div className="flex gap-2">
            <input
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              required
              aria-label="Return code"
              className="flex-1 border border-slate-300 rounded-lg px-2 py-2 font-mono tracking-widest text-center"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            />
            <button type="submit" disabled={busy || code.length !== 6} className="btn-primary font-bold px-3 rounded-lg disabled:opacity-40">
              Collected
            </button>
          </div>
          <button type="button" onClick={() => setFailing({ reason: 'CUSTOMER_UNAVAILABLE', note: '' })} className="font-bold text-red-700 hover:underline">
            Couldn’t collect it
          </button>
        </form>
      )}
    </div>
  );
}
