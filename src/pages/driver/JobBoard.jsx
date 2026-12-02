import { useCallback, useEffect, useState } from 'react';
import { Snowflake, Zap } from 'lucide-react';
import { apiRequest } from '../../api/client.js';
import { useToast } from '../../context/ToastContext.jsx';

const money = (n) => `J$${Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

// Every IsleDash job a driver could take now (GET /dispatch/jobs): ready,
// unassigned, from businesses that accepted them. Jobs their vehicle can't
// carry are shown greyed out with the reason. Express jobs first.
export default function JobBoard({ onAccepted }) {
  const [jobs, setJobs] = useState(null);
  const [note, setNote] = useState(null);
  const [error, setError] = useState(null);
  const [taking, setTaking] = useState(null);
  const { notify } = useToast();

  const load = useCallback(() => {
    setError(null);
    apiRequest('/dispatch/jobs')
      .then((r) => {
        setJobs(r.jobs);
        setNote(r.note ?? null);
      })
      .catch((err) => setError(err.message));
  }, []);
  useEffect(load, [load]);

  async function take(job) {
    setTaking(job.id);
    try {
      await apiRequest(`/dispatch/orders/${job.id}/accept`, { method: 'POST' });
      notify('Job accepted — go to the seller and scan the package label to pick it up.');
      onAccepted();
    } catch (err) {
      notify(err.message);
    } finally {
      setTaking(null);
      load();
    }
  }

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!jobs) return <p className="text-sm text-slate-500">Loading…</p>;
  return (
    <div className="space-y-3">
      <div className="flex justify-between items-center">
        <p className="text-xs text-slate-500">{note ?? 'Jobs waiting for a driver from the places you deliver for.'}</p>
        <button type="button" onClick={load} className="text-xs font-bold text-primary hover:underline">
          Refresh
        </button>
      </div>
      {jobs.length === 0 && !note && <p className="text-sm text-slate-500">No jobs waiting right now.</p>}
      {jobs.map((j) => (
        <div key={j.id} className={`bg-white border shadow-sm p-4 rounded-xl flex flex-col sm:flex-row sm:items-center gap-3 ${j.canTake ? 'border-slate-200' : 'border-slate-100 opacity-70'}`}>
          <div className="flex-1 min-w-0 text-xs text-slate-600 space-y-0.5">
            <p className="flex items-center gap-1.5">
              {j.isExpress && (
                <span className="inline-flex items-center gap-0.5 bg-amber-500 text-white text-[9px] font-black px-1.5 py-0.5 rounded">
                  <Zap className="w-3 h-3" /> EXPRESS
                </span>
              )}
              {j.needsRefrigeration && (
                <span className="inline-flex items-center gap-0.5 bg-sky-100 text-sky-700 text-[9px] font-black px-1.5 py-0.5 rounded">
                  <Snowflake className="w-3 h-3" /> COLD
                </span>
              )}
              <span className="font-bold text-slate-900 text-sm truncate">{j.itemTitle}</span>
            </p>
            <p>
              From <strong>{j.pickupFrom}</strong> · {j.pickupAddress}
            </p>
            {j.pickupWindowStart && (
              <p className="font-bold text-navy">
                Pickup {new Date(j.pickupWindowStart).toLocaleString('en-JM', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}–
                {new Date(j.pickupWindowEnd).toLocaleTimeString('en-JM', { hour: 'numeric', minute: '2-digit' })}
              </p>
            )}
            <p>
              To {j.deliveryParish ?? 'the customer'}
              {j.distanceKm && ` · about ${Number(j.distanceKm).toFixed(1)} km`}
              {j.weightLb && Number(j.weightLb) > 0 && ` · ${Number(j.weightLb)} lb`}
              {j.longestSideIn && ` · longest side ${Number(j.longestSideIn)} in`}
            </p>
            {!j.canTake && <p className="text-amber-800">You can't take this one: {j.cantTakeReason}.</p>}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-sm font-black text-emerald-700">{money(j.driverFeeJmd)}</span>
            <button type="button" disabled={!j.canTake || taking === j.id} onClick={() => take(j)} className="btn-primary text-xs font-bold px-4 py-2.5 rounded-lg disabled:opacity-40">
              {taking === j.id ? 'Taking…' : 'Accept'}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
