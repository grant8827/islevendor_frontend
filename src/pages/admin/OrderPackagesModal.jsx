import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../api/client.js';
import { PACKAGE_STATUS } from '../../components/dashboard/OrderPackagesPanel.jsx';
import ProofOfDeliveryModal from '../../components/ProofOfDeliveryModal.jsx';
import { printPackageLabels } from '../../lib/printPackageLabels.js';

const CANCELLABLE = ['PREPARING', 'LABEL_GENERATED', 'READY_FOR_PICKUP', 'PICKUP_SCAN_VERIFIED', 'EXCEPTION'];

// Admin → Orders → Packages: an order's packages and every scan, and the two
// calls only IsleVendor makes (backend-node modules/packages): letting packages
// bigger than the quote go out, and taking a package out of the shipment so
// the rest can be collected. Both need a reason, kept in the audit log.
export default function OrderPackagesModal({ order, onClose }) {
  const [view, setView] = useState(null);
  const [error, setError] = useState(null);
  const [action, setAction] = useState(null); // { kind: 'approve' } | { kind: 'cancel', pkg }
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [showProof, setShowProof] = useState(false);

  const load = useCallback(() => {
    apiRequest(`/dispatch/orders/${order.id}/packages`)
      .then(setView)
      .catch((err) => setError(err.message));
  }, [order.id]);
  useEffect(load, [load]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (action.kind === 'label') {
        // A new label (the old one stops scanning), printed straight away.
        const shipment = await apiRequest(`/dispatch/packages/${action.pkg.id}/replace-label`, { method: 'POST', body: { reason } });
        await printPackageLabels(shipment);
        load();
      } else if (action.kind === 'reset') {
        const { texted } = await apiRequest(`/admin/orders/${order.id}/delivery-code/reset`, { method: 'POST', body: { reason } });
        setError(texted ? 'New code sent to the customer by text.' : 'New code is on the customer’s order page (texts aren’t set up).');
        load();
      } else {
        const path = action.kind === 'approve' ? `/admin/orders/${order.id}/packages/approve` : `/admin/packages/${action.pkg.id}/cancel`;
        setView(await apiRequest(path, { method: 'POST', body: { reason } }));
      }
      setAction(null);
      setReason('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const live = view?.packages.filter((p) => p.status !== 'CANCELLED') ?? [];
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative bg-white border border-slate-200 shadow-xl rounded-2xl w-full max-w-lg p-6 space-y-3 text-sm max-h-[90vh] overflow-y-auto">
        <h2 className="font-bold text-navy text-lg">
          Packages — #{order.id.slice(0, 8)} {view?.shipmentNumber && <span className="font-mono text-sm text-slate-500">{view.shipmentNumber}</span>}
        </h2>
        {!view && !error && <p className="text-xs text-slate-500">Loading…</p>}
        {view && view.packages.length === 0 && <p className="text-xs text-slate-500">No packages set up — the seller hasn’t packed it yet, or it’s from before packages.</p>}

        {view?.exceedsQuote && (
          <div className="text-xs bg-amber-50 text-amber-900 rounded-lg p-3 space-y-1">
            <p>{view.exceedsQuote}.</p>
            {view.overrideApprovedAt ? (
              <p>Approved {new Date(view.overrideApprovedAt).toLocaleString()}: {view.overrideReason}</p>
            ) : (
              <button type="button" onClick={() => setAction({ kind: 'approve' })} className="font-bold text-primary hover:underline">
                Approve it going out as packed…
              </button>
            )}
          </div>
        )}

        {view?.deliveryCode && view.status === 'PICKED_UP' && (
          <div className="text-xs bg-surface rounded-lg p-3 space-y-1">
            <p>
              Delivery code: {view.deliveryCode.verified ? 'confirmed at the door' : view.deliveryCode.locked ? <strong className="text-red-700">locked</strong> : `${view.deliveryCode.attempts} wrong ${view.deliveryCode.attempts === 1 ? 'try' : 'tries'}`}
            </p>
            <button type="button" onClick={() => setAction({ kind: 'reset' })} className="font-bold text-primary hover:underline">
              Send the customer a new code…
            </button>
          </div>
        )}
        {view?.hasProof && (
          <button type="button" onClick={() => setShowProof(true)} className="text-xs font-bold text-primary hover:underline">
            Proof of delivery receipt
          </button>
        )}
        {showProof && <ProofOfDeliveryModal orderId={order.id} onClose={() => setShowProof(false)} />}

        <ul className="space-y-1.5">
          {view?.packages.map((p) => (
            <li key={p.id} className="border border-slate-200 rounded-lg px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-bold">{p.trackingNumber}</span>
                <span className="text-slate-500">{p.weightLb} lb</span>
                <span className="ml-auto text-slate-600">{PACKAGE_STATUS[p.status] ?? p.status}</span>
              </div>
              {p.exceptionReason && <p className="text-red-700">Held: {p.exceptionReason.replaceAll('_', ' ').toLowerCase()}{p.exceptionNote ? ` — ${p.exceptionNote}` : ''}</p>}
              {p.cancelledReason && <p className="text-slate-500">Cancelled: {p.cancelledReason}</p>}
              {['LABEL_GENERATED', 'READY_FOR_PICKUP', 'EXCEPTION'].includes(p.status) && (
                <button type="button" onClick={() => setAction({ kind: 'label', pkg: p })} className="font-bold text-primary hover:underline mt-0.5 mr-3">
                  Replace label…
                </button>
              )}
              {CANCELLABLE.includes(p.status) && live.length > 1 && (
                <button type="button" onClick={() => setAction({ kind: 'cancel', pkg: p })} className="font-bold text-red-700 hover:underline mt-0.5">
                  Take out of the shipment…
                </button>
              )}
            </li>
          ))}
        </ul>

        {action && (
          <form onSubmit={submit} className="border border-slate-300 rounded-lg p-3 space-y-2">
            <label className="block text-xs text-slate-600">
              {action.kind === 'label'
                ? `Why replace the label on ${action.pkg.trackingNumber}? The old one stops scanning; print and give the new one to the seller or driver.`
                : action.kind === 'reset'
                ? 'Why a new code? (e.g. locked after wrong tries; customer identity checked by phone.) The old code stops working.'
                : action.kind === 'approve'
                ? 'Why can it go as packed, and who covers any difference? (The customer isn’t charged more.)'
                : `Why take ${action.pkg.trackingNumber} out? Its label stops scanning and the rest can be collected.`}
              <textarea required minLength={5} maxLength={500} rows={2} className="w-full border border-slate-300 rounded-lg px-2 py-1.5 mt-1" value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAction(null)} className="text-xs font-bold text-slate-600 px-3 py-2">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="btn-primary text-xs font-bold px-3 py-2 rounded-lg disabled:opacity-50">
                {action.kind === 'label' ? 'Replace and print' : action.kind === 'reset' ? 'Send new code' : action.kind === 'approve' ? 'Approve' : 'Take it out'}
              </button>
            </div>
          </form>
        )}

        {view?.scans?.length > 0 && (
          <div>
            <h3 className="font-bold text-navy text-sm mb-1">Scan history</h3>
            <ul className="text-[11px] text-slate-600 space-y-0.5 max-h-48 overflow-y-auto">
              {view.scans.map((s) => (
                <li key={s.id}>
                  {new Date(s.createdAt).toLocaleString()} · {s.trackingNumber ?? 'unknown label'} · {s.scanType?.toLowerCase() ?? 'scan'} · <strong>{s.result.toLowerCase()}</strong> · {s.by}
                  {s.latitude !== null ? ` · ${s.latitude.toFixed(4)}, ${s.longitude.toFixed(4)}` : ''}
                  {s.reason ? ` — ${s.reason}` : ''}
                </li>
              ))}
            </ul>
          </div>
        )}
        {error && <p className="text-xs text-red-600">{error}</p>}
        <button type="button" onClick={onClose} className="w-full bg-slate-100 text-slate-700 text-xs font-bold py-2.5 rounded-lg">
          Close
        </button>
      </div>
    </div>
  );
}
