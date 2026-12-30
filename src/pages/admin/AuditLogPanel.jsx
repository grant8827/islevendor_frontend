import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../api/client.js';
import { ListState, Pagination } from './adminShared.jsx';
import { formatDateTime, inputClass } from './adminFormat.js';

const ACTIONS = {
  'applicant.decision': 'Applicant decision',
  'kyc_document.access_granted': 'Document viewed',
  'kyc_document.deleted': 'Document deleted',
  'admin.created': 'Administrator created',
  'user.sessions_revoked': 'User signed out everywhere',
  'settings.isledash_rate_changed': 'IsleDash pricing changed',
  'settings.payout_timing_changed': 'Payout time changed',
  'ledger.platform_withdrawal_requested': 'IsleVendor withdrawal requested',
  'payout.paid': 'Payout paid',
  'payout.failed': 'Payout failed',
  'payout.approved': 'Payout approved',
  'payout.wipay_submission_started': 'Payout being sent to WiPay',
  'payout.sent_to_wipay': 'Payout sent to WiPay',
  'payout.checked_with_wipay': 'Payout checked with WiPay',
  'payout_account.updated': 'Payout details changed',
  'settings.gateways_changed': 'Payment gateways switched',
  'settings.card_fee_changed': 'Card fee setting changed',
  'settings.commission_changed': 'Commission changed',
  'payment.refunded': 'Payment marked refunded',
  'pay.connection_tested': 'WiPay connection tested',
  'pay.report_exported': 'Financial report exported',
  'settings.isledash_zones_changed': 'IsleDash parishes changed',
  'product.free_shipping_enabled': 'Free shipping offered on a product',
  'free_shipping.rules_changed': 'Free shipping rules changed',
  'free_shipping.checkout_blocked': 'Checkout stopped: seller couldn’t cover free shipping',
  'settings.vehicle_limits_changed': 'IsleDash vehicle limits changed',
  'dispatch.driver_assigned': 'Driver assigned by hand',
  'shipping.report_exported': 'Shipping report exported',
  'shipment.exceeds_quote': 'Packages bigger than quoted',
  'shipment.package_override_approved': 'Oversized packages approved',
  'package.label_replaced': 'Package label replaced',
  'package.exception': 'Package held',
  'package.exception_resolved': 'Held package sorted',
  'package.cancelled': 'Package taken out of a shipment',
  'delivery.code_locked': 'Delivery code locked',
  'delivery.code_reset': 'Delivery code reset',
  'delivery.failed_disputed': 'Failed delivery disputed by the seller',
  'delivery.failed_settled': 'Failed delivery settled',
  'return.approved': 'Return approved',
  'return.declined': 'Return declined',
  'return.received': 'Return received and refunded',
  'dispatch.driver_unassigned': 'Job taken off a driver',
  'driver.suspended': 'Driver suspended',
  'driver.reactivated': 'Driver reactivated',
};

