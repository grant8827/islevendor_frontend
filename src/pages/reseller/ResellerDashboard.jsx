import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { LayoutDashboard, Store, Warehouse as WarehouseIcon, Package, UserRound, ListOrdered, MessageSquare, MessagesSquare, Wallet } from 'lucide-react';
import MessagesPanel from '../../components/messages/MessagesPanel.jsx';
import useOrderMessagesUnread from '../../components/messages/useOrderMessagesUnread.js';
import { apiRequest } from '../../api/client.js';
import DashboardTopBar from '../../components/dashboard/DashboardTopBar.jsx';
import DashboardSidebar from '../../components/dashboard/DashboardSidebar.jsx';
import ApprovalBanner from '../../components/dashboard/ApprovalBanner.jsx';
import OrdersPanel from '../../components/dashboard/OrdersPanel.jsx';
import FeedbackPanel from '../../components/dashboard/FeedbackPanel.jsx';
import PayoutsPanel from '../../components/dashboard/PayoutsPanel.jsx';
import StoreSetupForm from './StoreSetupForm.jsx';
import WarehousesPanel from './WarehousesPanel.jsx';
import ProductsPanel from './ProductsPanel.jsx';
import MyStorePanel from './MyStorePanel.jsx';
import ProfilePanel from '../../components/dashboard/ProfilePanel.jsx';
import DashboardLoadError from '../../components/dashboard/DashboardLoadError.jsx';
import RevenueAnalytics from '../../components/dashboard/analytics/RevenueAnalytics.jsx';
import ResellerOverviewStats from './ResellerOverviewStats.jsx';

// A reseller earns the margin above wholesale (its commission) on each order.
const earningOf = (order) => Number(order.resellerMarginJmd);

export default function ResellerDashboard() {
  const unreadMessages = useOrderMessagesUnread();
  const [store, setStore] = useState(undefined); // undefined = loading, null = none yet
  const [activeTab, setActiveTab] = useState('overview');
  const [pendingCount, setPendingCount] = useState(0);
  const [loadError, setLoadError] = useState(null);

  // Guards against out-of-order responses: React StrictMode double-invokes
  // this effect in dev, firing two concurrent requests. Without this, a
  // stale pre-creation "null" response arriving after a later fetch can
  // silently revert the dashboard back to the "create your store" form.
  const requestId = useRef(0);
  const loadStore = useCallback(() => {
    const id = ++requestId.current;
    apiRequest('/commerce/stores/mine')
      .then((data) => {
        if (id !== requestId.current) return;
        setStore(data);
        setLoadError(null);
      })
      .catch((err) => {
        if (id === requestId.current) setLoadError(err.message);
      });
  }, []);

  useEffect(loadStore, [loadStore]);

  useEffect(() => {
    if (!store) return;
    apiRequest('/authorizations/mine').then((apps) => {
      setPendingCount(apps.filter((a) => a.status === 'PENDING').length);
    });
  }, [store]);

  if (store === undefined && loadError) {
    return (
      <DashboardLoadError
        title="Reseller Portal"
        message={loadError}
        onRetry={() => {
          setLoadError(null);
          loadStore();
        }}
      />
    );
  }

  if (store === undefined) {
    return (
      <div className="min-h-screen bg-surface">
        <DashboardTopBar title="Reseller Portal" />
        <p className="text-slate-500 text-sm p-6">Loading…</p>
      </div>
    );
  }

  if (store === null) {
    return (
      <div className="min-h-screen bg-surface">
        <DashboardTopBar title="Reseller Portal" />
        <div className="p-8">
          <StoreSetupForm onCreated={loadStore} />
        </div>
      </div>
    );
  }

  const items = [
    { key: 'overview', label: 'Overview', icon: LayoutDashboard },
    { key: 'products', label: 'Products', icon: Package },
    { key: 'store', label: 'My Store', icon: Store },
    { key: 'orders', label: 'Orders', icon: ListOrdered },
    { key: 'messages', label: 'Messages', icon: MessagesSquare, badge: unreadMessages },
    { key: 'payouts', label: 'Payouts', icon: Wallet },
    { key: 'feedback', label: 'Feedback', icon: MessageSquare },
    { key: 'warehouses', label: 'Applications', icon: WarehouseIcon, badge: pendingCount },
    { key: 'profile', label: 'Profile', icon: UserRound, bottom: true },
  ];

  return (
    <div className="min-h-screen bg-surface flex flex-col">
      <DashboardTopBar title="Reseller Portal" />
      <div className="flex flex-1">
        <DashboardSidebar items={items} active={activeTab} onSelect={setActiveTab} />
        <main className="flex-1 p-8 text-ink">
          <ApprovalBanner status={store.applicantStatus} />
          {activeTab === 'overview' && (
            <div>
              <h2 className="font-bold text-navy text-lg mb-1">{store.storeName}</h2>
              <p className="text-xs text-slate-500 mb-6">
                <Link to={`/store/${store.slug}`} className="text-primary hover:underline">
                  View your public storefront →
                </Link>
              </p>
              <ResellerOverviewStats store={store} />
              <RevenueAnalytics
                endpoint={`/commerce/stores/${store.id}/orders`}
                earningOf={earningOf}
                revenueLabel="Earnings"
                revenueNote="Your store's sales only — your commission on paid orders, excluding refunds."
              />
            </div>
          )}
          {activeTab === 'products' && <ProductsPanel store={store} />}
          {activeTab === 'store' && <MyStorePanel
              store={store}
              onBrowseProducts={() => setActiveTab('products')}
              onStoreUpdated={(patch) => setStore((current) => ({ ...current, ...patch }))}
            />}
          {activeTab === 'orders' && <OrdersPanel endpoint={`/commerce/stores/${store.id}/orders`} />}
          {activeTab === 'messages' && <MessagesPanel />}
          {activeTab === 'payouts' && <PayoutsPanel />}
          {activeTab === 'feedback' && <FeedbackPanel endpoint={`/commerce/stores/${store.id}/feedback`} />}
          {activeTab === 'warehouses' && <WarehousesPanel />}
          {activeTab === 'profile' && (
            <ProfilePanel
              business={{ name: store.storeName, parish: store.parish, slug: store.slug }}
              businessType="Reseller business"
            />
          )}
        </main>
      </div>
    </div>
  );
}
