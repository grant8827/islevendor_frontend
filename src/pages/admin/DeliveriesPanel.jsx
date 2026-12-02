import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../api/client.js';
import { useToast } from '../../context/ToastContext.jsx';
import OrderPackagesModal from './OrderPackagesModal.jsx';
import AssignDriverModal from './AssignDriverModal.jsx';
import { inputClass } from './adminFormat.js';

const VIEWS = [
  ['active', 'Active'],
  ['failed', 'Failed'],
  ['drivers', 'Drivers'],
  ['returns', 'Returns'],
];
const STATUS = { READY_FOR_PICKUP: 'Waiting for pickup', PICKED_UP: 'Out for delivery', DELIVERY_FAILED: 'Failed', RETURNED: 'Back at the seller' };
const RETURN_STATUS = { REQUESTED: 'Waiting for the seller', APPROVED: 'Approved', DECLINED: 'Declined', RECEIVED: 'Refunded', CANCELLED: 'Cancelled' };
const when = (d) => (d ? new Date(d).toLocaleString('en-JM', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—');

/**
 * Admin → Deliveries (backend-node modules/admin/deliveries.routes.ts):
 * what's moving now, failed ones, the drivers, and every return. Taking a
 * job off a driver, and suspending or reactivating one, need a reason that
 * goes in the audit log.
 */
export default function DeliveriesPanel() {
  const [view, setView] = useState('active');
  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-bold text-navy text-lg">Deliveries</h2>
        <p className="text-xs text-slate-500">IsleDash deliveries in motion, drivers and returns. Disputed failed deliveries are under Disputes.</p>
      </div>
      <div className="flex gap-2">
        {VIEWS.map(([v, l]) => (
          <button key={v} type="button" onClick={() => setView(v)} className={`text-xs font-bold px-3 py-1.5 rounded-lg border ${view === v ? 'bg-navy text-white border-navy' : 'bg-white text-slate-600 border-slate-300'}`}>
            {l}
          </button>
        ))}
      </div>
      {(view === 'active' || view === 'failed') && <DeliveryList key={view} view={view} />}
      {view === 'drivers' && <Drivers />}
      {view === 'returns' && <Returns />}
    </div>
  );
}

/** A reason prompt shared by the overrides. */
function ReasonForm({ title, onCancel, onSubmit }) {
  const [reason, setReason] = useState('');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(reason);
      }}
      className="border border-slate-300 rounded-lg p-3 space-y-2 text-xs bg-white"
    >
      <p className="font-bold">{title}</p>
      <input autoFocus required minLength={5} maxLength={500} placeholder="Reason (kept in the audit log)" className={`${inputClass} w-full`} value={reason} onChange={(e) => setReason(e.target.value)} />
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={onCancel} className="font-bold text-slate-600 px-3 py-1.5">
          Cancel
        </button>
        <button type="submit" className="btn-primary font-bold px-3 py-1.5 rounded-lg">
          Confirm
        </button>
      </div>
    </form>
  );
}

