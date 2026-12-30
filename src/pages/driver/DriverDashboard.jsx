import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Car, LayoutDashboard, MessageSquare, Package, Truck, UserRound, Wallet } from 'lucide-react';
import MessagesPanel from '../../components/messages/MessagesPanel.jsx';
import useOrderMessagesUnread from '../../components/messages/useOrderMessagesUnread.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { apiRequest } from '../../api/client.js';
import { getDocumentAlerts } from '../../api/drivers.js';
import DashboardTopBar from '../../components/dashboard/DashboardTopBar.jsx';
import DashboardSidebar from '../../components/dashboard/DashboardSidebar.jsx';
import ApprovalBanner from '../../components/dashboard/ApprovalBanner.jsx';
import ApplyToDeliverPanel from './ApplyToDeliverPanel.jsx';
import DriverInboxPanel from './DriverInboxPanel.jsx';
import { getSocket } from '../../lib/socket.js';
import DeliveryPanel from './DeliveryPanel.jsx';
import VehiclePanel from './VehiclePanel.jsx';
import DocumentExpiryAlertModal from './DocumentExpiryAlertModal.jsx';
import OfflineNoticeModal from './OfflineNoticeModal.jsx';
import ProfilePanel from '../../components/dashboard/ProfilePanel.jsx';
import PayoutsPanel from '../../components/dashboard/PayoutsPanel.jsx';
import isleDashLogo from '../../assets/isledash-logo.png';

// `to: '/isledash'` keeps the logo click inside IsleDash's own isolated app
// shell instead of the default DashboardTopBar behavior of linking to "/"
// (the marketplace home) — a driver in IsleDash should never land back on
// the marketplace by clicking their own logo.
const ISLEDASH_LOGO = { src: isleDashLogo, alt: 'IsleDash', to: '/isledash' };

