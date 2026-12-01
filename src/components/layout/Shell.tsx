import React, { useState, useEffect } from 'react';
import {
  Store,
  ShoppingCart,
  Package,
  BookOpen,
  Wallet,
  BarChart3,
  Settings,
  Wifi,
  WifiOff,
  Sun,
  Moon,
  Keyboard,
  LogOut,
  User as UserIcon,
  ShieldCheck,
  RefreshCw,
  CheckCircle2,
  Users,
  Bell,
  Upload,
  Download,
} from 'lucide-react';
import { ShopProfile, UserRole, BusinessType } from '../../types';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { AuthModal } from '../auth/AuthModal';
import { NotificationDrawer } from '../notifications/NotificationDrawer';
import { notificationService } from '../../services/notificationService';
import { cloudSyncService, CloudSyncStatus } from '../../services/cloudSyncService';
import { KeyboardShortcutsModal } from '../common/KeyboardShortcutsModal';

export type ActiveTab = 'pos' | 'inventory' | 'khata' | 'galla' | 'reports' | 'settings';

interface ShellProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  shopProfile?: ShopProfile | null;
  children: React.ReactNode;
}

export const Shell: React.FC<ShellProps> = ({
  activeTab,
  onTabChange,
  shopProfile,
  children,
}) => {
  const { theme, toggleTheme } = useTheme();
  const { user, userRole, isAuthenticated, isOfflineGuest, isSpectator, canEditData, signOut } = useAuth();
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const [isShortcutsModalOpen, setIsShortcutsModalOpen] = useState(false);
  const [unreadNotifsCount, setUnreadNotifsCount] = useState(() => notificationService.getUnreadCount());
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>(() => cloudSyncService.getStatus());
  const [syncToast, setSyncToast] = useState<string | null>(null);

  useEffect(() => {
    const handleGlobalShortcuts = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const isInput = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || (activeEl as HTMLElement).isContentEditable);
      if ((e.key === '?' || (e.shiftKey && e.key === '/')) && !isInput) {
        e.preventDefault();
        setIsShortcutsModalOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalShortcuts);
    return () => window.removeEventListener('keydown', handleGlobalShortcuts);
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const unsubscribe = cloudSyncService.subscribe((s) => {
      setSyncStatus(s);
    });

    const unsubscribeNotifs = notificationService.subscribe((list) => {
      setUnreadNotifsCount(list.filter((n) => !n.isRead).length);
    });

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      unsubscribe();
      unsubscribeNotifs();
    };
  }, []);

  const handleManualSync = async () => {
    if (!canEditData) {
      setSyncToast('Spectator Mode: Only Store Owner can push changes to Supabase Cloud.');
      setTimeout(() => setSyncToast(null), 3000);
      return;
    }
    if (syncStatus.isSyncing) {
      cloudSyncService.resetSyncingState();
      setSyncToast('Sync reset to 100% local mode.');
      setTimeout(() => setSyncToast(null), 2500);
      return;
    }
    setSyncToast('Pushing all local tables to Supabase Cloud...');
    const res = await cloudSyncService.syncAllToCloud();
    if (res.success) {
      setSyncToast(`Pushed ${res.pushedCount} records to Supabase Cloud!`);
    } else {
      setSyncToast(`Push completed with notice: ${res.errors[0] || 'Check logs'}`);
    }
    setTimeout(() => setSyncToast(null), 3000);
  };

  const handleManualPull = async () => {
    if (syncStatus.isSyncing) {
      cloudSyncService.resetSyncingState();
      setSyncToast('Sync reset to 100% local mode.');
      setTimeout(() => setSyncToast(null), 2500);
      return;
    }
    setSyncToast('Pulling cloud records into local device...');
    const res = await cloudSyncService.pullAllFromCloud({ fullPull: true });
    if (res.success) {
      setSyncToast(`Pulled ${res.pulledCount} records from Supabase into device!`);
    } else {
      setSyncToast(`Pull completed with notice: ${res.errors[0] || 'Check logs'}`);
    }
    setTimeout(() => setSyncToast(null), 3000);
  };

  const shopName = shopProfile?.shop_name || 'Laxmi Vatsalya General Store';

  const roleBadgeMap: Record<UserRole, { label: string; color: string }> = {
    OWNER: { label: '👑 Owner', color: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
    MANAGER: { label: '👔 Manager', color: 'bg-blue-500/20 text-blue-300 border-blue-500/40' },
    ACCOUNTANT: { label: '📊 Munim', color: 'bg-purple-500/20 text-purple-300 border-purple-500/40' },
    CASHIER: { label: '⚡ Cashier', color: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
  };

  const navItems = [
    { id: 'pos' as ActiveTab, label: 'POS Billing', icon: ShoppingCart, shortcut: 'F1' },
    { id: 'inventory' as ActiveTab, label: 'Inventory Master', icon: Package, shortcut: '' },
    { id: 'khata' as ActiveTab, label: 'Khata / Udhari', icon: BookOpen, shortcut: 'F9' },
    { id: 'galla' as ActiveTab, label: 'Galla & Expenses', icon: Wallet, shortcut: '' },
    { id: 'reports' as ActiveTab, label: 'Reports & P&L', icon: BarChart3, shortcut: '' },
  ];

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
      {/* Desktop Sidebar (>= 1024px) */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-slate-900 dark:bg-slate-950 text-slate-100 border-r border-slate-800 shrink-0 z-30 select-none">
        {/* Brand Header */}
        <div className="p-4 border-b border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 overflow-hidden">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center text-white shadow-md shrink-0 bg-orange-600">
                <Store className="w-6 h-6" />
              </div>
              <div className="overflow-hidden">
                <h1 className="font-bold text-sm tracking-wide text-white truncate" title={shopName}>
                  {shopName}
                </h1>
                <div className="flex items-center gap-1.5 text-xs font-medium">
                  {syncStatus.activeAction === 'PUSH' ? (
                    <button
                      onClick={handleManualSync}
                      title="Push in progress... Click to reset"
                      className="flex items-center gap-1 text-emerald-400 hover:underline cursor-pointer"
                    >
                      <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                      <span>Pushing... (Reset)</span>
                    </button>
                  ) : syncStatus.activeAction === 'PULL' ? (
                    <button
                      onClick={handleManualPull}
                      title="Pull in progress... Click to reset"
                      className="flex items-center gap-1 text-blue-400 hover:underline cursor-pointer"
                    >
                      <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                      <span>Pulling... (Reset)</span>
                    </button>
                  ) : syncStatus.isSyncing ? (
                    <button
                      onClick={handleManualSync}
                      title="Sync in progress... Click to reset/cancel"
                      className="flex items-center gap-1 text-blue-400 hover:underline cursor-pointer"
                    >
                      <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                      <span>Syncing... (Reset)</span>
                    </button>
                  ) : isOnline ? (
                    <button
                      onClick={handleManualSync}
                      title="Manual Sync Only: 100% local speed, 0 background egress. Click to push."
                      className="flex items-center gap-1 text-emerald-400 hover:underline cursor-pointer"
                    >
                      <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                      <span>Manual Sync Only</span>
                    </button>
                  ) : (
                    <span className="flex items-center gap-1 text-amber-400">
                      <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                      <span>Offline Mode</span>
                    </span>
                  )}
                  <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded border bg-blue-500/20 text-blue-300 border-blue-500/40">
                    KRN
                  </span>
                </div>
              </div>
            </div>

            {/* Right Header Buttons: Notifications & Theme */}
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => setIsNotificationOpen(true)}
                aria-label="Store Notifications"
                title="Store Notifications"
                className="relative p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                <Bell className="w-4 h-4 text-slate-300" />
                {unreadNotifsCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 animate-pulse ring-2 ring-slate-900" />
                )}
              </button>

              <button
                onClick={toggleTheme}
                aria-label="Toggle theme"
                title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} mode`}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-blue-300" />}
              </button>
            </div>
          </div>
        </div>

        {/* User Account & Role Pill */}
        <div className="px-3 pt-3 space-y-2">
          {isAuthenticated && user ? (
            <div className="p-2.5 bg-slate-800/80 rounded-xl border border-slate-700/60 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 overflow-hidden">
                  <div className="w-7 h-7 rounded-lg bg-blue-600 flex items-center justify-center text-white text-xs font-bold shrink-0">
                    <ShieldCheck className="w-4 h-4 text-emerald-300" />
                  </div>
                  <div className="overflow-hidden">
                    <div className="text-[11px] font-semibold text-white truncate">{user.email}</div>
                    <div className="flex items-center gap-1.5">
                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${roleBadgeMap[userRole]?.color || 'bg-slate-700 text-slate-300 border-slate-600'}`}>
                        {roleBadgeMap[userRole]?.label || userRole}
                      </span>
                      <span className="text-[9px] text-emerald-400 font-medium">Supabase</span>
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => signOut()}
                  title="Sign Out"
                  className="p-1 text-slate-400 hover:text-red-400 transition"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Cloud Manual Push & Pull Buttons */}
              <div className="space-y-1.5 pt-0.5">
                <div className={`grid ${canEditData ? 'grid-cols-2' : 'grid-cols-1'} gap-1.5`}>
                  {canEditData && (
                    <button
                      type="button"
                      onClick={handleManualSync}
                      disabled={syncStatus.isSyncing}
                      title={syncStatus.activeAction === 'PUSH' ? 'Pushing tables to Cloud...' : 'Push all local tables to Supabase Cloud'}
                      className="py-1 px-2 rounded-lg bg-emerald-950/50 hover:bg-emerald-900/70 text-[10px] text-emerald-300 hover:text-white border border-emerald-700/60 flex items-center justify-center gap-1 transition disabled:opacity-50"
                    >
                      <Upload className={`w-3 h-3 text-emerald-400 shrink-0 ${syncStatus.activeAction === 'PUSH' ? 'animate-bounce' : ''}`} />
                      <span className="truncate font-semibold">{syncStatus.activeAction === 'PUSH' ? 'Pushing...' : 'Push Cloud'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleManualPull}
                    disabled={syncStatus.isSyncing}
                    title={syncStatus.activeAction === 'PULL' ? 'Pulling records from Cloud...' : 'Pull latest cloud records into this device'}
                    className="py-1 px-2 rounded-lg bg-blue-950/50 hover:bg-blue-900/70 text-[10px] text-blue-300 hover:text-white border border-blue-700/60 flex items-center justify-center gap-1 transition disabled:opacity-50"
                  >
                    <Download className={`w-3 h-3 text-blue-400 shrink-0 ${syncStatus.activeAction === 'PULL' ? 'animate-bounce' : ''}`} />
                    <span className="truncate font-semibold">{syncStatus.activeAction === 'PULL' ? 'Pulling...' : 'Pull Cloud'}</span>
                  </button>
                </div>
                <div className="flex items-center justify-between text-[9px] text-slate-400 px-1 font-mono">
                  <span>{isSpectator ? 'Spectator (Pull Only)' : 'Manual • 12h Auto'}</span>
                  <span>
                    {syncStatus.lastSyncedAt
                      ? new Date(syncStatus.lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                      : 'On-demand'}
                  </span>
                </div>
              </div>
            </div>
          ) : isOfflineGuest ? (
            <div className="p-2.5 bg-slate-800/80 rounded-xl border border-amber-500/30 flex items-center justify-between">
              <div className="flex items-center gap-2 overflow-hidden">
                <div className="w-7 h-7 rounded-lg bg-amber-600/30 flex items-center justify-center text-amber-400 text-xs font-bold shrink-0">
                  <UserIcon className="w-4 h-4 text-amber-400" />
                </div>
                <div className="overflow-hidden">
                  <div className="text-[11px] font-semibold text-white truncate">Offline Counter</div>
                  <div className="text-[9px] text-amber-400 font-medium">Local Database Mode</div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => setIsAuthModalOpen(true)}
                  title="Connect Cloud Account"
                  className="px-2 py-1 bg-slate-700 hover:bg-slate-600 text-[10px] font-bold text-slate-200 rounded-lg transition"
                >
                  Sign In
                </button>
                <button
                  onClick={() => signOut()}
                  title="Exit Guest Mode & Return to Login / Register"
                  className="p-1 text-slate-400 hover:text-red-400 transition"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setIsAuthModalOpen(true)}
              className="w-full py-2 px-3 bg-blue-900/60 hover:bg-blue-900 border border-blue-700/60 text-blue-200 hover:text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition"
            >
              <UserIcon className="w-3.5 h-3.5" />
              <span>Sign In / Cloud Account</span>
            </button>
          )}

          {/* Toast Notification */}
          {syncToast && (
            <div className="p-1.5 rounded-lg bg-blue-950/80 border border-blue-700/60 text-[10px] text-blue-200 flex items-center gap-1.5 animate-in fade-in">
              <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
              <span className="truncate">{syncToast}</span>
            </div>
          )}
        </div>

        {/* Main Navigation Links */}
        <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onTabChange(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-blue-800 text-white shadow-md'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon className={`w-5 h-5 ${isActive ? 'text-orange-400' : 'text-slate-400'}`} />
                  <span>{item.label}</span>
                </div>
                {item.shortcut && (
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                      isActive ? 'bg-blue-900/80 text-orange-200' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {item.shortcut}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Keyboard Shortcuts Hint & Settings */}
        <div className="p-3 border-t border-slate-800 space-y-2">
          <div className="p-2.5 bg-slate-800/50 rounded-lg text-[11px] text-slate-400 space-y-1">
            <div className="flex items-center gap-1 text-slate-300 font-semibold mb-1">
              <Keyboard className="w-3.5 h-3.5 text-orange-400" />
              <span>Counter Hotkeys</span>
            </div>
            <div className="flex justify-between"><span>Search Item:</span> <kbd className="text-orange-300 font-mono">F2 / /</kbd></div>
            <div className="flex justify-between"><span>Cash Checkout:</span> <kbd className="text-emerald-400 font-mono">F8</kbd></div>
            <div className="flex justify-between"><span>Udhari Modal:</span> <kbd className="text-amber-400 font-mono">F9</kbd></div>
            <div className="flex justify-between"><span>Switch Cart:</span> <kbd className="text-blue-300 font-mono">F4</kbd></div>
            <button
              type="button"
              onClick={() => setIsShortcutsModalOpen(true)}
              data-testid="view-all-shortcuts-btn"
              className="w-full mt-2 py-1 px-2 rounded-md bg-slate-700/60 hover:bg-slate-700 text-orange-300 hover:text-white text-[10px] font-bold flex items-center justify-center gap-1 transition"
            >
              <span>View All Shortcuts [?]</span>
            </button>
          </div>

          <button
            onClick={() => onTabChange('settings')}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
              activeTab === 'settings'
                ? 'bg-blue-800 text-white shadow-md'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Settings className="w-5 h-5 text-slate-400" />
            <span>Settings &amp; Store</span>
          </button>
        </div>
      </aside>

      {/* Mobile Top Header (< 1024px) */}
      <header className="lg:hidden flex items-center justify-between px-4 py-3 bg-slate-900 text-white sticky top-0 z-30 shadow-md">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="w-8 h-8 rounded-lg bg-orange-600 flex items-center justify-center text-white shrink-0">
            <Store className="w-4 h-4" />
          </div>
          <div className="overflow-hidden">
            <h1 className="font-bold text-xs truncate max-w-[150px] sm:max-w-xs">{shopName}</h1>
            <div className="flex items-center gap-1.5 text-[10px] text-emerald-400 font-medium">
              {isOnline ? <Wifi className="w-2.5 h-2.5" /> : <WifiOff className="w-2.5 h-2.5 text-amber-400" />}
              <span>{isOnline ? 'Manual Sync Only' : 'Offline'}</span>
              {isAuthenticated && (
                <span className={`text-[8px] px-1 rounded border ${roleBadgeMap[userRole]?.color || ''}`}>
                  {userRole}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Mobile Notifications Bell */}
          <button
            onClick={() => setIsNotificationOpen(true)}
            aria-label="Store Notifications"
            title="Store Notifications"
            className="relative p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition"
          >
            <Bell className="w-4 h-4" />
            {unreadNotifsCount > 0 && (
              <span className="absolute top-1 right-1 w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse ring-2 ring-slate-900" />
            )}
          </button>

          {/* Mobile Push Button (Owner only) */}
          {canEditData && (
            <button
              onClick={handleManualSync}
              disabled={syncStatus.isSyncing}
              title={syncStatus.activeAction === 'PUSH' ? 'Pushing tables to Cloud...' : 'Push to Supabase Cloud'}
              className="p-2 rounded-lg text-emerald-400 hover:text-white hover:bg-slate-800 transition disabled:opacity-50"
            >
              <Upload className={`w-4 h-4 ${syncStatus.activeAction === 'PUSH' ? 'animate-bounce' : ''}`} />
            </button>
          )}

          {/* Mobile Pull Button */}
          <button
            onClick={handleManualPull}
            disabled={syncStatus.isSyncing}
            title={syncStatus.activeAction === 'PULL' ? 'Pulling records from Cloud...' : 'Pull from Supabase Cloud'}
            className="p-2 rounded-lg text-blue-400 hover:text-white hover:bg-slate-800 transition disabled:opacity-50"
          >
            <Download className={`w-4 h-4 ${syncStatus.activeAction === 'PULL' ? 'animate-bounce' : ''}`} />
          </button>

          {/* Mobile Theme Toggle */}
          <button
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-blue-300" />}
          </button>

          {/* Mobile Auth Button */}
          <button
            onClick={() => setIsAuthModalOpen(true)}
            aria-label="User Account"
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition"
          >
            <UserIcon className="w-4 h-4" />
          </button>

          <button
            onClick={() => onTabChange('settings')}
            aria-label="Settings"
            className={`p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition ${
              activeTab === 'settings' ? 'bg-blue-800 text-white' : ''
            }`}
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main View Port Container */}
      <main className="flex-1 flex flex-col min-w-0 overflow-y-auto pb-20 lg:pb-0 h-[calc(100vh-56px)] lg:h-screen bg-slate-100 dark:bg-slate-950 transition-colors">
        {isSpectator && (
          <div
            data-testid="spectator-readonly-banner"
            className="bg-amber-500/15 border-b border-amber-500/30 text-amber-800 dark:text-amber-300 px-4 py-2 text-xs font-semibold flex items-center justify-between gap-2 shrink-0"
          >
            <span>
              👁️ Supervisor Spectator Mode (Read-Only) — You can view all data, bills, stock, khata &amp; reports, and Pull Cloud updates. Only the Store Owner can add, edit, or delete records.
            </span>
          </div>
        )}
        {children}
      </main>

      {/* Mobile Sticky Bottom Navigation Bar (< 1024px) */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 z-40 flex items-center justify-around px-1 py-1 shadow-lg select-none"
        style={{ minHeight: '56px' }}
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onTabChange(item.id)}
              className={`flex-1 flex flex-col items-center justify-center py-1.5 px-0.5 rounded-lg transition-colors touch-target-stepper ${
                isActive ? 'text-blue-800 dark:text-orange-400 font-bold' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
              }`}
            >
              <div
                className={`p-1 rounded-lg ${
                  isActive ? 'bg-blue-50 dark:bg-slate-800 text-blue-800 dark:text-orange-400' : 'text-slate-500'
                }`}
              >
                <Icon className="w-5 h-5" />
              </div>
              <span className="text-[10px] tracking-tight truncate max-w-[62px]">
                {item.id === 'pos' ? 'POS' : item.id === 'inventory' ? 'Stock' : item.id === 'khata' ? 'Khata' : item.id === 'galla' ? 'Galla' : 'Reports'}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Auth Modal */}
      <AuthModal isOpen={isAuthModalOpen} onClose={() => setIsAuthModalOpen(false)} />

      {/* Store Notifications Drawer */}
      <NotificationDrawer
        isOpen={isNotificationOpen}
        onClose={() => setIsNotificationOpen(false)}
        onNavigateTab={(tab) => onTabChange(tab)}
      />

      {/* Keyboard Shortcuts Cheat Sheet */}
      <KeyboardShortcutsModal
        isOpen={isShortcutsModalOpen}
        onClose={() => setIsShortcutsModalOpen(false)}
      />
    </div>
  );
};
