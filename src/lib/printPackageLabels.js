import QRCode from 'qrcode';
import isleDashLogo from '../assets/isledash-logo.png';
import islevendorIcon from '../assets/islevendor-icon.png';
import { PACKAGE_TYPES } from '../components/dashboard/ProductShippingSection.jsx';

// Printable package labels: one label per package, one per page, from what
// POST /dispatch/orders/:id/labels returns (backend-node lib/packages.ts).
// The browser's print dialog does the rest — a thermal label printer, or
// "Save as PDF" for a download.
//
// The QR holds only a link with the label's random code: no names, phone
// numbers, prices or payment details. A camera that photographs the label
// learns nothing; a signed-in driver scanning it gets the package, and the
// server decides what they may see and do (see PackageScanPage.jsx).

export const LABEL_SIZES = [
  ['4x6', '4 × 6 in (thermal)', '4in 6in'],
  ['A6', 'A6', 'A6'],
  ['A4', 'A4 paper', 'A4'],
  ['LETTER', 'US Letter paper', 'letter'],
];

const METHOD = { ISLEDASH: 'IsleDash delivery', SELLER_DELIVERY: 'Seller delivery', PICKUP: 'Customer pickup' };
const typeLabel = (t) => PACKAGE_TYPES.find(([v]) => v === t)?.[1] ?? null;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Where a label's QR points: IsleDash's scan page for that code. */
export const scanUrlFor = (code) => `${window.location.origin}/isledash/p/${encodeURIComponent(code)}`;

const dims = (l) => (l.lengthIn && l.widthIn && l.heightIn ? `${l.lengthIn} × ${l.widthIn} × ${l.heightIn} in` : null);

/**
 * Opens the print dialog with these labels. `shipment` is the labels
 * response; `only` limits it to some package ids (a reprint).
 */
export async function printPackageLabels(shipment, { size = '4x6', only = null } = {}) {
  const w = window.open('', '_blank', 'width=520,height=760');
  if (!w) throw new Error('Allow pop-ups for this site to print labels');
  w.document.write('<p style="font-family:sans-serif;padding:20px;color:#64748b">Preparing labels…</p>');

  const labels = shipment.labels.filter((l) => !only || only.includes(l.packageId));
  const qrs = await Promise.all(labels.map((l) => QRCode.toDataURL(scanUrlFor(l.code), { width: 260, margin: 1, errorCorrectionLevel: 'M' })));
  const page = LABEL_SIZES.find(([v]) => v === size)?.[2] ?? '4in 6in';
  const asset = (src) => new URL(src, window.location.origin).href;

  const pages = labels
    .map((l, i) => {
      const warnings = [l.isFragile && 'FRAGILE', l.isPerishable && 'PERISHABLE', l.needsRefrigeration && 'KEEP COLD', shipment.isExpress && 'EXPRESS'].filter(Boolean);
      const facts = [typeLabel(l.packageType), `${l.weightLb} lb`, dims(l)].filter(Boolean).join(' · ');
      return `
<section class="label">
  <header>
    <img src="${asset(isleDashLogo)}" alt="IsleDash" class="logo" />
    <span class="brand"><img src="${asset(islevendorIcon)}" alt="" /> IsleVendor</span>
  </header>
  <div class="count">Package ${shipment.labels.findIndex((x) => x.packageId === l.packageId) + 1} of ${shipment.packageCount}</div>
  <div class="tracking">${escapeHtml(l.trackingNumber)}</div>
  <div class="shipment">Shipment ${escapeHtml(shipment.shipmentNumber)} · ${escapeHtml(METHOD[shipment.deliveryMethod] ?? '')}</div>
  ${warnings.length ? `<div class="warn">${warnings.map(escapeHtml).join(' · ')}</div>` : ''}
  <div class="middle">
    <img class="qr" src="${qrs[i]}" alt="Package QR code" />
    <div class="addr">
      <div class="k">From</div>
      <div class="v">${escapeHtml(shipment.from?.name)}</div>
      <div>${escapeHtml(shipment.from?.address)}${shipment.from?.parish ? `, ${escapeHtml(shipment.from.parish)}` : ''}</div>
    </div>
  </div>
  <div class="to">
    <div class="k">Deliver to</div>
    <div class="v big">${escapeHtml(shipment.to.name)}</div>
    <div>${escapeHtml(shipment.to.address)}</div>
    ${shipment.to.parish ? `<div>${escapeHtml(shipment.to.parish)}</div>` : ''}
  </div>
  <div class="facts">${escapeHtml(facts)}</div>
  ${l.handlingNote ? `<div class="note">Handling: ${escapeHtml(l.handlingNote)}</div>` : ''}
  <footer>Driver: scan this code at pickup and again at delivery. Label v${l.labelVersion}.</footer>
</section>`;
    })
    .join('');

  w.document.open();
  w.document.write(`<!doctype html>
<html><head><meta charset="utf-8" /><title>Labels ${escapeHtml(shipment.shipmentNumber)}</title>
<style>
  @page { size: ${page}; margin: 0.15in; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, Helvetica, Arial, sans-serif; color: #000; }
  .label { width: 3.7in; height: 5.6in; margin: 0 auto; padding: 0.12in; border: 2px solid #000; display: flex; flex-direction: column; gap: 0.06in; page-break-after: always; break-after: page; overflow: hidden; }
  .label:last-child { page-break-after: auto; break-after: auto; }
  header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #000; padding-bottom: 0.05in; }
  .logo { height: 0.42in; }
  .brand { font-weight: 800; font-size: 11px; display: flex; align-items: center; gap: 4px; }
  .brand img { height: 14px; }
  .count { font-size: 12px; font-weight: 700; }
  .tracking { font-family: Menlo, monospace; font-size: 20px; font-weight: 800; letter-spacing: 1px; }
  .shipment { font-size: 10px; }
  .warn { font-size: 14px; font-weight: 900; border: 2px solid #000; padding: 2px 6px; text-align: center; }
  .middle { display: flex; gap: 0.1in; align-items: flex-start; }
  .qr { width: 1.55in; height: 1.55in; }
  .addr { font-size: 10px; flex: 1; }
  .to { border-top: 1px dashed #000; padding-top: 0.05in; font-size: 11px; }
  .k { font-size: 8px; text-transform: uppercase; letter-spacing: .05em; }
  .v { font-weight: 800; }
  .big { font-size: 15px; }
  .facts { font-size: 11px; font-weight: 700; }
  .note { font-size: 10px; }
  footer { margin-top: auto; font-size: 8px; border-top: 1px solid #000; padding-top: 3px; }
</style></head>
<body>${pages}</body></html>`);
  w.document.close();
  // Print once the logos have loaded (the QR codes are inline already).
  let printed = false;
  const print = () => {
    if (printed) return;
    printed = true;
    w.focus();
    w.print();
  };
  w.onload = print;
  setTimeout(print, 1500);
}
