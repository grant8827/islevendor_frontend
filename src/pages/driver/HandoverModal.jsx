import { useCallback, useRef, useState } from 'react';
import { CheckCircle2, KeyRound, PenLine } from 'lucide-react';
import { apiRequest } from '../../api/client.js';
import SignaturePad from '../../components/SignaturePad.jsx';

// Must match backend-node's DELIVERY_STATEMENT_VERSION / deliveryStatement.
const STATEMENT_VERSION = '2026-12-02';
const statement = (count, shipment) => `I received ${count} ${count === 1 ? 'package' : 'packages'}${shipment ? ` for shipment ${shipment}` : ''} from IsleDash.`;

function position() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve({});
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude }),
      () => resolve({}),
      { timeout: 4000, maximumAge: 60_000 },
    );
  });
}

/**
 * Handing the packages over (backend-node modules/packages): every package is
 * already scanned at the door; the driver types in the code the customer
 * gives them, then the recipient signs once for all the packages.
 */
export default function HandoverModal({ order, onClose, onDone }) {
  const [step, setStep] = useState('code'); // code | sign | done
  const [code, setCode] = useState('');
  const [byCustomer, setByCustomer] = useState(true);
  const [recipientName, setRecipientName] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [points, setPoints] = useState(0);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const pad = useRef(null);
  const onPoints = useCallback((n) => setPoints(n), []);
  const count = order.packages?.length ?? 0;

  async function verify(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/dispatch/orders/${order.id}/verify-code`, { method: 'POST', body: { code } });
      setStep('sign');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function complete(e) {
    e.preventDefault();
    if (points < 10) return setError('Ask them to sign in the box');
    setBusy(true);
    setError(null);
    try {
      const result = await apiRequest(`/dispatch/orders/${order.id}/complete-delivery`, {
        method: 'POST',
        body: {
          receivedByCustomer: byCustomer,
          ...(byCustomer ? {} : { recipientName }),
          signature: pad.current.toPng(),
          signaturePoints: points,
          statementVersion: STATEMENT_VERSION,
          confirmed: true,
          ...(await position()),
        },
      });
      setReceipt(result.receiptNumber);
      setStep('done');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
      <div className="absolute inset-0 bg-black/60" onClick={step === 'done' ? onDone : onClose} />
      <div className="relative bg-white shadow-xl rounded-t-2xl sm:rounded-2xl w-full max-w-md p-5 space-y-3 text-sm max-h-[95vh] overflow-y-auto">
        {step === 'code' && (
          <form onSubmit={verify} className="space-y-3">
            <h2 className="font-bold text-navy text-lg flex items-center gap-2">
              <KeyRound className="w-5 h-5" /> Delivery code
            </h2>
            <p className="text-xs text-slate-500">
              Ask {order.buyerName ?? 'the customer'} for the 6-digit code IsleVendor sent them. Someone receiving it for them needs the code too.
            </p>
            <input
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
              aria-label="Delivery code"
              className="w-full text-center tracking-[0.5em] font-mono text-2xl border border-slate-300 rounded-lg py-3"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            />
            {error && <p className="text-xs text-red-600">{error}</p>}
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="flex-1 bg-slate-100 text-slate-700 text-xs font-bold py-3 rounded-lg">
                Cancel
              </button>
              <button type="submit" disabled={busy || code.length !== 6} className="flex-1 btn-primary text-xs font-bold py-3 rounded-lg disabled:opacity-40">
                Check code
              </button>
            </div>
            <p className="text-[11px] text-slate-400">Locked after 5 wrong codes? Call the vendor — they reset it and the customer gets a new code. Or report a failed delivery.</p>
          </form>
        )}

        {step === 'sign' && (
          <form onSubmit={complete} className="space-y-3">
            <h2 className="font-bold text-navy text-lg flex items-center gap-2">
              <PenLine className="w-5 h-5" /> Sign for {count} {count === 1 ? 'package' : 'packages'}
            </h2>
            <p className="text-xs text-emerald-700 flex items-center gap-1">
              <CheckCircle2 className="w-4 h-4" /> Code correct
            </p>
            <fieldset className="space-y-1 text-xs text-slate-700">
              <label className="flex items-center gap-2">
                <input type="radio" checked={byCustomer} onChange={() => setByCustomer(true)} /> {order.buyerName ?? 'The customer'} is receiving it
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" checked={!byCustomer} onChange={() => setByCustomer(false)} /> Someone else is receiving it for them
              </label>
              {!byCustomer && (
                <input required minLength={2} maxLength={120} placeholder="Their full name" className="w-full border border-slate-300 rounded-lg px-3 py-2 mt-1" value={recipientName} onChange={(e) => setRecipientName(e.target.value)} />
              )}
            </fieldset>
            <label className="flex items-start gap-2 text-xs text-slate-800 bg-surface rounded-lg p-2">
              <input type="checkbox" required checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5" />
              {statement(count, order.shipmentNumber)}
            </label>
            <SignaturePad ref={pad} onChange={onPoints} />
            {error && <p className="text-xs text-red-600">{error}</p>}
            <button type="submit" disabled={busy || !confirmed} className="w-full btn-primary text-sm font-bold py-3 rounded-lg disabled:opacity-40">
              {busy ? 'Saving…' : 'Complete delivery'}
            </button>
          </form>
        )}

        {step === 'done' && (
          <div className="text-center space-y-2 py-4">
            <CheckCircle2 className="w-10 h-10 text-primary mx-auto" />
            <p className="font-bold text-slate-900">Delivered</p>
            <p className="text-xs text-slate-500">Receipt {receipt} — the customer and seller can download it.</p>
            <button type="button" onClick={onDone} className="btn-primary text-xs font-bold px-6 py-2.5 rounded-lg">
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
