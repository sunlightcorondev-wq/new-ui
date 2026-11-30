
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

const LoadingScreen = () => (
  <div className="fixed inset-0 z-[100] bg-[#1a0000] flex flex-col items-center justify-center overflow-hidden">
    {/* Atmospheric Background */}
    <div className="absolute inset-0 overflow-hidden">
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-maroon-bg opacity-20 blur-[120px] rounded-full"></div>
      <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/60 pointer-events-none"></div>
    </div>

    {/* Luxury Flourish Container */}
    <div className="relative group animate-flourish">
      <div className="absolute inset-0 bg-gold-bg/10 blur-[60px] rounded-full scale-125 group-hover:bg-gold-bg/20 transition-all duration-1000"></div>
      <div className="relative transform transition-all duration-1000 animate-pulse">
        <SunlightTextLogo light />
      </div>
    </div>
    
    <div className="mt-20 flex flex-col items-center gap-8 min-h-[140px] z-10">
      <div className="flex flex-col items-center gap-4">
        <div className="flex items-center gap-4">
          <div className="w-1 h-1 rounded-full gold-bg animate-bounce [animation-delay:-0.3s]"></div>
          <div className="w-1 h-1 rounded-full gold-bg animate-bounce [animation-delay:-0.15s]"></div>
          <div className="w-1 h-1 rounded-full gold-bg animate-bounce"></div>
        </div>
        <div className="flex flex-col items-center">
          <p className="text-[11px] font-black uppercase tracking-[0.6em] gold-text opacity-40">System Handshake</p>
          <p className="text-[8px] font-bold uppercase tracking-[0.3em] text-white/20 mt-2">Connecting Secured Channels</p>
        </div>
      </div>
    </div>

    <div className="absolute bottom-12 flex items-center gap-3 text-[10px] font-black uppercase tracking-[0.5em] gold-text opacity-20">
      <div className="w-8 h-[1px] gold-bg opacity-30"></div>
      <span className="flex items-center gap-2">
        <Zap size={12} className="fill-current" />
        Purchasing Department System
      </span>
      <div className="w-8 h-[1px] gold-bg opacity-30"></div>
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
      const tint = isDarkMode ? 'rgba(0, 0, 0, 0.3)' : 'rgba(255, 255, 255, 0.0)';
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
      <div className="fixed inset-0 z-[100] bg-[#1a0000] flex flex-col items-center justify-center p-6 text-center">
        <AlertTriangle size={48} className="text-red-500 mb-4" />
        <h2 className="text-xl font-bold text-white mb-2">Database Connection Error</h2>
        <p className="text-stone-300 max-w-md">
          {error.message === 'Failed to fetch' 
            ? 'Unable to connect to the database. Please check your internet connection or database configuration.' 
            : error.message}
        </p>
        <button 
          onClick={() => handleCloudSync()}
          className="mt-6 px-4 py-2 bg-gold-bg text-stone-900 font-bold rounded-lg hover:bg-gold-bg/90 transition-colors"
        >
          Retry Connection
        </button>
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
        <div className="fixed inset-0 bg-[#1a0000]" /> // Blackout while waiting for LoginGate if isLoading is true initially
      ) : (
        <div className="flex flex-col md:flex-row h-screen bg-transparent dark:bg-stone-950/10 font-sans text-stone-900 dark:text-stone-100 animate-in fade-in duration-500 transition-colors">
          <Sidebar activeView={activeView} onNavigate={handleNavigate as (view: string) => void} defaultDept={defaultDept} isAdmin={isAdmin} isLightestMode={isLightestMode} />
          <div className="flex-1 flex flex-col min-w-0 order-first md:order-none">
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
            <main className="flex-1 overflow-y-auto bg-transparent dark:bg-stone-950/80 p-6 transition-colors">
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
              <div className="bg-white/80 dark:bg-stone-900/80 backdrop-blur-md w-full max-w-sm rounded-[32px] overflow-hidden shadow-2xl border border-stone-100/50 dark:border-stone-800/50 animate-in zoom-in-95 duration-300">
                <div className="p-8 text-center">
                  <div className="w-16 h-16 bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 rounded-full flex items-center justify-center mx-auto mb-6">
                    <AlertTriangle size={32} />
                  </div>
                  <h3 className="text-xl font-black text-stone-900 dark:text-stone-100 uppercase tracking-tight mb-2">Discard Changes?</h3>
                  <p className="text-stone-500 dark:text-stone-400 text-xs font-medium leading-relaxed">
                    You have unsaved changes in your requisition form. Leaving will delete any uploaded file and reset all filled details.
                  </p>
                </div>
                <div className="flex border-t border-stone-100 dark:border-stone-800">
                  <button 
                    onClick={() => setPendingView(null)}
                    className="flex-1 py-5 text-stone-500 dark:text-stone-400 text-[10px] font-black uppercase tracking-widest hover:bg-stone-50 dark:hover:bg-stone-800/50 transition-colors border-r border-stone-100 dark:border-stone-800 outline-none"
                  >
                    Keep Editing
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
                    className="flex-1 py-5 text-red-600 dark:text-red-400 text-[10px] font-black uppercase tracking-widest hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors flex items-center justify-center gap-2 outline-none font-bold"
                  >
                    Discard & Leave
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
