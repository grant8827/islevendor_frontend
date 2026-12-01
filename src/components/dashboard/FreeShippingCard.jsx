import { useEffect, useState } from 'react';
import { Gift } from 'lucide-react';
import { apiRequest } from '../../api/client.js';
import { useToast } from '../../context/ToastContext.jsx';
import { money } from '../../lib/isleDashPricing.js';

// The Shipping tab's Free Shipping rules (backend: lib/freeShipping.ts). A
// product is marked free on its Add/Edit form; these rules decide which
// deliveries of those products ship free, for the whole business. The
// business pays the delivery out of that order's earnings.

const PARISHES = ['Kingston', 'St. Andrew', 'St. Catherine', 'Clarendon', 'Manchester', 'St. Elizabeth', 'Westmoreland', 'Hanover', 'St. James', 'Trelawny', 'St. Ann', 'St. Mary', 'Portland', 'St. Thomas'];
const inputClass = 'w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-secondary disabled:bg-slate-50';

const text = (v) => (v === null || v === undefined ? '' : String(Number(v)));
const dateText = (v) => (v ? new Date(v).toISOString().slice(0, 10) : '');

const toForm = (rules) => ({
  freeShippingMethods: rules.freeShippingMethods,
  freeShippingParishes: rules.freeShippingParishes,
  freeShippingMaxKm: text(rules.freeShippingMaxKm),
  freeShippingMinOrderJmd: text(rules.freeShippingMinOrderJmd),
  freeShippingMaxWeightLb: text(rules.freeShippingMaxWeightLb),
  freeShippingStartsAt: dateText(rules.freeShippingStartsAt),
  freeShippingEndsAt: dateText(rules.freeShippingEndsAt),
  freeShippingMaxFundedJmd: text(rules.freeShippingMaxFundedJmd),
});

const num = (v) => (v === '' ? null : Number(v));

// A date as the start or end of that day in Jamaica (UTC-5, no daylight saving).
const dayStart = (v) => (v ? `${v}T00:00:00-05:00` : null);
const dayEnd = (v) => (v ? `${v}T23:59:59-05:00` : null);

