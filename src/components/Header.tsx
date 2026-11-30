import React from 'react';
import { Cloud, Bell, Moon, Sun, CheckCircle2, PenTool, Zap, RefreshCw, Sparkles } from 'lucide-react';
import { Department, Requisition } from '../../types';
import { useTheme } from './ThemeProvider';
import { AnimatePresence, motion } from 'framer-motion';

interface HeaderProps {
  defaultDept: Department | null;
  isAdmin: boolean;
  isSyncing: boolean;
  handleSync: () => void;
  unreadCount: number;
  showNotifications: boolean;
  setShowNotifications: (show: boolean) => void;
  deptNotifications: Requisition[];
  notificationRef: React.RefObject<HTMLDivElement>;
  dbStatus: {
    isUsingFallback: boolean;
    connectionTested: boolean;
    isCloudReady: boolean;
  };
  onOpenMasterEdit?: () => void;
  isMasterEditMode?: boolean;
  isLightestMode?: boolean;
  onToggleLightestMode?: () => void;
}

const IconButton: React.FC<{
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  title?: string;
}> = ({ label, onClick, disabled, children, title }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-label={label}
    title={title || label}
    className="relative flex h-9 w-9 items-center justify-center rounded-lg text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900 disabled:opacity-60 dark:text-stone-400 dark:hover:bg-white/[0.06] dark:hover:text-stone-100"
  >
    {children}
  </button>
);