export default function DriverDashboard() {
  const unreadOrderMessages = useOrderMessagesUnread();
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [applications, setApplications] = useState([]);
  const [documentAlerts, setDocumentAlerts] = useState([]);
  const [showOffline, setShowOffline] = useState(false);
  // Set by the offline popup's "Go online": DeliveryPanel switches on once it opens.
  const [goOnlineRequest, setGoOnlineRequest] = useState(false);

  const loadApplications = useCallback(() => {
    if (!user.driverProfile) return;
    apiRequest('/delivery-applications/mine').then(setApplications);
  }, [user.driverProfile]);

  useEffect(loadApplications, [loadApplications]);

  // A business's message (interview invite, question, decision) updates the
  // Messages badge without a refresh.
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return undefined;
    socket.on('APPLICATION_MESSAGE', loadApplications);
    return () => socket.off('APPLICATION_MESSAGE', loadApplications);
  }, [loadApplications]);

  // Popup on login: any of the driver's own KYC documents expired or
  // expiring within 7 days (see GET /drivers/me/document-alerts). Runs once
  // per dashboard mount — i.e. effectively once per login session, since
  // switching tabs below doesn't unmount this component.
  useEffect(() => {
    if (!user.driverProfile) return;
    getDocumentAlerts()
      .then(({ alerts }) => setDocumentAlerts(alerts))
      .catch(() => {}); // non-critical — a failed check just means no popup this session
  }, [user.driverProfile]);

  // Popup on login when the driver is offline: no jobs until they go online.
  // Same once-per-dashboard-mount timing as the document popup above.
  useEffect(() => {
    if (!user.driverProfile) return;
    apiRequest('/driver/summary')
      .then((s) => setShowOffline(!s.isOnline && !s.suspended))
      .catch(() => {});
  }, [user.driverProfile]);

  // Registered as DRIVER but hasn't gone through the courier onboarding
  // wizard yet (see DriverProfile — only /join/driver creates one) — same
  // "create your X first" gate as the warehouse/shop dashboards.
  if (!user.driverProfile) {
    return (
      <div className="min-h-screen bg-surface">
        <DashboardTopBar title="Driver Portal" logo={ISLEDASH_LOGO} />
        <div className="p-8 max-w-md">
          <Truck className="w-8 h-8 text-primary mb-3" />
          <h2 className="font-bold text-navy text-lg mb-2">Finish your driver application</h2>
          <p className="text-sm text-slate-500 mb-5">
            Complete the courier onboarding form before you can apply to deliver for a warehouse or store.
          </p>
          <Link
            to="/join/driver"
            className="inline-block btn-primary font-bold text-sm px-5 py-2.5 rounded-lg transition"
          >
            Complete Driver Application
          </Link>
        </div>
      </div>
    );
  }

  const items = [
    { key: 'overview', label: 'Overview', icon: LayoutDashboard },
    { key: 'apply', label: 'Apply to Deliver', icon: Truck, badge: applications.filter((a) => a.status === 'PENDING').length },
    { key: 'messages', label: 'Messages', icon: MessageSquare, badge: unreadOrderMessages + applications.reduce((n, a) => n + (a.unreadMessages ?? 0), 0) },
    { key: 'delivery', label: 'Delivery', icon: Package },
    { key: 'vehicle', label: 'Vehicle', icon: Car },
    { key: 'payouts', label: 'Payouts', icon: Wallet },
    { key: 'profile', label: 'Profile', icon: UserRound, bottom: true },
  ];

  const approvedCount = applications.filter((a) => a.status === 'APPROVED').length;

  return (
    <div className="min-h-screen bg-surface flex flex-col">
      <DashboardTopBar title="Driver Portal" logo={ISLEDASH_LOGO} />
      <div className="flex flex-1">
        <DashboardSidebar items={items} active={activeTab} onSelect={setActiveTab} />
        <main className="flex-1 p-8 text-ink">
          <ApprovalBanner status={user.driverProfile?.applicantStatus} audience="driver" />
          {activeTab === 'overview' && (
            <div>
              <h2 className="font-bold text-navy text-lg mb-4">Overview</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-lg">
                <div className="bg-white border border-slate-200 shadow-sm rounded-xl p-5">
                  <p className="text-xs text-slate-500">Application status</p>
                  <p className="text-slate-900 font-bold mt-1">{user.driverProfile.applicantStatus.replaceAll('_', ' ')}</p>
                </div>
                <div className="bg-white border border-slate-200 shadow-sm rounded-xl p-5">
                  <p className="text-xs text-slate-500">Delivering for</p>
                  <p className="text-slate-900 font-bold mt-1">{approvedCount} {approvedCount === 1 ? 'place' : 'places'}</p>
                </div>
              </div>
            </div>
          )}
          {activeTab === 'apply' && <ApplyToDeliverPanel onDecision={loadApplications} />}
          {activeTab === 'messages' && (
            <div className="space-y-10">
              <MessagesPanel heading="Delivery chats" intro="Private chats with customers and sellers about your deliveries." />
              <DriverInboxPanel applications={applications} onChange={loadApplications} />
            </div>
          )}
          {activeTab === 'delivery' && <DeliveryPanel goOnlineRequest={goOnlineRequest} onGoOnlineHandled={() => setGoOnlineRequest(false)} />}
          {activeTab === 'vehicle' && <VehiclePanel />}
          {activeTab === 'payouts' && <PayoutsPanel />}
          {activeTab === 'profile' && <ProfilePanel businessType="Driver profile" />}
        </main>
      </div>
      {documentAlerts.length > 0 && (
        <DocumentExpiryAlertModal
          alerts={documentAlerts}
          onClose={() => setDocumentAlerts([])}
          onUpdate={() => {
            setDocumentAlerts([]);
            setActiveTab('profile');
          }}
        />
      )}
      {documentAlerts.length === 0 && showOffline && (
        <OfflineNoticeModal
          onClose={() => setShowOffline(false)}
          onGoOnline={() => {
            setShowOffline(false);
            setGoOnlineRequest(true);
            setActiveTab('delivery');
          }}
        />
      )}
    </div>
  );
}
