import { useState } from 'react';
import { apiRequest } from '../../api/client.js';

export const FAILURE_REASONS = [
  ['CUSTOMER_UNAVAILABLE', 'The customer wasn’t available'],
  ['WRONG_ADDRESS', 'Wrong address, or couldn’t find it'],
  ['REFUSED', 'The customer refused it'],
  ['UNSAFE_LOCATION', 'The location wasn’t safe'],
  ['DAMAGED', 'The package was damaged'],
  ['OTHER', 'Something else'],
];

// "Couldn't deliver": the driver (IsleDash) or the business (its own
// delivery) says why. The package then goes back to the business, which
// confirms the return. No one is paid for it in the meantime.
export default function ReportFailedDeliveryModal({ orderId, onClose, onReported }) {
  const [reason, setReason] = useState('CUSTOMER_UNAVAILABLE');
  const [note, setNote] = useState('');
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiRequest(`/dispatch/orders/${orderId}/failed`, { method: 'POST', body: { reason, note: note.trim() || undefined } });
      onReported();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <form onSubmit={submit} className="relative bg-white border border-slate-200 shadow-xl rounded-2xl w-full max-w-sm p-6 space-y-3 text-sm">
        <h2 className="font-bold text-navy text-lg">Couldn't deliver</h2>
        <p className="text-xs text-slate-500">The customer and seller are told. Take the package back to the seller, who confirms they have it.</p>
        <div className="space-y-1">
          {FAILURE_REASONS.map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 text-xs text-slate-700">
              <input type="radio" name="reason" checked={reason === key} onChange={() => setReason(key)} /> {label}
            </label>
          ))}
        </div>
        <textarea
          className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
          rows={3}
          maxLength={500}
          required={reason === 'OTHER'}
          placeholder={reason === 'OTHER' ? 'What happened?' : 'Anything else (optional)'}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        {error && <p className="text-xs text-red-600">{error}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 bg-slate-100 text-slate-700 text-xs font-bold py-2.5 rounded-lg">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="flex-1 bg-red-600 hover:bg-red-700 text-white text-xs font-bold py-2.5 rounded-lg disabled:opacity-40">
            {saving ? 'Sending…' : 'Report failed delivery'}
          </button>
        </div>
      </form>
    </div>
  );
}
