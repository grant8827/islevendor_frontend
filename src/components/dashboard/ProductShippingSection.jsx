import { useEffect, useState } from 'react';
import { Calculator, Gift, Package, Truck } from 'lucide-react';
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
  // Where drivers collect it (backend lib/logistics.ts); '' = the default.
  pickupLocationId: '',
  // Vendor-funded free shipping (backend lib/freeShipping.ts). Turning it on
  // needs the policy agreed to, unless the product already has it for the
  // current version (acknowledgedVersion).
  offersFreeShipping: false,
  freeShippingAcknowledged: false,
  freeShippingPolicyVersion: null,
  acknowledgedVersion: null,
  // Ways this item may NOT ship, and its free shipper (backend
  // lib/itemDelivery.ts). Empty: every way the business offers.
  blockedDeliveryMethods: [],
  blockedCourierIds: [],
  freeShippingOption: null,
  // This item's own-delivery cost, as typed; '' = the Shipping tab's fee.
  ownDeliveryFee: '',
  // Whether "Your own delivery" is ticked; null until the seller touches it
  // (then it follows the saved settings — see ownDeliveryTicked).
  ownDeliveryOn: null,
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
    pickupLocationId: p.pickupLocationId || '',
    offersFreeShipping: Boolean(p.offersFreeShipping),
    acknowledgedVersion: p.offersFreeShipping ? p.freeShippingPolicyVersion || null : null,
    blockedDeliveryMethods: p.blockedDeliveryMethods || [],
    blockedCourierIds: p.blockedCourierIds || [],
    freeShippingOption: p.freeShippingOption || null,
    ownDeliveryFee: p.ownDeliveryFeeJmd === null || p.ownDeliveryFeeJmd === undefined ? '' : String(Number(p.ownDeliveryFeeJmd)),
    ownDeliveryOn: null,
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
    pickupLocationId: s.pickupLocationId || null,
    offersFreeShipping: s.offersFreeShipping,
    ...(s.offersFreeShipping && s.freeShippingAcknowledged ? { freeShippingAcknowledged: true, freeShippingPolicyVersion: s.freeShippingPolicyVersion } : {}),
    blockedDeliveryMethods: s.blockedDeliveryMethods,
    blockedCourierIds: s.blockedCourierIds,
    freeShippingOption: s.offersFreeShipping ? s.freeShippingOption : null,
    ownDeliveryFeeJmd: s.blockedDeliveryMethods.includes('SELLER_DELIVERY') || s.ownDeliveryFee === '' ? null : Number(s.ownDeliveryFee),
  };
}

/**
 * Whether "Your own delivery" shows ticked: as the seller set it, else on
 * when it isn't unticked and has a price (the item's or the Shipping tab's).
 */
function ownDeliveryTicked(s, shop) {
  if (s.ownDeliveryOn !== null) return s.ownDeliveryOn;
  return !s.blockedDeliveryMethods.includes('SELLER_DELIVERY') && (shop?.defaultFeeJmd != null || s.ownDeliveryFee !== '');
}

const jmd = (v) => `J$${Number(v).toLocaleString('en-JM', { maximumFractionDigits: 2 })}`;

const COURIER = 'COURIER:';
const courierIdOf = (key) => (key.startsWith(COURIER) ? key.slice(COURIER.length).toLowerCase() : null);

/** Whether the item's settings let it ship by `key`. */
function itemShipsBy(s, key) {
  const courierId = courierIdOf(key);
  return courierId ? !s.blockedCourierIds.some((id) => id.toLowerCase() === courierId) : !s.blockedDeliveryMethods.includes(key);
}

/** The settings with `key` ticked or unticked. */
function withShipper(s, key, on) {
  if (key === 'SELLER_DELIVERY') s = { ...s, ownDeliveryOn: on, ...(on ? {} : { ownDeliveryFee: '' }) };
  const courierId = courierIdOf(key);
  const next = courierId
    ? { ...s, blockedCourierIds: on ? s.blockedCourierIds.filter((id) => id.toLowerCase() !== courierId) : [...s.blockedCourierIds, courierId] }
    : { ...s, blockedDeliveryMethods: on ? s.blockedDeliveryMethods.filter((m) => m !== key) : [...s.blockedDeliveryMethods, key] };
  // A free shipper the item no longer ships by falls back to the Shipping tab's.
  return !on && s.freeShippingOption?.toLowerCase() === key.toLowerCase() ? { ...next, freeShippingOption: null } : next;
}

/** Every way the business can ship an item, with prices (backend GET /logistics/:kind/:id/item-shippers). */
function useItemShippers(from) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!from?.id) return;
    apiRequest(`/logistics/${from.kind}/${from.id}/item-shippers`)
      .then(setResult)
      .catch(() => setResult(null));
  }, [from?.kind, from?.id]);
  return result;
}

// The free-shipping wording, fetched once per page.
let policyRequest = null;
function useFreeShippingPolicy() {
  const [policy, setPolicy] = useState(null);
  useEffect(() => {
    policyRequest ??= apiRequest('/shipping/free-shipping/policy').catch((err) => {
      policyRequest = null;
      throw err;
    });
    policyRequest.then(setPolicy).catch(() => setPolicy(null));
  }, []);
  return policy;
}

