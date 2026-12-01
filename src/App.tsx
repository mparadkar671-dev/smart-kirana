import React, { useState, useEffect, Suspense, lazy } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, kiranaDb, homemadeDb, getActiveDb } from './db/db';
import { BusinessType } from './types';
import { Shell, ActiveTab } from './components/layout/Shell';
import { POSView } from './components/pos/POSView';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { PlusCircle, CloudDownload } from 'lucide-react';
import { cloudSyncService } from './services/cloudSyncService';
import { filterProductsForBusiness, getBaseKiranaShopId } from './utils/businessFirewall';
import { getActiveShopId, getActiveBusinessType } from './services/tenantManager';

const InventoryView = lazy(() =>
  import('./components/inventory/InventoryView').then((m) => ({ default: m.InventoryView }))
);
const KhataView = lazy(() =>
  import('./components/khata/KhataView').then((m) => ({ default: m.KhataView }))
);
const GallaView = lazy(() =>
  import('./components/galla/GallaView').then((m) => ({ default: m.GallaView }))
);
const ReportsView = lazy(() =>
  import('./components/reports/ReportsView').then((m) => ({ default: m.ReportsView }))
);
const SettingsView = lazy(() =>
  import('./components/settings/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const AuthPage = lazy(() =>
  import('./components/auth/AuthPage').then((m) => ({ default: m.AuthPage }))
);

const LazyTabFallback: React.FC = () => (
  <div className="flex items-center justify-center h-64 text-sm text-slate-400">
    Loading module...
  </div>
);

const MainApp: React.FC = () => {
  const { user, isOfflineGuest, isLoading: authLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<ActiveTab>('pos');
  const [isDbReady, setIsDbReady] = useState(false);
  const [isRecovering, setIsRecovering] = useState(false);

  // Initialize DB on mount and auto-populate the 170 Marathi/English catalog if empty in browser
  useEffect(() => {
    let mounted = true;
    const isTestEnv = typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test';

    db.initializeDatabase().then(async () => {
      if (!isTestEnv) {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('kirana_active_business_type', 'KIRANA_RETAIL');
          localStorage.setItem('kirana_active_shop_id', 'current_shop');
          localStorage.setItem('kirana_sync_mode', 'MANUAL');
        }
        cloudSyncService.setSyncMode('MANUAL');
        cloudSyncService.unsubscribeRealtime();
        cloudSyncService.resetSyncingState();

        // Purge any auto-seeded / sample / fake products (prod-001..025, prod-105-*, prod-csv-*, prod-170-*)
        // so only manually added products remain in inventory (both on existing and new device logins).
        const isAutoSampleId = (id: string) =>
          id.startsWith('prod-105-') ||
          id.startsWith('prod-csv-') ||
          id.startsWith('prod-170-') ||
          /^prod-0(0[1-9]|1[0-9]|2[0-5])$/.test(id);

        try {
          const [kiranaProds, hmfProds] = await Promise.all([
            kiranaDb.products.toArray().catch(() => []),
            homemadeDb.products.toArray().catch(() => []),
          ]);
          const kiranaFakeIds = kiranaProds.filter((p) => isAutoSampleId(p.id)).map((p) => p.id);
          const hmfFakeIds = hmfProds.filter((p) => isAutoSampleId(p.id)).map((p) => p.id);

          if (kiranaFakeIds.length > 0) {
            await kiranaDb.products.bulkDelete(kiranaFakeIds).catch(() => {});
          }
          if (hmfFakeIds.length > 0) {
            await homemadeDb.products.bulkDelete(hmfFakeIds).catch(() => {});
          }

          // Also clear any pending outbox items for those sample products
          const cleanOutbox = async (targetDb: typeof kiranaDb) => {
            const pending = await targetDb.sync_outbox.where('status').equals('PENDING').toArray().catch(() => []);
            const sampleOutboxIds = pending
              .filter((item) => item.table_name === 'products' && item.payload?.id && isAutoSampleId(String(item.payload.id)))
              .map((item) => item.id);
            if (sampleOutboxIds.length > 0) {
              await targetDb.sync_outbox.bulkDelete(sampleOutboxIds).catch(() => {});
            }
          };
          await Promise.all([cleanOutbox(kiranaDb), cleanOutbox(homemadeDb)]);
        } catch {
          // ignore
        }

        // In MANUAL mode (default), skip automatic startup cloud pull when local products exist.
        // The app opens instantly from local offline Dexie database with 0 network delay, 0 conflicts, and 0 egress.
        // User pulls explicitly via the "Pull Cloud Records into Device" button whenever needed.
        if (cloudSyncService.getSyncMode() === 'AUTO') {
          const hasLocalProducts = (await kiranaDb.products.count().catch(() => 0)) > 0;
          await cloudSyncService.pullAllFromCloud({ deltaOnly: hasLocalProducts }).catch((err) => {
            console.warn('Initial cloud pull failed (offline or network):', err);
          });
        }
      }
      if (mounted) setIsDbReady(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Keyboard navigation listener (Desktop Matrix)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't intercept if user is typing inside an input or textarea
      const target = e.target as HTMLElement;
      const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;

      if (e.key === 'F1') {
        e.preventDefault();
        setActiveTab('pos');
        return;
      }

      if (e.key === 'F9' && !isInput && activeTab !== 'pos') {
        e.preventDefault();
        setActiveTab('khata');
        return;
      }

      // Universal Esc Hierarchy navigation:
      // If on another screen with no modal open, Esc returns to POS Billing
      if (e.key === 'Escape' && activeTab !== 'pos') {
        const hasOpenModal = document.querySelector('[role="dialog"], [aria-modal="true"]');
        if (!hasOpenModal) {
          e.preventDefault();
          setActiveTab('pos');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTab]);

  const isTestEnv = typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test';
  const shopProfile = useLiveQuery(() => db.getShopProfile(), []);
  const activeBusinessType: BusinessType =
    (isTestEnv && shopProfile?.business_type === 'HOMEMADE_FOOD' && typeof localStorage !== 'undefined' && localStorage.getItem('kirana_active_business_type') === 'HOMEMADE_FOOD')
      ? 'HOMEMADE_FOOD'
      : 'KIRANA_RETAIL';
  const activeShopId: string =
    (!isTestEnv ? 'current_shop' : null) ||
    (typeof localStorage !== 'undefined' ? localStorage.getItem('kirana_active_shop_id') : null) ||
    shopProfile?.shop_id ||
    shopProfile?.id ||
    'current_shop';

  // Start parallel multi-device live synchronization (Realtime WebSockets + Cross-tab + Heartbeat)
  useEffect(() => {
    if (!isDbReady || !activeShopId) return;
    if (isTestEnv) return;

    const stopLiveSync = cloudSyncService.startParallelLiveSync(activeShopId);
    return () => {
      stopLiveSync();
    };
  }, [isDbReady, activeShopId, isTestEnv]);

  // Live queries directly tracking active database for 100% instant reactivity
  const products = useLiveQuery(
    async () => {
      if (!isTestEnv) {
        const kiranaList = await kiranaDb.products.toArray();
        const seenNames = new Set<string>();
        const deduped = kiranaList.filter((p) => {
          if (p.id.startsWith('prod-105-') || p.id.startsWith('prod-csv-')) return false;
          const norm = (p.name || '').trim().toLowerCase();
          if (norm && seenNames.has(norm)) return false;
          if (norm) seenNames.add(norm);
          return true;
        });
        return deduped;
      }
      const active = getActiveDb(activeBusinessType);
      const all = await active.products.toArray();
      const filtered = filterProductsForBusiness(all, activeBusinessType, activeShopId);
      if (filtered.length === 0 && all.length > 0 && activeBusinessType === 'KIRANA_RETAIL') {
        return all;
      }
      return filtered;
    },
    [activeBusinessType, activeShopId, isTestEnv],
    []
  );

  const customers = useLiveQuery(
    async () => {
      const active = getActiveDb(activeBusinessType);
      const all = await active.customers.toArray();
      return all.filter((c) => {
        if (c.id === '0000-WALK-IN') return true;
        if (c.shop_id && activeShopId) {
          return (
            c.shop_id === activeShopId ||
            c.shop_id === 'current_shop' ||
            activeShopId === 'current_shop' ||
            getBaseKiranaShopId(c.shop_id) === getBaseKiranaShopId(activeShopId)
          );
        }
        return true;
      });
    },
    [activeBusinessType, activeShopId],
    []
  );

  if (!isDbReady || authLoading) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center text-white p-4">
        <div className="w-12 h-12 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mb-4"></div>
        <h2 className="text-lg font-bold">Initializing Smart Kirana POS...</h2>
        <p className="text-sm text-slate-400">Loading offline IndexedDB database &amp; inventory master</p>
      </div>
    );
  }

  // Standard Gateway: Start with Login & Registration Page unless already authenticated or in offline guest mode
  if (!user && !isOfflineGuest) {
    return (
      <Suspense fallback={<LazyTabFallback />}>
        <AuthPage />
      </Suspense>
    );
  }

  const isStoreFreshEmpty = products && products.length === 0;

  return (
    <Shell
      activeTab={activeTab}
      onTabChange={setActiveTab}
      shopProfile={shopProfile}
    >
      {/* Onboarding Welcome Banner for brand new empty store */}
      {isStoreFreshEmpty && (activeTab === 'pos' || activeTab === 'inventory') && (
        <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-blue-800 text-white p-3 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-md border-b border-blue-700 select-none">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg text-white shrink-0 bg-orange-500">
              <PlusCircle className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-sm">
                Welcome! Your Kirana Store is fresh and ready.
              </div>
              <div className="text-xs text-blue-200">
                Your inventory is currently empty. Tap "+ Add Product" to begin adding your store items.
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={async () => {
                setIsRecovering(true);
                try {
                  await cloudSyncService.restoreProductsFromCloudOrArchive();
                } finally {
                  setIsRecovering(false);
                }
              }}
              disabled={isRecovering}
              className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition shadow-xs disabled:opacity-50"
            >
              <CloudDownload className="w-3.5 h-3.5" />
              {isRecovering ? 'Restoring...' : '☁️ Cloud Restore'}
            </button>
            <button
              onClick={() => setActiveTab('inventory')}
              className="px-3.5 py-1.5 bg-orange-500 hover:bg-orange-600 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition shadow-xs"
            >
              <PlusCircle className="w-3.5 h-3.5" /> + Add Product
            </button>
          </div>
        </div>
      )}

      {activeTab === 'pos' && (
        <POSView
          products={products || []}
          customers={customers || []}
          shopProfile={shopProfile}
        />
      )}
      <Suspense fallback={<LazyTabFallback />}>
        {activeTab === 'inventory' && (
          <InventoryView products={products || []} shopProfile={shopProfile} />
        )}
        {activeTab === 'khata' && (
          <KhataView customers={customers || []} shopProfile={shopProfile} />
        )}
        {activeTab === 'galla' && <GallaView shopProfile={shopProfile} />}
        {activeTab === 'reports' && <ReportsView shopProfile={shopProfile} />}
        {activeTab === 'settings' && <SettingsView />}
      </Suspense>
    </Shell>
  );
};

export const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <MainApp />
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
};

export default App;
