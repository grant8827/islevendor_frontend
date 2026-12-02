import { useCallback, useEffect, useState } from 'react';
import { Boxes, Plus, Printer, Trash2, TriangleAlert, CheckCircle2, ScanLine, UserCheck } from 'lucide-react';
import { apiRequest } from '../../api/client.js';
import { useToast } from '../../context/ToastContext.jsx';
import { getSocket } from '../../lib/socket.js';
import { LABEL_SIZES, printPackageLabels } from '../../lib/printPackageLabels.js';
import { PACKAGE_TYPES } from './ProductShippingSection.jsx';

const inputClass = 'w-full bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-secondary';

export const PACKAGE_STATUS = {
  PREPARING: 'Label not printed',
  LABEL_GENERATED: 'Label printed',
  READY_FOR_PICKUP: 'Waiting for the driver',
  PICKUP_SCAN_VERIFIED: 'Scanned by the driver',
  PICKED_UP: 'Picked up',
  DELIVERY_SCAN_VERIFIED: 'Scanned at the door',
  DELIVERED: 'Delivered',
  DELIVERY_FAILED: 'Delivery failed',
  RETURNED: 'Returned',
  CANCELLED: 'Cancelled',
  EXCEPTION: 'Held — problem reported',
};
const EXCEPTIONS = { MISSING: 'Missing', DAMAGED: 'Damaged', WRONG_LABEL: 'Wrong or unreadable label', REFUSED: 'Refused by the driver', WRONG_WEIGHT: 'Weight doesn’t match', WRONG_SIZE: 'Size doesn’t match', OTHER: 'Other problem' };

const blank = () => ({ weightLb: '', lengthIn: '', widthIn: '', heightIn: '', packageType: '', isFragile: false, isPerishable: false, needsRefrigeration: false, handlingNote: '', contents: '' });
const toForm = (p) => ({
  sequence: p.sequence,
  weightLb: p.weightLb ?? '',
  lengthIn: p.lengthIn ?? '',
  widthIn: p.widthIn ?? '',
  heightIn: p.heightIn ?? '',
  packageType: p.packageType ?? '',
  isFragile: Boolean(p.isFragile),
  isPerishable: Boolean(p.isPerishable),
  needsRefrigeration: Boolean(p.needsRefrigeration),
  handlingNote: p.handlingNote ?? '',
  contents: p.contents ?? '',
});
const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v));

/**
 * An IsleDash order's packages, for the business packing it (backend-node
 * lib/packages.ts): set up the boxes, print a label for each, confirm
 * they're attached, then follow the driver's scans. Each package has its own
 * tracking number; the QR on its label is what the driver scans.
 */
