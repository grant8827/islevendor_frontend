import { useEffect, useState } from 'react';
import { Download, FileCheck2 } from 'lucide-react';
import { API_BASE, apiRequest, getToken } from '../api/client.js';
import isleDashLogo from '../assets/isledash-logo.png';

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const when = (d) => (d ? new Date(d).toLocaleString('en-JM', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

/**
 * The proof-of-delivery receipt (GET /dispatch/orders/:id/proof-of-delivery)
 * for the customer, the seller or an admin. The signature image is fetched
 * with the login, never from a public link, and only shown to those allowed
 * to see it. "Download" prints it, so "Save as PDF" makes the file.
 */
export default function ProofOfDeliveryModal({ orderId, onClose }) {
  const [receipt, setReceipt] = useState(null);
  const [signature, setSignature] = useState(null); // data URL
  const [error, setError] = useState(null);

  useEffect(() => {
    apiRequest(`/dispatch/orders/${orderId}/proof-of-delivery`)
      .then(async (r) => {
        setReceipt(r);
        if (!r.signatureAvailable) return;
        const res = await fetch(`${API_BASE}/api/dispatch/orders/${orderId}/proof-of-delivery/signature`, { headers: { Authorization: `Bearer ${getToken()}` } });
        if (!res.ok) return;
        const blob = await res.blob();
        const reader = new FileReader();
        reader.onload = () => setSignature(reader.result);
        reader.readAsDataURL(blob);
      })
      .catch((err) => setError(err.message));
  }, [orderId]);

  function download() {
    const w = window.open('', '_blank', 'width=640,height=820');
    if (!w) return;
    const r = receipt;
    const rows = [
      ['Receipt', r.receiptNumber],
      ['Shipment', r.shipmentNumber],
      ['Seller', r.seller],
      ['Packages', `${r.packageCount}: ${r.trackingNumbers.join(', ')}`],
      ['Driver', [r.driver.name, r.driver.reference].filter(Boolean).join(' · ')],
      ['Picked up', when(r.pickedUpAt)],
      ['Delivered', when(r.deliveredAt)],
      ...(r.recipientName ? [['Received by', `${r.recipientName}${r.receivedByCustomer ? '' : ' (for the customer)'}`]] : []),
      ['Recipient check', r.codeVerified ? 'Delivery code confirmed' : 'Not confirmed'],
      ['Signature', r.signatureCaptured ? 'Captured' : 'None'],
    ];
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(r.receiptNumber)}</title>
<style>body{font-family:-apple-system,Helvetica,Arial,sans-serif;color:#0f172a;padding:32px;max-width:560px;margin:auto}
img.logo{height:48px}h1{font-size:18px;margin:16px 0}table{width:100%;border-collapse:collapse;font-size:13px}
td{padding:6px 4px;border-bottom:1px solid #e2e8f0;vertical-align:top}td:first-child{color:#64748b;width:38%}
.sig{margin-top:16px;border:1px solid #cbd5e1;border-radius:8px;padding:8px}.sig img{width:100%}.st{font-size:12px;margin-top:12px}
.foot{font-size:10px;color:#64748b;margin-top:24px}</style></head><body>
<img class="logo" src="${new URL(isleDashLogo, window.location.origin).href}" alt="IsleDash" />
<h1>Proof of delivery</h1>
<table>${rows.map(([k, v]) => `<tr><td>${escapeHtml(k)}</td><td>${escapeHtml(v)}</td></tr>`).join('')}</table>
<p class="st">“${escapeHtml(r.statement)}”</p>
${signature ? `<div class="sig"><img src="${signature}" alt="Signature" /></div>` : ''}
<p class="foot">IsleDash delivery by IsleVendor. This receipt doesn’t show prices, addresses or ID numbers.</p>
</body></html>`);
    w.document.close();
    let printed = false;
    const print = () => {
      if (printed) return;
      printed = true;
      w.focus();
      w.print();
    };
    w.onload = print;
    setTimeout(print, 1200);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative bg-white border border-slate-200 shadow-xl rounded-2xl w-full max-w-md p-6 space-y-3 text-sm max-h-[90vh] overflow-y-auto">
        <h2 className="font-bold text-navy text-lg flex items-center gap-2">
          <FileCheck2 className="w-5 h-5" /> Proof of delivery
        </h2>
        {!receipt && !error && <p className="text-xs text-slate-500">Loading…</p>}
        {error && <p className="text-xs text-red-600">{error}</p>}
        {receipt && (
          <>
            <dl className="text-xs grid grid-cols-[8rem_1fr] gap-y-1.5">
              <dt className="text-slate-500">Receipt</dt>
              <dd className="font-mono">{receipt.receiptNumber}</dd>
              <dt className="text-slate-500">Packages</dt>
              <dd>
                {receipt.packageCount} — <span className="font-mono">{receipt.trackingNumbers.join(', ')}</span>
              </dd>
              <dt className="text-slate-500">Delivered</dt>
              <dd>{when(receipt.deliveredAt)}</dd>
              {receipt.recipientName && (
                <>
                  <dt className="text-slate-500">Received by</dt>
                  <dd>
                    {receipt.recipientName}
                    {!receipt.receivedByCustomer && ' (for the customer)'}
                  </dd>
                </>
              )}
              <dt className="text-slate-500">Driver</dt>
              <dd>{[receipt.driver.name, receipt.driver.reference].filter(Boolean).join(' · ') || '—'}</dd>
              <dt className="text-slate-500">Checks</dt>
              <dd>{receipt.codeVerified ? 'Delivery code confirmed' : 'No code'} · signature captured</dd>
            </dl>
            {signature && <img src={signature} alt="Recipient's signature" className="w-full border border-slate-200 rounded-lg" />}
            <button type="button" onClick={download} className="w-full flex items-center justify-center gap-1.5 btn-primary text-xs font-bold py-2.5 rounded-lg">
              <Download className="w-4 h-4" /> Download / print receipt
            </button>
          </>
        )}
        <button type="button" onClick={onClose} className="w-full bg-slate-100 text-slate-700 text-xs font-bold py-2.5 rounded-lg">
          Close
        </button>
      </div>
    </div>
  );
}
