import { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { apiRequest } from '../../api/client.js';
import { useToast } from '../../context/ToastContext.jsx';
import { downloadCsv } from '../../lib/downloadCsv.js';
import { ReportTable, StatGrid, StatTile, isoDay, jmd } from '../../components/dashboard/ReportParts.jsx';
import { humanize, inputClass } from './adminFormat.js';

const PARISHES = ['Kingston', 'St. Andrew', 'St. Catherine', 'Clarendon', 'Manchester', 'St. Elizabeth', 'Westmoreland', 'Hanover', 'St. James', 'Trelawny', 'St. Ann', 'St. Mary', 'Portland', 'St. Thomas'];
const STATUSES = ['PACKING', 'READY_FOR_PICKUP', 'PICKED_UP', 'DELIVERED', 'DELIVERY_FAILED', 'RETURNED', 'AWAITING_PAYMENT', 'CANCELLED', 'REFUNDED'];
const METHODS = [
  ['ISLEDASH', 'IsleDash'],
  ['SELLER_DELIVERY', 'Seller’s own delivery'],
  ['PICKUP', 'Pickup'],
];
const VEHICLES = { MOTORCYCLE: 'Motorbike', SEDAN: 'Sedan', WAGON: 'Wagon', SUV: 'SUV', CARGO_VAN: 'Van', BOX_TRUCK: 'Truck', PICKUP_TRUCK: 'Pickup truck', REFRIGERATED_VAN: 'Refrigerated vehicle', UNKNOWN: 'Not on file' };
const percent = (v) => (v === null ? '—' : `${v}%`);

// Admin → Shipping: what deliveries cost and who paid, for any period
// (backend: lib/shippingReports.ts). Filters narrow every figure; the CSV is
// one row per order and is recorded in the audit log.
export default function ShippingReportsPanel() {
  const { notify } = useToast();
  const [filters, setFilters] = useState({
    from: isoDay(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)),
    to: isoDay(new Date()),
    parish: '',
    method: '',
    status: '',
    vendor: '',
  });
  const [report, setReport] = useState(null);
  const [vendors, setVendors] = useState([]);
  const [error, setError] = useState(null);
  const [downloading, setDownloading] = useState(false);

  const params = useCallback(() => {
    const p = new URLSearchParams({ from: filters.from, to: filters.to });
    for (const k of ['parish', 'method', 'status']) if (filters[k]) p.set(k, filters[k]);
    if (filters.vendor) {
      const [kind, id] = filters.vendor.split(':');
      p.set(kind === 'shop' ? 'shopId' : 'warehouseId', id);
    }
    return p;
  }, [filters]);

  useEffect(() => {
    setError(null);
    setReport(null);
    apiRequest(`/admin/reports/shipping?${params()}`)
      .then((r) => {
        setReport(r);
        // Keep the vendor list from the unfiltered view, so a choice doesn't hide the rest.
        if (!filters.vendor) setVendors(r.byVendor.map((v) => ({ key: `${v.kind}:${v.id}`, name: v.name })));
      })
      .catch((err) => setError(err.message));
  }, [params, filters.vendor]);

  async function exportCsv() {
    setDownloading(true);
    try {
      await downloadCsv(`/admin/reports/shipping?${params()}&format=csv`, 'islevendor-shipping.csv');
    } catch (err) {
      notify(err.message);
    } finally {
      setDownloading(false);
    }
  }

  const set = (field) => (e) => setFilters((f) => ({ ...f, [field]: e.target.value }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-bold text-navy text-lg">Shipping</h2>
          <p className="text-xs text-slate-500">Deliveries, who paid for them, and what drivers and IsleVendor earned.</p>
        </div>
        <button type="button" onClick={exportCsv} disabled={downloading} className="flex items-center gap-1.5 btn-primary text-xs font-bold px-4 py-2.5 rounded-lg disabled:opacity-40">
          <Download className="w-4 h-4" /> {downloading ? 'Preparing…' : 'Export CSV'}
        </button>
      </div>

      <div className="flex flex-wrap gap-2 items-end">
        <label className="text-xs text-slate-600">
          From
          <input type="date" className={`${inputClass} block mt-1`} value={filters.from} max={filters.to} onChange={set('from')} />
        </label>
        <label className="text-xs text-slate-600">
          To
          <input type="date" className={`${inputClass} block mt-1`} value={filters.to} min={filters.from} onChange={set('to')} />
        </label>
        <select aria-label="Seller" className={inputClass} value={filters.vendor} onChange={set('vendor')}>
          <option value="">All sellers</option>
          {vendors.map((v) => (
            <option key={v.key} value={v.key}>
              {v.name}
            </option>
          ))}
        </select>
        <select aria-label="Parish" className={inputClass} value={filters.parish} onChange={set('parish')}>
          <option value="">All parishes</option>
          {PARISHES.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        <select aria-label="Delivery method" className={inputClass} value={filters.method} onChange={set('method')}>
          <option value="">All methods</option>
          {METHODS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <select aria-label="Status" className={inputClass} value={filters.status} onChange={set('status')}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {humanize(s)}
            </option>
          ))}
        </select>
      </div>

      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      {!report && !error && <p className="text-sm text-slate-500">Loading…</p>}
      {report && <Report report={report} />}
    </div>
  );
}