const Header: React.FC<HeaderProps> = ({
  defaultDept,
  isAdmin,
  isSyncing,
  handleSync,
  unreadCount,
  showNotifications,
  setShowNotifications,
  deptNotifications,
  notificationRef,
  dbStatus,
  onOpenMasterEdit,
  isMasterEditMode,
  isLightestMode = false,
  onToggleLightestMode
}) => {
  const { theme, setTheme } = useTheme();

  const isCloud = dbStatus.isCloudReady;

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-stone-200/70 bg-white/85 px-4 backdrop-blur-xl transition-colors duration-300 dark:border-white/[0.07] dark:bg-stone-950/80 sm:px-6 md:pl-8">
      {/* Left: environment status + admin scope switch */}
      <div className="flex min-w-0 items-center gap-2">
        {dbStatus.connectionTested && (
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-stone-200/80 bg-stone-50 px-2.5 py-1 text-[11px] font-medium text-stone-600 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-stone-400"
            title={isCloud ? 'Connected to the cloud database' : 'Cloud unreachable — data is stored locally on this device'}
          >
            <span
              className={`relative flex h-1.5 w-1.5 rounded-full ${isCloud ? 'bg-emerald-500' : 'bg-amber-500'}`}
              aria-hidden="true"
            >
              {isCloud && <span className="absolute inset-0 rounded-full bg-emerald-500 animate-breathe" />}
            </span>
            <span className="hidden sm:inline">{isCloud ? 'Cloud synced' : 'Offline copy'}</span>
          </span>
        )}

        {isAdmin && onOpenMasterEdit && (
          <button
            id="header-btn-all-requisitions"
            type="button"
            onClick={onOpenMasterEdit}
            aria-pressed={isMasterEditMode}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
              isMasterEditMode
                ? 'border-gold-bg/40 bg-gold-bg/15 text-[#8a6a12] dark:text-[#e2c15c]'
                : 'border-stone-200 bg-white text-stone-600 hover:border-stone-300 hover:text-stone-900 dark:border-white/[0.08] dark:bg-transparent dark:text-stone-400 dark:hover:text-stone-100'
            }`}
            title="Show requisitions from every department and unlock editing for any detail"
          >
            <Sparkles size={13} className={isMasterEditMode ? 'text-gold-bg' : 'text-stone-400'} />
            <span className="hidden lg:inline">{isMasterEditMode ? 'All departments active' : 'All requisitions'}</span>
            <span className="lg:hidden">All</span>
          </button>
        )}
      </div>

      {/* Right: utilities, notifications, identity */}
      <div className="flex items-center gap-1 sm:gap-1.5">
        {onToggleLightestMode && (
          <button
            type="button"
            onClick={onToggleLightestMode}
            aria-pressed={isLightestMode}
            className={`mr-1 inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
              isLightestMode
                ? 'border-gold-bg/40 bg-gold-bg/15 text-[#8a6a12] dark:text-[#e2c15c]'
                : 'border-stone-200 bg-white text-stone-500 hover:text-stone-900 dark:border-white/[0.08] dark:bg-transparent dark:text-stone-400 dark:hover:text-stone-100'
            }`}
            title={isLightestMode ? 'Lightest Mode is on — tap to restore full visual effects' : 'Turn on Lightest Mode for low-spec tablets (Lenovo Tab M8)'}
          >
            <Zap size={12} className={isLightestMode ? 'fill-current text-gold-bg' : ''} />
            <span className="hidden md:inline">{isLightestMode ? 'Lightest' : 'Eco mode'}</span>
          </button>
        )}

        <IconButton
          label="Sync with cloud"
          onClick={handleSync}
          disabled={isSyncing}
          title={isSyncing ? 'Syncing…' : 'Sync with cloud'}
        >
          <Cloud size={19} strokeWidth={1.8} />
          {isSyncing && (
            <RefreshCw size={11} className="absolute -right-0.5 -top-0.5 animate-spin text-maroon-bg dark:text-gold-bg" />
          )}
        </IconButton>

        <IconButton
          label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        >
          {theme === 'dark' ? <Sun size={19} strokeWidth={1.8} /> : <Moon size={19} strokeWidth={1.8} />}
        </IconButton>

        <div className="relative" ref={notificationRef}>
          <IconButton
            label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
            onClick={() => setShowNotifications(!showNotifications)}
          >
            <Bell size={19} strokeWidth={1.8} />
            {unreadCount > 0 && (
              <span className="absolute right-1.5 top-1.5 flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-60 animate-breathe" />
                <span className="relative inline-flex h-2 w-2 rounded-full border border-white bg-rose-500 dark:border-stone-950" />
              </span>
            )}
          </IconButton>

          <AnimatePresence>
            {showNotifications && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.98 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                className="absolute right-0 mt-2 w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-[0_24px_60px_-24px_rgba(28,25,23,0.35)] dark:border-white/[0.08] dark:bg-stone-900"
                role="dialog"
                aria-label="Notifications"
              >
                <div className="flex items-center justify-between border-b border-stone-100 px-4 py-3 dark:border-white/[0.06]">
                  <div>
                    <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">Notifications</h3>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      {unreadCount > 0 ? `${unreadCount} awaiting your action` : 'You are all caught up'}
                    </p>
                  </div>
                  <span className="rounded-full bg-maroon-bg px-2 py-0.5 font-mono text-[10px] font-semibold text-[#e2c15c]">
                    {unreadCount}
                  </span>
                </div>
                <div className="max-h-96 overflow-y-auto">
                  {deptNotifications.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
                      <CheckCircle2 size={26} className="text-emerald-500/80" />
                      <p className="text-xs font-medium text-stone-600 dark:text-stone-300">Nothing needs your signature</p>
                      <p className="text-[11px] text-stone-400">New requests for {defaultDept || 'your department'} will appear here.</p>
                    </div>
                  ) : (
                    <ul className="divide-y divide-stone-100 dark:divide-white/[0.06]">
                      {deptNotifications.map(req => (
                        <li
                          key={req.id}
                          className="flex gap-3 px-4 py-3 transition-colors hover:bg-stone-50 dark:hover:bg-white/[0.03]"
                        >
                          <span
                            className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                              req.status === 'For signing'
                                ? 'bg-purple-50 text-purple-700 dark:bg-purple-500/15 dark:text-purple-300'
                                : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                            }`}
                          >
                            {req.status === 'For signing' ? <PenTool size={14} /> : <CheckCircle2 size={14} />}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                              {req.status === 'For signing' ? 'Signature required' : 'Ready for pickup'}
                            </p>
                            <p className="mt-0.5 text-[11px] leading-relaxed text-stone-500 dark:text-stone-400">
                              <span className="font-mono font-medium text-stone-700 dark:text-stone-300">{req.id}</span>
                              {' · '}
                              {req.requester}
                            </p>
                            <p className="mt-1 font-mono text-[10px] text-stone-400">
                              {new Date(req.date).toLocaleString(undefined, {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit'
                              })}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="mx-1 hidden h-6 w-px bg-stone-200 dark:bg-white/10 sm:block" />

        <div className="flex items-center gap-2.5 pl-1">
          <div className="hidden text-right leading-tight sm:block">
            <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">{defaultDept || 'No department'}</p>
            <p className="text-[10px] font-medium uppercase tracking-[0.1em] text-stone-400">
              {isAdmin ? 'Administrator' : 'Staff'}
            </p>
          </div>
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-maroon-bg font-serif text-sm text-[#e9cf86] ring-2 ring-gold-bg/25 ring-offset-2 ring-offset-white dark:ring-offset-stone-950">
            {defaultDept ? defaultDept.slice(0, 2).toUpperCase() : '?'}
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;
