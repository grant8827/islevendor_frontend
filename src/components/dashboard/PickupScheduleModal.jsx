import { useEffect, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { apiRequest } from '../../api/client.js';

const inputClass = 'w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm text-slate-900 focus:outline-none focus:border-secondary';
const pad = (n) => String(n).padStart(2, '0');
const localDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/**
 * Where and when an IsleDash driver collects an order (backend-node
 * lib/logistics.ts): now, or in a window up to 14 days ahead — drivers are
 * offered a scheduled pickup when its window opens. Used to mark an order
 * ready (POST …/ready) and to reschedule one (PUT …/pickup).
 */
export default function PickupScheduleModal({ order, mode = 'ready', onClose, onDone }) {
  const owner = order.shopId ? `shop/${order.shopId}` : `warehouse/${order.warehouseId}`;
  const start = order.pickupWindowStart ? new Date(order.pickupWindowStart) : new Date(Date.now() + 3600_000);
  const end = order.pickupWindowEnd ? new Date(order.pickupWindowEnd) : new Date(start.getTime() + 2 * 3600_000);
  const [locations, setLocations] = useState([]);
  const [form, setForm] = useState({
    when: order.pickupWindowStart ? 'SCHEDULED' : 'NOW',
    day: localDay(start),
    from: localTime(start),
    to: localTime(end),
    pickupLocationId: order.pickupLocationId ?? '',
    contactName: order.pickupContactName ?? '',
    contactPhone: order.pickupContactPhone ?? '',
    notes: order.pickupNotes ?? '',
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiRequest(`/logistics/${owner}/pickup-locations`)
      .then((ls) => {
        const active = ls.filter((l) => l.isActive);
        setLocations(active);
        if (!order.pickupLocationId) setForm((f) => ({ ...f, pickupLocationId: f.pickupLocationId || '' }));
      })
      .catch(() => setLocations([]));
  }, [owner, order.pickupLocationId]);

  const set = (f) => (e) => setForm((s) => ({ ...s, [f]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setError(null);
    const body = {
      when: form.when,
      ...(form.when === 'SCHEDULED' && {
        windowStart: new Date(`${form.day}T${form.from}`).toISOString(),
        windowEnd: new Date(`${form.day}T${form.to}`).toISOString(),
      }),
      ...(form.pickupLocationId ? { pickupLocationId: form.pickupLocationId } : mode === 'ready' ? {} : { pickupLocationId: null }),
      contactName: form.contactName || null,
      contactPhone: form.contactPhone || null,
      notes: form.notes || null,
    };
    setBusy(true);
    try {
      const result =
        mode === 'ready'
          ? await apiRequest(`/dispatch/orders/${order.id}/ready`, { method: 'POST', body })
          : await apiRequest(`/dispatch/orders/${order.id}/pickup`, { method: 'PUT', body });
      onDone(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <form onSubmit={submit} className="relative bg-white border border-slate-200 shadow-xl rounded-2xl w-full max-w-md p-6 space-y-3 text-sm">
        <h2 className="font-bold text-navy text-lg flex items-center gap-2">
          <CalendarClock className="w-5 h-5" /> {mode === 'ready' ? 'Ready for pickup' : 'Change the pickup'}
        </h2>
        {locations.length > 0 && (
          <label className="block text-xs text-slate-500">
            Collect from
            <select className={`${inputClass} mt-1`} value={form.pickupLocationId} onChange={set('pickupLocationId')}>
              <option value="">{mode === 'ready' ? 'Where its products ship from (default)' : 'Your business address'}</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} — {l.addressLine}, {l.parish}
                </option>
              ))}
            </select>
          </label>
        )}
        <fieldset className="flex gap-4 text-xs text-slate-700">
          <label className="flex items-center gap-1.5">
            <input type="radio" checked={form.when === 'NOW'} onChange={() => setForm((f) => ({ ...f, when: 'NOW' }))} /> Ready now
          </label>
          <label className="flex items-center gap-1.5">
            <input type="radio" checked={form.when === 'SCHEDULED'} onChange={() => setForm((f) => ({ ...f, when: 'SCHEDULED' }))} /> Schedule a time
          </label>
        </fieldset>
        {form.when === 'SCHEDULED' && (
          <div className="grid grid-cols-3 gap-2">
            <label className="text-xs text-slate-500">
              Day
              <input type="date" required min={localDay(new Date())} className={`${inputClass} mt-1`} value={form.day} onChange={set('day')} />
            </label>
            <label className="text-xs text-slate-500">
              From
              <input type="time" required className={`${inputClass} mt-1`} value={form.from} onChange={set('from')} />
            </label>
            <label className="text-xs text-slate-500">
              To
              <input type="time" required className={`${inputClass} mt-1`} value={form.to} onChange={set('to')} />
            </label>
            <p className="col-span-3 text-[11px] text-slate-500">Your drivers are offered it when the window opens; it shows on their job board before then.</p>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-slate-500">
            Contact at pickup
            <input maxLength={120} className={`${inputClass} mt-1`} value={form.contactName} onChange={set('contactName')} />
          </label>
          <label className="text-xs text-slate-500">
            Their phone
            <input maxLength={30} className={`${inputClass} mt-1`} value={form.contactPhone} onChange={set('contactPhone')} />
          </label>
        </div>
        <label className="block text-xs text-slate-500">
          Notes for the driver
          <input maxLength={500} placeholder="e.g. Ring the side bell; heavy box — bring a trolley" className={`${inputClass} mt-1`} value={form.notes} onChange={set('notes')} />
        </label>
        {error && <p className="text-xs text-red-600">{error}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 bg-slate-100 text-slate-700 text-xs font-bold py-2.5 rounded-lg">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="flex-1 btn-primary text-xs font-bold py-2.5 rounded-lg disabled:opacity-50">
            {mode === 'ready' ? (form.when === 'NOW' ? 'Mark ready — offer to drivers' : 'Schedule the pickup') : 'Save'}
          </button>
        </div>
      </form>
    </div>
  );
}
