import { useState } from 'react';
import { Calculator, Package } from 'lucide-react';
import { apiRequest } from '../../api/client.js';
import { money } from '../../lib/isleDashPricing.js';

// "Shipping & Packaging Information" on the Add Item / Edit Item forms of
// warehouses and shops. Sellers type any common unit; the server stores
// pounds and inches (backend lib/productShipping.ts), so this converts.

const TO_LB = { lb: 1, oz: 1 / 16, kg: 2.2046226218, g: 0.0022046226218 };
const TO_IN = { in: 1, cm: 1 / 2.54 };

export const PACKAGE_TYPES = [
  ['ENVELOPE', 'Envelope'],
  ['PADDED_ENVELOPE', 'Padded envelope'],
  ['SMALL_BOX', 'Small box'],
  ['MEDIUM_BOX', 'Medium box'],
  ['LARGE_BOX', 'Large box'],
  ['EXTRA_LARGE_BOX', 'Extra-large box'],
  ['SHIPPING_BAG', 'Shipping bag'],
  ['CRATE', 'Crate'],
  ['PALLET', 'Pallet'],
  ['CUSTOM', 'Custom packaging'],
];

const PARISHES = ['Kingston', 'St. Andrew', 'St. Catherine', 'Clarendon', 'Manchester', 'St. Elizabeth', 'Westmoreland', 'Hanover', 'St. James', 'Trelawny', 'St. Ann', 'St. Mary', 'Portland', 'St. Thomas'];

export const EMPTY_SHIPPING = {
  weight: '',
  packagingWeight: '',
  weightUnit: 'lb',
  length: '',
  width: '',
  height: '',
  dimUnit: 'in',
  packageType: '',
  isFragile: false,
  isPerishable: false,
  needsRefrigeration: false,
};

const shown = (v) => (v === null || v === undefined ? '' : String(Number(v)));

/** The form's shipping state for a saved product (in lb and inches). */
export function shippingFromProduct(p) {
  return {
    ...EMPTY_SHIPPING,
    weight: shown(p.weightLb),
    packagingWeight: shown(p.packagingWeightLb),
    length: shown(p.packageLengthIn),
    width: shown(p.packageWidthIn),
    height: shown(p.packageHeightIn),
    packageType: p.packageType || '',
    isFragile: Boolean(p.isFragile),
    isPerishable: Boolean(p.isPerishable),
    needsRefrigeration: Boolean(p.needsRefrigeration),
  };
}

const round2 = (n) => Math.round(n * 100) / 100;
const pounds = (v, unit) => (v === '' ? null : round2(Number(v) * TO_LB[unit]));
const inches = (v, unit) => (v === '' ? null : round2(Number(v) * TO_IN[unit]));

/** The shipping fields of a product request body. */
export function shippingToBody(s) {
  return {
    weightLb: pounds(s.weight, s.weightUnit),
    packagingWeightLb: pounds(s.packagingWeight, s.weightUnit),
    packageLengthIn: inches(s.length, s.dimUnit),
    packageWidthIn: inches(s.width, s.dimUnit),
    packageHeightIn: inches(s.height, s.dimUnit),
    packageType: s.packageType || null,
    isFragile: s.isFragile,
    isPerishable: s.isPerishable,
    needsRefrigeration: s.needsRefrigeration,
  };
}

const inputClass = 'w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-secondary';
const selectClass = 'bg-white border border-slate-300 rounded-lg px-2 py-2 text-sm text-slate-900 focus:outline-none focus:border-secondary';

/**
 * @param value     the shipping state (EMPTY_SHIPPING's shape)
 * @param onChange  called with the next state
 * @param from      { kind: 'shop' | 'warehouse', id } — where it ships from, for the preview
 * @param priceJmd  the customer's price for one unit, if known, for the preview's warnings
 */
