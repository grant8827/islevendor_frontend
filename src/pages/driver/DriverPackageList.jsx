import { useState } from 'react';
import { CheckCircle2, Circle, PackageCheck, TriangleAlert } from 'lucide-react';
import { apiRequest } from '../../api/client.js';
import { useToast } from '../../context/ToastContext.jsx';

const PROBLEMS = [
  ['MISSING', 'Missing'],
  ['DAMAGED', 'Damaged'],
  ['WRONG_LABEL', 'Label wrong or won’t scan'],
  ['WRONG_WEIGHT', 'Heavier than labelled'],
  ['WRONG_SIZE', 'Bigger than labelled'],
  ['REFUSED', 'I can’t take it'],
  ['OTHER', 'Something else'],
];

/**
 * A driver's checklist for an order's packages (backend-node lib/packages.ts):
 * scan each label with the phone camera — at the seller to collect it, at
 * the door to deliver it. Once every package is scanned at the seller the
 * driver confirms the pickup here; a box with a problem is reported instead.
 */
export default function DriverPackageList({ order, onChanged }) {
  const { notify } = useToast();
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState(null); // { pkg, reason, note }
  const packages = order.packages ?? [];
  if (!packages.length) return null;

  const atPickup = order.status === 'READY_FOR_PICKUP';
  const scannedHere = (p) => (atPickup ? p.status === 'PICKUP_SCAN_VERIFIED' : ['DELIVERY_SCAN_VERIFIED', 'DELIVERED'].includes(p.status));
  const done = packages.filter(scannedHere).length;
  const held = packages.some((p) => p.status === 'EXCEPTION');

  async function confirmPickup() {
    setBusy(true);
    try {
      await apiRequest(`/dispatch/orders/${order.id}/confirm-pickup`, { method: 'POST' });
      notify(`Picked up — ${packages.length} ${packages.length === 1 ? 'package' : 'packages'}. Scan each one again at the door.`);
      onChanged();
    } catch (err) {
      notify(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function report(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest(`/dispatch/packages/${reporting.pkg.id}/exception`, { method: 'POST', body: { reason: reporting.reason, note: reporting.note || undefined } });
      notify('Reported — the seller has to sort it before you can collect the order.');
      setReporting(null);
      onChanged();
    } catch (err) {
      notify(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (order.status !== 'READY_FOR_PICKUP' && order.status !== 'PICKED_UP') return null;
  return (
    <div className="mt-2 border border-slate-200 rounded-lg p-2 text-xs space-y-1.5">
      <p className="font-bold text-slate-700">
        {atPickup ? 'Scan each package at the seller' : 'Scan each package at the door'} — {done} of {packages.length}
      </p>
      <ul className="space-y-1">
        {packages.map((p) => (
          <li key={p.id} className="flex items-center gap-1.5">
            {scannedHere(p) ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : p.status === 'EXCEPTION' ? <TriangleAlert className="w-3.5 h-3.5 text-red-600" /> : <Circle className="w-3.5 h-3.5 text-slate-300" />}
            <span className="font-mono">{p.trackingNumber}</span>
            <span className="text-slate-500">
              {p.weightLb} lb{p.isFragile ? ' · fragile' : ''}
              {p.needsRefrigeration ? ' · keep cold' : ''}
              {p.status === 'EXCEPTION' ? ' · held' : ''}
            </span>
            {atPickup && ['READY_FOR_PICKUP', 'PICKUP_SCAN_VERIFIED'].includes(p.status) && (
              <button type="button" onClick={() => setReporting({ pkg: p, reason: 'MISSING', note: '' })} className="ml-auto text-red-700 font-bold hover:underline">
                Problem?
              </button>
            )}
          </li>
        ))}
      </ul>
      {packages.some((p) => p.handlingNote) && <p className="text-slate-500">Handling: {packages.map((p) => p.handlingNote).filter(Boolean).join(' · ')}</p>}
      {atPickup && done === packages.length && !held && (
        <button type="button" disabled={busy} onClick={confirmPickup} className="w-full flex items-center justify-center gap-1.5 btn-primary font-bold py-2 rounded-lg disabled:opacity-50">
          <PackageCheck className="w-4 h-4" /> Confirm pickup of {packages.length} {packages.length === 1 ? 'package' : 'packages'}
        </button>
      )}
      {held && atPickup && <p className="text-red-700">A package is held. The seller sorts it, or IsleVendor takes it out of the order, before you can collect.</p>}

      {reporting && (
        <form onSubmit={report} className="border-t border-slate-200 pt-2 space-y-1.5">
          <p className="font-bold">Problem with {reporting.pkg.trackingNumber}</p>
          <select className="w-full border border-slate-300 rounded-lg px-2 py-1.5" value={reporting.reason} onChange={(e) => setReporting((r) => ({ ...r, reason: e.target.value }))}>
            {PROBLEMS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <input maxLength={500} placeholder="What happened (optional)" className="w-full border border-slate-300 rounded-lg px-2 py-1.5" value={reporting.note} onChange={(e) => setReporting((r) => ({ ...r, note: e.target.value }))} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReporting(null)} className="font-bold text-slate-600 px-2">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="bg-red-600 text-white font-bold px-3 py-1.5 rounded-lg disabled:opacity-50">
              Report
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