function DeliveryList({ view }) {
  const { notify } = useToast();
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState('');
  const [packagesOf, setPackagesOf] = useState(null);
  const [assigning, setAssigning] = useState(null);
  const [unassigning, setUnassigning] = useState(null);

  const load = useCallback(() => {
    apiRequest(`/admin/deliveries?view=${view}${q ? `&q=${encodeURIComponent(q)}` : ''}`)
      .then((r) => setRows(r.orders))
      .catch((err) => notify(err.message));
  }, [view, q, notify]);
  useEffect(load, [load]);

  async function unassign(order, reason) {
    try {
      await apiRequest(`/admin/orders/${order.id}/unassign`, { method: 'POST', body: { reason } });
      notify('Taken off the driver — it’s back on the job board.');
      setUnassigning(null);
      load();
    } catch (err) {
      notify(err.message);
    }
  }

  return (
    <div className="space-y-3">
      <input type="search" placeholder="Shipment, driver or customer" className={`${inputClass} w-72`} value={q} onChange={(e) => setQ(e.target.value)} />
      {!rows && <p className="text-sm text-slate-500">Loading…</p>}
      {rows?.length === 0 && <p className="text-sm text-slate-500">Nothing here.</p>}
      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="table-header-row uppercase">
            <tr>
              <th className="px-4 py-2 text-left">Shipment</th>
              <th className="px-4 py-2 text-left">From → to</th>
              <th className="px-4 py-2 text-left">Status</th>
              <th className="px-4 py-2 text-left">Driver</th>
              <th className="px-4 py-2 text-left">Packages</th>
              <th className="px-4 py-2 text-left">Latest</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows?.map((o) => (
              <tr key={o.id} className="align-top">
                <td className="px-4 py-2 font-mono">
                  {o.shipmentNumber ?? `#${o.id.slice(0, 8)}`}
                  {o.returnOfOrderId && <p className="font-sans text-sky-700 font-bold">Return pickup</p>}
                  {o.isExpress && <p className="font-sans text-amber-700 font-bold">Express</p>}
                </td>
                <td className="px-4 py-2">
                  {o.shop?.shopName ?? o.warehouse?.name} → {o.customer.fullName}
                  {o.deliveryParish && <p className="text-slate-500">{o.deliveryParish}</p>}
                </td>
                <td className="px-4 py-2">
                  {STATUS[o.status] ?? o.status}
                  {o.pickupWindowStart && o.status === 'READY_FOR_PICKUP' && <p className="text-slate-500">window {when(o.pickupWindowStart)}</p>}
                  {o.deliveryCodeLockedAt && <p className="text-red-700 font-bold">Code locked</p>}
                  {o.deliveryAttempts > 0 && <p className="text-slate-500">{o.deliveryAttempts} attempt(s)</p>}
                </td>
                <td className="px-4 py-2">
                  {o.driver ? (
                    <>
                      {o.driver.fullName}
                      <p className="text-slate-500">{o.driver.phoneNumber}</p>
                    </>
                  ) : (
                    <span className="text-amber-700">Unassigned</span>
                  )}
                </td>
                <td className="px-4 py-2">{o.packageCount ? `${o.packagesScanned}/${o.packageCount} scanned` : '—'}</td>
                <td className="px-4 py-2 text-slate-600 max-w-[14rem]">
                  {o.lastEvent?.note}
                  <p className="text-slate-400">{when(o.lastEvent?.createdAt)}</p>
                </td>
                <td className="px-4 py-2 whitespace-nowrap space-x-2">
                  <button type="button" onClick={() => setPackagesOf(o)} className="font-bold text-primary hover:underline">
                    Details
                  </button>
                  {o.status === 'READY_FOR_PICKUP' &&
                    (o.driver ? (
                      <button type="button" onClick={() => setUnassigning(o)} className="font-bold text-slate-600 hover:underline">
                        Take off driver
                      </button>
                    ) : (
                      <button type="button" onClick={() => setAssigning(o)} className="font-bold text-primary hover:underline">
                        Assign
                      </button>
                    ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {unassigning && <ReasonForm title={`Take ${unassigning.shipmentNumber ?? 'this job'} off ${unassigning.driver.fullName}?`} onCancel={() => setUnassigning(null)} onSubmit={(r) => unassign(unassigning, r)} />}
      {packagesOf && (
        <OrderPackagesModal
          order={packagesOf}
          onClose={() => {
            setPackagesOf(null);
            load();
          }}
        />
      )}
      {assigning && (
        <AssignDriverModal
          order={assigning}
          onClose={() => setAssigning(null)}
          onAssigned={() => {
            setAssigning(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function Drivers() {
  const { notify } = useToast();
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [acting, setActing] = useState(null); // { driver, kind: 'suspend' | 'reactivate' }

  const load = useCallback(() => {
    const p = new URLSearchParams({ ...(q && { q }), ...(status && { status }) });
    apiRequest(`/admin/drivers?${p}`)
      .then((r) => setRows(r.drivers))
      .catch((err) => notify(err.message));
  }, [q, status, notify]);
  useEffect(load, [load]);

  async function act(reason) {
    try {
      const r = await apiRequest(`/admin/drivers/${acting.driver.userId}/${acting.kind}`, { method: 'POST', body: { reason } });
      notify(acting.kind === 'suspend' ? `Suspended${r.releasedJobs ? ` — ${r.releasedJobs} job(s) back on the board` : ''}.` : 'Reactivated.');
      setActing(null);
      load();
    } catch (err) {
      notify(err.message);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <input type="search" placeholder="Name, email or phone" className={`${inputClass} w-64`} value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Driver status">
          <option value="">All drivers</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>
      </div>
      {acting && <ReasonForm title={acting.kind === 'suspend' ? `Suspend ${acting.driver.user.fullName}? Jobs they haven’t collected go back to the board; deliveries in hand can be finished.` : `Reactivate ${acting.driver.user.fullName}?`} onCancel={() => setActing(null)} onSubmit={act} />}
      {!rows && <p className="text-sm text-slate-500">Loading…</p>}
      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="table-header-row uppercase">
            <tr>
              <th className="px-4 py-2 text-left">Driver</th>
              <th className="px-4 py-2 text-left">Status</th>
              <th className="px-4 py-2 text-left">Vehicle</th>
              <th className="px-4 py-2 text-left">In hand</th>
              <th className="px-4 py-2 text-left">Delivered</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows?.map((dr) => (
              <tr key={dr.userId} className="align-top">
                <td className="px-4 py-2">
                  <p className="font-bold text-slate-900">{dr.user.fullName}</p>
                  <p className="text-slate-500">{[dr.referenceId, dr.user.phoneNumber, dr.user.email].filter(Boolean).join(' · ')}</p>
                </td>
                <td className="px-4 py-2">
                  {dr.suspendedAt ? (
                    <span className="text-red-700 font-bold" title={dr.suspendedReason ?? ''}>
                      Suspended
                    </span>
                  ) : (
                    <span>{dr.applicantStatus.replaceAll('_', ' ').toLowerCase()}</span>
                  )}
                  {dr.isOnline && <p className="text-emerald-600">online</p>}
                  {dr.suspendedReason && <p className="text-slate-500">{dr.suspendedReason}</p>}
                </td>
                <td className="px-4 py-2">{[dr.vehicleType?.replaceAll('_', ' ').toLowerCase(), dr.licensePlate].filter(Boolean).join(' · ') || '—'}</td>
                <td className="px-4 py-2">{dr.deliveriesInHand}</td>
                <td className="px-4 py-2">{dr.delivered}</td>
                <td className="px-4 py-2 whitespace-nowrap">
                  <button type="button" onClick={() => setActing({ driver: dr, kind: dr.suspendedAt ? 'reactivate' : 'suspend' })} className={`font-bold hover:underline ${dr.suspendedAt ? 'text-primary' : 'text-red-700'}`}>
                    {dr.suspendedAt ? 'Reactivate' : 'Suspend'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Returns() {
  const { notify } = useToast();
  const [rows, setRows] = useState(null);
  const [status, setStatus] = useState('');
  useEffect(() => {
    apiRequest(`/admin/returns${status ? `?status=${status}` : ''}`)
      .then((r) => setRows(r.returns))
      .catch((err) => notify(err.message));
  }, [status, notify]);
  return (
    <div className="space-y-3">
      <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Return status">
        <option value="">All returns</option>
        {Object.entries(RETURN_STATUS).map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
      {!rows && <p className="text-sm text-slate-500">Loading…</p>}
      {rows?.length === 0 && <p className="text-sm text-slate-500">No returns.</p>}
      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="table-header-row uppercase">
            <tr>
              <th className="px-4 py-2 text-left">Order</th>
              <th className="px-4 py-2 text-left">Customer → seller</th>
              <th className="px-4 py-2 text-left">Reason</th>
              <th className="px-4 py-2 text-left">Status</th>
              <th className="px-4 py-2 text-left">How</th>
              <th className="px-4 py-2 text-left">Asked</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows?.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-2 font-mono">{r.order.shipmentNumber ?? `#${r.order.id.slice(0, 8)}`}</td>
                <td className="px-4 py-2">
                  {r.customer.fullName} → {r.order.shop?.shopName ?? r.order.warehouse?.name}
                </td>
                <td className="px-4 py-2">
                  {r.reason.replaceAll('_', ' ').toLowerCase()}
                  {r.note && <p className="text-slate-500">“{r.note}”</p>}
                </td>
                <td className="px-4 py-2">
                  {RETURN_STATUS[r.status]}
                  {r.refundJmd && <p className="text-emerald-700">J${Number(r.refundJmd).toLocaleString()}</p>}
                  {r.declineReason && <p className="text-slate-500">{r.declineReason}</p>}
                </td>
                <td className="px-4 py-2">
                  {r.method === 'ISLEDASH_PICKUP' ? `IsleDash pickup${r.order.returnTrips[0] ? ` (${r.order.returnTrips[0].status.replaceAll('_', ' ').toLowerCase()})` : ''}` : 'Drop-off'}
                </td>
                <td className="px-4 py-2">{when(r.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
