import React, { useState, useEffect } from 'react';
import { LayoutDashboard, ClipboardList, Plus, Package, Settings as SettingsIcon, Menu, ChevronLeft, ChevronRight, Users, X } from 'lucide-react';
import { SunlightTextLogo } from './SunlightTextLogo';
import { motion, AnimatePresence } from 'framer-motion';
import { getBucketUsage } from '../../services/supabaseService';

interface SidebarProps {
  activeView: string;
  onNavigate: (view: string) => void;
  defaultDept?: string | null;
  isAdmin?: boolean;
  isLightestMode?: boolean;
}

const SIDEBAR_PREF_KEY = 'sunlight_sidebar_collapsed';

const Sidebar: React.FC<SidebarProps> = ({ activeView, onNavigate, defaultDept, isAdmin, isLightestMode = false }) => {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_PREF_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [usageBytes, setUsageBytes] = useState<number>(0);

  const isUserAdmin = isAdmin ?? (defaultDept === 'Purchasing' || defaultDept === 'Admin');

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_PREF_KEY, String(isCollapsed));
    } catch {
      /* storage can be unavailable in private mode — the rail still works */
    }
  }, [isCollapsed]);

  useEffect(() => {
    if (defaultDept === 'Purchasing') {
      const fetchUsage = async () => {
        try {
          const usage = await getBucketUsage('sunlightrequisition');
          setUsageBytes(usage);
        } catch (error) {
          console.error('Error fetching storage usage:', error);
        }
      };
      
      fetchUsage();
      const interval = setInterval(fetchUsage, 60000); // Poll every minute
      return () => clearInterval(interval);
    }
  }, [defaultDept]);

  const capacityLimit = 1024 * 1024 * 1024; // 1GB
  const percentage = Math.min((usageBytes / capacityLimit) * 100, 100);

  const navItems = [
    { id: 'dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { id: 'requisitions', icon: ClipboardList, label: 'Requisitions' },
    { id: 'new-request', icon: Plus, label: 'New Request' },
    { id: 'inventory', icon: Package, label: 'Dept Inventory' },
    ...(defaultDept === 'Purchasing' ? [{ id: 'department-head', icon: Users, label: 'Department Heads' }] : []),
    { id: 'settings', icon: SettingsIcon, label: 'Settings' },
  ];

  const handleNavigate = (view: string) => {
    onNavigate(view);
    setIsMobileMenuOpen(false);
  };

  const NavButton = ({ item }: { item: typeof navItems[number] }) => {
    const isActive = activeView === item.id;
    const Icon = item.icon;
    return (
      <button
        onClick={() => handleNavigate(item.id)}
        aria-label={item.label}
        aria-current={isActive ? 'page' : undefined}
        title={isCollapsed ? item.label : undefined}
        className={`relative flex items-center gap-3 rounded-xl transition-colors duration-200 group outline-none focus-visible:ring-2 focus-visible:ring-gold-bg/60 ${
          isCollapsed ? 'justify-center px-0 py-3' : 'px-3 py-2.5 w-full'
        } ${
          isActive
            ? 'text-[#f2dd9b]'
            : 'text-stone-400 hover:text-stone-100 hover:bg-white/[0.06]'
        }`}
      >
        {isActive && (
          isLightestMode ? (
            <div className="absolute inset-0 bg-maroon-bg rounded-xl" />
          ) : (
            <motion.div
              layoutId="active-nav"
              className="absolute inset-0 rounded-xl bg-gradient-to-r from-maroon-bg to-[#5d0606] ring-1 ring-inset ring-white/10 shadow-[0_6px_18px_-12px_rgba(74,4,4,0.9)]"
              initial={false}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            />
          )
        )}
        <Icon
          size={19}
          strokeWidth={isActive ? 2.2 : 1.8}
          className={`relative z-10 shrink-0 transition-colors ${isActive ? 'text-gold-bg' : 'group-hover:text-stone-200'}`}
        />
        {!isCollapsed && (
          <span className={`relative z-10 text-[13px] tracking-tight whitespace-nowrap ${isActive ? 'font-semibold' : 'font-medium'}`}>
            {item.label}
          </span>
        )}
        {isActive && !isCollapsed && (
          <span className="relative z-10 ml-auto h-1.5 w-1.5 rounded-full bg-gold-bg" aria-hidden="true" />
        )}
      </button>
    );
  };

  const StorageMeter = ({ compact = false }: { compact?: boolean }) => {
    if (defaultDept !== 'Purchasing' || compact) return null;
    const low = percentage >= 85;
    return (
      <div className={`${isCollapsed ? 'hidden' : 'mt-auto pt-4'} px-1`}>
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-stone-500">Attachment storage</span>
            <span className={`font-mono text-[10px] font-semibold ${low ? 'text-rose-400' : 'text-stone-400'}`}>
              {percentage.toFixed(1)}%
            </span>
          </div>
          <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className={`h-full rounded-full transition-[width] duration-700 ease-out ${low ? 'bg-rose-500' : 'bg-emerald-500'}`}
              style={{ width: `${Math.max(percentage, 1.5)}%` }}
            />
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* ============ DESKTOP RAIL ============ */}
      <aside
        className={`hidden md:flex md:flex-col bg-[#140303] dark:bg-[#0f0505] text-white border-r border-black/40 relative z-30 transition-[width] duration-300 ease-out ${
          isCollapsed ? 'md:w-[76px]' : 'md:w-[248px]'
        }`}
        style={{ backgroundImage: 'radial-gradient(120% 60% at 0% 0%, rgba(120, 12, 12, 0.35) 0%, rgba(20, 3, 3, 0) 60%)' }}
      >
        <button
          onClick={() => setIsCollapsed(!isCollapsed)}
          aria-label={isCollapsed ? 'Expand navigation' : 'Collapse navigation'}
          className="absolute -right-3 top-7 z-50 flex h-6 w-6 items-center justify-center rounded-full border border-stone-700 bg-stone-900 text-stone-400 shadow-lg transition-colors hover:border-gold-bg/40 hover:text-gold-bg"
        >
          {isCollapsed ? <ChevronRight size={13} /> : <ChevronLeft size={13} />}
        </button>

        {/* Wordmark */}
        <div className={`flex items-center ${isCollapsed ? 'justify-center py-7' : 'justify-start px-5 pt-8 pb-7'}`}>
          <div className={isCollapsed ? 'scale-[0.72]' : ''}>
            <SunlightTextLogo light collapsed={false} />
          </div>
        </div>

        <nav className={`flex flex-1 flex-col gap-1 ${isCollapsed ? 'px-2.5' : 'px-3'}`} aria-label="Primary">
          {!isCollapsed && (
            <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-stone-600">Workspace</p>
          )}
          {navItems.map(item => (
            <NavButton key={item.id} item={item} />
          ))}
          <StorageMeter />
        </nav>

        <div className={`border-t border-white/[0.06] py-4 ${isCollapsed ? 'px-2.5' : 'px-5'}`}>
          <div className={`flex items-center gap-2.5 ${isCollapsed ? 'justify-center' : ''}`}>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-gold-bg/25 bg-gold-bg/10 font-serif text-[13px] font-semibold text-[#e9cf86]">
              {defaultDept ? defaultDept.slice(0, 1).toUpperCase() : 'S'}
            </div>
            {!isCollapsed && (
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-stone-200">{defaultDept || 'Signed out'}</p>
                <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-stone-500">
                  {isUserAdmin ? 'Purchasing · Admin' : 'Department staff'}
                </p>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* ============ MOBILE: TOP BAR + DOCK ============ */}
      <div className="md:hidden fixed top-0 inset-x-0 z-40 flex h-14 items-center justify-between gap-3 border-b border-black/40 bg-[#140303]/95 px-4 backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <div className="scale-[0.62] origin-left">
            <SunlightTextLogo light />
          </div>
        </div>
        <button
          onClick={() => setIsMobileMenuOpen(true)}
          aria-label="Open navigation menu"
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-stone-300 active:scale-95 transition-transform"
        >
          <Menu size={18} />
        </button>
      </div>

      {/* Mobile sheet with the full labelled navigation */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="md:hidden fixed inset-0 z-[70] bg-stone-950/70 backdrop-blur-sm"
            onClick={() => setIsMobileMenuOpen(false)}
          >
            <motion.div
              initial={{ y: 24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 24, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 320, damping: 34 }}
              onClick={(e) => e.stopPropagation()}
              className="absolute inset-x-3 bottom-3 rounded-2xl border border-white/10 bg-[#140303] p-4 text-white shadow-2xl"
            >
              <div className="mb-3 flex items-center justify-between">
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-stone-500">Navigate</p>
                <button
                  onClick={() => setIsMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-stone-400 hover:bg-white/5"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {navItems.map(item => {
                  const Icon = item.icon;
                  const isActive = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => handleNavigate(item.id)}
                      className={`flex items-center gap-2.5 rounded-xl px-3 py-3 text-left text-xs font-semibold transition-colors ${
                        isActive ? 'bg-maroon-bg text-[#f2dd9b] ring-1 ring-inset ring-gold-bg/25' : 'text-stone-300 hover:bg-white/[0.06]'
                      }`}
                    >
                      <Icon size={16} className={isActive ? 'text-gold-bg' : 'text-stone-500'} />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom dock — four thumb-reach destinations */}
      <nav
        className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-black/50 bg-[#140303]/97 pb-[env(safe-area-inset-bottom)] backdrop-blur-md"
        aria-label="Primary mobile"
      >
        <div className="flex items-stretch justify-around px-1">
          {navItems.filter(i => ['dashboard', 'requisitions', 'new-request', 'inventory'].includes(i.id)).map(item => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleNavigate(item.id)}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                className="relative flex min-w-[64px] flex-1 flex-col items-center gap-1 py-2.5 active:scale-95 transition-transform"
              >
                {isActive && <span className="absolute top-0 h-0.5 w-8 rounded-full bg-gold-bg" aria-hidden="true" />}
                <Icon size={20} strokeWidth={isActive ? 2.3 : 1.8} className={isActive ? 'text-gold-bg' : 'text-stone-500'} />
                <span className={`text-[10px] tracking-tight ${isActive ? 'font-semibold text-[#f2dd9b]' : 'font-medium text-stone-500'}`}>
                  {item.label === 'Dept Inventory' ? 'Inventory' : item.label === 'New Request' ? 'New' : item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};

export default Sidebar;