function detailOf(event) {
  const { metadata } = event;
  if (event.action === 'applicant.decision') return `${metadata.decision}${metadata.reason ? ` — ${metadata.reason}` : ''}`;
  if (event.action === 'kyc_document.renewal_decided') return `${metadata.kind}: ${metadata.decision}${metadata.reason ? ` — ${metadata.reason}` : ''}`;
  if (event.action.startsWith('kyc_document.')) return metadata.kind;
  if (event.action === 'user.sessions_revoked') return metadata.reason;
  if (event.action === 'settings.commission_changed') return `${metadata.beforePercent}% → ${metadata.afterPercent}%`;
  if (event.action === 'settings.card_fee_changed') return `${metadata.before} → ${metadata.after}`;
  if (event.action === 'settings.gateways_changed') {
    const on = (v) => (v ? 'on' : 'paused');
    return `Card payments ${on(metadata.after.paymentsEnabled)} · automatic payouts ${on(metadata.after.automatedPayoutsEnabled)}`;
  }
  if (event.action === 'payment.refunded') return `J$${Number(metadata.amountJmd).toLocaleString()} · ref ${metadata.reference}`;
  if (event.action === 'pay.report_exported') return `${event.targetId}: ${metadata.rows} rows`;
  if (event.action === 'pay.connection_tested') return metadata.results.map((r) => `${r.name}: ${r.ok ? 'OK' : 'failed'}`).join(' · ');
  if (event.action === 'payout_account.updated') return [metadata.method, metadata.bankName, metadata.accountNumber].filter(Boolean).join(' · ');
  if (event.action === 'payout.checked_with_wipay') return `${metadata.status}${metadata.wipayStatus !== undefined ? ` (WiPay ${metadata.wipayStatus})` : ''}`;
  if (event.action === 'settings.payout_timing_changed') {
    const span = (t) => `${t.minBusinessDays}–${t.maxBusinessDays} business days`;
    return `${span(metadata.before)} → ${span(metadata.after)}`;
  }
  if (event.action.startsWith('payout.') || event.action === 'ledger.platform_withdrawal_requested') {
    return [metadata.amountJmd && `J$${Number(metadata.amountJmd).toLocaleString()}`, metadata.reference && `ref ${metadata.reference}`, metadata.transactionId, metadata.note]
      .filter(Boolean)
      .join(' · ');
  }
  if (event.action === 'shipping.report_exported') return `${metadata.from} to ${metadata.to}: ${metadata.rows} rows`;
  if (event.action === 'shipment.exceeds_quote' || event.action === 'shipment.package_override_approved') return metadata.reason ?? '';
  if (event.action === 'delivery.code_reset') return metadata.reason ?? '';
  if (['dispatch.driver_unassigned', 'driver.suspended', 'driver.reactivated'].includes(event.action)) return metadata.reason ?? '';
  if (event.action === 'delivery.code_locked') return `${metadata.attempts} wrong tries`;
  if (event.action.startsWith('package.')) return [metadata.trackingNumber, metadata.reason, metadata.note].filter(Boolean).join(': ');
  if (event.action === 'dispatch.driver_assigned') return `Order #${event.targetId.slice(0, 8)} → driver ${metadata.driverId.slice(0, 8)}`;
  if (event.action === 'settings.vehicle_limits_changed') {
    const before = Object.fromEntries((metadata.before ?? []).map((v) => [v.vehicleType, v]));
    const changes = (metadata.after ?? [])
      .filter((v) => JSON.stringify(v) !== JSON.stringify(before[v.vehicleType]))
      .map((v) => `${v.label}: ${v.maxWeightLb} lb, ${v.maxLengthIn}×${v.maxWidthIn}×${v.maxHeightIn} in${v.refrigerated ? ', refrigerated' : ''}`);
    return changes.length ? changes.join('; ') : 'No change';
  }
  if (event.action === 'product.free_shipping_enabled') return `Agreed to the free shipping terms (version ${metadata.policyVersion})`;
  if (event.action === 'free_shipping.checkout_blocked') {
    return `${(metadata.products ?? []).join(', ')}: delivery J$${Number(metadata.vendorJmd).toLocaleString()}, earnings J$${Number(metadata.proceedsJmd).toLocaleString()}`;
  }
  if (event.action === 'free_shipping.rules_changed') return describeFreeShippingChange(metadata.before, metadata.after);
  if (event.action === 'settings.isledash_zones_changed') return `${describeZones(metadata.before)} → ${describeZones(metadata.after)}`;
  if (event.action === 'settings.isledash_rate_changed') {
    // Only what changed: "Per mile J$0 → J$60; Max fee none → J$2,500".
    const changes = Object.entries(ISLEDASH_FIELD_LABELS)
      .filter(([key]) => key in (metadata.after ?? {}) && sameValue(metadata.before?.[key]) !== sameValue(metadata.after[key]))
      .map(([key, [label, show]]) => `${label} ${show(metadata.before?.[key])} → ${show(metadata.after[key])}`);
    return changes.length ? changes.join('; ') : 'No change';
  }
  if (event.action === 'admin.created') return `${metadata.email} (by ${metadata.provisionedBy})`;
  return JSON.stringify(metadata);
}

// Only the free-shipping rules that changed: "Min order none → J$5,000".
const FREE_SHIPPING_LABELS = {
  freeShippingMethods: ['Methods', (v) => (v?.length ? v.join(', ') : 'none')],
  freeShippingParishes: ['Parishes', (v) => (v?.length ? v.join(', ') : 'all')],
  freeShippingMaxKm: ['Within', (v) => (v === null || v === undefined ? 'any distance' : `${Number(v)} km`)],
  freeShippingMinOrderJmd: ['Min order', (v) => jmd(v)],
  freeShippingMaxWeightLb: ['Up to', (v) => pounds(v)],
  freeShippingStartsAt: ['Starts', (v) => (v ? new Date(v).toLocaleDateString() : 'none')],
  freeShippingEndsAt: ['Ends', (v) => (v ? new Date(v).toLocaleDateString() : 'none')],
  freeShippingMaxFundedJmd: ['Most paid per delivery', (v) => jmd(v)],
};
function describeFreeShippingChange(before = {}, after = {}) {
  const changes = Object.entries(FREE_SHIPPING_LABELS)
    .filter(([key]) => JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null))
    .map(([key, [label, show]]) => `${label} ${show(before[key])} → ${show(after[key])}`);
  return changes.length ? changes.join('; ') : 'No change';
}

