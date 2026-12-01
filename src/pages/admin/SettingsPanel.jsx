import { useEffect, useState } from 'react';
import { Banknote, Calculator, Car, MapPinned, Plus, Trash2, Truck } from 'lucide-react';
import { apiRequest } from '../../api/client.js';
import { useToast } from '../../context/ToastContext.jsx';
import { inputClass } from './adminFormat.js';
import { beyondLimit, chargesByWeight, distanceFee, extraItemFee, money, overWeightLimit, roadKm, splitFee, weightFee } from '../../lib/isleDashPricing.js';

// Platform-wide settings, one tab per area. More tabs will join Shipping and
// Payouts; add them to TABS.
const TABS = [
  { key: 'shipping', label: 'Shipping' },
  { key: 'payouts', label: 'Payouts' },
];

// ── Shipping ────────────────────────────────────────────────────────────────

// IsleDash delivery pricing for every seller that offers it (backend:
// lib/isleDashPricing.ts). Distance runs from the seller's map pin to the
// buyer's; with no pin on either side the fallback fee applies.
const PRICING_FIELDS = [
  { key: 'baseFeeJmd', label: 'Base fee (J$)', hint: 'Charged on every IsleDash delivery.', step: '1', required: true },
  { key: 'includedKm', label: 'Km included in the base fee', hint: 'No per-km charge until a delivery goes further than this.', step: '0.1', required: true },
  { key: 'perKmJmd', label: 'Price per km (J$)', hint: 'For each km after the included km. 0 = a flat fee.', step: '1', required: true },
  { key: 'minFeeJmd', label: 'Minimum fee (J$)', hint: 'A delivery never costs less than this.', step: '1', required: true },
  { key: 'maxFeeJmd', label: 'Maximum fee (J$)', hint: 'Optional cap for long trips. Leave blank for no cap.', step: '1', required: false },
  { key: 'maxKm', label: 'Furthest delivery (km)', hint: "Optional. Further than this, IsleDash isn't offered. Blank = no limit.", step: '0.1', required: false },
  { key: 'extraItemPercent', label: 'Each extra item costs (% of the fee)', hint: 'For further items from the same seller in one checkout. 50 = half price. Not used once a price per pound is set.', step: '1', max: '100', required: true },
  { key: 'fallbackFeeJmd', label: 'Fallback fee (J$)', hint: "Charged when the buyer or the seller hasn't placed a map pin, so distance can't be measured.", step: '1', required: true },
  { key: 'roadAdjustPercent', label: 'Road distance adjustment (%)', hint: "Added to the straight-line distance, since roads don't run straight. 30 = 10 km on the map is priced as 13.", step: '1', max: '200', required: true },
];

// Weight: everything one seller sends in a delivery is weighed together,
// from the weight sellers enter on each product (none = 0 lb).
const WEIGHT_FIELDS = [
  { key: 'includedWeightLb', label: 'Weight included (lb)', hint: 'No weight charge until a delivery weighs more than this.', step: '0.1', required: true },
  { key: 'perPoundJmd', label: 'Price per extra pound (J$)', hint: 'Added for each pound over the included weight. 0 = weight not charged. When set, it replaces the extra-item charge.', step: '1', required: true },
  { key: 'maxWeightLb', label: 'Heaviest delivery (lb)', hint: "Optional. Heavier than this, IsleDash isn't offered. Blank = no limit.", step: '0.1', required: false },
];

// Volumetric weight: a big, light package is charged by its size. Uses the
// dimensions sellers enter on each product.
const VOLUMETRIC_FIELDS = [
  { key: 'volumetricDivisor', label: 'Volumetric divisor', hint: 'Cubic inches per pound: length × width × height ÷ this. 139 is the common courier figure; a bigger number is kinder to bulky items.', step: '1', min: '1', required: true },
];

// How each IsleDash fee is shared between the driver and IsleVendor.
const SPLIT_FIELDS = [
  { key: 'driverSharePercent', label: 'Driver’s share (%)', hint: 'Of every IsleDash fee, paid to the driver on delivery. IsleVendor keeps the rest. Orders already placed keep their split.', step: '1', max: '100', required: true },
];

// The rate card proposed in the shipping epic. Filled into the form, not
// saved, so the admin reviews it first. The driver's 80% only comes with the
// higher base fee, so drivers earn more per trip than at 100% of J$300.
const PROPOSED_RATE_CARD = {
  baseFeeJmd: '500',
  includedKm: '5',
  perKmJmd: '60',
  includedWeightLb: '10',
  perPoundJmd: '95',
  driverSharePercent: '80',
};

