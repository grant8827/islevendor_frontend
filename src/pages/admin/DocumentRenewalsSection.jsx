import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, TriangleAlert } from 'lucide-react';
import { apiRequest } from '../../api/client.js';
import { useToast } from '../../context/ToastContext.jsx';
import { APPLICANT_TYPE_LABELS, formatDateTime, humanize, inputClass } from './adminFormat.js';

const formatDate = (isoDate) => (isoDate ? new Date(isoDate).toLocaleDateString(undefined, { timeZone: 'UTC' }) : 'not known');

function RenewalRow({ item, onDecided }) {
  const { notify } = useToast();
  const [expiry, setExpiry] = useState(item.expiry ?? '');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  // Opened before the request so popup blockers see it as part of the click.
  async function view() {
    const tab = window.open('', '_blank');
    try {
      const { url } = await apiRequest(`/admin/document-renewals/${item.id}/access`, { method: 'POST' });
      if (tab) tab.location.href = url;
      else window.location.href = url;
    } catch (err) {
      tab?.close();
      notify(err.message);
    }
  }

  async function decide(decision) {
    if (decision === 'REJECTED' && !reason.trim()) {
      setError('Give a reason — the owner sees it.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await apiRequest(`/admin/document-renewals/${item.id}/decision`, {
        method: 'POST',
        body: { decision, ...(reason.trim() ? { reason: reason.trim() } : {}), ...(item.expires && expiry ? { expiry } : {}) },
      });
      notify(decision === 'APPROVED' ? 'Document approved.' : 'Document rejected.');
      onDecided();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <li className="p-5 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-bold text-slate-900 text-sm">{item.name} — {item.label}</p>
          <p className="text-xs text-slate-500">
            {APPLICANT_TYPE_LABELS[item.type]} · sent {formatDateTime(item.sentAt)}
            {item.expires && <> · one on file expires: {formatDate(item.currentExpiry)}</>}
          </p>
          {item.holderName && <p className="text-xs text-slate-500">Name read: {item.holderName}</p>}
        </div>
        <button type="button" onClick={view} className="flex items-center gap-1 text-secondary hover:underline font-bold text-xs">
          View new copy <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </div>
      {item.verificationStatus !== 'VERIFIED' && (
        <ul className="text-xs text-amber-700 space-y-0.5">
          {(item.problems.length ? item.problems : [humanize(item.verificationStatus)]).map((p) => (
            <li key={p} className="flex items-center gap-1"><TriangleAlert className="w-3.5 h-3.5 shrink-0" /> {p}</li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-3">
        {item.expires && (
          <label className="text-xs text-slate-500">
            Expiry date on it
            <input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} className={`${inputClass} block mt-1`} />
          </label>
        )}
        <label className="text-xs text-slate-500 flex-1 min-w-48">
          Reason (required to reject; the owner sees it)
          <input type="text" maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} className={`${inputClass} block mt-1 w-full`} />
        </label>
        <button type="button" disabled={busy} onClick={() => decide('REJECTED')} className="text-xs font-bold px-4 py-2.5 rounded-lg border border-red-300 text-red-700 bg-white hover:bg-red-50 transition disabled:opacity-40">
          Reject
        </button>
        <button type="button" disabled={busy} onClick={() => decide('APPROVED')} className="btn-primary text-xs font-bold px-4 py-2.5 rounded-lg transition disabled:opacity-40">
          Approve
        </button>
      </div>
      {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
    </li>
  );
}

// New copies of documents (renewed or sent again) waiting for approval.
// Hidden while there are none.
export default function DocumentRenewalsSection({ onDecision }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    apiRequest('/admin/document-renewals')
      .then((list) => {
        setItems(list);
        setError(null);
      })
      .catch((err) => setError(err.message));
  }, []);
  useEffect(load, [load]);

  if (error) {
    return (
      <p className="text-sm text-red-600 mb-6" role="alert">
        Couldn’t load new documents: {error} <button type="button" onClick={load} className="underline font-bold">Try again</button>
      </p>
    );
  }
  if (!items?.length) return null;

  return (
    <section className="mb-8">
      <h3 className="font-bold text-navy text-sm mb-2">New documents to approve ({items.length})</h3>
      <ul className="card divide-y divide-slate-100">
        {items.map((item) => (
          <RenewalRow key={item.id} item={item} onDecided={() => { load(); onDecision?.(); }} />
        ))}
      </ul>
    </section>
  );
}
