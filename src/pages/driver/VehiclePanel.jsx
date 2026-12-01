import { useEffect, useState } from 'react';
import { Car } from 'lucide-react';
import { apiRequest } from '../../api/client.js';
import { useToast } from '../../context/ToastContext.jsx';

const inputClass = 'w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-secondary';
const text = (v) => (v === null || v === undefined ? '' : String(v));
const num = (v) => (v === '' ? null : Number(v));

// The driver's vehicle (GET/PUT /drivers/me/vehicle). Its type sets what it
// may carry; the driver can enter smaller real figures (never larger). Jobs
// that don't fit aren't offered to them.
export default function VehiclePanel() {
  const [view, setView] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const { notify } = useToast();

  const toForm = (v) => ({
    vehicleType: v.vehicleType ?? 'MOTORCYCLE',
    vehicleMake: v.vehicleMake ?? '',
    vehicleModel: v.vehicleModel ?? '',
    vehicleYear: text(v.vehicleYear),
    licensePlate: v.licensePlate ?? '',
    hasColdBox: v.hasColdBox,
    vehicleMaxWeightLb: text(v.vehicleMaxWeightLb),
    vehicleMaxLengthIn: text(v.vehicleMaxLengthIn),
    vehicleMaxWidthIn: text(v.vehicleMaxWidthIn),
    vehicleMaxHeightIn: text(v.vehicleMaxHeightIn),
  });

  useEffect(() => {
    apiRequest('/drivers/me/vehicle')
      .then((v) => {
        setView(v);
        setForm(toForm(v));
      })
      .catch((err) => setError(err.message));
  }, []);

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  async function save(e) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const saved = await apiRequest('/drivers/me/vehicle', {
        method: 'PUT',
        body: {
          vehicleType: form.vehicleType,
          vehicleMake: form.vehicleMake || null,
          vehicleModel: form.vehicleModel || null,
          vehicleYear: form.vehicleYear === '' ? null : Number(form.vehicleYear),
          licensePlate: form.licensePlate || null,
          hasColdBox: form.hasColdBox,
          vehicleMaxWeightLb: num(form.vehicleMaxWeightLb),
          vehicleMaxLengthIn: num(form.vehicleMaxLengthIn),
          vehicleMaxWidthIn: num(form.vehicleMaxWidthIn),
          vehicleMaxHeightIn: num(form.vehicleMaxHeightIn),
        },
      });
      setView(saved);
      setForm(toForm(saved));
      notify('Vehicle saved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (!form) return error ? <p className="text-sm text-red-600">{error}</p> : <p className="text-sm text-slate-500">Loading…</p>;
  const typeLimits = view.vehicleTypes.find((t) => t.vehicleType === form.vehicleType);

  return (
    <form onSubmit={save} className="max-w-xl bg-white border border-slate-200 shadow-sm rounded-xl p-5 space-y-4 text-sm">
      <div>
        <h2 className="font-bold text-navy text-lg flex items-center gap-2">
          <Car className="w-5 h-5" /> Your vehicle
        </h2>
        <p className="text-xs text-slate-500 mt-1">You're only offered jobs your vehicle can carry. Enter smaller figures if your vehicle carries less than usual for its type.</p>
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="block text-xs text-slate-500">
          Vehicle type
          <select className={`${inputClass} mt-1`} value={form.vehicleType} onChange={set('vehicleType')}>
            {/* The sign-up choices, plus an older type a driver is already on. */}
            {view.vehicleTypes.filter((t) => t.signUp || t.vehicleType === view.vehicleType).map((t) => (
              <option key={t.vehicleType} value={t.vehicleType}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs text-slate-500">
          Licence plate
          <input className={`${inputClass} mt-1`} value={form.licensePlate} onChange={set('licensePlate')} maxLength={20} />
        </label>
        <label className="block text-xs text-slate-500">
          Make
          <input className={`${inputClass} mt-1`} value={form.vehicleMake} onChange={set('vehicleMake')} maxLength={60} />
        </label>
        <label className="block text-xs text-slate-500">
          Model and year
          <span className="flex gap-2 mt-1">
            <input className={inputClass} value={form.vehicleModel} onChange={set('vehicleModel')} maxLength={60} />
            <input className={`${inputClass} w-24`} type="number" min="1950" max="2100" value={form.vehicleYear} onChange={set('vehicleYear')} />
          </span>
        </label>
      </div>
      <label className="flex items-center gap-2 text-xs text-slate-700">
        <input type="checkbox" checked={form.hasColdBox} onChange={set('hasColdBox')} /> I carry a cold box (for refrigerated items)
      </label>

      <div>
        <p className="text-xs font-bold text-slate-700">What it carries</p>
        <p className="text-[11px] text-slate-400 mb-2">
          A {typeLimits.label.toLowerCase()} carries up to {typeLimits.maxWeightLb} lb, {typeLimits.maxLengthIn} × {typeLimits.maxWidthIn} × {typeLimits.maxHeightIn} in. Leave blank to use that.
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            ['vehicleMaxWeightLb', 'Weight (lb)'],
            ['vehicleMaxLengthIn', 'Length (in)'],
            ['vehicleMaxWidthIn', 'Width (in)'],
            ['vehicleMaxHeightIn', 'Height (in)'],
          ].map(([field, label]) => (
            <label key={field} className="block text-xs text-slate-500">
              {label}
              <input type="number" min="1" step="1" className={`${inputClass} mt-1`} value={form[field]} onChange={set(field)} />
            </label>
          ))}
        </div>
        <p className="text-xs text-slate-600 mt-2">
          Jobs are matched to: up to <strong>{view.limits.maxWeightLb} lb</strong>, packages up to{' '}
          <strong>{Math.max(view.limits.maxLengthIn, view.limits.maxWidthIn, view.limits.maxHeightIn)} in</strong> long
          {view.limits.refrigerated ? ', refrigerated items too.' : '.'}
        </p>
      </div>

      {error && <p className="text-xs text-red-600">{error}</p>}
      <button type="submit" disabled={saving} className="btn-primary text-xs font-bold px-4 py-2.5 rounded-lg disabled:opacity-40">
        {saving ? 'Saving…' : 'Save vehicle'}
      </button>
    </form>
  );
}