/** `kind` is 'shop' or 'warehouse'. */
export default function FreeShippingCard({ kind, id, readOnly = false }) {
  const [view, setView] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const { notify } = useToast();

  useEffect(() => {
    apiRequest(`/shipping/free-shipping/${kind}/${id}`)
      .then((v) => {
        setView(v);
        setForm(toForm(v.rules));
      })
      .catch((err) => setError(err.message));
  }, [kind, id]);

  const set = (field) => (value) => setForm((f) => ({ ...f, [field]: value }));
  const toggle = (field, item) => (checked) => setForm((f) => ({ ...f, [field]: checked ? [...f[field], item] : f[field].filter((x) => x !== item) }));

  async function save(e) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const saved = await apiRequest(`/shipping/free-shipping/${kind}/${id}`, {
        method: 'PUT',
        body: {
          freeShippingMethods: form.freeShippingMethods,
          freeShippingParishes: form.freeShippingParishes,
          freeShippingMaxKm: num(form.freeShippingMaxKm),
          freeShippingMinOrderJmd: num(form.freeShippingMinOrderJmd),
          freeShippingMaxWeightLb: num(form.freeShippingMaxWeightLb),
          freeShippingStartsAt: dayStart(form.freeShippingStartsAt),
          freeShippingEndsAt: dayEnd(form.freeShippingEndsAt),
          freeShippingMaxFundedJmd: num(form.freeShippingMaxFundedJmd),
        },
      });
      setView(saved);
      setForm(toForm(saved.rules));
      notify('Free shipping rules saved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (!form) return error ? <p className="text-sm text-red-600" role="alert">{error}</p> : null;

  return (
    <form onSubmit={save} className="bg-white border border-slate-200 shadow-sm rounded-xl p-5 space-y-4 text-sm">
      <div>
        <h3 className="font-bold text-navy flex items-center gap-2">
          <Gift className="w-4 h-4" /> Free shipping
        </h3>
        <p className="text-xs text-slate-500 mt-1">
          Mark products "Offer free shipping" on their Add/Edit form. These rules decide which deliveries of them ship free. You pay the delivery out of that
          order's earnings, and the IsleDash driver is paid in full either way.
        </p>
        <p className="text-xs text-slate-600 mt-2">
          {view.freeShippingProducts === 0
            ? 'No products offer free shipping yet.'
            : `${view.freeShippingProducts} product${view.freeShippingProducts === 1 ? '' : 's'} offer${view.freeShippingProducts === 1 ? 's' : ''} free shipping`}
          {view.freeShippingProducts > 0 && (view.live ? ' — live now.' : ' — not live (outside its dates, or you don’t offer a free delivery method).')}
        </p>
      </div>

      <fieldset disabled={readOnly} className="space-y-4">
        <div>
          <p className="text-xs font-bold text-slate-700 mb-1">Free by</p>
          <div className="flex flex-wrap gap-4 text-xs text-slate-700">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={form.freeShippingMethods.includes('ISLEDASH')} onChange={(e) => toggle('freeShippingMethods', 'ISLEDASH')(e.target.checked)} />
              IsleDash delivery {!view.offersIsleDash && <span className="text-slate-400">(you don’t offer it)</span>}
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={form.freeShippingMethods.includes('SELLER_DELIVERY')} onChange={(e) => toggle('freeShippingMethods', 'SELLER_DELIVERY')(e.target.checked)} />
              Your own delivery {!view.offersSellerDelivery && <span className="text-slate-400">(you don’t offer it)</span>}
            </label>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <label className="block text-xs text-slate-500">
            Minimum order from you (J$)
            <input type="number" min="0" step="1" className={`${inputClass} mt-1`} placeholder="No minimum" value={form.freeShippingMinOrderJmd} onChange={(e) => set('freeShippingMinOrderJmd')(e.target.value)} />
          </label>
          <label className="block text-xs text-slate-500">
            Most you pay per delivery (J$)
            <input type="number" min="1" step="1" className={`${inputClass} mt-1`} placeholder="No limit" value={form.freeShippingMaxFundedJmd} onChange={(e) => set('freeShippingMaxFundedJmd')(e.target.value)} />
            <span className="block text-[11px] text-slate-400 mt-0.5">The customer pays anything above this, and is told before checkout.</span>
          </label>
          <label className="block text-xs text-slate-500">
            Within (km of you)
            <input type="number" min="1" step="1" className={`${inputClass} mt-1`} placeholder="Any distance" value={form.freeShippingMaxKm} onChange={(e) => set('freeShippingMaxKm')(e.target.value)} />
          </label>
          <label className="block text-xs text-slate-500">
            Deliveries up to (lb)
            <input type="number" min="1" step="1" className={`${inputClass} mt-1`} placeholder="Any weight" value={form.freeShippingMaxWeightLb} onChange={(e) => set('freeShippingMaxWeightLb')(e.target.value)} />
          </label>
          <label className="block text-xs text-slate-500">
            Starts
            <input type="date" className={`${inputClass} mt-1`} value={form.freeShippingStartsAt} onChange={(e) => set('freeShippingStartsAt')(e.target.value)} />
          </label>
          <label className="block text-xs text-slate-500">
            Ends
            <input type="date" className={`${inputClass} mt-1`} value={form.freeShippingEndsAt} onChange={(e) => set('freeShippingEndsAt')(e.target.value)} />
          </label>
        </div>

        <div>
          <p className="text-xs font-bold text-slate-700 mb-1">Only to these parishes</p>
          <p className="text-[11px] text-slate-400 mb-1">None ticked: every parish.</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1 text-xs text-slate-700">
            {PARISHES.map((p) => (
              <label key={p} className="flex items-center gap-1.5">
                <input type="checkbox" checked={form.freeShippingParishes.includes(p)} onChange={(e) => toggle('freeShippingParishes', p)(e.target.checked)} /> {p}
              </label>
            ))}
          </div>
        </div>
      </fieldset>

      <div className="bg-surface rounded-lg p-3 text-xs text-slate-600">
        <p className="font-bold text-slate-700 mb-1">Customers see</p>
        <ul className="list-disc pl-4 space-y-0.5">
          {view.terms.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </div>

      {view.blockedCheckouts.length > 0 && (
        <div className="border border-amber-200 bg-amber-50 rounded-lg p-3 text-xs text-amber-900 space-y-1">
          <p className="font-bold">Checkouts stopped in the last 30 days</p>
          <p>These orders' earnings couldn't cover your part of the delivery, so the customer couldn't choose free delivery. Raise the price, set a lower "most you pay", or limit the distance.</p>
          <ul className="list-disc pl-4">
            {view.blockedCheckouts.map((b) => (
              <li key={b.createdAt}>
                {new Date(b.createdAt).toLocaleDateString()}: {(b.metadata.products ?? []).join(', ')} — delivery {money(b.metadata.vendorJmd)}, earnings {money(b.metadata.proceedsJmd)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && (
        <p className="text-xs text-red-600" role="alert">
          {error}
        </p>
      )}
      {readOnly ? (
        <p className="text-xs text-slate-400">Only the owner or an admin can change these.</p>
      ) : (
        <button type="submit" disabled={saving} className="btn-primary text-xs font-bold px-4 py-2.5 rounded-lg disabled:opacity-40">
          {saving ? 'Saving…' : 'Save free shipping rules'}
        </button>
      )}
    </form>
  );
}