export default function OrderPackagesPanel({ order, onChanged }) {
  const { notify } = useToast();
  const [view, setView] = useState(null);
  const [draft, setDraft] = useState(null); // package rows being edited
  const [size, setSize] = useState(() => localStorage.getItem('islevendor_label_size') ?? '4x6');
  const [busy, setBusy] = useState(false);
  const [reasonFor, setReasonFor] = useState(null); // { kind: 'replace' | 'resolve', pkg, text }
  const [templates, setTemplates] = useState([]);

  // The business's saved boxes (backend modules/logistics), to fill a package.
  useEffect(() => {
    const owner = order.shopId ? `shop/${order.shopId}` : order.warehouseId ? `warehouse/${order.warehouseId}` : null;
    if (!owner) return;
    apiRequest(`/logistics/${owner}/packaging-templates`)
      .then((ts) => setTemplates(ts.filter((t) => t.isActive)))
      .catch(() => setTemplates([]));
  }, [order.shopId, order.warehouseId]);

  const load = useCallback(() => {
    apiRequest(`/dispatch/orders/${order.id}/packages`)
      .then((v) => {
        setView(v);
        if (v.packages.length === 0 && v.suggested) setDraft(v.suggested.map((p) => ({ ...blank(), ...toForm(p), sequence: undefined })));
      })
      .catch((err) => notify(err.message));
  }, [order.id, notify]);
  // Again whenever the order moves on (marked ready, taken back).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [load, order.status]);

  // Live: the driver's scans, a held package, an admin's approval.
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return undefined;
    const onUpdate = (e) => {
      if (e.orderId !== order.id) return;
      load();
      onChanged?.();
    };
    socket.on('PACKAGES_UPDATED', onUpdate);
    socket.on('ORDER_PICKED_UP', onUpdate);
    return () => {
      socket.off('PACKAGES_UPDATED', onUpdate);
      socket.off('ORDER_PICKED_UP', onUpdate);
    };
  }, [order.id, load, onChanged]);

  async function run(fn, done) {
    setBusy(true);
    try {
      const result = await fn();
      if (done) notify(done);
      load();
      onChanged?.();
      return result;
    } catch (err) {
      notify(err.message);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function save(e) {
    e.preventDefault();
    const packages = draft.map((p) => ({
      ...(p.sequence && { sequence: p.sequence }),
      weightLb: Number(p.weightLb || 0),
      lengthIn: num(p.lengthIn),
      widthIn: num(p.widthIn),
      heightIn: num(p.heightIn),
      packageType: p.packageType || null,
      isFragile: p.isFragile,
      isPerishable: p.isPerishable,
      needsRefrigeration: p.needsRefrigeration,
      handlingNote: p.handlingNote || null,
      contents: p.contents || null,
    }));
    const saved = await run(() => apiRequest(`/dispatch/orders/${order.id}/packages`, { method: 'PUT', body: { packages } }), 'Packages saved — now print their labels.');
    if (saved) setDraft(null);
  }

  async function printLabels(only = null) {
    localStorage.setItem('islevendor_label_size', size);
    await run(async () => {
      const shipment = await apiRequest(`/dispatch/orders/${order.id}/labels`, { method: 'POST' });
      await printPackageLabels(shipment, { size, only });
    });
  }

  async function submitReason(e) {
    e.preventDefault();
    const { kind, pkg, text } = reasonFor;
    if (kind === 'replace') {
      await run(async () => {
        const shipment = await apiRequest(`/dispatch/packages/${pkg.id}/replace-label`, { method: 'POST', body: { reason: text } });
        await printPackageLabels(shipment, { size });
      }, `New label for ${pkg.trackingNumber} — the old one no longer scans.`);
    } else {
      await run(() => apiRequest(`/dispatch/packages/${pkg.id}/resolve`, { method: 'POST', body: { reason: text } }), `${pkg.trackingNumber} is back in the pickup.`);
    }
    setReasonFor(null);
  }

  if (!view) return <p className="text-xs text-slate-500">Loading packages…</p>;
  const live = view.packages.filter((p) => p.status !== 'CANCELLED');
  const packing = view.status === 'PACKING';
  const allLabelled = live.length > 0 && live.every((p) => p.status === 'LABEL_GENERATED');
  const scanned = live.filter((p) => ['PICKUP_SCAN_VERIFIED', 'PICKED_UP', 'DELIVERY_SCAN_VERIFIED', 'DELIVERED'].includes(p.status)).length;
  const set = (i, field) => (e) => setDraft((d) => d.map((p, j) => (j === i ? { ...p, [field]: e.target.type === 'checkbox' ? e.target.checked : e.target.value } : p)));
  // A template fills the box's type and size; the weight is what's packed.
  const applyTemplate = (i) => (e) => {
    const t = templates.find((x) => x.id === e.target.value);
    if (!t) return;
    setDraft((d) =>
      d.map((p, j) =>
        j === i
          ? { ...p, packageType: t.packageType, lengthIn: String(Number(t.lengthIn)), widthIn: String(Number(t.widthIn)), heightIn: String(Number(t.heightIn)), handlingNote: p.handlingNote || t.handlingNote || '' }
          : p,
      ),
    );
  };

  return (
    <div className="border border-slate-200 rounded-lg p-3 space-y-3 bg-surface">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold text-navy flex items-center gap-1.5">
          <Boxes className="w-4 h-4" /> Packages {view.shipmentNumber && <span className="font-mono font-normal text-slate-500">· {view.shipmentNumber}</span>}
        </p>
        {packing && !draft && (
          <button type="button" onClick={() => setDraft(live.map(toForm))} className="text-xs font-bold text-primary hover:underline">
            Change packages
          </button>
        )}
      </div>

      {view.exceedsQuote && (
        <p className={`text-xs rounded-lg p-2 flex gap-1.5 ${view.overrideApprovedAt ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>
          <TriangleAlert className="w-4 h-4 shrink-0" />
          <span>
            {view.exceedsQuote}.{' '}
            {view.overrideApprovedAt
              ? `IsleVendor approved it: ${view.overrideReason}`
              : 'IsleVendor has to approve this before pickup — the customer isn’t charged more. Contact support, or repack to the quoted size.'}
          </span>
        </p>
      )}

      {draft ? (
        <form onSubmit={save} className="space-y-2">
          <p className="text-[11px] text-slate-500">One box per row. Weigh each packed box. Changing packages cancels labels already printed.</p>
          {draft.map((p, i) => (
            <div key={p.sequence ?? `new-${i}`} className="bg-white border border-slate-200 rounded-lg p-2 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <span className="font-bold">Package {i + 1}</span>
                {templates.length > 0 && (
                  <select aria-label={`Template for package ${i + 1}`} value="" onChange={applyTemplate(i)} className="ml-auto border border-slate-300 rounded px-1 py-0.5 text-[11px]">
                    <option value="">Use a box…</option>
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                )}
                {draft.length > 1 && (
                  <button type="button" onClick={() => setDraft((d) => d.filter((_, j) => j !== i))} className="text-red-600 flex items-center gap-1" aria-label={`Remove package ${i + 1}`}>
                    <Trash2 className="w-3.5 h-3.5" /> Remove
                  </button>
                )}
              </div>
              <div className="grid grid-cols-4 gap-2">
                <label className="text-[11px] text-slate-500">
                  Weight (lb)
                  <input required type="number" min="0.01" step="0.01" className={inputClass} value={p.weightLb} onChange={set(i, 'weightLb')} />
                </label>
                {['lengthIn', 'widthIn', 'heightIn'].map((f, k) => (
                  <label key={f} className="text-[11px] text-slate-500">
                    {['Length', 'Width', 'Height'][k]} (in)
                    <input type="number" min="0.1" step="0.1" className={inputClass} value={p[f]} onChange={set(i, f)} />
                  </label>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[11px] text-slate-500">
                  Packaging
                  <select className={inputClass} value={p.packageType} onChange={set(i, 'packageType')}>
                    <option value="">—</option>
                    {PACKAGE_TYPES.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-[11px] text-slate-500">
                  What’s inside (for you)
                  <input maxLength={300} className={inputClass} value={p.contents} onChange={set(i, 'contents')} />
                </label>
              </div>
              <div className="flex flex-wrap gap-3 text-[11px] text-slate-700">
                {[
                  ['isFragile', 'Fragile'],
                  ['isPerishable', 'Perishable'],
                  ['needsRefrigeration', 'Keep cold'],
                ].map(([f, l]) => (
                  <label key={f} className="flex items-center gap-1">
                    <input type="checkbox" checked={p[f]} onChange={set(i, f)} /> {l}
                  </label>
                ))}
              </div>
              <input maxLength={300} placeholder="Handling instructions (printed on the label)" className={inputClass} value={p.handlingNote} onChange={set(i, 'handlingNote')} />
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setDraft((d) => [...d, blank()])} className="flex items-center gap-1 text-xs font-bold text-primary">
              <Plus className="w-3.5 h-3.5" /> Add a package
            </button>
            <span className="flex-1" />
            {live.length > 0 && (
              <button type="button" onClick={() => setDraft(null)} className="text-xs font-bold text-slate-600 px-3 py-2">
                Cancel
              </button>
            )}
            <button type="submit" disabled={busy} className="btn-primary text-xs font-bold px-4 py-2 rounded-lg disabled:opacity-50">
              Save packages
            </button>
          </div>
        </form>
      ) : (
        <>
          <ul className="space-y-1.5">
            {live.map((p) => (
              <li key={p.id} className="bg-white border border-slate-200 rounded-lg px-2 py-1.5 text-xs">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-mono font-bold text-slate-900">{p.trackingNumber}</span>
                  <span className="text-slate-500">
                    {p.weightLb} lb{p.lengthIn && p.widthIn && p.heightIn ? ` · ${p.lengthIn}×${p.widthIn}×${p.heightIn} in` : ''}
                  </span>
                  <span className={`ml-auto px-1.5 py-0.5 rounded border text-[10px] ${p.status === 'EXCEPTION' ? 'bg-red-50 text-red-700 border-red-200' : 'bg-slate-50 text-slate-600 border-slate-200'}`}>
                    {PACKAGE_STATUS[p.status] ?? p.status}
                  </span>
                </div>
                {p.contents && <p className="text-[11px] text-slate-500">{p.contents}</p>}
                {p.status === 'EXCEPTION' && (
                  <p className="text-[11px] text-red-700">
                    {EXCEPTIONS[p.exceptionReason] ?? 'Problem'}
                    {p.exceptionNote ? ` — ${p.exceptionNote}` : ''}
                  </p>
                )}
                {['LABEL_GENERATED', 'READY_FOR_PICKUP', 'EXCEPTION'].includes(p.status) && (
                  <div className="flex flex-wrap gap-3 mt-1 text-[11px]">
                    <button type="button" disabled={busy} onClick={() => printLabels([p.id])} className="font-bold text-primary hover:underline">
                      Reprint label
                    </button>
                    <button type="button" disabled={busy} onClick={() => setReasonFor({ kind: 'replace', pkg: p, text: '' })} className="font-bold text-slate-600 hover:underline">
                      Replace damaged label
                    </button>
                    {p.status === 'EXCEPTION' && (
                      <button type="button" disabled={busy} onClick={() => setReasonFor({ kind: 'resolve', pkg: p, text: '' })} className="font-bold text-emerald-700 hover:underline">
                        Sorted — ready again
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>

          {packing && live.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label="Label size" className={`${inputClass} w-auto`} value={size} onChange={(e) => setSize(e.target.value)}>
                {LABEL_SIZES.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
              <button type="button" disabled={busy} onClick={() => printLabels()} className="flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-3 py-2 rounded-lg disabled:opacity-50">
                <Printer className="w-4 h-4" /> Print {live.length > 1 ? `all ${live.length} labels` : 'label'}
              </button>
            </div>
          )}

          {packing && allLabelled && !view.labelsAttachedAt && (
            <button
              type="button"
              disabled={busy}
              onClick={() => run(() => apiRequest(`/dispatch/orders/${order.id}/labels-attached`, { method: 'POST', body: { confirmed: true } }), 'Labels confirmed — you can mark it ready.')}
              className="w-full flex items-center justify-center gap-1.5 bg-white border border-primary text-primary text-xs font-bold py-2 rounded-lg disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" /> Every label is attached to its package
            </button>
          )}
          {view.labelsAttachedAt && packing && <p className="text-[11px] text-emerald-700 flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Labels attached</p>}

          {!packing && live.length > 0 && (
            <p className="text-xs text-slate-700 flex items-center gap-1.5">
              <ScanLine className="w-4 h-4" /> {scanned} of {live.length} scanned by the driver
            </p>
          )}
          {view.driver && (
            <div className="text-xs text-slate-700 bg-white border border-slate-200 rounded-lg p-2">
              <p className="font-bold flex items-center gap-1">
                <UserCheck className="w-3.5 h-3.5" /> {view.driver.name} {view.driver.verified && <span className="text-emerald-700 font-normal">· verified</span>}
              </p>
              <p className="text-slate-500">
                {[view.driver.reference, view.driver.vehicle, view.driver.vehicleDescription, view.driver.licensePlate, view.driver.phoneNumber].filter(Boolean).join(' · ')}
              </p>
            </div>
          )}
          {view.scans?.length > 0 && (
            <details className="text-[11px] text-slate-500">
              <summary className="cursor-pointer">Scan history</summary>
              <ul className="mt-1 space-y-0.5">
                {view.scans.slice(0, 20).map((s) => (
                  <li key={s.id}>
                    {new Date(s.createdAt).toLocaleString()} · {s.trackingNumber ?? 'unknown label'} · {s.scanType?.toLowerCase() ?? 'scan'} {s.result.toLowerCase()} · {s.by}
                    {s.reason ? ` — ${s.reason}` : ''}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}

      {reasonFor && (
        <form onSubmit={submitReason} className="bg-white border border-slate-300 rounded-lg p-2 space-y-2">
          <label className="block text-[11px] text-slate-600">
            {reasonFor.kind === 'replace' ? `Why replace the label on ${reasonFor.pkg.trackingNumber}? The old label stops working.` : `What was wrong with ${reasonFor.pkg.trackingNumber}, and how was it sorted?`}
            <input autoFocus required minLength={3} maxLength={300} className={`${inputClass} mt-1`} value={reasonFor.text} onChange={(e) => setReasonFor((r) => ({ ...r, text: e.target.value }))} />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReasonFor(null)} className="text-xs font-bold text-slate-600 px-3 py-1.5">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="btn-primary text-xs font-bold px-3 py-1.5 rounded-lg">
              {reasonFor.kind === 'replace' ? 'Replace and print' : 'Save'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