// Charged once per delivery when they apply, never per item. 0 = off.
const SURCHARGE_FIELDS = [
  { key: 'fragileSurchargeJmd', label: 'Fragile (J$)', hint: 'When any item in the delivery is marked fragile.', step: '1', required: true },
  { key: 'refrigerationSurchargeJmd', label: 'Refrigerated (J$)', hint: 'When any item needs refrigeration.', step: '1', required: true },
  { key: 'oversizedSurchargeJmd', label: 'Oversized package (J$)', hint: 'When any package has a side longer than the limit below.', step: '1', required: true },
  { key: 'oversizedSideIn', label: 'Oversized when a side is over (inches)', hint: 'Optional. Blank = no oversized surcharge.', step: '1', required: false },
  { key: 'heavySurchargeJmd', label: 'Heavy package (J$)', hint: 'When any single package weighs more than the limit below.', step: '1', required: true },
  { key: 'heavyPackageLb', label: 'Heavy when a package is over (lb)', hint: 'Optional. Blank = no heavy surcharge.', step: '1', required: false },
  { key: 'ruralSurchargeJmd', label: 'Rural area (J$)', hint: 'When the buyer is in a parish marked rural (Parishes, below).', step: '1', required: true },
  { key: 'fuelSurchargePercent', label: 'Fuel surcharge (%)', hint: 'Of the first item’s fee plus the surcharges above. 0 = none.', step: '0.1', max: '100', required: true },
];

const EXPRESS_FIELDS = [
  { key: 'expressSurchargeJmd', label: 'Express surcharge (J$)', hint: 'Added once per delivery. The customer always pays it, even on free-shipping items.', step: '1', required: true },
];

const ALL_FIELDS = [...PRICING_FIELDS, ...WEIGHT_FIELDS, ...VOLUMETRIC_FIELDS, ...SPLIT_FIELDS, ...SURCHARGE_FIELDS, ...EXPRESS_FIELDS];
const toForm = (p) => ({
  ...Object.fromEntries(ALL_FIELDS.map(({ key }) => [key, p[key] === null || p[key] === undefined ? '' : String(Number(p[key]))])),
  volumetricEnabled: Boolean(p.volumetricEnabled),
  expressEnabled: Boolean(p.expressEnabled),
});
const toBody = (form) => ({
  ...Object.fromEntries(ALL_FIELDS.map(({ key, required }) => [key, !required && form[key] === '' ? null : Number(form[key])])),
  volumetricEnabled: form.volumetricEnabled,
  expressEnabled: form.expressEnabled,
});

function FieldGrid({ fields, form, setForm }) {
  return (
    <div className="grid sm:grid-cols-2 gap-x-4 gap-y-3">
      {fields.map(({ key, label, hint, step, min = '0', max, required }) => (
        <label key={key} className="block text-xs text-slate-600">
          {label}
          {!required && <span className="text-slate-400"> (optional)</span>}
          <input
            type="number"
            min={min}
            max={max}
            step={step}
            required={required}
            className={`${inputClass} w-full mt-1`}
            value={form[key]}
            onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
          />
          <span className="block text-[11px] text-slate-400 mt-1">{hint}</span>
        </label>
      ))}
    </div>
  );
}

