import { useEffect, useState } from 'react';
import { apiRequest } from '../../api/client.js';

// Hand an IsleDash job to a particular driver (POST /dispatch/orders/:id/assign):
// one of the drivers the business has accepted, whose vehicle can carry it.
export default function AssignDriverModal({ order, onClose, onAssigned }) {
  const [candidates, setCandidates] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    apiRequest(`/dispatch/orders/${order.id}/candidates`)
      .then((r) => setCandidates(r.candidates))
      .catch((err) => setError(err.message));
  }, [order.id]);

  async function assign(driverId) {
    setBusy(driverId);
    setError(null);
    try {
      await apiRequest(`/dispatch/orders/${order.id}/assign`, { method: 'POST', body: { driverId } });
      onAssigned();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative bg-white border border-slate-200 shadow-xl rounded-2xl w-full max-w-md p-6 space-y-3 text-sm">
        <h2 className="font-bold text-navy text-lg">Assign a driver — #{order.id.slice(0, 8)}</h2>
        {!candidates && !error && <p className="text-xs text-slate-500">Loading…</p>}
        {candidates?.length === 0 && <p className="text-xs text-slate-500">This business hasn't accepted any drivers yet.</p>}
        <div className="space-y-2 max-h-80 overflow-y-auto">
          {candidates?.map((c) => (
            <div key={c.driverId} className="flex items-center justify-between gap-3 border border-slate-200 rounded-lg p-2.5 text-xs">
              <div className="min-w-0">
                <p className="font-bold text-slate-900">
                  {c.name} {c.isOnline && <span className="text-emerald-600">· online</span>}
                </p>
                <p className="text-slate-500">
                  {c.vehicleType?.replaceAll('_', ' ').toLowerCase() ?? 'no vehicle on file'} · {c.phone}
                </p>
                {!c.canTake && <p className="text-amber-800">{c.reason}</p>}
              </div>
              <button type="button" disabled={!c.canTake || busy} onClick={() => assign(c.driverId)} className="btn-primary text-xs font-bold px-3 py-2 rounded-lg disabled:opacity-40 shrink-0">
                {busy === c.driverId ? 'Assigning…' : 'Assign'}
              </button>
            </div>
          ))}
        </div>
        {error && <p className="text-xs text-red-600">{error}</p>}
        <button type="button" onClick={onClose} className="w-full bg-slate-100 text-slate-700 text-xs font-bold py-2.5 rounded-lg">
          Close
        </button>
      </div>
    </div>
  );
}
