import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Download } from 'lucide-react';
import { apiRequest } from '../../api/client.js';
import { useToast } from '../../context/ToastContext.jsx';
import { downloadCsv } from '../../lib/downloadCsv.js';
import { ReportTable, StatGrid, StatTile, isoDay, jmd } from './ReportParts.jsx';

const METHOD = { ISLEDASH: 'IsleDash', SELLER_DELIVERY: 'Your delivery', PICKUP: 'Pickup' };
const inputClass = 'bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-sm text-slate-900 focus:outline-none focus:border-secondary';

// The business's own shipping costs (GET /shipping/reports/:kind/:id): free
// shipping it paid, outside courier costs, what customers paid — by order
// and by product. Courier costs can be filled in here once the bill comes.
export default function ShippingReportCard({ kind, id }) {
  const { notify } = useToast();
  const [from, setFrom] = useState(isoDay(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)));
  const [to, setTo] = useState(isoDay(new Date()));
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null); // { orderId, courierName, cost }

  const query = `from=${from}&to=${to}`;
  const load = useCallback(() => {
    setError(null);
    apiRequest(`/shipping/reports/${kind}/${id}?${query}`)
      .then(setReport)
      .catch((err) => setError(err.message));
  }, [kind, id, query]);
  useEffect(load, [load]);

  async function exportCsv() {
    try {
      await downloadCsv(`/shipping/reports/${kind}/${id}?${query}&format=csv`, `shipping-${kind}.csv`);
    } catch (err) {
      notify(err.message);
    }
  }

  async function saveCost(e) {
    e.preventDefault();
    try {
      await apiRequest(`/dispatch/orders/${editing.orderId}/courier`, {
        method: 'PUT',
        body: { courierName: editing.courierName, courierCostJmd: editing.cost === '' ? null : Number(editing.cost) },
      });
      setEditing(null);
      load();
    } catch (err) {
      notify(err.message);
    }
  }

  const t = report?.totals;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="font-bold text-navy flex items-center gap-2">
            <BarChart3 className="w-4 h-4" /> Shipping costs
          </h3>
          <p className="text-xs text-slate-500">What delivery cost you, and what customers paid, for paid orders.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-slate-600">
            From
            <input type="date" className={`${inputClass} block mt-1`} value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="text-xs text-slate-600">
            To
            <input type="date" className={`${inputClass} block mt-1`} value={to} min={from} onChange={(e) => setTo(e.target.value)} />
          </label>
          <button type="button" onClick={exportCsv} className="flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-3 py-2 rounded-lg">
            <Download className="w-4 h-4" /> CSV
          </button>
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {!report && !error && <p className="text-sm text-slate-500">Loading…</p>}
      {report && (
        <>
          <StatGrid>
            <StatTile label="Shipping cost to you" value={jmd(t.shippingExpensesJmd)} note="Free shipping + courier costs" />
            <StatTile label="Free shipping you paid" value={jmd(t.freeShippingJmd)} note={`${t.freeShippingOrders} orders · ${jmd(t.isleDashDeductionsJmd)} by IsleDash`} />
            <StatTile label="Paid by customers" value={jmd(t.customerPaidJmd)} note={`${jmd(t.ownDeliveryIncomeJmd)} for your own delivery`} />
            <StatTile label="Outside couriers" value={jmd(t.courierCostJmd)} note={`${t.externalCourierShipments} shipments`} />
          </StatGrid>

          <ReportTable
            title="By product"
            rows={report.byProduct.map((p) => ({ ...p, key: p.productId }))}
            columns={[
              { key: 'title', label: 'Product' },
              { key: 'units', label: 'Units', align: 'right' },
              { key: 'youPaidJmd', label: 'You paid', align: 'right', render: (x) => jmd(x.youPaidJmd) },
              { key: 'customerPaidJmd', label: 'Customers paid', align: 'right', render: (x) => jmd(x.customerPaidJmd) },
            ]}
          />

          <ReportTable
            title="By order"
            rows={report.byOrder.map((o) => ({ ...o, key: o.orderId }))}
            columns={[
              { key: 'orderId', label: 'Order', render: (x) => <span className="font-mono">#{x.orderId.slice(0, 8)}</span> },
              { key: 'createdAt', label: 'Date', render: (x) => new Date(x.createdAt).toLocaleDateString() },
              { key: 'method', label: 'Delivery', render: (x) => `${METHOD[x.method] ?? x.method}${x.isExpress ? ' (express)' : ''}` },
              { key: 'feeJmd', label: 'Fee', align: 'right', render: (x) => jmd(x.feeJmd) },
              { key: 'customerPaidJmd', label: 'Customer paid', align: 'right', render: (x) => jmd(x.customerPaidJmd) },
              { key: 'youPaidJmd', label: 'You paid', align: 'right', render: (x) => jmd(x.youPaidJmd) },
              {
                key: 'courier',
                label: 'Courier cost',
                align: 'right',
                render: (x) =>
                  x.method !== 'SELLER_DELIVERY' || !x.courierName ? (
                    '—'
                  ) : editing?.orderId === x.orderId ? (
                    <form onSubmit={saveCost} className="flex justify-end gap-1">
                      <input type="number" min="0" step="1" autoFocus className={`${inputClass} w-24 py-0.5`} value={editing.cost} onChange={(e) => setEditing((ed) => ({ ...ed, cost: e.target.value }))} />
                      <button type="submit" className="font-bold text-primary">
                        Save
                      </button>
                    </form>
                  ) : (
                    <button type="button" onClick={() => setEditing({ orderId: x.orderId, courierName: x.courierName, cost: x.courierCostJmd ? String(Number(x.courierCostJmd)) : '' })} className="hover:underline">
                      {x.courierCostJmd ? jmd(x.courierCostJmd) : <span className="text-primary font-bold">Add</span>}
                    </button>
                  ),
              },
            ]}
          />
        </>
      )}
    </div>
  );
}
