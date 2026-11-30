import React from 'react';
import { Search, Cloud, Bell, RefreshCw, Moon, Sun, CheckCircle2, PenTool, Sparkles, Zap } from 'lucide-react';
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

  return (
    <header className="bg-white/80 dark:bg-stone-900 h-16 flex items-center justify-between px-8 border-b border-stone-200/50 dark:border-stone-800 transition-colors duration-300">
      <div className="flex items-center gap-3">
        {dbStatus.connectionTested && (
          <div className="flex items-center gap-2 px-3 py-1 bg-stone-50 dark:bg-stone-950 rounded-full border border-stone-200 dark:border-stone-800">
            <div className={`w-1.5 h-1.5 rounded-full ${dbStatus.isCloudReady ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
            <span className="text-[10px] font-black uppercase tracking-widest text-stone-600 dark:text-stone-400">
              {dbStatus.isCloudReady ? 'Cloud Active' : 'Local Fallback'}
            </span>
          </div>
        )}

        {isAdmin && onOpenMasterEdit && (
          <button
            id="header-btn-all-requisitions"
            type="button"
            onClick={onOpenMasterEdit}
            className={`px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all shadow-2xs active:scale-95 cursor-pointer ${
              isMasterEditMode
                ? 'bg-amber-500 text-stone-950 ring-2 ring-amber-400/50'
                : 'bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300'
            }`}
            title="Display all requisitions across all departments and edit any detail"
          >
            <Sparkles size={13} className={isMasterEditMode ? "text-stone-950 animate-spin" : "text-amber-600 dark:text-gold-text"} />
            <span className="hidden sm:inline">All Requisitions & Edit</span>
            <span className="sm:hidden">All Req</span>
          </button>
        )}
      </div>
      <div className="flex items-center gap-3 sm:gap-5">
        {onToggleLightestMode && (
          <button
            type="button"
            onClick={onToggleLightestMode}
            className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer border ${
              isLightestMode
                ? 'bg-amber-400 text-stone-950 border-amber-500 shadow-xs ring-2 ring-amber-400/40'
                : 'bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-700'
            }`}
            title={isLightestMode ? "⚡ Lightest Mode Active (Lenovo Tab M8 Optimized) — Tap to switch to Standard Mode" : "⚡ Turn ON Lightest Mode (Lenovo Tab M8 HD Ultra-Performance)"}
          >
            <Zap size={11} className={isLightestMode ? "text-stone-950 fill-stone-950" : "text-amber-500"} />
            <span className="hidden md:inline">{isLightestMode ? "⚡ Lightest Mode (TB-8505F)" : "Lightest Mode"}</span>
            <span className="md:hidden">{isLightestMode ? "⚡ Light" : "Eco"}</span>
          </button>
        )}

        <button
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="relative text-stone-500 hover:text-maroon-bg dark:text-stone-400 dark:hover:text-gold-text transition-colors"
          title="Toggle Theme"
        >
          {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
        </button>
        <button
          type="button"
          onClick={handleSync}
          disabled={isSyncing}
          className="relative text-stone-500 hover:text-maroon-bg dark:text-stone-400 dark:hover:text-gold-text transition-colors"
          title="Cloud Sync"
        >
          <Cloud size={20} />
          {isSyncing && <RefreshCw size={12} className="absolute -top-1 -right-1 animate-spin text-maroon-bg dark:text-gold-text" />}
        </button>
        <div className="relative" ref={notificationRef}>
          <button 
            onClick={() => setShowNotifications(!showNotifications)}
            className="relative text-stone-500 hover:text-maroon-bg dark:text-stone-400 dark:hover:text-gold-text transition-colors"
          >
            <Bell size={20} />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-maroon-bg dark:bg-gold-bg rounded-full border-2 border-white dark:border-stone-900" />
            )}
          </button>
          
          <AnimatePresence>
            {showNotifications && (
              <motion.div 
                initial={{ opacity: 0, y: 10, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.95 }}
                transition={{ duration: 0.2 }}
                className="absolute right-0 mt-4 w-80 bg-white dark:bg-stone-900 rounded-2xl shadow-xl border border-stone-200 dark:border-stone-800 overflow-hidden z-50"
              >
                <div className="p-4 border-b border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 flex justify-between items-center">
                  <h3 className="font-bold text-stone-900 dark:text-stone-100">Notifications</h3>
                  <span className="text-[10px] font-black bg-maroon-bg text-gold-text px-2 py-0.5 rounded-full">{unreadCount} New</span>
                </div>
                <div className="max-h-96 overflow-y-auto">
                  {deptNotifications.length === 0 ? (
                    <div className="p-8 text-center text-stone-500 dark:text-stone-400 text-sm">
                      No new notifications
                    </div>
                  ) : (
                    <div className="divide-y divide-stone-100 dark:divide-stone-800">
                      {deptNotifications.map(req => (
                        <div key={req.id} className="p-4 hover:bg-stone-50 dark:hover:bg-stone-800/50 transition-colors cursor-pointer">
                          <div className="flex gap-3">
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
                              req.status === 'For signing' ? 'bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400' : 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400'
                            }`}>
                              {req.status === 'For signing' ? <PenTool size={14} /> : <CheckCircle2 size={14} />}
                            </div>
                            <div>
                              <p className="text-sm font-bold text-stone-900 dark:text-stone-100 mb-1">
                                {req.status === 'For signing' ? 'Signature Required' : 'For Pick Up'}
                              </p>
                              <p className="text-xs text-stone-500 dark:text-stone-400 line-clamp-2">
                                Requisition <span className="font-mono font-bold text-stone-700 dark:text-stone-300">{req.id}</span> from {req.requester} is {req.status === 'For signing' ? 'waiting for your signature' : 'ready for collection'}.
                              </p>
                              <p className="text-[10px] text-stone-400 dark:text-stone-500 mt-2 font-medium">
                                {new Date(req.date).toLocaleString()}
                              </p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <div className="flex items-center gap-3 border-l border-stone-200 dark:border-stone-800 pl-6">
          <div className="text-right">
            <p className="text-sm font-bold text-stone-900 dark:text-stone-100">{defaultDept || 'No Department'}</p>
            <p className="text-xs text-stone-500 dark:text-stone-400 font-medium">{isAdmin ? 'Administrator' : 'Staff'}</p>
          </div>
          <div className="w-10 h-10 rounded-full bg-maroon-bg dark:bg-maroon-900 text-white dark:text-gold-text flex items-center justify-center font-bold text-base shadow-md border border-transparent dark:border-maroon-800">
            {defaultDept ? defaultDept.slice(0, 2).toUpperCase() : '?'}
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;