function PricePreview({ pricing }) {
  const [mapKm, setMapKm] = useState('10');
  const [pounds, setPounds] = useState('5');
  const km = roadKm(pricing, Number(mapKm) || 0);
  const weight = Number(pounds) || 0;
  const forWeight = weightFee(pricing, weight);
  const fee = distanceFee(pricing, km) + forWeight;
  const split = splitFee(pricing, fee);
  const byWeight = chargesByWeight(pricing);
  const extra = byWeight ? 0 : extraItemFee(pricing, fee);

  return (
    <div className="bg-surface rounded-lg p-3 space-y-2">
      <p className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
        <Calculator className="w-3.5 h-3.5" /> Try it
      </p>
      <label className="flex items-center gap-2 text-xs text-slate-600">
        A buyer
        <input type="number" min="0" step="0.1" className={`${inputClass} w-20 py-1`} value={mapKm} onChange={(e) => setMapKm(e.target.value)} />
        km away on the map, ordering
        <input type="number" min="0" step="0.1" className={`${inputClass} w-20 py-1`} value={pounds} onChange={(e) => setPounds(e.target.value)} />
        lb in all
      </label>
      {beyondLimit(pricing, km) ? (
        <p className="text-xs text-red-700">
          Priced as {km} road km — further than the {pricing.maxKm} km limit, so IsleDash isn't offered.
        </p>
      ) : overWeightLimit(pricing, weight) ? (
        <p className="text-xs text-red-700">Heavier than the {pricing.maxWeightLb} lb limit, so IsleDash isn't offered.</p>
      ) : (
        <div className="text-xs text-slate-700">
          <p className="mb-1 text-slate-500">
            Priced as {km} road km{forWeight > 0 && <>, plus {money(forWeight)} for weight</>}.
          </p>
          {byWeight ? (
            <p>
              Delivery: <strong>{money(fee)}</strong> however many items that is.
            </p>
          ) : (
            <ul className="space-y-0.5">
              <li>1 item: <strong>{money(fee)}</strong></li>
              <li>2 items: <strong>{money(fee + extra)}</strong></li>
              <li>3 items: <strong>{money(fee + extra * 2)}</strong></li>
            </ul>
          )}
          <p className="mt-1 text-slate-500">
            Of {money(fee)}: driver {money(split.driver)}, IsleVendor {money(split.platform)}.
          </p>
        </div>
      )}
      <p className="text-[11px] text-slate-500">No map pin on either side: {money(pricing.fallbackFeeJmd || 0)} for the first item.</p>
    </div>
  );
}

