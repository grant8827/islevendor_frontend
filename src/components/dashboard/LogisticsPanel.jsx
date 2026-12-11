import { useCallback, useEffect, useState } from 'react';
import { Boxes, Crosshair, MapPin, Pencil, Plus, Trash2, Truck } from 'lucide-react';
import { apiRequest } from '../../api/client.js';
import { useToast } from '../../context/ToastContext.jsx';
import { currentLocation } from '../../lib/address.js';
import { parseCoordinates } from './StoreLocationCard.jsx';
import { PACKAGE_TYPES } from './ProductShippingSection.jsx';

const PARISHES = ['Kingston', 'St. Andrew', 'St. Catherine', 'Clarendon', 'Manchester', 'St. Elizabeth', 'Westmoreland', 'Hanover', 'St. James', 'Trelawny', 'St. Ann', 'St. Mary', 'Portland', 'St. Thomas'];
const RATE_METHODS = [
  ['FIXED', 'Fixed fee'],
  ['WEIGHT', 'By weight'],
  ['DISTANCE', 'By distance'],
  ['PARISH', 'By parish'],
  ['CUSTOM', 'Quoted each time'],
];
const inputClass = 'w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm text-slate-900 focus:outline-none focus:border-secondary';
const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
const str = (v) => (v === null || v === undefined ? '' : String(v));

/**
 * A business's logistics settings (backend-node modules/logistics): where
 * drivers collect from, boxes it reuses, and its own couriers. `readOnly`
 * for staff, who use these while packing but can't change them.
 */
export default function LogisticsPanel({ kind, id, readOnly = false }) {
  return (
    <div className="space-y-4">
      <PickupLocations kind={kind} id={id} readOnly={readOnly} />
      <PackagingTemplates kind={kind} id={id} readOnly={readOnly} />
      <Couriers kind={kind} id={id} readOnly={readOnly} />
    </div>
  );
}

/** A list with add / edit / remove, shared by the three sections. */
function useList(kind, id, resource) {
  const { notify } = useToast();
  const [rows, setRows] = useState(null);
  const load = useCallback(() => {
    apiRequest(`/logistics/${kind}/${id}/${resource}`)
      .then(setRows)
      .catch((err) => notify(err.message));
  }, [kind, id, resource, notify]);
  useEffect(load, [load]);
  async function save(row, body) {
    try {
      if (row?.id) await apiRequest(`/logistics/${resource}/${row.id}`, { method: 'PUT', body });
      else await apiRequest(`/logistics/${kind}/${id}/${resource}`, { method: 'POST', body });
      load();
      return true;
    } catch (err) {
      notify(err.message);
      return false;
    }
  }
  async function remove(row) {
    try {
      await apiRequest(`/logistics/${resource}/${row.id}`, { method: 'DELETE' });
      load();
    } catch (err) {
      notify(err.message);
    }
  }
  return { rows, save, remove };
}

function Section({ icon: Icon, title, note, onAdd, readOnly, children }) {
  return (
    <section className="bg-white border border-slate-200 shadow-sm rounded-xl p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-bold text-navy flex items-center gap-2">
            <Icon className="w-4 h-4" /> {title}
          </h3>
          <p className="text-xs text-slate-500">{note}</p>
        </div>
        {!readOnly && (
          <button type="button" onClick={onAdd} className="flex items-center gap-1 text-xs font-bold text-primary hover:underline shrink-0">
            <Plus className="w-3.5 h-3.5" /> Add
          </button>
        )}
      </div>
      {children}
    </section>
  );
}

function RowActions({ readOnly, onEdit, onRemove }) {
  if (readOnly) return null;
  return (
    <span className="flex gap-2 shrink-0">
      <button type="button" onClick={onEdit} aria-label="Edit" className="text-slate-500 hover:text-navy">
        <Pencil className="w-3.5 h-3.5" />
      </button>
      <button type="button" onClick={onRemove} aria-label="Remove" className="text-slate-500 hover:text-red-600">
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </span>
  );
}

