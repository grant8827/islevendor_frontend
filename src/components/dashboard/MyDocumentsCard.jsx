import { useCallback, useEffect, useState } from 'react';
import { FileText } from 'lucide-react';
import { getMyDocuments, sendDocument } from '../../api/documents.js';
import { useToast } from '../../context/ToastContext.jsx';
import DocUploadField from '../onboarding/DocUploadField.jsx';

const EXPIRING_SOON_DAYS = 30;

// Expiry dates are calendar dates, so they're compared and shown without a time zone.
const daysUntil = (isoDate) => Math.round((Date.parse(isoDate) - Date.parse(new Date().toLocaleDateString('en-CA'))) / 86_400_000);
const formatDate = (isoDate) => new Date(isoDate).toLocaleDateString(undefined, { timeZone: 'UTC', dateStyle: 'medium' });

function statusOf(doc) {
  if (doc.latest?.status === 'PENDING') return { text: 'New copy sent — waiting for IsleVendor to approve it', tone: 'text-secondary' };
  if (doc.onFile === 'MISSING') return { text: 'We no longer have this file — please send it again', tone: 'text-red-700' };
  if (doc.onFile === 'NO') return { text: 'Not on file', tone: 'text-slate-500' };
  if (!doc.expiry) return { text: 'On file', tone: 'text-slate-500' };
  const days = daysUntil(doc.expiry);
  if (days < 0) return { text: `Expired ${formatDate(doc.expiry)}`, tone: 'text-red-700' };
  return { text: `Expires ${formatDate(doc.expiry)}`, tone: days <= EXPIRING_SOON_DAYS ? 'text-amber-700' : 'text-slate-500' };
}

function DocumentRow({ business, doc, onSent }) {
  const { notify } = useToast();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const status = statusOf(doc);

  function toggle() {
    setOpen((o) => !o);
    setFile(null);
    setError(null);
  }

  async function send() {
    setError(null);
    setSending(true);
    try {
      await sendDocument({ type: business.type, id: business.id, kind: doc.kind, file });
      notify(`${doc.label} sent. IsleVendor will check it.`);
      toggle();
      onSent();
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="py-3 border-b border-slate-100 last:border-0">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{doc.label}</p>
          <p className={`text-xs ${status.tone}`}>{status.text}</p>
          {doc.latest?.status === 'REJECTED' && <p className="text-xs text-red-700 mt-1">Your last copy wasn’t accepted: {doc.latest.reason}</p>}
        </div>
        <button type="button" onClick={toggle} disabled={sending} className="text-secondary hover:underline font-bold text-xs whitespace-nowrap">
          {open ? 'Cancel' : 'Send a new copy'}
        </button>
      </div>
      {open && (
        <div className="mt-3 space-y-3">
          <DocUploadField label={`New copy: ${doc.label}`} hint="A clear photo or PDF, under 5MB. The one on file stays until this is approved." value={file} onChange={setFile} />
          {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
          <button type="button" onClick={send} disabled={!file || sending} className="btn-primary px-4 py-2 text-xs disabled:opacity-50">
            {sending ? 'Checking the document…' : 'Send'}
          </button>
        </div>
      )}
    </div>
  );
}

// The owner's sign-up documents and a way to send new copies. Shows nothing
// to someone with none of their own (warehouse staff, admins).
export default function MyDocumentsCard() {
  const [businesses, setBusinesses] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    getMyDocuments()
      .then((list) => {
        setBusinesses(list);
        setError(null);
      })
      .catch((err) => setError(err.message));
  }, []);
  useEffect(load, [load]);

  if (!error && !businesses?.length) return null;

  return (
    <section className="bg-white border border-slate-200 shadow-sm rounded-xl p-5">
      <h3 className="font-bold text-navy flex items-center gap-2 mb-2"><FileText className="w-4 h-4" /> Documents</h3>
      {error && (
        <p className="text-xs text-red-600" role="alert">
          {error} <button type="button" onClick={load} className="underline font-bold">Try again</button>
        </p>
      )}
      {businesses?.map((b) => (
        <div key={`${b.type}-${b.id}`}>
          {businesses.length > 1 && <p className="text-xs font-bold text-slate-500 mt-3">{b.name}</p>}
          {b.documents.map((d) => <DocumentRow key={d.kind} business={b} doc={d} onSent={load} />)}
        </div>
      ))}
    </section>
  );
}