function ShippingTab() {
  const { notify } = useToast();
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiRequest('/admin/settings/isledash')
      .then((p) => setForm(toForm(p)))
      .catch((err) => setError(err.message));
  }, []);

  async function save(e) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const saved = await apiRequest('/admin/settings/isledash', { method: 'PUT', body: toBody(form) });
      setForm(toForm(saved));
      notify('IsleDash pricing saved. It applies to checkouts from now on.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (!form) return error ? <p className="text-sm text-red-600" role="alert">{error}</p> : <p className="text-sm text-slate-500">Loading…</p>;
  return (
    <form onSubmit={save} className="bg-white border border-slate-200 shadow-sm rounded-xl p-5 space-y-4 text-sm">
      <div>
        <h3 className="font-bold text-navy flex items-center gap-2">
          <Truck className="w-4 h-4" /> IsleDash delivery pricing
        </h3>
        <p className="text-xs text-slate-500 mt-1">
          What customers pay when they choose IsleDash, for every seller that offers it. It's measured from the store or warehouse's map pin to the buyer's, in km. The fee is shared between the driver and IsleVendor (below). Orders already placed keep what they were charged.
        </p>
        <button
          type="button"
          onClick={() => setForm((f) => ({ ...f, ...PROPOSED_RATE_CARD }))}
          className="mt-2 text-xs font-bold text-primary hover:underline"
        >
          Fill in the proposed rate card (J$500 base, 5 km included, J$60/km, 10 lb included, J$95/lb, driver 80%)
        </button>
        <p className="text-[11px] text-slate-400">Fills the form only. Review it, then Save.</p>
      </div>

      <FieldGrid fields={PRICING_FIELDS} form={form} setForm={setForm} />

      <div className="border-t border-slate-100 pt-4">
        <h4 className="font-bold text-navy text-xs uppercase tracking-wide">Weight</h4>
        <p className="text-xs text-slate-500 mt-1 mb-3">
          Everything a buyer gets from one seller in a delivery is weighed together, using the weight sellers enter on each product. Products without a weight count as 0 lb.
        </p>
        <FieldGrid fields={WEIGHT_FIELDS} form={form} setForm={setForm} />
      </div>

      <div className="border-t border-slate-100 pt-4">
        <h4 className="font-bold text-navy text-xs uppercase tracking-wide">Package size (volumetric weight)</h4>
        <p className="text-xs text-slate-500 mt-1 mb-3">
          When on, a package is charged at its size-based weight if that's more than its actual weight (product + packaging). Only products with all three dimensions are affected.
        </p>
        <label className="flex items-center gap-2 text-xs text-slate-700 mb-3">
          <input type="checkbox" checked={form.volumetricEnabled} onChange={(e) => setForm((f) => ({ ...f, volumetricEnabled: e.target.checked }))} />
          Charge bulky packages by size
        </label>
        <FieldGrid fields={VOLUMETRIC_FIELDS} form={form} setForm={setForm} />
      </div>

      <div className="border-t border-slate-100 pt-4">
        <h4 className="font-bold text-navy text-xs uppercase tracking-wide">Surcharges</h4>
        <p className="text-xs text-slate-500 mt-1 mb-3">Each is added once per delivery, on top of the fee above, when it applies. They're shared with the driver like the rest of the fee.</p>
        <FieldGrid fields={SURCHARGE_FIELDS} form={form} setForm={setForm} />
      </div>

      <div className="border-t border-slate-100 pt-4">
        <h4 className="font-bold text-navy text-xs uppercase tracking-wide">IsleDash Express</h4>
        <p className="text-xs text-slate-500 mt-1 mb-3">
          Priority delivery for a surcharge. Customers only see it when a driver who can carry their order is online near the seller.
        </p>
        <label className="flex items-center gap-2 text-xs text-slate-700 mb-3">
          <input type="checkbox" checked={form.expressEnabled} onChange={(e) => setForm((f) => ({ ...f, expressEnabled: e.target.checked }))} />
          Offer IsleDash Express
        </label>
        <FieldGrid fields={EXPRESS_FIELDS} form={form} setForm={setForm} />
      </div>

      <div className="border-t border-slate-100 pt-4">
        <h4 className="font-bold text-navy text-xs uppercase tracking-wide">Driver pay</h4>
        <FieldGrid fields={SPLIT_FIELDS} form={form} setForm={setForm} />
      </div>

      <PricePreview pricing={form} />

      {error && (
        <p className="text-xs text-red-600" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={saving} className="btn-primary text-xs font-bold px-4 py-2.5 rounded-lg disabled:opacity-40">
        {saving ? 'Saving…' : 'Save shipping'}
      </button>
    </form>
  );
}

// ── Parishes ────────────────────────────────────────────────────────────────

// IsleDash's parish zones (backend: lib/isleDashZones.ts): which parishes
// are rural or not served, and fixed fees between two parishes, which
// replace the distance fee (and the distance limit) for that trip.
function ZonesCard() {
  const { notify } = useToast();
  const [zones, setZones] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const toForm = (z) => ({ parishes: z.parishes, rates: z.rates.map((r) => ({ ...r, feeJmd: String(Number(r.feeJmd)) })) });
  useEffect(() => {
    apiRequest('/admin/settings/isledash/zones')
      .then((z) => setZones(toForm(z)))
      .catch((err) => setError(err.message));
  }, []);

  const setParish = (parish, field, value) =>
    setZones((z) => ({ ...z, parishes: z.parishes.map((p) => (p.parish === parish ? { ...p, [field]: value } : p)) }));
  const setRate = (i, field, value) => setZones((z) => ({ ...z, rates: z.rates.map((r, j) => (j === i ? { ...r, [field]: value } : r)) }));
  const addRate = () => setZones((z) => ({ ...z, rates: [...z.rates, { parishA: 'Kingston', parishB: 'St. James', feeJmd: '' }] }));
  const removeRate = (i) => setZones((z) => ({ ...z, rates: z.rates.filter((_, j) => j !== i) }));

  async function save(e) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const saved = await apiRequest('/admin/settings/isledash/zones', {
        method: 'PUT',
        body: { parishes: zones.parishes, rates: zones.rates.map((r) => ({ parishA: r.parishA, parishB: r.parishB, feeJmd: Number(r.feeJmd) })) },
      });
      setZones(toForm(saved));
      notify('Parish settings saved. They apply to checkouts from now on.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (!zones) return error ? <p className="text-sm text-red-600" role="alert">{error}</p> : null;
  const parishNames = zones.parishes.map((p) => p.parish);
  return (
    <form onSubmit={save} className="bg-white border border-slate-200 shadow-sm rounded-xl p-5 space-y-4 text-sm">
      <div>
        <h3 className="font-bold text-navy flex items-center gap-2">
          <MapPinned className="w-4 h-4" /> Parishes
        </h3>
        <p className="text-xs text-slate-500 mt-1">
          The buyer's parish comes from their delivery address. Rural parishes add the rural surcharge; IsleDash isn't offered in parishes it doesn't serve.
        </p>
      </div>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left text-slate-500">
            <th className="py-1 font-semibold">Parish</th>
            <th className="py-1 font-semibold">Rural</th>
            <th className="py-1 font-semibold">IsleDash delivers here</th>
          </tr>
        </thead>
        <tbody>
          {zones.parishes.map((p) => (
            <tr key={p.parish} className="border-t border-slate-100">
              <td className="py-1.5 text-slate-800">{p.parish}</td>
              <td className="py-1.5">
                <input type="checkbox" aria-label={`${p.parish} is rural`} checked={p.isRural} onChange={(e) => setParish(p.parish, 'isRural', e.target.checked)} />
              </td>
              <td className="py-1.5">
                <input type="checkbox" aria-label={`IsleDash delivers to ${p.parish}`} checked={p.isleDashAvailable} onChange={(e) => setParish(p.parish, 'isleDashAvailable', e.target.checked)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="border-t border-slate-100 pt-4 space-y-2">
        <h4 className="font-bold text-navy text-xs uppercase tracking-wide">Fixed parish-to-parish fees</h4>
        <p className="text-xs text-slate-500">
          Replaces the distance fee between two parishes (either direction), with no distance limit. Weight and surcharges still apply. Use the same parish twice for a flat fee within it.
        </p>
        {zones.rates.length === 0 && <p className="text-xs text-slate-400">None. Every delivery is priced by distance.</p>}
        {zones.rates.map((r, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2 text-xs">
            <select className={`${inputClass} py-1`} value={r.parishA} onChange={(e) => setRate(i, 'parishA', e.target.value)}>
              {parishNames.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
            ↔
            <select className={`${inputClass} py-1`} value={r.parishB} onChange={(e) => setRate(i, 'parishB', e.target.value)}>
              {parishNames.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
            J$
            <input type="number" min="0" step="1" required className={`${inputClass} w-24 py-1`} value={r.feeJmd} onChange={(e) => setRate(i, 'feeJmd', e.target.value)} />
            <button type="button" onClick={() => removeRate(i)} aria-label="Remove this fee" className="text-slate-400 hover:text-red-700">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
        <button type="button" onClick={addRate} className="text-xs font-bold text-primary hover:underline flex items-center gap-1">
          <Plus className="w-3.5 h-3.5" /> Add a parish fee
        </button>
      </div>

      {error && (
        <p className="text-xs text-red-600" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={saving} className="btn-primary text-xs font-bold px-4 py-2.5 rounded-lg disabled:opacity-40">
        {saving ? 'Saving…' : 'Save parishes'}
      </button>
    </form>
  );
}

// ── Vehicles ────────────────────────────────────────────────────────────────

// What each kind of vehicle may carry for IsleDash (backend:
// lib/vehicleCapacity.ts). Drivers can say their own carries less, never
// more; jobs are only offered to vehicles that fit.
function VehicleLimitsCard() {
  const { notify } = useToast();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const toForm = (list) => list.map((r) => ({ ...r, maxWeightLb: String(r.maxWeightLb), maxLengthIn: String(r.maxLengthIn), maxWidthIn: String(r.maxWidthIn), maxHeightIn: String(r.maxHeightIn) }));
  useEffect(() => {
    apiRequest('/admin/settings/isledash/vehicles')
      .then((list) => setRows(toForm(list)))
      .catch((err) => setError(err.message));
  }, []);
  const set = (i, field, value) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [field]: value } : r)));

  async function save(e) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const saved = await apiRequest('/admin/settings/isledash/vehicles', {
        method: 'PUT',
        body: rows.map((r) => ({
          vehicleType: r.vehicleType,
          maxWeightLb: Number(r.maxWeightLb),
          maxLengthIn: Number(r.maxLengthIn),
          maxWidthIn: Number(r.maxWidthIn),
          maxHeightIn: Number(r.maxHeightIn),
          refrigerated: r.refrigerated,
        })),
      });
      setRows(toForm(saved));
      notify('Vehicle limits saved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (!rows) return error ? <p className="text-sm text-red-600" role="alert">{error}</p> : null;
  const cell = `${inputClass} w-20 py-1`;
  return (
    <form onSubmit={save} className="bg-white border border-slate-200 shadow-sm rounded-xl p-5 space-y-4 text-sm">
      <div>
        <h3 className="font-bold text-navy flex items-center gap-2">
          <Car className="w-4 h-4" /> Vehicles
        </h3>
        <p className="text-xs text-slate-500 mt-1">
          What each kind of vehicle may carry. A driver can enter smaller figures for their own vehicle, never larger. Jobs are only offered to drivers whose vehicle fits: total weight, the longest package side, and refrigeration.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="text-xs">
          <thead>
            <tr className="text-left text-slate-500">
              <th className="py-1 pr-2 font-semibold">Vehicle</th>
              <th className="py-1 pr-2 font-semibold">Weight (lb)</th>
              <th className="py-1 pr-2 font-semibold">Length (in)</th>
              <th className="py-1 pr-2 font-semibold">Width (in)</th>
              <th className="py-1 pr-2 font-semibold">Height (in)</th>
              <th className="py-1 font-semibold">Refrigerated</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.vehicleType} className="border-t border-slate-100">
                <td className="py-1.5 pr-2 text-slate-800">{r.label}</td>
                {['maxWeightLb', 'maxLengthIn', 'maxWidthIn', 'maxHeightIn'].map((field) => (
                  <td key={field} className="py-1.5 pr-2">
                    <input type="number" min="1" step="1" required className={cell} value={r[field]} onChange={(e) => set(i, field, e.target.value)} aria-label={`${r.label} ${field}`} />
                  </td>
                ))}
                <td className="py-1.5">
                  <input type="checkbox" checked={r.refrigerated} onChange={(e) => set(i, 'refrigerated', e.target.checked)} aria-label={`${r.label} is refrigerated`} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && (
        <p className="text-xs text-red-600" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={saving} className="btn-primary text-xs font-bold px-4 py-2.5 rounded-lg disabled:opacity-40">
        {saving ? 'Saving…' : 'Save vehicles'}
      </button>
    </form>
  );
}

// ── Payouts ─────────────────────────────────────────────────────────────────

// How long withdrawals take to reach people's banks — the promise every
// Payouts tab shows, and the due date on each request in the admin queue.
function PayoutsTab() {
  const { notify } = useToast();
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiRequest('/admin/settings/payouts')
      .then((t) => setForm({ minBusinessDays: String(t.minBusinessDays), maxBusinessDays: String(t.maxBusinessDays) }))
      .catch((err) => setError(err.message));
  }, []);

  async function save(e) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiRequest('/admin/settings/payouts', {
        method: 'PUT',
        body: { minBusinessDays: Number(form.minBusinessDays), maxBusinessDays: Number(form.maxBusinessDays) },
      });
      notify('Payout time saved. It applies to withdrawals requested from now on.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (!form) return error ? <p className="text-sm text-red-600" role="alert">{error}</p> : <p className="text-sm text-slate-500">Loading…</p>;
  return (
    <form onSubmit={save} className="bg-white border border-slate-200 shadow-sm rounded-xl p-5 space-y-4 text-sm">
      <div>
        <h3 className="font-bold text-navy flex items-center gap-2">
          <Banknote className="w-4 h-4" /> Payout time
        </h3>
        <p className="text-xs text-slate-500 mt-1">
          How long a withdrawal takes to reach someone's bank, in business days. Sellers and drivers see this before they withdraw, and each request is due by the longer end.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-xs text-slate-600">
          At the soonest
          <input type="number" min="0" max="30" required className={`${inputClass} w-full mt-1`} value={form.minBusinessDays} onChange={(e) => setForm((f) => ({ ...f, minBusinessDays: e.target.value }))} />
        </label>
        <label className="block text-xs text-slate-600">
          At the latest
          <input type="number" min="1" max="30" required className={`${inputClass} w-full mt-1`} value={form.maxBusinessDays} onChange={(e) => setForm((f) => ({ ...f, maxBusinessDays: e.target.value }))} />
        </label>
      </div>
      {error && (
        <p className="text-xs text-red-600" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={saving} className="btn-primary text-xs font-bold px-4 py-2.5 rounded-lg disabled:opacity-40">
        {saving ? 'Saving…' : 'Save'}
      </button>
    </form>
  );
}

export default function SettingsPanel() {
  const [tab, setTab] = useState('shipping');

  return (
    <div className="max-w-2xl">
      <h2 className="font-bold text-navy text-lg mb-4">Settings</h2>
      <div className="flex gap-1 border-b border-slate-200 mb-6 overflow-x-auto" role="tablist">
        {TABS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`px-4 py-2.5 text-sm font-bold border-b-2 transition whitespace-nowrap ${
              tab === key ? 'border-primary text-navy' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'shipping' && (
        <div className="space-y-6">
          <ShippingTab />
          <ZonesCard />
          <VehicleLimitsCard />
        </div>
      )}
      {tab === 'payouts' && <PayoutsTab />}
    </div>
  );
}