export default function ProductShippingSection({ value, onChange, from, priceJmd }) {
  const set = (field) => (e) => onChange({ ...value, [field]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const body = shippingToBody(value);
  const actualLb = (body.weightLb ?? 0) + (body.packagingWeightLb ?? 0);

  return (
    <fieldset className="col-span-2 border border-slate-200 rounded-xl p-4 space-y-4">
      <legend className="px-1 text-xs font-bold text-navy flex items-center gap-1.5">
        <Package className="w-3.5 h-3.5" /> Shipping &amp; Packaging Information
      </legend>
      <p className="text-[11px] text-slate-500 -mt-2">
        Used to price IsleDash delivery. Weigh one item packed the way you'd hand it to the driver.
      </p>

      <div className="grid sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs text-slate-500 mb-1">Product weight (one item)</label>
          <input type="number" min="0" step="0.01" placeholder="e.g. 2.5" value={value.weight} onChange={set('weight')} className={inputClass} />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Packaging weight</label>
          <input type="number" min="0" step="0.01" placeholder="box, padding, wrap" value={value.packagingWeight} onChange={set('packagingWeight')} className={inputClass} />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Weight unit</label>
          <select value={value.weightUnit} onChange={set('weightUnit')} className={`${selectClass} w-full`}>
            <option value="lb">Pounds (lb)</option>
            <option value="oz">Ounces (oz)</option>
            <option value="kg">Kilograms (kg)</option>
            <option value="g">Grams (g)</option>
          </select>
        </div>
      </div>
      <p className="text-xs text-slate-600 -mt-2">
        Total packaged weight: <strong>{round2(actualLb)} lb</strong>
        {value.weightUnit !== 'lb' && actualLb > 0 && <span className="text-slate-400"> (converted from {value.weightUnit})</span>}
      </p>

      <div className="grid sm:grid-cols-4 gap-3">
        <div>
          <label className="block text-xs text-slate-500 mb-1">Package length</label>
          <input type="number" min="0" step="0.1" value={value.length} onChange={set('length')} className={inputClass} />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Width</label>
          <input type="number" min="0" step="0.1" value={value.width} onChange={set('width')} className={inputClass} />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Height</label>
          <input type="number" min="0" step="0.1" value={value.height} onChange={set('height')} className={inputClass} />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Dimension unit</label>
          <select value={value.dimUnit} onChange={set('dimUnit')} className={`${selectClass} w-full`}>
            <option value="in">Inches</option>
            <option value="cm">Centimetres</option>
          </select>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-3 items-end">
        <div>
          <label className="block text-xs text-slate-500 mb-1">Package type</label>
          <select value={value.packageType} onChange={set('packageType')} className={`${selectClass} w-full`}>
            <option value="">Choose…</option>
            {PACKAGE_TYPES.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700 pb-2">
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={value.isFragile} onChange={set('isFragile')} className="accent-primary" /> Fragile
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={value.isPerishable} onChange={set('isPerishable')} className="accent-primary" /> Perishable
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={value.needsRefrigeration} onChange={set('needsRefrigeration')} className="accent-primary" /> Needs refrigeration
          </label>
        </div>
      </div>

      {from?.id && <ShippingPreview from={from} body={body} priceJmd={priceJmd} />}
    </fieldset>
  );
}

function ShippingPreview({ from, body, priceJmd }) {
  const [parish, setParish] = useState('Kingston');
  const [quantity, setQuantity] = useState('1');
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  async function preview() {
    setError(null);
    setLoading(true);
    try {
      const price = Number(priceJmd);
      setResult(
        await apiRequest('/shipping/preview', {
          method: 'POST',
          body: { ...body, from, destinationParish: parish, quantity: Math.max(1, Number(quantity) || 1), ...(price > 0 ? { priceJmd: price } : {}) },
        }),
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="bg-surface rounded-lg p-3 space-y-2">
      <p className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
        <Calculator className="w-3.5 h-3.5" /> Shipping cost preview
      </p>
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
        Ship
        <input type="number" min="1" className={`${selectClass} w-16 py-1`} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        to
        <select className={`${selectClass} py-1`} value={parish} onChange={(e) => setParish(e.target.value)}>
          {PARISHES.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        <button type="button" onClick={preview} disabled={loading} className="font-bold text-primary hover:underline disabled:opacity-40">
          {loading ? 'Working…' : 'Preview'}
        </button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
      {result && (
        <div className="text-xs text-slate-700 space-y-1">
          <p>
            Per item: {result.actualLb} lb actual
            {result.volumetricLb && <>, {result.volumetricLb} lb by size</>} → charged as <strong>{result.chargeableLb} lb</strong>
            {result.volumetricLb && !result.volumetricEnabled && <span className="text-slate-400"> (size pricing is off)</span>}
          </p>
          {result.available ? (
            <>
              <p>
                {result.breakdown?.basis === 'parish_rate' ? (
                  <>Fixed parish rate. </>
                ) : result.distanceKm ? (
                  <>About {result.distanceKm} km by road. </>
                ) : (
                  <>Standard fee (no distance). </>
                )}
                Customer pays <strong>{money(result.feeJmd)}</strong> for IsleDash delivery.
              </p>
              {result.breakdown?.charges?.length > 0 && (
                <p className="text-slate-500">Includes {result.breakdown.charges.map((c) => `${c.label.toLowerCase()} ${money(c.amountJmd)}`).join(', ')}.</p>
              )}
              <p className="text-slate-500">
                Of that, the driver gets {money(result.driverJmd)} and IsleVendor {money(result.platformJmd)}. You're not charged for delivery.
              </p>
            </>
          ) : (
            <p className="text-red-700">IsleDash can't take this delivery.</p>
          )}
          {result.warnings.length > 0 && (
            <ul className="list-disc pl-4 text-amber-700">
              {result.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          <p className="text-[11px] text-slate-400">An estimate to the centre of the parish. Checkout prices the customer's real address.</p>
        </div>
      )}
    </div>
  );
}