function Report({ report: r }) {
  const m = r.money;
  return (
    <div className="space-y-5">
      <StatGrid>
        <StatTile label="Shipping revenue" value={jmd(m.shippingRevenueJmd)} note={`${r.counts.shipments} deliveries`} />
        <StatTile label="Paid by customers" value={jmd(m.customerPaidJmd)} />
        <StatTile label="Paid by sellers (free shipping)" value={jmd(m.vendorFundedJmd)} note={`${r.counts.freeShipping} orders`} />
        <StatTile label="Paid by IsleVendor" value={jmd(m.platformFundedJmd)} />
        <StatTile label="Driver earnings" value={jmd(m.driverEarningsJmd)} note={`${jmd(m.driverEarnedJmd)} earned on delivery`} />
        <StatTile label="Owed to drivers" value={jmd(m.outstandingDriverJmd)} note="Held for deliveries not yet made" />
        <StatTile label="IsleVendor’s share of IsleDash" value={jmd(m.platformCommissionJmd)} />
        <StatTile label="Sellers’ own delivery fees" value={jmd(m.sellerDeliveryFeesJmd)} note={`${r.counts.externalCourier} by outside courier`} />
      </StatGrid>

      <StatGrid>
        <StatTile label="Waiting to go out" value={r.counts.pending} />
        <StatTile label="Out for delivery" value={r.counts.active} note={`${r.counts.availableDriversNow} drivers online now`} />
        <StatTile label="Delivered" value={r.counts.delivered} note={`${percent(r.rates.completionPercent)} of finished deliveries`} />
        <StatTile label="Failed or returned" value={r.counts.failed + r.counts.returned} note={`${percent(r.rates.failedPercent)} of finished deliveries`} />
        <StatTile label="Average delivery fee" value={jmd(r.averages.feeJmd)} />
        <StatTile label="Average weight" value={r.averages.weightLb ? `${r.averages.weightLb} lb` : '—'} />
        <StatTile label="Average distance" value={r.averages.distanceKm ? `${r.averages.distanceKm} km` : '—'} />
        <StatTile label="Average paid-to-door time" value={r.averages.deliveryHours ? `${r.averages.deliveryHours} h` : '—'} note={`${r.counts.refunded} refunded · ${r.counts.cancelled} cancelled`} />
      </StatGrid>

      <Reconciliation rec={r.reconciliation} />

      <div className="grid lg:grid-cols-2 gap-4">
        <ReportTable
          title="By parish"
          rows={r.byParish}
          columns={[
            { key: 'parish', label: 'Parish' },
            { key: 'orders', label: 'Orders', align: 'right' },
            { key: 'feeJmd', label: 'Shipping', align: 'right', render: (x) => jmd(x.feeJmd) },
            { key: 'averageFeeJmd', label: 'Average', align: 'right', render: (x) => jmd(x.averageFeeJmd) },
            { key: 'vendorJmd', label: 'Seller-paid', align: 'right', render: (x) => jmd(x.vendorJmd) },
          ]}
        />
        <ReportTable
          title="By vehicle"
          rows={r.byVehicle}
          empty="No IsleDash deliveries with a driver in this period."
          columns={[
            { key: 'vehicleType', label: 'Vehicle', render: (x) => VEHICLES[x.vehicleType] ?? x.vehicleType },
            { key: 'orders', label: 'Deliveries', align: 'right' },
            { key: 'feeJmd', label: 'Shipping', align: 'right', render: (x) => jmd(x.feeJmd) },
            { key: 'driverJmd', label: 'To drivers', align: 'right', render: (x) => jmd(x.driverJmd) },
            { key: 'averageWeightLb', label: 'Avg weight', align: 'right', render: (x) => (x.averageWeightLb ? `${x.averageWeightLb} lb` : '—') },
          ]}
        />
        <ReportTable
          title="By delivery method"
          rows={r.byMethod}
          columns={[
            { key: 'method', label: 'Method', render: (x) => METHODS.find(([v]) => v === x.method)?.[1] ?? x.method },
            { key: 'orders', label: 'Orders', align: 'right' },
            { key: 'express', label: 'Express', align: 'right' },
            { key: 'feeJmd', label: 'Shipping', align: 'right', render: (x) => jmd(x.feeJmd) },
            { key: 'customerJmd', label: 'Customer-paid', align: 'right', render: (x) => jmd(x.customerJmd) },
          ]}
        />
        <ReportTable
          title="Sellers: free shipping and estimated net"
          rows={r.byVendor}
          columns={[
            { key: 'name', label: 'Seller' },
            { key: 'orders', label: 'Orders', align: 'right' },
            { key: 'vendorFundedJmd', label: 'Free shipping paid', align: 'right', render: (x) => jmd(x.vendorFundedJmd) },
            { key: 'courierCostJmd', label: 'Courier costs', align: 'right', render: (x) => jmd(x.courierCostJmd) },
            { key: 'estimatedNetJmd', label: 'Est. net', align: 'right', render: (x) => jmd(x.estimatedNetJmd) },
          ]}
        />
      </div>
      <p className="text-[11px] text-slate-400">
        Money counts paid orders that weren’t refunded. “Est. net” is a seller’s earnings less free shipping and courier costs they recorded — a guide, before card fees.
      </p>
    </div>
  );
}

function Reconciliation({ rec }) {
  const ok = rec.mismatchCount === 0;
  return (
    <div className="bg-white border border-slate-200 shadow-sm rounded-xl p-4 text-xs text-slate-700 space-y-1">
      <h3 className="font-bold text-navy text-sm">Driver pay check</h3>
      <p>
        {rec.checked} delivered IsleDash {rec.checked === 1 ? 'order' : 'orders'}: drivers were owed {jmd(rec.expectedJmd)} and the ledger shows {jmd(rec.paidJmd)} paid.{' '}
        <strong>{ok ? 'All match.' : `${rec.mismatchCount} don’t match.`}</strong>
      </p>
      {rec.note && <p className="text-amber-800">{rec.note}</p>}
      {!ok && (
        <ul className="list-disc pl-4 font-mono">
          {rec.mismatches.map((x) => (
            <li key={x.orderId}>
              #{x.orderId.slice(0, 8)}: owed {jmd(x.expectedJmd)}, paid {jmd(x.paidJmd)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