function FormShell({ title, onCancel, onSubmit, children }) {
  return (
    <form onSubmit={onSubmit} className="border border-slate-300 rounded-lg p-3 space-y-2 bg-surface">
      <p className="text-xs font-bold text-navy">{title}</p>
      {children}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="text-xs font-bold text-slate-600 px-3 py-1.5">
          Cancel
        </button>
        <button type="submit" className="btn-primary text-xs font-bold px-4 py-1.5 rounded-lg">
          Save
        </button>
      </div>
    </form>
  );
}

const Field = ({ label, children, className = '' }) => (
  <label className={`block text-[11px] text-slate-500 ${className}`}>
    {label}
    <div className="mt-0.5">{children}</div>
  </label>
);

// ─── Pickup locations ────────────────────────────────────────────────────

const blankLocation = { name: '', contactName: '', phoneNumber: '', addressLine: '', community: '', town: '', parish: 'Kingston', landmark: '', coords: '', openingHours: '', instructions: '', isDefault: false, isActive: true };

function PickupLocations({ kind, id, readOnly }) {
  const { rows, save, remove } = useList(kind, id, 'pickup-locations');
  const [form, setForm] = useState(null); // { row, values }
  const { notify } = useToast();
  const set = (f) => (e) => setForm((s) => ({ ...s, values: { ...s.values, [f]: e.target.type === 'checkbox' ? e.target.checked : e.target.value } }));

  async function submit(e) {
    e.preventDefault();
    const v = form.values;
    const pin = v.coords.trim() ? parseCoordinates(v.coords) : null;
    if (v.coords.trim() && !pin) return notify('Paste the pin as "18.0123, -76.7965", or use your location');
    const body = { ...v, latitude: pin?.latitude ?? null, longitude: pin?.longitude ?? null };
    delete body.coords;
    if (await save(form.row, body)) setForm(null);
  }

  async function here() {
    try {
      const p = await currentLocation();
      setForm((s) => ({ ...s, values: { ...s.values, coords: `${p.latitude.toFixed(6)}, ${p.longitude.toFixed(6)}` } }));
    } catch (err) {
      notify(err.message);
    }
  }

  return (
    <Section
      icon={MapPin}
      title="Pickup locations"
      note="Where IsleDash drivers collect your packages. Without one, drivers come to your business address. Products can ship from a particular location."
      readOnly={readOnly}
      onAdd={() => setForm({ row: null, values: { ...blankLocation, isDefault: !rows?.length } })}
    >
      {rows?.length === 0 && !form && <p className="text-xs text-slate-500">None yet — drivers use your business address.</p>}
      <ul className="space-y-1.5">
        {rows?.map((l) => (
          <li key={l.id} className="flex items-start justify-between gap-2 border border-slate-200 rounded-lg px-3 py-2 text-xs">
            <div className="min-w-0">
              <p className="font-bold text-slate-900">
                {l.name} {l.isDefault && <span className="font-normal text-primary">· default</span>} {!l.isActive && <span className="font-normal text-slate-400">· not in use</span>}
              </p>
              <p className="text-slate-500">{[l.addressLine, l.community, l.town, l.parish].filter(Boolean).join(', ')}</p>
              <p className="text-slate-400">{[l.openingHours, l.contactName, l.phoneNumber, l.latitude == null ? 'no map pin' : 'pinned'].filter(Boolean).join(' · ')}</p>
            </div>
            <RowActions
              readOnly={readOnly}
              onEdit={() => setForm({ row: l, values: { ...blankLocation, ...Object.fromEntries(Object.entries(l).map(([k, v]) => [k, v ?? ''])), coords: l.latitude == null ? '' : `${Number(l.latitude)}, ${Number(l.longitude)}` } })}
              onRemove={() => window.confirm(`Remove ${l.name}?`) && remove(l)}
            />
          </li>
        ))}
      </ul>
      {form && (
        <FormShell title={form.row ? `Edit ${form.row.name}` : 'New pickup location'} onCancel={() => setForm(null)} onSubmit={submit}>
          <div className="grid sm:grid-cols-2 gap-2">
            <Field label="Name (e.g. Main shop, Back warehouse)">
              <input required maxLength={80} className={inputClass} value={form.values.name} onChange={set('name')} />
            </Field>
            <Field label="Parish">
              <select className={inputClass} value={form.values.parish} onChange={set('parish')}>
                {PARISHES.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </Field>
            <Field label="Street address" className="sm:col-span-2">
              <input required minLength={3} maxLength={200} className={inputClass} value={form.values.addressLine} onChange={set('addressLine')} />
            </Field>
            <Field label="Community">
              <input maxLength={80} className={inputClass} value={form.values.community} onChange={set('community')} />
            </Field>
            <Field label="Town">
              <input maxLength={80} className={inputClass} value={form.values.town} onChange={set('town')} />
            </Field>
            <Field label="Landmark">
              <input maxLength={160} className={inputClass} value={form.values.landmark} onChange={set('landmark')} />
            </Field>
            <Field label="Opening hours (e.g. Mon–Sat 9–5)">
              <input maxLength={200} className={inputClass} value={form.values.openingHours} onChange={set('openingHours')} />
            </Field>
            <Field label="Contact person">
              <input maxLength={120} className={inputClass} value={form.values.contactName} onChange={set('contactName')} />
            </Field>
            <Field label="Contact phone">
              <input maxLength={30} className={inputClass} value={form.values.phoneNumber} onChange={set('phoneNumber')} />
            </Field>
            <Field label="Map pin — paste from Google Maps, or use where you are" className="sm:col-span-2">
              <div className="flex gap-2">
                <input placeholder="18.0123, -76.7965" className={inputClass} value={form.values.coords} onChange={set('coords')} />
                <button type="button" onClick={here} className="flex items-center gap-1 text-xs font-bold text-primary shrink-0">
                  <Crosshair className="w-3.5 h-3.5" /> Here
                </button>
              </div>
            </Field>
            <Field label="Instructions for the driver" className="sm:col-span-2">
              <input maxLength={500} className={inputClass} value={form.values.instructions} onChange={set('instructions')} />
            </Field>
          </div>
          <div className="flex gap-4 text-xs text-slate-700">
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={form.values.isDefault} onChange={set('isDefault')} /> Default pickup location
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={form.values.isActive} onChange={set('isActive')} /> In use
            </label>
          </div>
        </FormShell>
      )}
    </Section>
  );
}

// ─── Packaging templates ─────────────────────────────────────────────────

const blankTemplate = { name: '', packageType: 'MEDIUM_BOX', emptyWeightLb: '', lengthIn: '', widthIn: '', heightIn: '', innerLengthIn: '', innerWidthIn: '', innerHeightIn: '', maxWeightLb: '', maxItems: '', categories: '', handlingNote: '' };

function PackagingTemplates({ kind, id, readOnly }) {
  const { rows, save, remove } = useList(kind, id, 'packaging-templates');
  const [form, setForm] = useState(null);
  const set = (f) => (e) => setForm((s) => ({ ...s, values: { ...s.values, [f]: e.target.value } }));

  async function submit(e) {
    e.preventDefault();
    const v = form.values;
    const body = {
      name: v.name,
      packageType: v.packageType,
      emptyWeightLb: Number(v.emptyWeightLb || 0),
      lengthIn: Number(v.lengthIn),
      widthIn: Number(v.widthIn),
      heightIn: Number(v.heightIn),
      innerLengthIn: num(v.innerLengthIn),
      innerWidthIn: num(v.innerWidthIn),
      innerHeightIn: num(v.innerHeightIn),
      maxWeightLb: num(v.maxWeightLb),
      maxItems: num(v.maxItems),
      categories: v.categories.split(',').map((c) => c.trim()).filter(Boolean),
      handlingNote: v.handlingNote || null,
    };
    if (await save(form.row, body)) setForm(null);
  }

  const dims = (t) => `${Number(t.lengthIn)}×${Number(t.widthIn)}×${Number(t.heightIn)} in`;
  return (
    <Section icon={Boxes} title="Packaging templates" note="Boxes and bags you use often. Pick one when packing to fill in the size and box weight." readOnly={readOnly} onAdd={() => setForm({ row: null, values: blankTemplate })}>
      {rows?.length === 0 && !form && <p className="text-xs text-slate-500">None yet.</p>}
      <ul className="space-y-1.5">
        {rows?.map((t) => (
          <li key={t.id} className="flex items-start justify-between gap-2 border border-slate-200 rounded-lg px-3 py-2 text-xs">
            <div>
              <p className="font-bold text-slate-900">{t.name}</p>
              <p className="text-slate-500">
                {PACKAGE_TYPES.find(([v]) => v === t.packageType)?.[1]} · {dims(t)} · {Number(t.emptyWeightLb)} lb empty
                {t.maxWeightLb ? ` · holds up to ${Number(t.maxWeightLb)} lb` : ''}
                {t.categories?.length ? ` · ${t.categories.join(', ')}` : ''}
              </p>
            </div>
            <RowActions
              readOnly={readOnly}
              onEdit={() => setForm({ row: t, values: { ...blankTemplate, ...Object.fromEntries(Object.entries(t).map(([k, v]) => [k, k === 'categories' ? (v ?? []).join(', ') : str(v)])) } })}
              onRemove={() => window.confirm(`Remove ${t.name}?`) && remove(t)}
            />
          </li>
        ))}
      </ul>
      {form && (
        <FormShell title={form.row ? `Edit ${form.row.name}` : 'New packaging template'} onCancel={() => setForm(null)} onSubmit={submit}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Field label="Name" className="col-span-2">
              <input required maxLength={80} className={inputClass} value={form.values.name} onChange={set('name')} />
            </Field>
            <Field label="Type" className="col-span-2">
              <select className={inputClass} value={form.values.packageType} onChange={set('packageType')}>
                {PACKAGE_TYPES.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </Field>
            {[
              ['lengthIn', 'Outside length (in)', true],
              ['widthIn', 'Outside width (in)', true],
              ['heightIn', 'Outside height (in)', true],
              ['emptyWeightLb', 'Empty weight (lb)', true],
              ['innerLengthIn', 'Inside length (in)', false],
              ['innerWidthIn', 'Inside width (in)', false],
              ['innerHeightIn', 'Inside height (in)', false],
              ['maxWeightLb', 'Holds up to (lb)', false],
              ['maxItems', 'Holds up to (items)', false],
            ].map(([f, label, required]) => (
              <Field key={f} label={label}>
                <input type="number" min={f === 'emptyWeightLb' ? '0' : '0.01'} step={f === 'maxItems' ? '1' : '0.01'} required={required} className={inputClass} value={form.values[f]} onChange={set(f)} />
              </Field>
            ))}
            <Field label="For categories (comma-separated)" className="col-span-2 sm:col-span-3">
              <input className={inputClass} value={form.values.categories} onChange={set('categories')} />
            </Field>
            <Field label="Handling note" className="col-span-2 sm:col-span-4">
              <input maxLength={300} className={inputClass} value={form.values.handlingNote} onChange={set('handlingNote')} />
            </Field>
          </div>
        </FormShell>
      )}
    </Section>
  );
}

// ─── Couriers ────────────────────────────────────────────────────────────

const blankCourier = { companyName: '', contactName: '', phoneNumber: '', email: '', website: '', trackingUrlTemplate: '', rateMethod: 'FIXED', fixedFeeJmd: '', includedWeightLb: '', perLbJmd: '', perKmJmd: '', parishFees: {}, parishes: [], maxWeightLb: '', maxLengthIn: '', deliveryTime: '', instructions: '', isActive: true, isDefault: false, offeredAtCheckout: false };

function rateText(c) {
  const j = (v) => `J$${Number(v).toLocaleString()}`;
  switch (c.rateMethod) {
    case 'FIXED':
      return `${j(c.fixedFeeJmd)} a delivery`;
    case 'WEIGHT':
      return `${c.fixedFeeJmd ? `${j(c.fixedFeeJmd)} + ` : ''}${j(c.perLbJmd)}/lb${c.includedWeightLb ? ` over ${Number(c.includedWeightLb)} lb` : ''}`;
    case 'DISTANCE':
      return `${c.fixedFeeJmd ? `${j(c.fixedFeeJmd)} + ` : ''}${j(c.perKmJmd)}/km`;
    case 'PARISH':
      return `By parish (${Object.keys(c.parishFees ?? {}).length})`;
    default:
      return 'Quoted each time';
  }
}

function Couriers({ kind, id, readOnly }) {
  const { rows, save, remove } = useList(kind, id, 'couriers');
  const [form, setForm] = useState(null);
  const set = (f) => (e) => setForm((s) => ({ ...s, values: { ...s.values, [f]: e.target.type === 'checkbox' ? e.target.checked : e.target.value } }));
  const toggleParish = (p) => setForm((s) => ({ ...s, values: { ...s.values, parishes: s.values.parishes.includes(p) ? s.values.parishes.filter((x) => x !== p) : [...s.values.parishes, p] } }));
  const setParishFee = (p, v) => setForm((s) => ({ ...s, values: { ...s.values, parishFees: { ...s.values.parishFees, [p]: v } } }));

  async function submit(e) {
    e.preventDefault();
    const v = form.values;
    const fees = Object.fromEntries(Object.entries(v.parishFees).filter(([, fee]) => fee !== '' && fee !== null).map(([p, fee]) => [p, Number(fee)]));
    const body = {
      ...v,
      offeredAtCheckout: v.rateMethod !== 'CUSTOM' && Boolean(v.offeredAtCheckout),
      fixedFeeJmd: num(v.fixedFeeJmd),
      includedWeightLb: num(v.includedWeightLb),
      perLbJmd: num(v.perLbJmd),
      perKmJmd: num(v.perKmJmd),
      parishFees: v.rateMethod === 'PARISH' ? fees : null,
      maxWeightLb: num(v.maxWeightLb),
      maxLengthIn: num(v.maxLengthIn),
    };
    if (await save(form.row, body)) setForm(null);
  }

  const m = form?.values.rateMethod;
  return (
    <Section icon={Truck} title="Your couriers" note="Outside couriers you send your own deliveries with. Pick one when sending an order to fill in its tracking link and see its cost. Turn on “Show to buyers at checkout” to let buyers choose one and pay its price." readOnly={readOnly} onAdd={() => setForm({ row: null, values: { ...blankCourier, isDefault: !rows?.length } })}>
      {rows?.length === 0 && !form && <p className="text-xs text-slate-500">None yet.</p>}
      <ul className="space-y-1.5">
        {rows?.map((c) => (
          <li key={c.id} className="flex items-start justify-between gap-2 border border-slate-200 rounded-lg px-3 py-2 text-xs">
            <div>
              <p className="font-bold text-slate-900">
                {c.companyName} {c.isDefault && <span className="font-normal text-primary">· default</span>} {!c.isActive && <span className="font-normal text-slate-400">· not in use</span>}
                {c.offeredAtCheckout && c.isActive && <span className="font-normal text-emerald-700"> · buyers can choose it</span>}
              </p>
              <p className="text-slate-500">{[rateText(c), c.deliveryTime, c.parishes?.length ? `${c.parishes.length} parishes` : 'all parishes'].filter(Boolean).join(' · ')}</p>
              <p className="text-slate-400">{[c.contactName, c.phoneNumber, c.email].filter(Boolean).join(' · ')}</p>
            </div>
            <RowActions
              readOnly={readOnly}
              onEdit={() =>
                setForm({
                  row: c,
                  values: { ...blankCourier, ...Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v === null ? (k === 'parishFees' ? {} : '') : k.endsWith('Jmd') || k.endsWith('Lb') || k.endsWith('In') ? String(Number(v)) : v])) },
                })
              }
              onRemove={() => window.confirm(`Remove ${c.companyName}?`) && remove(c)}
            />
          </li>
        ))}
      </ul>
      {form && (
        <FormShell title={form.row ? `Edit ${form.row.companyName}` : 'New courier'} onCancel={() => setForm(null)} onSubmit={submit}>
          <div className="grid sm:grid-cols-2 gap-2">
            <Field label="Company">
              <input required maxLength={120} className={inputClass} value={form.values.companyName} onChange={set('companyName')} />
            </Field>
            <Field label="How they charge">
              <select className={inputClass} value={m} onChange={set('rateMethod')}>
                {RATE_METHODS.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </Field>
            {m !== 'CUSTOM' && m !== 'PARISH' && (
              <Field label={m === 'FIXED' ? 'Fee (J$)' : 'Base fee (J$, optional)'}>
                <input type="number" min="0" step="1" required={m === 'FIXED'} className={inputClass} value={form.values.fixedFeeJmd} onChange={set('fixedFeeJmd')} />
              </Field>
            )}
            {m === 'WEIGHT' && (
              <>
                <Field label="Per pound (J$)">
                  <input type="number" min="0" step="1" required className={inputClass} value={form.values.perLbJmd} onChange={set('perLbJmd')} />
                </Field>
                <Field label="Pounds included in the base fee">
                  <input type="number" min="0" step="0.1" className={inputClass} value={form.values.includedWeightLb} onChange={set('includedWeightLb')} />
                </Field>
              </>
            )}
            {m === 'DISTANCE' && (
              <Field label="Per km (J$)">
                <input type="number" min="0" step="1" required className={inputClass} value={form.values.perKmJmd} onChange={set('perKmJmd')} />
              </Field>
            )}
            {m === 'PARISH' && (
              <div className="sm:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {PARISHES.map((p) => (
                  <Field key={p} label={p}>
                    <input type="number" min="0" step="1" placeholder="—" className={inputClass} value={form.values.parishFees[p] ?? ''} onChange={(e) => setParishFee(p, e.target.value)} />
                  </Field>
                ))}
              </div>
            )}
            <Field label="Tracking link — put {tracking} where the number goes" className="sm:col-span-2">
              <input placeholder="https://courier.example/track?n={tracking}" className={inputClass} value={form.values.trackingUrlTemplate} onChange={set('trackingUrlTemplate')} />
            </Field>
            <Field label="Contact person">
              <input maxLength={120} className={inputClass} value={form.values.contactName} onChange={set('contactName')} />
            </Field>
            <Field label="Phone">
              <input maxLength={30} className={inputClass} value={form.values.phoneNumber} onChange={set('phoneNumber')} />
            </Field>
            <Field label="Email">
              <input type="email" maxLength={200} className={inputClass} value={form.values.email} onChange={set('email')} />
            </Field>
            <Field label="Website (https://)">
              <input maxLength={300} className={inputClass} value={form.values.website} onChange={set('website')} />
            </Field>
            <Field label="Delivery time (e.g. Next day)">
              <input maxLength={120} className={inputClass} value={form.values.deliveryTime} onChange={set('deliveryTime')} />
            </Field>
            <Field label="Weight limit (lb)">
              <input type="number" min="0" step="0.1" className={inputClass} value={form.values.maxWeightLb} onChange={set('maxWeightLb')} />
            </Field>
            <Field label="Instructions" className="sm:col-span-2">
              <input maxLength={500} className={inputClass} value={form.values.instructions} onChange={set('instructions')} />
            </Field>
          </div>
          <p className="text-[11px] text-slate-500">Parishes they deliver to (none ticked: all)</p>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-700">
            {PARISHES.map((p) => (
              <label key={p} className="flex items-center gap-1">
                <input type="checkbox" checked={form.values.parishes.includes(p)} onChange={() => toggleParish(p)} /> {p}
              </label>
            ))}
          </div>
          <div className="flex gap-4 text-xs text-slate-700">
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={form.values.isDefault} onChange={set('isDefault')} /> Default courier
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={form.values.isActive} onChange={set('isActive')} /> In use
            </label>
          </div>
          {/* Buyers pick it at checkout, at these rates (backend lib/itemDelivery.ts). */}
          <label className={`flex items-start gap-2 text-xs ${m === 'CUSTOM' ? 'text-slate-400' : 'text-slate-700'}`}>
            <input type="checkbox" className="mt-0.5" disabled={m === 'CUSTOM'} checked={m !== 'CUSTOM' && Boolean(form.values.offeredAtCheckout)} onChange={set('offeredAtCheckout')} />
            <span>
              <strong>Show to buyers at checkout</strong> — buyers can choose this courier and pay its price; the fee comes to you and you book the courier.
              {m === 'CUSTOM' && ' Set its rates first: a courier that quotes each time has no price to show.'}
            </span>
          </label>
        </FormShell>
      )}
    </Section>
  );
}