// "300", "300.00" and 300 are the same value; null and missing are "none".
const sameValue = (v) => (v === null || v === undefined ? 'none' : String(Number(v)));
const jmd = (v) => (v === null || v === undefined ? 'none' : `J$${Number(v).toLocaleString()}`);
const miles = (v) => (v === null || v === undefined ? 'none' : `${Number(v)} mi`);
const pct = (v) => (v === null || v === undefined ? '—' : `${v}%`);
const pounds = (v) => (v === null || v === undefined ? 'none' : `${Number(v)} lb`);
const km = (v) => (v === null || v === undefined ? 'none' : `${Number(v)} km`);
const onOff = (v) => (v === null || v === undefined ? '—' : v ? 'on' : 'off');
const ISLEDASH_FIELD_LABELS = {
  baseFeeJmd: ['Base fee', jmd],
  includedMiles: ['Included miles', miles],
  perMileJmd: ['Per mile', jmd],
  minFeeJmd: ['Min fee', jmd],
  maxFeeJmd: ['Max fee', jmd],
  maxMiles: ['Furthest delivery', miles],
  extraItemPercent: ['Extra item', pct],
  fallbackFeeJmd: ['Fallback fee', jmd],
  roadAdjustPercent: ['Road adjustment', pct],
  includedWeightLb: ['Included weight', pounds],
  perPoundJmd: ['Per pound', jmd],
  maxWeightLb: ['Max weight', pounds],
  // From 2026-12-01 distance is in km; the mile entries above stay for older log rows.
  includedKm: ['Included km', km],
  perKmJmd: ['Per km', jmd],
  maxKm: ['Furthest delivery', km],
  volumetricEnabled: ['Volumetric pricing', onOff],
  volumetricDivisor: ['Volumetric divisor', sameValue],
  driverSharePercent: ["Driver's share", pct],
  fragileSurchargeJmd: ['Fragile surcharge', jmd],
  refrigerationSurchargeJmd: ['Refrigerated surcharge', jmd],
  oversizedSurchargeJmd: ['Oversized surcharge', jmd],
  oversizedSideIn: ['Oversized over', (v) => (v === null || v === undefined ? 'none' : `${Number(v)} in`)],
  heavySurchargeJmd: ['Heavy surcharge', jmd],
  heavyPackageLb: ['Heavy over', pounds],
  ruralSurchargeJmd: ['Rural surcharge', jmd],
  fuelSurchargePercent: ['Fuel surcharge', pct],
  expressEnabled: ['Express', onOff],
  expressSurchargeJmd: ['Express surcharge', jmd],
};

// "Rural: Portland, St. Thomas; Not served: none; 2 parish fees"
function describeZones(z) {
  if (!z) return 'none';
  const list = (ps) => (ps.length ? ps.join(', ') : 'none');
  return `Rural: ${list(z.parishes.filter((p) => p.isRural).map((p) => p.parish))}; not served: ${list(
    z.parishes.filter((p) => !p.isleDashAvailable).map((p) => p.parish),
  )}; fees: ${z.rates.length ? z.rates.map((r) => `${r.parishA}↔${r.parishB} J$${Number(r.feeJmd).toLocaleString()}`).join(', ') : 'none'}`;
}

// The append-only record of privileged actions — who did what, to which
// record, when and from where.
// `category="finance"` narrows it to money-related actions (IsleVendor Pay's Audit Logs).
export default function AuditLogPanel({ category }) {
  const [filters, setFilters] = useState({ action: '', page: 1 });
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    setResult(null);
    setError(null);
    const params = new URLSearchParams({ page: filters.page });
    if (filters.action) params.set('action', filters.action);
    if (category) params.set('category', category);
    apiRequest(`/admin/audit-events?${params}`)
      .then(setResult)
      .catch((err) => setError(err.message));
  }, [filters, category]);

  useEffect(load, [load]);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h2 className="font-bold text-navy text-lg">{category === 'finance' ? 'Financial audit log' : 'Audit Log'}</h2>
        <select aria-label="Action" className={inputClass} value={filters.action} onChange={(e) => setFilters({ action: e.target.value, page: 1 })}>
          <option value="">All actions</option>
          {Object.entries(ACTIONS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <ListState rows={result?.events ?? null} error={error} onRetry={load} emptyMessage="Nothing recorded yet." />

      {result?.events.length > 0 && (
        <>
          <div className="card overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="table-header-row uppercase">
                <tr>
                  <th className="px-5 py-3">When</th>
                  <th className="px-5 py-3">Who</th>
                  <th className="px-5 py-3">Action</th>
                  <th className="px-5 py-3">Record</th>
                  <th className="px-5 py-3">Detail</th>
                  <th className="px-5 py-3">IP address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.events.map((event) => (
                  <tr key={event.id} className="hover:bg-surface transition align-top">
                    <td className="px-5 py-3 text-slate-500 whitespace-nowrap">{formatDateTime(event.createdAt)}</td>
                    <td className="px-5 py-3">
                      <p className="font-bold text-slate-900">{event.actor?.fullName ?? 'System'}</p>
                      {event.actor && <p className="text-slate-500">{event.actor.email}</p>}
                    </td>
                    <td className="px-5 py-3">{ACTIONS[event.action] ?? event.action}</td>
                    <td className="px-5 py-3">
                      {event.targetType} <span className="font-mono text-slate-500">#{event.targetId.slice(0, 8)}</span>
                    </td>
                    <td className="px-5 py-3 break-words max-w-xs">{detailOf(event)}</td>
                    <td className="px-5 py-3 font-mono text-slate-500">{event.ipAddress ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={result.page} pageSize={result.pageSize} total={result.total} onPage={(page) => setFilters((f) => ({ ...f, page }))} />
        </>
      )}
    </div>
  );
}
