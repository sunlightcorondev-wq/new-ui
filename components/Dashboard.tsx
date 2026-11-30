import React, { useMemo, useState, useEffect } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, PieChart, Pie } from 'recharts';
import { InventoryItem, Requisition, Department, FefoBatchWarning, WarehouseBatchRecord } from '../types';
import { 
  Clock, 
  Truck, 
  PenTool, 
  CheckCircle2, 
  AlertTriangle, 
  AlertOctagon, 
  ShieldAlert, 
  ArrowRight, 
  Search, 
  Filter, 
  Calendar, 
  RefreshCw, 
  ExternalLink,
  ChevronRight,
  PackageCheck,
  PackageMinus,
  AlertCircle,
  SlidersHorizontal,
  ArrowUpRight,
  PlusCircle
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { getWarehouseBatches } from '../services/database';

interface DashboardProps {
  inventory: InventoryItem[];
  deptInventory?: InventoryItem[];
  requisitions: Requisition[];
  defaultDept: Department | null;
  isAdmin?: boolean;
  onNavigate?: (view: 'dashboard' | 'requisitions' | 'print-studio' | 'new-request' | 'inventory' | 'department-head' | 'settings') => void;
  isLightestMode?: boolean;
}

const Dashboard: React.FC<DashboardProps> = ({ 
  inventory, 
  deptInventory = [], 
  requisitions, 
  defaultDept, 
  isAdmin,
  onNavigate,
  isLightestMode = false
}) => {
  const [warehouseBatches, setWarehouseBatches] = useState<WarehouseBatchRecord[]>([]);
  const [isLoadingBatches, setIsLoadingBatches] = useState<boolean>(true);
  const [fefoTab, setFefoTab] = useState<'critical' | 'warning' | 'expired' | 'all'>('critical');
  const [fefoSearch, setFefoSearch] = useState<string>('');

  const currentMonthName = useMemo(() => {
    return new Date().toLocaleString('default', { month: 'long', year: 'numeric' });
  }, []);

  // Fetch warehouse batches with actual expiry dates
  const fetchBatches = async () => {
    setIsLoadingBatches(true);
    try {
      const data = await getWarehouseBatches();
      setWarehouseBatches(data);
    } catch (e) {
      console.warn("Failed to load warehouse batches for FEFO dashboard:", e);
    } finally {
      setIsLoadingBatches(false);
    }
  };

  useEffect(() => {
    fetchBatches();
  }, [inventory]);

  // Aggregate and sort FEFO warning items from both Warehouse and Departments
  const fefoItems = useMemo<FefoBatchWarning[]>(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const list: FefoBatchWarning[] = [];

    // 1. Warehouse batches (≤ 90 days only)
    if (warehouseBatches && Array.isArray(warehouseBatches)) {
      warehouseBatches.forEach(b => {
        if (!b.expiryDate || b.expiryDate === '2099-12-31' || b.quantity <= 0) return;
        const expDate = new Date(b.expiryDate);
        if (isNaN(expDate.getTime())) return;
        
        const expTime = new Date(expDate.getFullYear(), expDate.getMonth(), expDate.getDate()).getTime();
        const diffDays = Math.ceil((expTime - startOfToday) / (1000 * 60 * 60 * 24));
        
        // Exclude items that are not near expiry (must be ≤ 90 days)
        if (diffDays > 90) return;

        let urgency: 'expired' | 'critical' | 'warning' | 'normal' = 'normal';
        if (diffDays <= 0) urgency = 'expired';
        else if (diffDays <= 30) urgency = 'critical';
        else if (diffDays <= 90) urgency = 'warning';
      
        list.push({
          id: b.batchId,
          itemId: b.itemId,
          itemName: b.itemName,
          category: b.category,
          quantity: b.quantity,
          unit: b.uom,
          expiryDate: b.expiryDate,
          location: b.zone || 'Main Warehouse',
          daysUntilExpiry: diffDays,
          urgency,
          source: 'Warehouse'
        });
      });
    }

    // 2. Department Inventory items with active expiry dates (≤ 90 days only)
    if (deptInventory && Array.isArray(deptInventory)) {
      deptInventory.forEach(item => {
        if (!item.expiryDate || item.stock <= 0) return;
        const expDate = new Date(item.expiryDate);
        if (isNaN(expDate.getTime())) return;

        const expTime = new Date(expDate.getFullYear(), expDate.getMonth(), expDate.getDate()).getTime();
        const diffDays = Math.ceil((expTime - startOfToday) / (1000 * 60 * 60 * 24));

        // Exclude items that are not near expiry (must be ≤ 90 days)
        if (diffDays > 90) return;

        let urgency: 'expired' | 'critical' | 'warning' | 'normal' = 'normal';
        if (diffDays <= 0) urgency = 'expired';
        else if (diffDays <= 30) urgency = 'critical';
        else if (diffDays <= 90) urgency = 'warning';

        list.push({
          id: item.lotNumber || item.batchNumber || item.id,
          itemId: item.id,
          itemName: item.name,
          category: item.category || 'General',
          quantity: item.stock,
          unit: item.unit || 'PCS',
          expiryDate: item.expiryDate,
          location: item.department || 'Department',
          daysUntilExpiry: diffDays,
          urgency,
          source: 'Department'
        });
      });
    }

    // Sort strictly FEFO (earliest expiry first)
    return list.sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);
  }, [warehouseBatches, deptInventory]);

  const isPurchasingOrAdmin = useMemo(() => {
    return !defaultDept || defaultDept === 'Purchasing' || defaultDept === 'Admin' || Boolean(isAdmin);
  }, [defaultDept, isAdmin]);

  const [fefoDeptFilter, setFefoDeptFilter] = useState<string>('all');

  const availableFefoDepartments = useMemo(() => {
    const depts = new Set(fefoItems.map(i => i.location));
    return Array.from(depts).sort();
  }, [fefoItems]);

  // Breakdown counts (scoped to user's department context or selected filter for Purchasing/Admin)
  const fefoCounts = useMemo(() => {
    const scopedItems = fefoItems.filter(item => {
      if (!isPurchasingOrAdmin) {
        return item.location === defaultDept;
      }
      if (fefoDeptFilter !== 'all') {
        return item.location === fefoDeptFilter;
      }
      return true;
    });

    const expired = scopedItems.filter(i => i.urgency === 'expired').length;
    const critical = scopedItems.filter(i => i.urgency === 'critical').length;
    const warning = scopedItems.filter(i => i.urgency === 'warning').length;
    const normal = scopedItems.filter(i => i.urgency === 'normal').length;
    return { expired, critical, warning, normal, total: scopedItems.length };
  }, [fefoItems, defaultDept, isPurchasingOrAdmin, fefoDeptFilter]);

  // Auto-switch initial tab to the most urgent status
  useEffect(() => {
    if (fefoCounts.expired > 0) {
      setFefoTab('expired');
    } else if (fefoCounts.critical > 0) {
      setFefoTab('critical');
    } else if (fefoCounts.warning > 0) {
      setFefoTab('warning');
    } else {
      setFefoTab('all');
    }
  }, [fefoCounts.expired, fefoCounts.critical, fefoCounts.warning]);

  // Filtered list based on tab, search, and department scope
  const filteredFefoItems = useMemo(() => {
    return fefoItems.filter(item => {
      // Department scope: Purchasing & Admin cover ALL departments by default (or filtered by dropdown)
      if (!isPurchasingOrAdmin) {
        if (item.location !== defaultDept) return false;
      } else if (fefoDeptFilter !== 'all') {
        if (item.location !== fefoDeptFilter) return false;
      }

      // Tab filter
      if (fefoTab === 'critical' && item.urgency !== 'critical') return false;
      if (fefoTab === 'expired' && item.urgency !== 'expired') return false;
      if (fefoTab === 'warning' && item.urgency !== 'warning') return false;

      // Search filter
      if (fefoSearch.trim()) {
        const q = fefoSearch.toLowerCase();
        const matchName = item.itemName.toLowerCase().includes(q);
        const matchBatch = item.id.toLowerCase().includes(q);
        const matchLoc = item.location.toLowerCase().includes(q);
        const matchCat = item.category.toLowerCase().includes(q);
        if (!matchName && !matchBatch && !matchLoc && !matchCat) return false;
      }

      return true;
    });
  }, [fefoItems, fefoTab, fefoSearch, defaultDept, isPurchasingOrAdmin, fefoDeptFilter]);

  // Department PAR Stock Warnings computation (scoped to user's department unless Admin/Purchasing)
  const parWarnings = useMemo(() => {
    if (!deptInventory || !Array.isArray(deptInventory)) return [];
    const list: Array<{
      item: InventoryItem;
      department: string;
      stock: number;
      minStock: number;
      deficit: number;
      ratio: number;
      urgency: 'OUT_OF_STOCK' | 'CRITICAL' | 'LOW';
    }> = [];

    const normDefaultDept = (defaultDept || '').trim().toLowerCase();

    deptInventory.forEach(item => {
      const itemDept = (item.department || '').trim();
      if (!isPurchasingOrAdmin && normDefaultDept) {
        if (itemDept.toLowerCase() !== normDefaultDept) return;
      }

      const min = item.minStock || 0;
      if (min <= 0) return; // Skip items without designated PAR stock

      if (item.stock < min) {
        const deficit = Math.max(0, min - item.stock);
        const ratio = min > 0 ? item.stock / min : 0;
        let urgency: 'OUT_OF_STOCK' | 'CRITICAL' | 'LOW' = 'LOW';
        if (item.stock <= 0) urgency = 'OUT_OF_STOCK';
        else if (ratio <= 0.5) urgency = 'CRITICAL';

        list.push({
          item,
          department: itemDept || 'Department',
          stock: item.stock,
          minStock: min,
          deficit,
          ratio,
          urgency
        });
      }
    });

    return list.sort((a, b) => {
      const urgencyOrder = { OUT_OF_STOCK: 0, CRITICAL: 1, LOW: 2 };
      if (urgencyOrder[a.urgency] !== urgencyOrder[b.urgency]) {
        return urgencyOrder[a.urgency] - urgencyOrder[b.urgency];
      }
      return a.ratio - b.ratio;
    });
  }, [deptInventory, defaultDept, isPurchasingOrAdmin]);

  const parCounts = useMemo(() => {
    const outOfStock = parWarnings.filter(w => w.urgency === 'OUT_OF_STOCK').length;
    const critical = parWarnings.filter(w => w.urgency === 'CRITICAL').length;
    const low = parWarnings.filter(w => w.urgency === 'LOW').length;
    return { outOfStock, critical, low, total: parWarnings.length };
  }, [parWarnings]);

  const [parTab, setParTab] = useState<'all' | 'out_of_stock' | 'critical' | 'low'>('all');
  const [parDeptFilter, setParDeptFilter] = useState<string>('all');
  const [parSearch, setParSearch] = useState<string>('');

  const availableParDepartments = useMemo(() => {
    const depts = new Set(parWarnings.map(w => w.department));
    return Array.from(depts).sort();
  }, [parWarnings]);

  const filteredParWarnings = useMemo(() => {
    return parWarnings.filter(w => {
      if (parTab === 'out_of_stock' && w.urgency !== 'OUT_OF_STOCK') return false;
      if (parTab === 'critical' && w.urgency !== 'CRITICAL') return false;
      if (parTab === 'low' && w.urgency !== 'LOW') return false;

      if (isPurchasingOrAdmin && parDeptFilter !== 'all' && w.department !== parDeptFilter) return false;

      if (parSearch.trim()) {
        const q = parSearch.toLowerCase();
        const matchName = w.item.name.toLowerCase().includes(q);
        const matchDept = w.department.toLowerCase().includes(q);
        const matchCat = (w.item.category || '').toLowerCase().includes(q);
        if (!matchName && !matchDept && !matchCat) return false;
      }

      return true;
    });
  }, [parWarnings, parTab, parDeptFilter, parSearch, isPurchasingOrAdmin]);

  // Filter requisitions for the current month
  const monthlyRequisitions = useMemo(() => {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();
    
    return requisitions.filter(r => {
      const rDate = new Date(r.date);
      return rDate.getMonth() === currentMonth && rDate.getFullYear() === currentYear;
    });
  }, [requisitions]);

  // Filter requisitions for the stats cards based on defaultDept
  const deptRequisitions = useMemo(() => {
    if (isAdmin) return monthlyRequisitions;
    return defaultDept 
      ? monthlyRequisitions.filter(r => r.department === defaultDept) 
      : [];
  }, [monthlyRequisitions, defaultDept, isAdmin]);

  const stats = useMemo(() => {
    const pendingCount = deptRequisitions.filter(r => r.status === 'Pending').length;
    const signingCount = deptRequisitions.filter(r => r.status === 'For signing').length;
    const readyForPickupCount = deptRequisitions.filter(r => r.status === 'For Pick Up').length;
    const completedCount = deptRequisitions.filter(r => r.status === 'Completed').length;
    
    const totalRequisitions = deptRequisitions.length;
    const completionRate = totalRequisitions > 0 
      ? Math.round((completedCount / totalRequisitions) * 100) 
      : 0;

    return { pendingCount, signingCount, readyForPickupCount, completedCount, completionRate };
  }, [deptRequisitions]);

  const chartData = useMemo(() => {
    const deptCounts: Record<string, number> = {};
    
    monthlyRequisitions.forEach(r => {
      deptCounts[r.department] = (deptCounts[r.department] || 0) + 1;
    });
    
    return Object.entries(deptCounts)
      .map(([name, value]) => ({ 
        name: name.length > 12 ? name.substring(0, 10) + '..' : name, 
        fullName: name,
        value 
      }))
      .sort((a, b) => b.value - a.value);
  }, [monthlyRequisitions]);

  const statusData = useMemo(() => {
    const statusCounts: Record<string, number> = {};
    deptRequisitions.forEach(r => {
      statusCounts[r.status] = (statusCounts[r.status] || 0) + 1;
    });
    return Object.entries(statusCounts).map(([name, value]) => ({ name, value }));
  }, [deptRequisitions]);

  const COLORS = ['#4a0404', '#d4af37', '#78716c', '#7f1d1d', '#14532d', '#1e3a8a', '#581c87', '#7c2d12'];
  const STATUS_COLORS = {
    'Pending': '#f59e0b',
    'For signing': '#8b5cf6',
    'In Progress': '#3b82f6',
    'For Pick Up': '#0ea5e9',
    'Completed': '#10b981',
    'Rejected': '#ef4444',
    'For Justification': '#f43f5e'
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 px-1">
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
        >
          <h2 className="text-2xl md:text-3xl font-bold text-stone-900 dark:text-stone-100 tracking-tight [text-shadow:0_1px_2px_rgba(255,255,255,0.5)]">
            Operations Hub
          </h2>
          <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400 mt-0.5">
            <span>Executive Dashboard</span>
            <span aria-hidden="true">·</span>
            <span>FEFO Shelf-Life Intelligence</span>
            <span aria-hidden="true">·</span>
            <span>{currentMonthName}</span>
          </div>
        </motion.div>
        
        <div className="flex items-center gap-2">
          {fefoCounts.critical > 0 && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400 text-xs font-bold">
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping"></span>
              <span>{fefoCounts.critical} Critical FEFO Batches</span>
            </div>
          )}
          <button 
            onClick={fetchBatches}
            className="flex items-center gap-2 text-[10px] text-stone-500 dark:text-stone-400 font-black uppercase tracking-widest bg-white/80 dark:bg-stone-900/80 backdrop-blur-sm px-4 py-2 rounded-xl border border-stone-200/50 dark:border-stone-800/50 shadow-sm hover:border-stone-300 dark:hover:border-stone-700 transition-colors"
          >
            <RefreshCw size={12} className={isLoadingBatches ? "animate-spin text-amber-600" : ""} />
            Sync Batches
          </button>
        </div>
      </div>

      {/* KPI Stats Cards - 5-Column Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 md:gap-4">
        <StatCard title="NEW" value={stats.pendingCount} icon={<Clock size={16} />} trend="REVIEW" color="amber" delay={0} />
        <StatCard title="SIGNING" value={stats.signingCount} icon={<PenTool size={16} />} trend="ACTION" color="purple" delay={0.08} />
        <StatCard title="ACTIVE" value={stats.readyForPickupCount} icon={<Truck size={16} />} trend="PICKING" color="blue" delay={0.16} />
        <StatCard title="RATE" value={`${stats.completionRate}%`} icon={<CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400" />} trend="CLOSED" color="green" delay={0.24} />
        <StatCard 
          title="FEFO ALERTS" 
          value={fefoCounts.critical + fefoCounts.expired} 
          icon={<ShieldAlert size={16} className={fefoCounts.critical + fefoCounts.expired > 0 ? "text-rose-600 dark:text-rose-400 animate-pulse" : "text-stone-500"} />} 
          trend={fefoCounts.expired > 0 ? "EXPIRED" : (fefoCounts.critical > 0 ? "DISPATCH" : "SAFE")} 
          color={fefoCounts.expired > 0 ? "rose" : (fefoCounts.critical > 0 ? "amber" : "green")} 
          delay={0.32} 
        />
      </div>

      {/* FEFO Priority Alert Hero Banner (Displays when Critical or Expired items exist) */}
      <AnimatePresence>
        {(fefoCounts.expired > 0 || fefoCounts.critical > 0) && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0 }}
            className={`p-4 md:p-5 rounded-2xl border backdrop-blur-md shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4 ${
              fefoCounts.expired > 0 
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-950 dark:text-rose-200' 
                : 'bg-amber-500/10 border-amber-500/30 text-amber-950 dark:text-amber-200'
            }`}
          >
            <div className="flex items-start gap-3.5">
              <div className={`p-2.5 rounded-xl shrink-0 mt-0.5 ${
                fefoCounts.expired > 0 
                  ? 'bg-rose-500 text-white shadow-sm shadow-rose-500/30' 
                  : 'bg-amber-500 text-white shadow-sm shadow-amber-500/30'
              }`}>
                {fefoCounts.expired > 0 ? <AlertOctagon size={20} /> : <AlertTriangle size={20} />}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="font-black text-sm uppercase tracking-wide">
                    {fefoCounts.expired > 0 
                      ? 'FEFO Urgent Alert: Expired Inventory Detected' 
                      : 'FEFO Early Warning: Priority Stock Dispatch Required'}
                  </h4>
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500"></span>
                  </span>
                </div>
                <p className="text-xs mt-1 text-stone-600 dark:text-stone-300 font-medium">
                  {fefoCounts.expired > 0 ? (
                    <>
                      <strong className="text-rose-600 dark:text-rose-400">{fefoCounts.expired} batch(es) have expired</strong> and require immediate spoilage logging.
                      {fefoCounts.critical > 0 && ` An additional ${fefoCounts.critical} batches reach expiry within 30 days.`}
                    </>
                  ) : (
                    <>
                      <strong className="text-amber-700 dark:text-amber-400">{fefoCounts.critical} batch(es) will expire within 30 days.</strong> Prioritize issue from Main Warehouse to prevent loss.
                    </>
                  )}
                </p>
                <div className="flex items-center gap-2 text-[11px] text-stone-500 dark:text-stone-400 mt-2">
                  <span>{fefoCounts.critical} Critical (≤ 30d)</span>
                  <span aria-hidden="true">·</span>
                  <span>{fefoCounts.warning} Attention (31–90d)</span>
                  <span aria-hidden="true">·</span>
                  <span>{fefoCounts.normal} Safe (&gt; 90d)</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
              {onNavigate && (
                <button
                  onClick={() => onNavigate('inventory')}
                  className="px-4 py-2 text-xs font-black uppercase tracking-wider bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900 rounded-xl hover:bg-stone-800 dark:hover:bg-white shadow-sm flex items-center gap-1.5 transition-all"
                >
                  Manage In Inventory
                  <ArrowRight size={13} />
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* FEFO Early Warning Radar Section */}
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.35 }}
        className="bg-white/80 dark:bg-stone-900/80 backdrop-blur-md rounded-3xl border border-stone-200/60 dark:border-stone-800/60 p-5 md:p-7 shadow-sm relative overflow-hidden"
      >
        {/* Radar Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-stone-200/50 dark:border-stone-800/50">
          <div>
            <div className="flex items-center gap-2">
              <div className="p-1.5 bg-amber-500/10 text-amber-700 dark:text-amber-400 rounded-lg">
                <ShieldAlert size={18} />
              </div>
              <h3 className="text-base font-black text-stone-900 dark:text-stone-100 uppercase tracking-tight">
                FEFO Early Warning Radar
              </h3>
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
              First-Expired, First-Out sequence monitor. Batches are sorted strictly by earliest expiration date for priority fulfillment.
            </p>
          </div>

          {/* Quick Urgency Metric Badges */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="px-3 py-2 rounded-xl bg-stone-100/70 dark:bg-stone-800/40 border border-stone-200/50 dark:border-stone-700/50">
              <div className="text-[10px] font-bold text-stone-400 uppercase tracking-wider">Expired</div>
              <div className={`text-lg font-black ${fefoCounts.expired > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-stone-700 dark:text-stone-300'}`}>
                {fefoCounts.expired}
              </div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20">
              <div className="text-[10px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">≤ 30 Days</div>
              <div className="text-lg font-black text-amber-700 dark:text-amber-400">
                {fefoCounts.critical}
              </div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-stone-100/70 dark:bg-stone-800/40 border border-stone-200/50 dark:border-stone-700/50">
              <div className="text-[10px] font-bold text-stone-500 dark:text-stone-400 uppercase tracking-wider">31–90 Days</div>
              <div className="text-lg font-black text-stone-700 dark:text-stone-300">
                {fefoCounts.warning}
              </div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-blue-500/10 border border-blue-500/20">
              <div className="text-[10px] font-bold text-blue-700 dark:text-blue-400 uppercase tracking-wider">Total (≤ 90d)</div>
              <div className="text-lg font-black text-blue-700 dark:text-blue-400">
                {fefoCounts.total}
              </div>
            </div>
          </div>
        </div>

        {/* Filter Controls Bar */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 pt-4 pb-4">
          {/* Segmented Urgency Tabs */}
          <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-stone-800/60 rounded-xl overflow-x-auto text-xs">
            <button
              onClick={() => setFefoTab('critical')}
              className={`px-3 py-1.5 font-bold rounded-lg transition-all flex items-center gap-1.5 shrink-0 ${
                fefoTab === 'critical'
                  ? 'bg-amber-500 text-white shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <span>Critical (≤30d)</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-black/20 font-black">
                {fefoCounts.critical}
              </span>
            </button>
            <button
              onClick={() => setFefoTab('warning')}
              className={`px-3 py-1.5 font-bold rounded-lg transition-all flex items-center gap-1.5 shrink-0 ${
                fefoTab === 'warning'
                  ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <span>Attention (31–90d)</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-stone-200 dark:bg-stone-700 font-black">
                {fefoCounts.warning}
              </span>
            </button>
            <button
              onClick={() => setFefoTab('expired')}
              className={`px-3 py-1.5 font-bold rounded-lg transition-all flex items-center gap-1.5 shrink-0 ${
                fefoTab === 'expired'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <span>Expired</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-black/20 font-black">
                {fefoCounts.expired}
              </span>
            </button>
            <button
              onClick={() => setFefoTab('all')}
              className={`px-3 py-1.5 font-bold rounded-lg transition-all flex items-center gap-1.5 shrink-0 ${
                fefoTab === 'all'
                  ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <span>All Near Expiry (≤90d)</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-stone-200 dark:bg-stone-700 font-black">
                {fefoCounts.total}
              </span>
            </button>
          </div>

          {/* Search Input & Department Filter */}
          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
            {isPurchasingOrAdmin && availableFefoDepartments.length > 0 && (
              <select
                value={fefoDeptFilter}
                onChange={e => setFefoDeptFilter(e.target.value)}
                className="py-1.5 px-3 text-xs bg-stone-100 dark:bg-stone-800/60 border border-stone-200/50 dark:border-stone-700/50 rounded-xl text-stone-900 dark:text-stone-100 font-bold focus:outline-none focus:ring-1 focus:ring-amber-500/50 cursor-pointer"
                title="Filter FEFO Early Warning Radar by department"
              >
                <option value="all">All Departments ({fefoItems.length})</option>
                {availableFefoDepartments.map(dept => {
                  const cnt = fefoItems.filter(i => i.location === dept).length;
                  return (
                    <option key={dept} value={dept}>
                      {dept} ({cnt})
                    </option>
                  );
                })}
              </select>
            )}
            <div className="relative min-w-[180px] sm:min-w-[220px]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                placeholder="Search batch or item..."
                value={fefoSearch}
                onChange={e => setFefoSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-stone-100 dark:bg-stone-800/60 border border-stone-200/50 dark:border-stone-700/50 rounded-xl text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-1 focus:ring-amber-500/50"
              />
            </div>
          </div>
        </div>

        {/* FEFO Batch Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-stone-200/60 dark:border-stone-800/60 text-[10px] font-black uppercase tracking-wider text-stone-400">
                <th className="py-2.5 px-3">FEFO Rank</th>
                <th className="py-2.5 px-3">Item Description</th>
                <th className="py-2.5 px-3">Batch / Lot & Zone</th>
                <th className="py-2.5 px-3 text-right">Available Qty</th>
                <th className="py-2.5 px-3">Expiry Date</th>
                <th className="py-2.5 px-3">Shelf Life Status</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800/40 text-xs font-medium">
              {filteredFefoItems.length > 0 ? (
                filteredFefoItems.slice(0, 15).map((item, idx) => {
                  const isExpired = item.daysUntilExpiry <= 0;
                  const isCritical = item.daysUntilExpiry > 0 && item.daysUntilExpiry <= 30;
                  const isWarning = item.daysUntilExpiry > 30 && item.daysUntilExpiry <= 90;

                  return (
                    <tr 
                      key={`${item.id}-${idx}`}
                      className="hover:bg-amber-500/5 dark:hover:bg-amber-500/5 transition-colors group"
                    >
                      {/* Priority Rank */}
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5">
                          <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black ${
                            idx === 0 && (isCritical || isExpired)
                              ? 'bg-rose-600 text-white shadow-xs'
                              : (idx < 3 && isCritical
                                ? 'bg-amber-500 text-white shadow-xs'
                                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400')
                          }`}>
                            {idx + 1}
                          </span>
                          {idx === 0 && (isCritical || isExpired) && (
                            <span className="text-[9px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-400">
                              Priority 1
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Item Description */}
                      <td className="py-3 px-3 max-w-[240px]">
                        <div className="font-bold text-stone-900 dark:text-stone-100 uppercase truncate">
                          {item.itemName}
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] text-stone-400 mt-0.5">
                          <span>{item.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{item.itemId}</span>
                        </div>
                      </td>

                      {/* Batch & Zone */}
                      <td className="py-3 px-3">
                        <div className="font-mono font-bold text-stone-700 dark:text-stone-300 text-[11px]">
                          {item.id}
                        </div>
                        <div className="flex items-center gap-1 text-[10px] text-stone-400 mt-0.5">
                          <span>{item.location}</span>
                          <span aria-hidden="true">·</span>
                          <span className={item.source === 'Warehouse' ? 'text-blue-500' : 'text-purple-500'}>
                            {item.source}
                          </span>
                        </div>
                      </td>

                      {/* Quantity */}
                      <td className="py-3 px-3 text-right">
                        <span className="text-sm font-black text-stone-900 dark:text-stone-100">
                          {item.quantity}
                        </span>{' '}
                        <span className="text-[10px] font-bold text-stone-400 uppercase">
                          {item.unit}
                        </span>
                      </td>

                      {/* Expiry Date */}
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5 font-bold text-stone-800 dark:text-stone-200">
                          <Calendar size={12} className="text-stone-400" />
                          <span>{item.expiryDate}</span>
                        </div>
                      </td>

                      {/* Days Remaining / Urgency Tag */}
                      <td className="py-3 px-3">
                        {isExpired ? (
                          <div className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-bold text-[11px]">
                            <AlertOctagon size={13} className="shrink-0" />
                            <span>Expired {Math.abs(item.daysUntilExpiry)}d ago</span>
                          </div>
                        ) : isCritical ? (
                          <div className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-bold text-[11px]">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping shrink-0"></span>
                            <span>Expires in {item.daysUntilExpiry} days</span>
                          </div>
                        ) : isWarning ? (
                          <div className="inline-flex items-center gap-1 text-stone-600 dark:text-stone-400 font-medium text-[11px]">
                            <span>{item.daysUntilExpiry} days left</span>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium text-[11px]">
                            <PackageCheck size={13} className="shrink-0" />
                            <span>Safe (&gt; 90d)</span>
                          </div>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-3 text-right">
                        {onNavigate && (
                          <button
                            onClick={() => onNavigate('inventory')}
                            className="px-2.5 py-1 text-[11px] font-bold rounded-lg border border-stone-200/60 dark:border-stone-700/60 hover:bg-stone-900 hover:text-white dark:hover:bg-stone-100 dark:hover:text-stone-900 transition-colors inline-flex items-center gap-1 opacity-80 group-hover:opacity-100"
                            title="Inspect in Inventory"
                          >
                            <span>Inspect</span>
                            <ChevronRight size={12} />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-stone-400">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <PackageCheck size={28} className="text-emerald-500 opacity-80" />
                      <div className="text-xs font-bold text-stone-600 dark:text-stone-300">
                        No Batches Found in Selected Filter
                      </div>
                      <div className="text-[11px] text-stone-400">
                        {fefoTab === 'critical'
                          ? 'Zero batches expiring within 30 days. Stock shelf life is healthy.'
                          : 'Try adjusting your search query or location filter.'}
                      </div>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {filteredFefoItems.length > 15 && (
          <div className="pt-3 border-t border-stone-100 dark:border-stone-800/40 text-center">
            <span className="text-xs text-stone-400">
              Showing top 15 of {filteredFefoItems.length} batches requiring FEFO dispatch attention.
            </span>
          </div>
        )}
      </motion.div>

      {/* Department PAR Stock Warning Radar Section */}
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.40 }}
        className="bg-white/80 dark:bg-stone-900/80 backdrop-blur-md rounded-3xl border border-stone-200/60 dark:border-stone-800/60 p-5 md:p-7 shadow-sm relative overflow-hidden"
      >
        {/* PAR Monitor Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-stone-200/50 dark:border-stone-800/50">
          <div>
            <div className="flex items-center gap-2">
              <div className="p-1.5 bg-rose-500/10 text-rose-600 dark:text-rose-400 rounded-lg">
                <PackageMinus size={18} />
              </div>
              <h3 className="text-base font-black text-stone-900 dark:text-stone-100 uppercase tracking-tight">
                Department PAR Stock Warning Radar
              </h3>
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
              {isPurchasingOrAdmin
                ? 'Monitors items across all departments that have dropped below designated Minimum / PAR Stock thresholds.'
                : `Monitors items in ${defaultDept} inventory that have dropped below designated Minimum / PAR Stock thresholds.`}
            </p>
          </div>

          {/* PAR Metric Badges */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/20">
              <div className="text-[10px] font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wider">Out of Stock</div>
              <div className="text-lg font-black text-rose-700 dark:text-rose-400">
                {parCounts.outOfStock}
              </div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20">
              <div className="text-[10px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">Critical (≤50%)</div>
              <div className="text-lg font-black text-amber-700 dark:text-amber-400">
                {parCounts.critical}
              </div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-stone-100/70 dark:bg-stone-800/40 border border-stone-200/50 dark:border-stone-700/50">
              <div className="text-[10px] font-bold text-stone-500 dark:text-stone-400 uppercase tracking-wider">Low Stock</div>
              <div className="text-lg font-black text-stone-700 dark:text-stone-300">
                {parCounts.low}
              </div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-purple-500/10 border border-purple-500/20">
              <div className="text-[10px] font-bold text-purple-700 dark:text-purple-400 uppercase tracking-wider">Total Under PAR</div>
              <div className="text-lg font-black text-purple-700 dark:text-purple-400">
                {parCounts.total}
              </div>
            </div>
          </div>
        </div>

        {/* Filter Controls Bar */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 pt-4 pb-4">
          {/* Segmented Urgency Tabs */}
          <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-stone-800/60 rounded-xl overflow-x-auto text-xs">
            <button
              onClick={() => setParTab('all')}
              className={`px-3 py-1.5 font-bold rounded-lg transition-all flex items-center gap-1.5 shrink-0 ${
                parTab === 'all'
                  ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <span>All Under PAR</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-stone-200 dark:bg-stone-700 font-black">
                {parCounts.total}
              </span>
            </button>
            <button
              onClick={() => setParTab('out_of_stock')}
              className={`px-3 py-1.5 font-bold rounded-lg transition-all flex items-center gap-1.5 shrink-0 ${
                parTab === 'out_of_stock'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <span>Out of Stock (0)</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-black/20 font-black">
                {parCounts.outOfStock}
              </span>
            </button>
            <button
              onClick={() => setParTab('critical')}
              className={`px-3 py-1.5 font-bold rounded-lg transition-all flex items-center gap-1.5 shrink-0 ${
                parTab === 'critical'
                  ? 'bg-amber-500 text-white shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <span>Critical (≤50%)</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-black/20 font-black">
                {parCounts.critical}
              </span>
            </button>
            <button
              onClick={() => setParTab('low')}
              className={`px-3 py-1.5 font-bold rounded-lg transition-all flex items-center gap-1.5 shrink-0 ${
                parTab === 'low'
                  ? 'bg-stone-800 text-white dark:bg-stone-200 dark:text-stone-900 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <span>Below PAR</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-stone-200 dark:bg-stone-700 font-black">
                {parCounts.low}
              </span>
            </button>
          </div>

          {/* Department Filter & Search */}
          <div className="flex items-center gap-2">
            {isPurchasingOrAdmin && availableParDepartments.length > 0 && (
              <select
                value={parDeptFilter}
                onChange={e => setParDeptFilter(e.target.value)}
                className="text-xs bg-stone-100 dark:bg-stone-800/60 border border-stone-200/50 dark:border-stone-700/50 rounded-xl px-3 py-1.5 font-bold text-stone-700 dark:text-stone-300 focus:outline-none"
              >
                <option value="all">All Departments</option>
                {availableParDepartments.map(dept => (
                  <option key={dept} value={dept}>{dept}</option>
                ))}
              </select>
            )}
            <div className="relative min-w-[150px] sm:min-w-[180px]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                placeholder="Filter items..."
                value={parSearch}
                onChange={e => setParSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-stone-100 dark:bg-stone-800/60 border border-stone-200/50 dark:border-stone-700/50 rounded-xl text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* PAR Warning Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-stone-200/60 dark:border-stone-800/60 text-[10px] font-black uppercase tracking-wider text-stone-400">
                <th className="py-2.5 px-3">Severity</th>
                <th className="py-2.5 px-3">Item Description</th>
                <th className="py-2.5 px-3">Department</th>
                <th className="py-2.5 px-3 text-center">SOH vs PAR Target</th>
                <th className="py-2.5 px-3 text-right">Deficit Qty</th>
                <th className="py-2.5 px-3 text-right">Quick Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800/40 text-xs font-medium">
              {filteredParWarnings.length > 0 ? (
                filteredParWarnings.slice(0, 15).map((w, idx) => {
                  const pct = Math.min(100, Math.round(w.ratio * 100));

                  return (
                    <tr 
                      key={`${w.item.id}-${idx}`}
                      className="hover:bg-rose-500/5 dark:hover:bg-rose-500/5 transition-colors group"
                    >
                      {/* Severity */}
                      <td className="py-3 px-3">
                        {w.urgency === 'OUT_OF_STOCK' ? (
                          <span className="px-2.5 py-1 rounded-lg text-[10px] font-black uppercase bg-rose-500 text-white shadow-xs inline-flex items-center gap-1">
                            <AlertOctagon size={11} /> OUT OF STOCK
                          </span>
                        ) : w.urgency === 'CRITICAL' ? (
                          <span className="px-2.5 py-1 rounded-lg text-[10px] font-black uppercase bg-amber-500 text-white shadow-xs inline-flex items-center gap-1">
                            <AlertTriangle size={11} /> CRITICAL (≤50%)
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-lg text-[10px] font-black uppercase bg-stone-200 dark:bg-stone-800 text-stone-700 dark:text-stone-300 inline-flex items-center gap-1">
                            BELOW PAR
                          </span>
                        )}
                      </td>

                      {/* Description */}
                      <td className="py-3 px-3 max-w-[220px]">
                        <div className="font-bold text-stone-900 dark:text-stone-100 uppercase truncate">
                          {w.item.name}
                        </div>
                        <div className="text-[10px] text-stone-400 font-mono">
                          {w.item.category || 'General'}
                        </div>
                      </td>

                      {/* Department */}
                      <td className="py-3 px-3 font-semibold text-stone-700 dark:text-stone-300">
                        {w.department}
                      </td>

                      {/* SOH vs PAR Stock */}
                      <td className="py-3 px-3 text-center">
                        <div className="font-black text-stone-900 dark:text-stone-100">
                          {w.stock} / <span className="text-amber-600 dark:text-amber-400">{w.minStock}</span> <span className="text-[10px] font-normal text-stone-400">{w.item.unit}</span>
                        </div>
                        <div className="w-24 bg-stone-200 dark:bg-stone-800 h-1.5 rounded-full mx-auto mt-1 overflow-hidden">
                          <div 
                            className={`h-full rounded-full ${
                              w.urgency === 'OUT_OF_STOCK' ? 'bg-rose-500' : w.urgency === 'CRITICAL' ? 'bg-amber-500' : 'bg-stone-500'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>

                      {/* Deficit */}
                      <td className="py-3 px-3 text-right font-black text-rose-600 dark:text-rose-400 font-mono">
                        -{w.deficit} {w.item.unit}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {onNavigate && (
                            <button
                              onClick={() => onNavigate('new-request')}
                              className="px-2.5 py-1 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700/60 rounded-lg text-xs font-bold hover:bg-amber-100 transition-colors"
                            >
                              + Request
                            </button>
                          )}
                          {onNavigate && (
                            <button
                              onClick={() => onNavigate('inventory')}
                              className="px-2.5 py-1 text-[11px] font-bold rounded-lg border border-stone-200/60 dark:border-stone-700/60 hover:bg-stone-900 hover:text-white transition-colors"
                            >
                              Inspect
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-stone-400">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <CheckCircle2 size={28} className="text-emerald-500 opacity-80" />
                      <div className="text-xs font-bold text-stone-600 dark:text-stone-300">
                        All Department PAR Stock Levels Healthy
                      </div>
                      <div className="text-[11px] text-stone-400">
                        No department items are currently below designated Minimum / PAR Stock thresholds.
                      </div>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {filteredParWarnings.length > 15 && (
          <div className="pt-3 border-t border-stone-100 dark:border-stone-800/40 text-center">
            <span className="text-xs text-stone-400">
              Showing top 15 of {filteredParWarnings.length} items requiring replenishment attention.
            </span>
          </div>
        )}
      </motion.div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 md:gap-6">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.45 }}
          className="lg:col-span-2 bg-white/50 dark:bg-stone-900/70 p-5 md:p-8 rounded-3xl shadow-sm border-t border-b border-stone-200/50 dark:border-stone-800/50 relative overflow-hidden"
        >
          <div className="flex justify-between items-center mb-8">
            <div>
              <h3 className="text-xs font-black text-stone-900 dark:text-stone-100 uppercase tracking-[0.2em] [text-shadow:0_1px_2px_rgba(255,255,255,0.5)]">
                Departmental Distribution
              </h3>
              <p className="text-[10px] text-stone-700 dark:text-stone-300 font-bold uppercase mt-1 [text-shadow:0_1px_2px_rgba(255,255,255,0.5)]">
                {currentMonthName} Activity
              </p>
            </div>
          </div>

          <div className="h-48 md:h-64 w-full">
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={180}>
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e7e5e4" strokeOpacity={0.5} />
                  <XAxis 
                    dataKey="name" 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{fill: '#44403c', fontSize: 10, fontWeight: 'bold'}} 
                    dy={10}
                  />
                  <YAxis 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{fill: '#44403c', fontSize: 10, fontWeight: 'bold'}} 
                    dx={-10}
                  />
                  <Tooltip 
                    cursor={{fill: 'rgba(168, 162, 158, 0.1)'}}
                    contentStyle={{backgroundColor: 'rgba(255,255,255,0.9)', borderRadius: '16px', border: '1px solid #e7e5e4', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)', fontSize: '11px', fontWeight: 'bold'}}
                    itemStyle={{color: '#4a0404'}}
                  />
                  <Bar dataKey="value" radius={[6, 6, 0, 0]} barSize={40}>
                    {chartData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} className="hover:opacity-80 transition-opacity" />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full flex items-center justify-center text-stone-800 dark:text-stone-200 text-sm font-bold [text-shadow:0_1px_2px_rgba(255,255,255,0.5)]">
                No data available
              </div>
            )}
          </div>
        </motion.div>

        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.55 }}
          className="bg-white/10 dark:bg-stone-900/50 backdrop-blur-md p-5 md:p-8 rounded-3xl shadow-sm border-t border-b border-stone-200/20 dark:border-stone-800/20 relative overflow-hidden flex flex-col"
        >
          <div className="mb-4">
            <h3 className="text-xs font-black text-stone-900 dark:text-stone-100 uppercase tracking-[0.2em] [text-shadow:0_1px_2px_rgba(255,255,255,0.5)]">
              Status Overview
            </h3>
            <p className="text-[10px] text-stone-700 dark:text-stone-300 font-bold uppercase mt-1 [text-shadow:0_1px_2px_rgba(255,255,255,0.5)]">
              Current State
            </p>
          </div>
          
          <div className="flex-1 min-h-[200px] relative">
            {statusData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={180}>
                <PieChart>
                  <Pie
                    data={statusData}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={80}
                    paddingAngle={5}
                    dataKey="value"
                  >
                    {statusData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={STATUS_COLORS[entry.name as keyof typeof STATUS_COLORS] || '#a8a29e'} />
                    ))}
                  </Pie>
                  <Tooltip 
                    contentStyle={{backgroundColor: 'rgba(255,255,255,0.9)', borderRadius: '12px', border: '1px solid #e7e5e4', fontSize: '11px', fontWeight: 'bold'}}
                    itemStyle={{color: '#4a0404'}}
                  />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-stone-800 dark:text-stone-200 text-sm font-bold [text-shadow:0_1px_2px_rgba(255,255,255,0.5)]">
                No data available
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </div>
  );
};

const StatCard: React.FC<{ title: string; value: string | number; icon: React.ReactNode; trend: string; color: string; delay: number }> = ({ title, value, icon, trend, color, delay }) => {
  const getColors = () => {
    switch(color) {
      case 'amber': return { bg: 'bg-amber-100/50 dark:bg-amber-900/20', text: 'text-amber-600 dark:text-amber-400', iconBg: 'bg-amber-100 dark:bg-amber-900/50' };
      case 'purple': return { bg: 'bg-purple-100/50 dark:bg-purple-900/20', text: 'text-purple-600 dark:text-purple-400', iconBg: 'bg-purple-100 dark:bg-purple-900/50' };
      case 'blue': return { bg: 'bg-blue-100/50 dark:bg-blue-900/20', text: 'text-blue-600 dark:text-blue-400', iconBg: 'bg-blue-100 dark:bg-blue-900/50' };
      case 'green': return { bg: 'bg-emerald-100/50 dark:bg-emerald-900/20', text: 'text-emerald-600 dark:text-emerald-400', iconBg: 'bg-emerald-100 dark:bg-emerald-900/50' };
      case 'rose': return { bg: 'bg-rose-100/50 dark:bg-rose-900/20', text: 'text-rose-600 dark:text-rose-400', iconBg: 'bg-rose-100 dark:bg-rose-900/50' };
      default: return { bg: 'bg-stone-100/50 dark:bg-stone-800/50', text: 'text-stone-600 dark:text-stone-400', iconBg: 'bg-stone-100 dark:bg-stone-800' };
    }
  };

  const colors = getColors();

  return (
    <motion.div 
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay }}
      whileHover={{ y: -4 }}
      className={`${colors.bg} p-4 md:p-6 rounded-[32px] shadow-sm border border-white/20 dark:border-white/5 transition-all group relative overflow-hidden`}
    >
      <div className="flex justify-between items-center mb-6">
        <div className={`p-2.5 rounded-xl ${colors.iconBg} transition-colors shadow-sm`}>
          {icon}
        </div>
        <span className={`text-[9px] md:text-[10px] font-black uppercase tracking-widest ${colors.text}`}>
          {trend}
        </span>
      </div>
      
      <div className="bg-white/80 dark:bg-stone-900/80 backdrop-blur-sm p-4 rounded-2xl border border-white/40 dark:border-white/5">
        <div className="text-4xl md:text-5xl font-black text-stone-900 dark:text-stone-100 leading-tight mb-1">{value}</div>
        <div className="text-[10px] md:text-[11px] font-black text-stone-400 dark:text-stone-500 uppercase tracking-[0.2em]">{title}</div>
      </div>
    </motion.div>
  );
};

export default Dashboard;