/** The business's pickup locations and packaging templates (backend modules/logistics). */
function useLogistics(from) {
  const [lists, setLists] = useState({ locations: [], templates: [] });
  useEffect(() => {
    if (!from?.id) return;
    const base = `/logistics/${from.kind}/${from.id}`;
    Promise.all([apiRequest(`${base}/pickup-locations`), apiRequest(`${base}/packaging-templates`)])
      .then(([locations, templates]) => setLists({ locations: locations.filter((l) => l.isActive), templates: templates.filter((t) => t.isActive) }))
      .catch(() => setLists({ locations: [], templates: [] }));
  }, [from?.kind, from?.id]);
  return lists;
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
  const policy = useFreeShippingPolicy();
  const agreedAlready = policy && value.acknowledgedVersion === policy.version;
  const actualLb = (body.weightLb ?? 0) + (body.packagingWeightLb ?? 0);
  const { locations, templates } = useLogistics(from);
  const shippers = useItemShippers(from);
  const ownShipper = shippers?.shippers.find((x) => x.key === 'SELLER_DELIVERY') ?? null;
  const ownOn = ownDeliveryTicked(value, ownShipper);
  // Ticked, and able to go: own delivery needs a price (the item's or the Shipping tab's).
  const ticked = (x) => x.available !== false && (x.key === 'SELLER_DELIVERY' ? ownOn : itemShipsBy(value, x.key));
  const usable = (x) => ticked(x) && (x.key !== 'SELLER_DELIVERY' || value.ownDeliveryFee !== '' || x.defaultFeeJmd != null);
  const allowedShippers = shippers?.shippers.filter(usable) ?? [];
  const priceOf = (x) => (x.key === 'SELLER_DELIVERY' && value.ownDeliveryFee !== '' ? `${jmd(value.ownDeliveryFee)} per delivery` : x.price);
  const freeShipper = shippers?.shippers.find((x) => x.key.toLowerCase() === value.freeShippingOption?.toLowerCase()) ?? null;

  // A packaging template fills the box: its type, size and empty weight,
  // in whatever units the form is showing.
  function applyTemplate(e) {
    const t = templates.find((x) => x.id === e.target.value);
    if (!t) return;
    const inUnit = (inches) => String(round2(Number(inches) / TO_IN[value.dimUnit]));
    onChange({
      ...value,
      packageType: t.packageType,
      packagingWeight: String(round2(Number(t.emptyWeightLb) / TO_LB[value.weightUnit])),
      length: inUnit(t.lengthIn),
      width: inUnit(t.widthIn),
      height: inUnit(t.heightIn),
    });
  }

  return (
    <fieldset className="col-span-2 border border-slate-200 rounded-xl p-4 space-y-4">
      <legend className="px-1 text-xs font-bold text-navy flex items-center gap-1.5">
        <Package className="w-3.5 h-3.5" /> Shipping &amp; Packaging Information
      </legend>
      <p className="text-[11px] text-slate-500 -mt-2">
        Used to price IsleDash delivery. Weigh one item packed the way you'd hand it to the driver.
      </p>

      {(locations.length > 0 || templates.length > 0) && (
        <div className="grid sm:grid-cols-2 gap-3">
          {locations.length > 0 && (
            <div>
              <label className="block text-xs text-slate-500 mb-1">Ships from</label>
              <select value={value.pickupLocationId} onChange={set('pickupLocationId')} className={`${selectClass} w-full`}>
                <option value="">{locations.find((l) => l.isDefault)?.name ?? 'Your business address'} (default)</option>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} — {l.parish}
                  </option>
                ))}
              </select>
            </div>
          )}
          {templates.length > 0 && (
            <div>
              <label className="block text-xs text-slate-500 mb-1">Use a packaging template</label>
              <select value="" onChange={applyTemplate} className={`${selectClass} w-full`}>
                <option value="">Choose to fill in the box…</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({Number(t.lengthIn)}×{Number(t.widthIn)}×{Number(t.heightIn)} in)
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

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

      {shippers && shippers.shippers.length > 0 && (
        <div className="border-t border-slate-100 pt-3 space-y-2">
          <p className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <Truck className="w-4 h-4 text-primary" /> How this item can ship
          </p>
          <p className="text-[11px] text-slate-500 -mt-1">Buyers choose from the ones ticked. Untick any that don't suit this item — say, no courier for something fragile.</p>
          <div className="grid sm:grid-cols-2 gap-2">
            {shippers.shippers.map((x) => {
              const off = x.available === false;
              const own = x.key === 'SELLER_DELIVERY';
              return (
                <div key={x.key} className={`border border-slate-200 rounded-lg px-3 py-2 text-xs ${off ? 'bg-slate-50' : ''}`}>
                  <label className={`flex items-start gap-2 ${off ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
                    <input
                      type="checkbox"
                      className="mt-0.5 accent-primary"
                      disabled={off}
                      checked={ticked(x)}
                      onChange={(e) => onChange(withShipper(value, x.key, e.target.checked))}
                    />
                    <span>
                      <span className={`block font-bold ${off ? 'text-slate-400' : 'text-slate-900'}`}>{x.label}</span>
                      <span className="block text-slate-500">{[off ? x.price : priceOf(x), x.deliveryTime].filter(Boolean).join(' · ')}</span>
                    </span>
                  </label>
                  {own && ownOn && (
                    <label className="block mt-2 pl-5">
                      <span className="block text-slate-500 mb-1">
                        Delivery cost for this item (J$){x.defaultFeeJmd != null ? ` — blank uses your Shipping tab’s ${jmd(x.defaultFeeJmd)}` : ''}
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        required={x.defaultFeeJmd == null}
                        aria-label="Own delivery cost for this item"
                        placeholder={x.defaultFeeJmd != null ? String(Number(x.defaultFeeJmd)) : 'e.g. 1000'}
                        value={value.ownDeliveryFee}
                        onChange={(e) => onChange({ ...value, ownDeliveryFee: e.target.value })}
                        className={inputClass}
                      />
                    </label>
                  )}
                </div>
              );
            })}
          </div>
          {allowedShippers.length === 0 && <p className="text-xs text-red-600" role="alert">Leave at least one way for this item to ship.</p>}
          <p className="text-[11px] text-slate-500">
            Buying several of your items in one order? Your own delivery charges the highest of their costs once, plus your Shipping tab’s extra-item percent for each more.
          </p>
          {shippers.notAtCheckout.length > 0 && (
            <p className="text-[11px] text-slate-500">
              Not offered to buyers: {shippers.notAtCheckout.map((c) => `${c.label} (${c.why})`).join(', ')}. Turn on “Show to buyers at checkout” for a courier in the Shipping tab’s Logistics.
            </p>
          )}
        </div>
      )}

      <div className="border-t border-slate-100 pt-3 space-y-2">
        <label className="flex items-center gap-2 text-sm font-bold text-slate-800">
          <input
            type="checkbox"
            checked={value.offersFreeShipping}
            onChange={(e) => onChange({ ...value, offersFreeShipping: e.target.checked, freeShippingAcknowledged: false })}
            className="accent-primary"
          />
          <Gift className="w-4 h-4 text-primary" /> Offer Free Shipping to Customers
        </label>
        {value.offersFreeShipping && (
          <>
            {!agreedAlready && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-900 space-y-2">
                <p>{policy ? policy.acknowledgment : 'Loading the free shipping terms…'}</p>
                <label className="flex items-center gap-2 font-bold">
                  <input
                    type="checkbox"
                    required
                    disabled={!policy}
                    checked={value.freeShippingAcknowledged}
                    onChange={(e) => onChange({ ...value, freeShippingAcknowledged: e.target.checked, freeShippingPolicyVersion: policy?.version ?? null })}
                  />
                  I understand and agree
                </label>
              </div>
            )}
            {shippers && (
              <div>
                <label className="block text-xs text-slate-500 mb-1">Free shipping with</label>
                <select
                  value={value.freeShippingOption ?? ''}
                  onChange={(e) => onChange({ ...value, freeShippingOption: e.target.value || null })}
                  className={`${selectClass} w-full`}
                >
                  <option value="">The free methods in your Shipping tab</option>
                  {allowedShippers
                    .filter((x) => x.canBeFree)
                    .map((x) => (
                      <option key={x.key} value={x.key}>
                        {x.label}
                      </option>
                    ))}
                </select>
                <p className="text-[11px] text-slate-600 mt-1">
                  {freeShipper ? (
                    <>
                      Buyers who choose <strong>{freeShipper.label}</strong> pay nothing for delivery; you pay its fee
                      {freeShipper.key === 'ISLEDASH' ? ' (see the preview below for an estimate)' : <> — {priceOf(freeShipper)}</>}, taken from the sale’s earnings. Buyers can still pay for any other way ticked above, if they want it faster.
                    </>
                  ) : (
                    'Ships free by the methods chosen in your Shipping tab. Buyers can still pay for any other way ticked above.'
                  )}
                </p>
              </div>
            )}
            <p className="text-[11px] text-slate-500">
              Customers see a Free Shipping badge. Which deliveries ship free (distance, parishes, minimum order, dates, the most you pay) is set in the Shipping tab.
            </p>
          </>
        )}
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
                Of that, the driver gets {money(result.driverJmd)} and IsleVendor {money(result.platformJmd)}.
                {!result.freeShipping?.applies && " You're not charged for delivery."}
              </p>
              {result.freeShipping?.applies && (
                <p className="text-slate-700">
                  With free shipping the customer pays {money(result.freeShipping.customerPaysJmd)} and <strong>you pay {money(result.freeShipping.sellerPaysJmd)}</strong>
                  {result.freeShipping.capped && ' (your limit per delivery)'}, taken from this sale's earnings
                  {result.freeShipping.netJmd !== null && (
                    <>
                      {' '}— you'd keep about <strong>{money(result.freeShipping.netJmd)}</strong> of {money(result.freeShipping.proceedsJmd)}
                    </>
                  )}
                  .
                </p>
              )}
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
