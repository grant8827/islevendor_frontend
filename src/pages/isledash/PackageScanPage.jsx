import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MapPin, PackageCheck, Phone, ScanLine, TriangleAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { apiRequest } from '../../api/client.js';
import OpenInMaps from '../../components/OpenInMaps.jsx';

// Where a package label's QR code points (lib/printPackageLabels.js): the
// driver's phone camera opens /isledash/p/<code>, and this page records the
// scan (POST /dispatch/scan). The server works out whether it's a pickup or
// a delivery scan from where the package is, and checks the driver may
// scan it. Once every package of the order is scanned at the seller, the
// driver confirms the pickup here.

/** The phone's location, if it gives one quickly; scans work without it. */
function currentPosition() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude }),
      () => resolve(null),
      { timeout: 4000, maximumAge: 60_000 },
    );
  });
}

const newEventId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export default function PackageScanPage() {
  const { code } = useParams();
  const { user } = useAuth();
  const [state, setState] = useState({ status: 'loading' });
  // One id per scan, kept across a retry so it can't count twice.
  const eventId = useRef(newEventId());

  const submit = useCallback(async () => {
    setState({ status: 'loading' });
    const position = await currentPosition();
    try {
      const result = await apiRequest('/dispatch/scan', {
        method: 'POST',
        body: { code, clientEventId: eventId.current, scannedAt: new Date().toISOString(), ...(position ?? {}) },
      });
      setState({ status: 'done', result });
    } catch (err) {
      setState({ status: 'error', error: err.message });
    }
  }, [code]);

  useEffect(() => {
    if (user?.role === 'DRIVER') submit();
  }, [user?.role, submit]);

  async function confirmPickup() {
    const orderId = state.result.order.id;
    setState((s) => ({ ...s, confirming: true }));
    try {
      const order = await apiRequest(`/dispatch/orders/${orderId}/confirm-pickup`, { method: 'POST' });
      setState({ status: 'picked-up', order, count: state.result.progress.total });
    } catch (err) {
      setState((s) => ({ ...s, confirming: false, confirmError: err.message }));
    }
  }

  if (user.role !== 'DRIVER') {
    return (
      <Shell>
        <h1 className="font-bold text-navy text-lg mb-2">This is an IsleDash package label</h1>
        <p className="text-sm text-slate-500 mb-4">Only the delivery driver can scan it. To follow a delivery, open your order.</p>
        <Link to="/dashboard" className="text-primary hover:underline text-sm font-bold">
          Go to your account
        </Link>
      </Shell>
    );
  }

  if (state.status === 'loading') return <Shell><p className="text-sm text-slate-500">Checking the label…</p></Shell>;

  if (state.status === 'error') {
    return (
      <Shell>
        <TriangleAlert className="w-8 h-8 text-red-500 mx-auto mb-3" />
        <p className="text-sm font-bold text-slate-900 mb-1">Scan not accepted</p>
        <p className="text-xs text-slate-500 mb-4">{state.error}</p>
        <button type="button" onClick={submit} className="btn-primary text-xs font-bold px-4 py-2.5 rounded-lg">
          Try again
        </button>
        <Back />
      </Shell>
    );
  }

  if (state.status === 'picked-up') {
    return (
      <Shell>
        <PackageCheck className="w-8 h-8 text-primary mx-auto mb-3" />
        <p className="text-sm font-bold text-slate-900 mb-1">Picked up — {state.count} {state.count === 1 ? 'package' : 'packages'}</p>
        <p className="text-xs text-slate-500 mb-4">Scan each one again when you hand it over.</p>
        <Recipient order={state.order} />
        <Back />
      </Shell>
    );
  }

  const { result } = state;
  const { progress } = result;
  const pickup = result.scanType === 'PICKUP';
  const allIn = progress.scanned === progress.total;
  return (
    <Shell>
      <ScanLine className="w-8 h-8 text-primary mx-auto mb-3" />
      <p className="text-sm font-bold text-slate-900 mb-1">
        {result.result === 'DUPLICATE' ? 'Already scanned' : pickup ? 'Package scanned for pickup' : 'Package scanned at the door'}
      </p>
      <p className="font-mono text-sm text-slate-700">{result.package.trackingNumber}</p>
      <p className="text-xs text-slate-500 mb-4">
        {progress.scanned} of {progress.total} {pickup ? 'collected' : 'scanned at the door'}
        {!allIn && ' — scan the next label'}
      </p>
      {pickup && allIn && (
        <>
          <button type="button" disabled={state.confirming} onClick={confirmPickup} className="w-full btn-primary text-sm font-bold py-3 rounded-lg disabled:opacity-50 mb-2">
            Confirm pickup of {progress.total} {progress.total === 1 ? 'package' : 'packages'}
          </button>
          {state.confirmError && <p className="text-xs text-red-600 mb-2">{state.confirmError}</p>}
        </>
      )}
      {!pickup && allIn && <p className="text-xs font-bold text-emerald-700 mb-2">Every package scanned. Go to Delivery and tap Hand over for the customer’s code and signature.</p>}
      <Recipient order={result.order} />
      <Back />
    </Shell>
  );
}

function Shell({ children }) {
  return (
    <div className="min-h-screen bg-surface flex items-center justify-center p-6">
      <div className="bg-white border border-slate-200 shadow-sm rounded-2xl w-full max-w-sm p-6 text-center">{children}</div>
    </div>
  );
}

function Back() {
  return (
    <Link to="/isledash" className="block mt-5 text-primary hover:underline text-sm font-bold">
      Back to Delivery
    </Link>
  );
}

function Recipient({ order }) {
  if (!order) return null;
  return (
    <div className="text-left space-y-2 bg-surface rounded-lg p-4 text-sm">
      <p className="text-slate-700 font-bold">{order.customer?.fullName}</p>
      <p className="flex items-center gap-1.5 text-slate-500 text-xs">
        <MapPin className="w-3.5 h-3.5 shrink-0" /> {order.deliveryAddress}
      </p>
      <OpenInMaps order={order} className="text-xs" />
      <p className="flex items-center gap-1.5 text-slate-500 text-xs">
        <Phone className="w-3.5 h-3.5 shrink-0" /> {order.customer?.phoneNumber}
      </p>
    </div>
  );
}
