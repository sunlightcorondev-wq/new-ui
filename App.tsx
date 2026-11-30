
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { 
  Bell, 
  Search, 
  ShieldCheck,
  Zap,
  ArrowRight,
  Cloud,
  RefreshCw,
  AlertTriangle
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { InventoryItem, Requisition, Department, RequestStatus } from './types';
import Dashboard from './components/Dashboard';
import RequisitionList from './components/RequisitionList';
import PRPrintStudio from './components/PRPrintStudio';
import RequisitionForm from './components/RequisitionForm';
import Inventory from './components/Inventory';
import Settings from './components/Settings';
import DepartmentHead from './src/components/DepartmentHead';
import Sidebar from './src/components/Sidebar';
import Header from './src/components/Header';
import { useTheme } from './src/components/ThemeProvider';
import { SunlightTextLogo } from './src/components/SunlightTextLogo';
import { MaintenanceScreen } from './src/components/MaintenanceScreen';
import { OfflineScreen } from './src/components/OfflineScreen';
import { LoginGate } from './src/components/LoginGate';
import { useDatabaseInit } from './src/hooks/useDatabaseInit';
import { 
  saveRequisitionDb, 
  updateRequisitionDb, 
  updateStatusDb,
  deleteRequisitionDb,
  saveConfig,
  getConfig,
  getInventory
} from './services/database';
import { transferWarehouseToDept } from './services/deptInventory';
import { findWarehouseMatch } from './src/utils/itemCategory';
import { deleteFile } from './services/supabaseService';
import { Toaster, toast } from 'sonner';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { playNotificationChime, ChimeType } from './src/utils/audioChime';

const queryClient = new QueryClient();

type View = 'dashboard' | 'requisitions' | 'print-studio' | 'new-request' | 'inventory' | 'department-head' | 'settings';

const LoadingScreen = ({ message = 'Preparing your workspace' }: { message?: string }) => (
  <div
    className="fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-[#140303]"
    role="status"
    aria-live="polite"
  >
    {/* Single soft light source — no competing blur orbs */}
    <div
      className="pointer-events-none absolute inset-0"
      style={{
        background:
          'radial-gradient(60% 50% at 50% 38%, rgba(120, 14, 14, 0.55) 0%, rgba(20, 3, 3, 0) 70%)',
      }}
      aria-hidden="true"
    />

    <div className="relative animate-flourish">
      <div className="scale-110">
        <SunlightTextLogo light />
      </div>
    </div>

    <div className="relative mt-14 flex w-56 flex-col items-center gap-4">
      <div className="h-[2px] w-full overflow-hidden rounded-full bg-white/10">
        <div className="h-full w-1/3 rounded-full bg-gradient-to-r from-gold-bg/10 via-gold-bg to-gold-bg/10 animate-[loading-slide_1.4s_ease-in-out_infinite]" />
      </div>
      <p className="text-[11px] font-medium tracking-[0.16em] text-[#e2c15c]/70 uppercase">{message}</p>
    </div>

    <div className="absolute bottom-10 flex items-center gap-2.5 text-[10px] font-medium uppercase tracking-[0.2em] text-[#e2c15c]/30">
      <span className="h-px w-6 bg-current" aria-hidden="true" />
      Purchasing Department
      <span className="h-px w-6 bg-current" aria-hidden="true" />
    </div>
  </div>
);

export default function App() {
  const isMaintenanceMode = import.meta.env.VITE_MAINTENANCE_MODE === 'true';

  if (isMaintenanceMode) {
    return <MaintenanceScreen />;
  }

  return (
    <QueryClientProvider client={queryClient}>
      <AppContent />
      <Toaster position="top-right" richColors />
    </QueryClientProvider>
  );
}

function AppContent() {
  const [activeView, setActiveView] = useState<View>('dashboard');
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const { 
    inventory,
    deptInventory,
    setInventory, 
    setDeptInventory,
    requisitions, 
    setRequisitions, 
    availableDepartments, 
    setAvailableDepartments, 
    departmentHeads,
    setDepartmentHeads,
    updateDepartmentsAndHeads,
    isLoading,
    error,
    dbStatus,
    refresh: handleCloudSync
  } = useDatabaseInit();



  // DEFAULT DEPARTMENT SET TO NULL (BLANK), UNLESS PREVIOUSLY LOGGED IN
  const [defaultDept, setDefaultDept] = useState<Department | null>(() => {
    if (localStorage.getItem('sunlight_has_logged_in_once') === 'true') {
      const saved = localStorage.getItem('sunlight_default_dept');
      if (saved === 'Kitchen') {
        localStorage.setItem('sunlight_default_dept', 'Main Kitchen');
        return 'Main Kitchen';
      }
      if (saved === 'Kitchen-Cafeteria') {
        localStorage.setItem('sunlight_default_dept', 'Cafeteria');
        return 'Cafeteria';
      }
      return saved ? (saved as Department) : null;
    }
    return null;
  });
  const [isManualAdmin, setIsManualAdmin] = useState<boolean>(() => {
    const saved = localStorage.getItem('sunlight_is_admin');
    return saved === 'true';
  });
  const [masterEditMode, setMasterEditMode] = useState<boolean>(false);
  const [isLightestMode, setIsLightestMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('sunlight_lightest_mode');
      if (saved !== null) {
        return saved === 'true';
      }
      // Auto-detect Lenovo Tab M8 HD (TB-8505F) or low-spec Android devices
      const ua = navigator.userAgent || '';
      const isLenovoTab = /TB-?8505|Lenovo\s+Tab\s+M8/i.test(ua);
      const isLowSpec = (/Android/i.test(ua) && /Lenovo|Tablet/i.test(ua)) || 
                        ((navigator as any).deviceMemory && (navigator as any).deviceMemory <= 3);
      if (isLenovoTab || isLowSpec) {
        localStorage.setItem('sunlight_lightest_mode', 'true');
        return true;
      }
    }
    return false;
  });
  const [isLoaded, setIsLoaded] = useState(false);

  // Load Lightest Mode preference from server
  useEffect(() => {
    const loadLightestMode = async () => {
      const saved = await getConfig('isLightestMode');
      if (saved !== null) {
        setIsLightestMode(!!saved);
        localStorage.setItem('sunlight_lightest_mode', String(!!saved));
      }
      setIsLoaded(true);
    };
    loadLightestMode();
  }, []);

  const handleToggleLightestMode = (targetState?: boolean) => {
    setIsLightestMode(prev => {
      const next = targetState !== undefined ? targetState : !prev;
      localStorage.setItem('sunlight_lightest_mode', String(next));
      saveConfig('isLightestMode', next);
      if (next) {
        toast.success("⚡ Lightest Mode Active: Optimized for Lenovo Tab M8 (TB-8505F) with zero lag", { duration: 3000 });
      } else {
        toast.info("Standard Mode restored");
      }
      return next;
    });
  };

  const isAdmin = useMemo(() => {
    return (defaultDept === 'Purchasing' || defaultDept === 'Admin') || isManualAdmin;
  }, [defaultDept, isManualAdmin]);

  // Persist settings
  useEffect(() => {
    if (defaultDept) {
      localStorage.setItem('sunlight_default_dept', defaultDept);
    } else {
      localStorage.removeItem('sunlight_default_dept');
    }
    // Reset manual admin when department changes
    setIsManualAdmin(false);
  }, [defaultDept]);

  useEffect(() => {
    localStorage.setItem('sunlight_is_admin', String(isManualAdmin));
  }, [isManualAdmin]);

  // Guard print-studio view for Admin only
  useEffect(() => {
    if (activeView === 'print-studio' && !isAdmin) {
      setActiveView('requisitions');
    }
  }, [activeView, isAdmin]);

  const [showNotifications, setShowNotifications] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingView, setPendingView] = useState<View | null>(null);
  const formRef = useRef<{ isDirty: () => boolean; getAttachment: () => string | null; resetForm: () => void }>(null);

  const handleNavigate = async (newView: View) => {
    console.log("handleNavigate called. Current view:", activeView, "Target view:", newView);
    if (activeView === 'new-request' && formRef.current?.isDirty()) {
      setPendingView(newView);
    } else {
      setActiveView(newView);
    }
  };

  const notificationRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [chimeEnabled, setChimeEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem('sunlight_chime_enabled');
    return saved !== 'false';
  });
  const [chimeType, setChimeType] = useState<ChimeType>(() => {
    const saved = localStorage.getItem('sunlight_chime_type');
    return (saved as ChimeType) || 'bell';
  });
  const [chimeVolume, setChimeVolume] = useState<number>(() => {
    const saved = localStorage.getItem('sunlight_chime_volume');
    return saved ? parseFloat(saved) : 0.5;
  });

  useEffect(() => {
    localStorage.setItem('sunlight_chime_enabled', String(chimeEnabled));
  }, [chimeEnabled]);

  useEffect(() => {
    localStorage.setItem('sunlight_chime_type', chimeType);
  }, [chimeType]);

  useEffect(() => {
    localStorage.setItem('sunlight_chime_volume', String(chimeVolume));
  }, [chimeVolume]);
  const { theme, setTheme } = useTheme();
  const isDarkMode = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  const [bgConfig, setBgConfig] = useState<{ bgUrlDark?: string; bgUrlLight?: string }>({
    bgUrlDark: import.meta.env.VITE_BG_URL_DARK || '',
    bgUrlLight: import.meta.env.VITE_BG_URL_LIGHT || 'https://i.ibb.co/FkH6MZVk/486295351-1190977103027465-6274870662942126036-n-1.jpg'
  });

  useEffect(() => {
    const loadBgConfig = async () => {
      // 1. Try to load from database
      let saved = await getConfig('bg_config');
      
      // 2. If not in database, try to load from localStorage (migration)
      if (!saved) {
        const localSaved = localStorage.getItem('sunlight_bg_config');
        if (localSaved) {
          const parsed = JSON.parse(localSaved);
          if (parsed) {
            // Try to save to database
            await saveConfig('bg_config', parsed);
            
            // Verify if it was saved
            const verified = await getConfig('bg_config');
            if (verified) {
              saved = parsed;
              localStorage.removeItem('sunlight_bg_config');
              toast.success('Background settings migrated to cloud');
            } else {
              // If saving failed, keep it in localStorage
              saved = parsed;
              toast.warning('Could not sync background settings to cloud. Using local settings.');
            }
          }
        }
      }
      
      if (saved) {
        setBgConfig(saved);
      }
    };
    loadBgConfig();
  }, []);


  const [warehouseInventoryEnabled, setWarehouseInventoryEnabled] = useState<boolean>(true);

  useEffect(() => {
    const loadWarehouseConfig = async () => {
      const saved = await getConfig('warehouse_inventory_enabled');
      if (saved !== null && saved !== undefined) {
        setWarehouseInventoryEnabled(Boolean(saved));
      }
    };
    loadWarehouseConfig();
  }, []);

  const handleToggleWarehouseInventory = async (enabled: boolean) => {
    setWarehouseInventoryEnabled(enabled);
    await saveConfig('warehouse_inventory_enabled', enabled);
    toast.success(enabled ? 'Warehouse inventory enabled for all departments' : 'Warehouse inventory disabled for all departments');
  };

  const handleUpdateBgConfig = async (config: { bgUrlDark?: string; bgUrlLight?: string }) => {
    setBgConfig(config);
    await saveConfig('bg_config', config);
    toast.success('Background settings updated');
  };

  const handleSaveDeptHeads = async (heads: Record<string, string>) => {
    setDepartmentHeads(heads);
    await updateDepartmentsAndHeads(availableDepartments, heads);
    toast.success('Department heads updated successfully');
  };

  useEffect(() => {
    const root = document.documentElement;
    const body = document.body;

    // Compute a readable backdrop once per theme change (titles sit directly on the photo)
    const dark = isDarkMode;
    root.style.setProperty('--backdrop-tint', dark
      ? 'rgba(12, 10, 9, 0.62)'
      : 'rgba(247, 245, 242, 0.7)');

    if (isLightestMode) {
      root.classList.add('lightest-mode');
      body.classList.add('lightest-mode');
      body.style.backgroundImage = 'none';
      body.style.backgroundColor = isDarkMode ? '#0c0a09' : '#f5f5f4';
      body.style.backgroundAttachment = 'scroll';
      return;
    }

    root.classList.remove('lightest-mode');
    body.classList.remove('lightest-mode');

    const bgUrl = isDarkMode 
      ? (bgConfig.bgUrlDark || import.meta.env.VITE_BG_URL_DARK) 
      : (bgConfig.bgUrlLight || import.meta.env.VITE_BG_URL_LIGHT || 'https://i.ibb.co/FkH6MZVk/486295351-1190977103027465-6274870662942126036-n-1.jpg');

    if (bgUrl) {
      const tint = dark ? 'rgba(0, 0, 0, 0.45)' : 'rgba(255, 255, 255, 0.12)';
      body.style.backgroundImage = `linear-gradient(${tint}, ${tint}), url(${bgUrl})`;
      body.style.backgroundColor = 'transparent';
      body.style.backgroundSize = 'cover';
      body.style.backgroundPosition = 'center';
      body.style.backgroundAttachment = 'fixed';
    } else {
      body.style.backgroundImage = '';
      body.style.backgroundColor = '';
    }
  }, [isDarkMode, bgConfig, isLightestMode]);

  // Filter notifications only for specific statuses and active department
  const deptNotifications = requisitions.filter(r => 
    defaultDept && r.department === defaultDept && (r.status === 'For signing' || r.status === 'For Pick Up')
  );
  const unreadCount = deptNotifications.length;
  const prevUnreadCount = useRef(unreadCount);

  // Request notification permission
  useEffect(() => {
    if ('Notification' in window && Notification.permission !== 'granted') {
      Notification.requestPermission();
    }

    const handleClickOutside = (event: MouseEvent) => {
      if (notificationRef.current && !notificationRef.current.contains(event.target as Node)) {
        setShowNotifications(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Trigger browser notifications and chime
  useEffect(() => {
    if (unreadCount > prevUnreadCount.current) {
      if (chimeEnabled) {
        playNotificationChime(chimeType, chimeVolume);
      }
      if (Notification.permission === 'granted') {
        deptNotifications.forEach(req => {
          if (req.status === 'For signing') {
            new Notification('New Requisition for Signing', {
              body: `Requisition ${req.id} from ${req.requester} needs your signature.`,
              icon: '/notification-icon.png'
            });
          } else if (req.status === 'For Pick Up') {
            new Notification('Requisition For Pick Up', {
              body: `Requisition ${req.id} from ${req.requester} is ready for collection.`, 
              icon: '/notification-icon.png'
            });
          }
        });
      }
    }
    prevUnreadCount.current = unreadCount;
  }, [unreadCount, deptNotifications, chimeEnabled, chimeType, chimeVolume]);

  // Add a log to detect if AppContent re-mounts
  useEffect(() => {
    return () => {};
  }, []);

  const handleSync = useCallback(async (silent = false) => {
    // Use a ref to track syncing state to avoid dependency on isSyncing in handleSync
    if (isSyncingRef.current) return;
    isSyncingRef.current = true;
    setIsSyncing(true);
    try {
      await handleCloudSync(true); // Use silent=true to avoid full-screen LoadingScreen
      if (!silent) {
        toast.success('System synchronized with cloud');
      }
    } catch (error) {
      if (!silent) {
        toast.error('Sync failed. Please check connection.');
      }
      console.error('Sync failed:', error);
    } finally {
      setTimeout(() => {
        isSyncingRef.current = false;
        setIsSyncing(false);
      }, 800);
    }
  }, [handleCloudSync]);

  const isSyncingRef = useRef(false);

  // Auto-sync every 30 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      handleSync(true);
    }, 30000);

    return () => clearInterval(interval);
  }, [handleSync]);

  const handleNewRequisition = async (req: Requisition | Requisition[]) => {
    const newReqs = Array.isArray(req) ? req : [req];
    setRequisitions(prev => [...newReqs, ...prev]);
    setActiveView('requisitions');
    for (const r of newReqs) {
      try {
        await saveRequisitionDb(r);
      } catch (err) {
        console.error("Failed to save requisition to DB:", err);
      }
    }
    if (newReqs.length > 1) {
      toast.success(`Created ${newReqs.length} requisitions: ${newReqs.map(r => r.id).join(' & ')}`);
    } else if (newReqs.length === 1) {
      toast.success(`Requisition ${newReqs[0].id} submitted successfully`);
    }
  };

  const processWarehouseRelease = async (requisition: Requisition, newStatus: RequestStatus) => {
    const isWarehouseReq = requisition.id.includes('-WH-');
    const isCompleting = newStatus === 'For Pick Up' || newStatus === 'Completed';
    const wasAlreadyCompleting = requisition.status === 'For Pick Up' || requisition.status === 'Completed';
    
    // Find items that should be treated as warehouse items
    const warehouseItems = requisition.items.filter(it => {
      if (it.rejected) return false;
      // If it's explicitly marked as Warehouse source
      if (it.source === 'Warehouse') return true;
      // If the PR is a warehouse withdrawal and source is not explicitly Purchase
      if (isWarehouseReq && it.source !== 'Purchase') return true;
      return false;
    });

    if (isCompleting && !wasAlreadyCompleting && warehouseItems.length > 0) {
      console.log(`[WORKFLOW] Triggering warehouse release for PR ${requisition.id}. Transition: ${requisition.status} -> ${newStatus}`);
      toast.info(`Processing warehouse release for ${warehouseItems.length} items...`, { duration: 2000 });
      try {
        const warehouseInv = await getInventory();

        for (const item of warehouseItems) {
          const whMatch = findWarehouseMatch(item, warehouseInv);
          
          if (whMatch) {
            try {
              await transferWarehouseToDept({
                warehouseItemId: whMatch.id,
                department: requisition.department,
                quantity: item.quantity,
                performedBy: defaultDept || 'Authorized Staff',
                receiverName: requisition.requester,
                referenceNo: requisition.id,
                notes: `Automatic transfer from Requisition ${requisition.id}`
              });
              console.log(`[TRANSFER SUCCESS] ${item.quantity} ${item.unit} of ${item.name} (Matched: ${whMatch.name}) to ${requisition.department}`);
            } catch (transferErr: any) {
              console.warn(`[TRANSFER FAILED] ${item.name}:`, transferErr);
              toast.error(`Transfer failed for ${item.name}: ${transferErr.message || 'Unknown error'}`);
            }
          } else {
            console.warn(`[TRANSFER SKIP] No warehouse match for item: ${item.name}`);
            if (isWarehouseReq) {
              toast.warning(`Item "${item.name}" not found in Warehouse database. Skipping deduction.`);
            }
          }
        }
        toast.success(`Warehouse inventory updated for ${requisition.id}`);
      } catch (err) {
        console.error("Stock release service error:", err);
        toast.error("Automated stock release failed. Please check inventory manually.");
      }
    }
  };

  const updateRequisitionStatus = async (id: string, status: RequestStatus, reason?: string | null) => {
    const existingReq = requisitions.find(r => r.id === id);
    if (!existingReq) return;
    
    if ((status === 'Completed' || status === 'Rejected') && existingReq.attachment) {
      await deleteFile('sunlightrequisition', existingReq.attachment);
      await updateRequisitionDb({ ...existingReq, attachment: undefined });
    }

    // AUTO-TRANSFER logic moved to helper
    await processWarehouseRelease(existingReq, status);

    setRequisitions(prev => prev.map(r => r.id === id ? { 
      ...r, 
      status, 
      rejectionReason: reason === null ? undefined : (reason || r.rejectionReason),
      attachment: (status === 'Completed' || status === 'Rejected') ? undefined : r.attachment
    } : r));
    
    try {
      await updateStatusDb(id, status, reason);
      toast.info(`Status updated to ${status}`);
    } catch (err) {
      toast.error('Status update failed');
      console.error("Failed to update status in DB:", err);
    }
  };

  const handleUpdateRequisition = async (updatedReq: Requisition) => {
    const oldReq = requisitions.find(r => r.id === updatedReq.id);
    
    // Check if status is changing to a completing state to trigger warehouse release
    if (oldReq && updatedReq.status !== oldReq.status) {
      await processWarehouseRelease(oldReq, updatedReq.status);
    }

    setRequisitions(prev => prev.map(r => r.id === updatedReq.id ? updatedReq : r));
    if (activeView === 'new-request') {
      setActiveView('requisitions');
    }
    try {
      await updateRequisitionDb(updatedReq);
      toast.success('Requisition updated');
    } catch (err) {
      toast.error('Update failed');
      console.error("Failed to update requisition in DB:", err);
    }
  };

  const handleDeleteRequisition = async (id: string) => {
    const req = requisitions.find(r => r.id === id);
    setRequisitions(prev => prev.filter(r => r.id !== id));
    try {
      if (req?.attachment) {
        await deleteFile('sunlightrequisition', req.attachment);
      }
      await deleteRequisitionDb(id);
      toast.success('Requisition deleted successfully');
    } catch (err) {
      toast.error('Deletion failed');
      console.error("Failed to delete requisition in DB:", err);
    }
  };



  if (!isOnline) {
    return <OfflineScreen />;
  }

  if (error) {
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#140303] p-4 sm:p-6">
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-white/[0.04] p-8 text-center backdrop-blur-sm" role="alert">
          <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/15 text-rose-400">
            <AlertTriangle size={22} />
          </div>
          <h2 className="font-serif text-xl text-white">We couldn't reach the database</h2>
          <p className="mx-auto mt-2 max-w-sm text-[13px] leading-relaxed text-stone-400">
            {error.message === 'Failed to fetch' 
              ? 'The connection timed out. Check the network on this device, then try again — nothing you entered is lost.' 
              : error.message}
          </p>
          <button 
            onClick={() => handleCloudSync()}
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-gold-bg px-5 py-2.5 text-xs font-semibold text-[#2d0202] transition-colors hover:bg-[#d4af37] active:scale-[0.98]"
          >
            <RefreshCw size={14} />
            Retry connection
          </button>
        </div>
      </div>
    );
  }

  // If we haven't selected a department yet, show the Login Gate
  if (!defaultDept && !isLoading) {
    return <LoginGate availableDepartments={availableDepartments} onLogin={setDefaultDept} />;
  }

  return (
    <>
      {/* Global Loading Overlay (System Handshake) */}
      <AnimatePresence>
        {isLoading && (
          <motion.div
            key="global-loader"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.5, ease: "easeInOut" }}
            className="fixed inset-0 z-[200]"
          >
            <LoadingScreen />
          </motion.div>
        )}
      </AnimatePresence>

      {!defaultDept ? (
        <div className="fixed inset-0 bg-[#140303]" /> // Blackout while waiting for LoginGate if isLoading is true initially
      ) : (
        <div className="flex h-screen flex-col bg-transparent font-sans text-stone-900 transition-colors animate-in fade-in duration-300 dark:bg-stone-950/10 dark:text-stone-100 md:flex-row">
          <Sidebar activeView={activeView} onNavigate={handleNavigate as (view: string) => void} defaultDept={defaultDept} isAdmin={isAdmin} isLightestMode={isLightestMode} />
          <div className="flex min-w-0 flex-1 flex-col pt-14 md:pt-0">
            <Header
              defaultDept={defaultDept}
              isAdmin={isAdmin}
              isSyncing={isSyncing}
              handleSync={() => handleSync(false)}
              unreadCount={unreadCount}
              showNotifications={showNotifications}
              setShowNotifications={setShowNotifications}
              deptNotifications={deptNotifications}
              notificationRef={notificationRef}
              dbStatus={dbStatus}
              onOpenMasterEdit={isAdmin ? () => {
                setActiveView('requisitions');
                setMasterEditMode(prev => !prev);
              } : undefined}
              isMasterEditMode={isAdmin && masterEditMode}
              isLightestMode={isLightestMode}
              onToggleLightestMode={() => handleToggleLightestMode()}
            />
            <main className="app-surface flex-1 overflow-y-auto bg-transparent px-4 pb-24 pt-5 transition-colors sm:px-6 md:px-8 md:pb-8 md:pt-7 dark:bg-stone-950/30">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeView}
                  initial={isLightestMode ? { opacity: 1, y: 0 } : { opacity: 0, y: 15 }}
                  animate={isLightestMode ? { opacity: 1 } : { opacity: 1, y: 0 }}
                  exit={isLightestMode ? { opacity: 1, y: 0 } : { opacity: 0, y: -15 }}
                  transition={isLightestMode ? { duration: 0 } : { duration: 0.25, ease: 'easeInOut' }}
                >
                  {activeView === 'dashboard' && (
                    <Dashboard 
                      inventory={inventory} 
                      deptInventory={deptInventory}
                      requisitions={requisitions} 
                      defaultDept={defaultDept} 
                      isAdmin={isAdmin} 
                      onNavigate={setActiveView}
                      isLightestMode={isLightestMode}
                    />
                  )}
                  {activeView === 'requisitions' && (
                    <RequisitionList 
                      requisitions={requisitions} 
                      onStatusUpdate={updateRequisitionStatus} 
                      onUpdateRequisition={handleUpdateRequisition} 
                      onDeleteRequisition={handleDeleteRequisition}
                      defaultDept={defaultDept}
                      availableDepartments={availableDepartments}
                      departmentHeads={departmentHeads}
                      isAdmin={isAdmin}
                      inventory={inventory}
                      isLightestMode={isLightestMode}
                      masterEditMode={isAdmin ? masterEditMode : false}
                      onToggleMasterEditMode={isAdmin ? () => setMasterEditMode(prev => !prev) : undefined}
                    />
                  )}
                  {activeView === 'print-studio' && isAdmin && (
                    <PRPrintStudio
                      requisitions={requisitions}
                      departmentHeads={departmentHeads}
                      defaultDept={defaultDept}
                      onStatusUpdate={updateRequisitionStatus}
                      onRefreshRequisitions={() => handleCloudSync(true)}
                    />
                  )}
                  {activeView === 'new-request' && (
                    <RequisitionForm 
                      ref={formRef}
                      onSubmit={handleNewRequisition} 
                      onUpdate={handleUpdateRequisition}
                      inventory={inventory} 
                      deptInventory={deptInventory}
                      defaultDepartment={defaultDept}
                      requisitions={requisitions}
                      availableDepartments={availableDepartments}
                      warehouseInventoryEnabled={warehouseInventoryEnabled}
                      isAdmin={isAdmin}
                      isLightestMode={isLightestMode}
                    />
                  )}
                  {activeView === 'inventory' && (
                    <Inventory 
                      inventory={inventory} 
                      deptInventory={deptInventory}
                      setDeptInventory={setDeptInventory}
                      defaultDept={defaultDept} 
                      availableDepartments={availableDepartments}
                      isAdmin={isAdmin}
                      warehouseInventoryEnabled={warehouseInventoryEnabled}
                      onRefresh={() => handleCloudSync(true)}
                      isLightestMode={isLightestMode}
                    />
                  )}
                  {activeView === 'department-head' && (
                    <DepartmentHead 
                      availableDepartments={availableDepartments}
                      departmentHeads={departmentHeads}
                      onSave={handleSaveDeptHeads}
                      onUpdateDepartments={updateDepartmentsAndHeads}
                    />
                  )}
                  {activeView === 'settings' && (
                    <Settings 
                      defaultDept={defaultDept} 
                      availableDepartments={availableDepartments}
                      onSave={setDefaultDept} 
                      isAdmin={isAdmin}
                      onAdminToggle={setIsManualAdmin}
                      isDarkMode={isDarkMode}
                      onThemeToggle={(active) => setTheme(active ? 'dark' : 'light')}
                      bgConfig={bgConfig}
                      onUpdateBgConfig={handleUpdateBgConfig}
                      isLightestMode={isLightestMode}
                      onLightestModeToggle={handleToggleLightestMode}
                      chimeEnabled={chimeEnabled}
                      onChimeEnabledToggle={setChimeEnabled}
                      chimeType={chimeType}
                      onChimeTypeChange={setChimeType}
                      chimeVolume={chimeVolume}
                      onChimeVolumeChange={setChimeVolume}
                      warehouseInventoryEnabled={warehouseInventoryEnabled}
                      onWarehouseInventoryToggle={handleToggleWarehouseInventory}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            </main>
          </div>

          {/* Unsaved Changes Confirmation Modal */}
          {pendingView && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/40 backdrop-blur-md animate-in fade-in duration-300">
              <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-2xl animate-in zoom-in-95 duration-200 dark:border-white/[0.08] dark:bg-stone-900">
                <div className="p-7 text-center">
                  <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
                    <AlertTriangle size={22} />
                  </div>
                  <h3 className="font-serif text-xl text-stone-900 dark:text-stone-100">Discard this draft?</h3>
                  <p className="mx-auto mt-2 max-w-[19rem] text-[13px] leading-relaxed text-stone-500 dark:text-stone-400">
                    Your requisition has unsaved changes. Leaving now removes the uploaded file and every item you added.
                  </p>
                </div>
                <div className="flex border-t border-stone-100 dark:border-white/[0.06]">
                  <button 
                    onClick={() => setPendingView(null)}
                    className="flex-1 border-r border-stone-100 py-4 text-xs font-semibold text-stone-600 transition-colors hover:bg-stone-50 dark:border-white/[0.06] dark:text-stone-300 dark:hover:bg-white/[0.04]"
                  >
                    Keep editing
                  </button>
                  <button 
                    onClick={async () => {
                      const fileUrl = formRef.current?.getAttachment();
                      if (fileUrl) {
                        try {
                          await deleteFile('sunlightrequisition', fileUrl);
                          toast.info("Uploaded attachment discarded");
                        } catch (err) {
                          console.error("Failed to delete discarded file:", err);
                        }
                      }
                      formRef.current?.resetForm();
                      setActiveView(pendingView);
                      setPendingView(null);
                    }}
                    className="flex flex-1 items-center justify-center gap-1.5 py-4 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
                  >
                    Discard &amp; leave
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
