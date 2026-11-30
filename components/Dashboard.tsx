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
import { PageHeader } from '../src/components/PageHeader';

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

  const COLORS = ['#4a0404', '#c5a028', '#a8a29e', '#7f1d1d', '#1c1917', '#d4a017', '#57534e', '#e2c15c'];
  const STATUS_COLORS = {
    'Pending': '#d4a017',
    'For signing': '#7c3aed',
    'In Progress': '#0284c7',
    'For Pick Up': '#d4a017',
    'Completed': '#10b981',
    'Rejected': '#ef4444',
    'For Justification': '#f43f5e'
  };

  return (
    <div className="view-shell space-y-5">
      <PageHeader
        eyebrow={`Purchasing · ${currentMonthName}`}
        title="Operations Hub"
        description="Today's purchase requests, shelf-life risk and PAR-stock gaps in one place."
        actions={
          <>
            {fefoCounts.expired > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300">
                <AlertOctagon size={13} />
                {fefoCounts.expired} expired batch{fefoCounts.expired === 1 ? '' : 'es'}
              </span>
            )}
            {fefoCounts.critical > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-breathe" aria-hidden="true" />
                {fefoCounts.critical} expiring in 30 days
              </span>
            )}
            <button 
              onClick={fetchBatches}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-stone-600 transition-colors hover:border-stone-300 hover:text-stone-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-stone-300 dark:hover:text-white"
            >
              <RefreshCw size={12} className={isLoadingBatches ? "animate-spin text-amber-600" : ""} />
              {isLoadingBatches ? 'Syncing batches' : 'Sync batches'}
            </button>
          </>
        }
      />

      {/* KPI row — one surface, hairline dividers, semantic accent only on the number */}
      <div className="grid grid-cols-2 divide-y divide-stone-200/70 overflow-hidden rounded-xl border border-stone-200/80 bg-white shadow-[0_1px_2px_rgba(28,25,23,0.04)] dark:divide-white/[0.06] dark:border-white/[0.07] dark:bg-stone-900/85 sm:grid-cols-3 lg:grid-cols-5 lg:divide-y-0 lg:divide-x">
        <StatCard label="New requests" value={stats.pendingCount} icon={<Clock size={15} />} hint="Awaiting review" tone="neutral" index={0} />
        <StatCard label="For signing" value={stats.signingCount} icon={<PenTool size={15} />} hint="Needs your signature" tone="warning" index={1} />
        <StatCard label="For pickup" value={stats.readyForPickupCount} icon={<Truck size={15} />} hint="Ready to release" tone="info" index={2} />
        <StatCard label="Completion" value={`${stats.completionRate}%`} icon={<CheckCircle2 size={15} />} hint="Closed this cycle" tone="success" index={3} />
        <StatCard
          label="Shelf-life alerts"
          value={fefoCounts.critical + fefoCounts.expired}
          icon={<ShieldAlert size={15} />}
          hint={fefoCounts.expired > 0 ? `${fefoCounts.expired} expired` : fefoCounts.critical > 0 ? 'Within 30 days' : 'All healthy'}
          tone={fefoCounts.expired > 0 ? 'danger' : fefoCounts.critical > 0 ? 'warning' : 'success'}
          index={4}
        />
      </div>

      {/* FEFO alert banner — a notice, not a hero */}
      <AnimatePresence>
        {(fefoCounts.expired > 0 || fefoCounts.critical > 0) && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0 }}
            className={`flex flex-col justify-between gap-3 rounded-xl border p-4 sm:flex-row sm:items-center ${
              fefoCounts.expired > 0
                ? 'border-rose-200 bg-rose-50/80 dark:border-rose-500/25 dark:bg-rose-500/[0.08]'
                : 'border-amber-200 bg-amber-50/80 dark:border-amber-500/25 dark:bg-amber-500/[0.08]'
            }`}
            role="status"
          >
            <div className="flex items-start gap-3">
              <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                fefoCounts.expired > 0 ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300' : 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
              }`}>
                {fefoCounts.expired > 0 ? <AlertOctagon size={16} /> : <AlertTriangle size={16} />}
              </span>
              <div className="min-w-0">
                <p className={`text-[13px] font-semibold ${fefoCounts.expired > 0 ? 'text-rose-900 dark:text-rose-100' : 'text-amber-900 dark:text-amber-100'}`}>
                  {fefoCounts.expired > 0 ? 'Expired stock must be logged today' : 'Priority dispatch required'}
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-stone-600 dark:text-stone-400">
                  {fefoCounts.expired > 0 ? (
                    <>
                      <strong className="text-rose-700 dark:text-rose-300">{fefoCounts.expired} batch(es) past expiry</strong>
                      {fefoCounts.critical > 0 && `, plus ${fefoCounts.critical} reaching expiry within 30 days.`}
                    </>
                  ) : (
                    <>
                      <strong className="text-amber-800 dark:text-amber-300">{fefoCounts.critical} batch(es) expire within 30 days.</strong>{' '}
                      Issue these from the warehouse first — FEFO.
                    </>
                  )}
                  <span className="mx-1.5 text-stone-300 dark:text-stone-600" aria-hidden="true">·</span>
                  {fefoCounts.warning} at 31–90 days
                </p>
              </div>
            </div>
            {onNavigate && (
              <button
                onClick={() => onNavigate('inventory')}
                className="inline-flex shrink-0 items-center gap-1.5 self-end rounded-lg border border-stone-300/80 bg-white px-3 py-1.5 text-[11px] font-semibold text-stone-800 transition-colors hover:border-stone-400 dark:border-white/15 dark:bg-white/[0.06] dark:text-stone-100 dark:hover:bg-white/10 sm:self-auto"
              >
                Review in inventory
                <ArrowRight size={12} />
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* FEFO Early Warning Radar Section */}
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.35 }}
        className="rounded-xl border border-stone-200/80 bg-white shadow-[0_1px_2px_rgba(28,25,23,0.04)] dark:border-white/[0.07] dark:bg-stone-900/85"
      >
        {/* Radar Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-stone-100 p-5 pb-4 dark:border-white/[0.06] md:p-6 md:pb-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400">
                <ShieldAlert size={15} />
              </span>
              <h3 className="text-[13px] font-semibold tracking-tight text-stone-900 dark:text-stone-100">
                FEFO Early Warning Radar
              </h3>
            </div>
            <p className="mt-0.5 text-[11px] leading-relaxed text-stone-400 dark:text-stone-500">
              First-Expired, First-Out sequence monitor. Batches are sorted strictly by earliest expiration date for priority fulfillment.
            </p>
          </div>

          {/* Quick Urgency Metric Badges */}
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            <div className="rounded-lg border border-stone-200/70 bg-stone-50 px-2.5 py-1.5 dark:border-white/[0.06] dark:bg-white/[0.03]">
              <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-stone-400">Expired</div>
              <div className={`font-mono text-lg font-medium ${fefoCounts.expired > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-stone-700 dark:text-stone-300'}`}>
                {fefoCounts.expired}
              </div>
            </div>
            <div className="rounded-lg border border-amber-200/70 bg-amber-50 px-2.5 py-1.5 dark:border-amber-500/20 dark:bg-amber-500/[0.08]">
              <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-amber-700/80 dark:text-amber-400/80">≤ 30 Days</div>
              <div className="font-mono text-lg font-medium text-amber-700 dark:text-amber-400">
                {fefoCounts.critical}
              </div>
            </div>
            <div className="rounded-lg border border-stone-200/70 bg-stone-50 px-2.5 py-1.5 dark:border-white/[0.06] dark:bg-white/[0.03]">
              <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-stone-400">31–90 Days</div>
              <div className="font-mono text-lg font-medium text-stone-800 dark:text-stone-100">
                {fefoCounts.warning}
              </div>
            </div>
            <div className="rounded-lg border border-sky-200/70 bg-sky-50 px-2.5 py-1.5 dark:border-sky-500/20 dark:bg-sky-500/[0.08]">
              <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-sky-700/80 dark:text-sky-400/80">Total (≤ 90d)</div>
              <div className="font-mono text-lg font-medium text-sky-700 dark:text-sky-400">
                {fefoCounts.total}
              </div>
            </div>
          </div>
        </div>

        {/* Filter Controls Bar */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 px-5 pb-3 pt-3 md:px-6">
          {/* Segmented Urgency Tabs */}
          <div className="flex items-center gap-0.5 overflow-x-auto rounded-lg bg-stone-100 p-0.5 text-[11px] dark:bg-white/[0.05] no-scrollbar">
            <button
              onClick={() => setFefoTab('critical')}
              className={`flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                fefoTab === 'critical'
                  ? 'bg-white text-stone-900 shadow-sm dark:bg-stone-700 dark:text-white'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <span>Critical (≤30d)</span>
              <span className="rounded px-1.5 font-mono text-[10px] font-medium opacity-70">
                {fefoCounts.critical}
              </span>
            </button>
            <button
              onClick={() => setFefoTab('warning')}
              className={`flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                fefoTab === 'warning'
                  ? 'bg-white text-stone-900 shadow-sm dark:bg-stone-700 dark:text-white'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <span>Attention (31–90d)</span>
              <span className="rounded px-1.5 font-mono text-[10px] font-medium opacity-60">
                {fefoCounts.warning}
              </span>
            </button>
            <button
              onClick={() => setFefoTab('expired')}
              className={`flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                fefoTab === 'expired'
                  ? 'bg-white text-rose-700 shadow-sm dark:bg-rose-500/25 dark:text-rose-200'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <span>Expired</span>
              <span className="rounded px-1.5 font-mono text-[10px] font-medium opacity-70">
                {fefoCounts.expired}
              </span>
            </button>
            <button
              onClick={() => setFefoTab('all')}
              className={`flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                fefoTab === 'all'
                  ? 'bg-white text-stone-900 shadow-sm dark:bg-stone-700 dark:text-white'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <span>All Near Expiry (≤90d)</span>
              <span className="rounded px-1.5 font-mono text-[10px] font-medium opacity-60">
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
                className="cursor-pointer rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-stone-700 outline-none transition-colors focus:border-amber-400 dark:border-white/[0.08] dark:bg-stone-900 dark:text-stone-300"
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
                className="w-full rounded-lg border border-stone-200 bg-white py-1.5 pl-8 pr-3 text-[11px] text-stone-900 placeholder:text-stone-400 outline-none transition-colors focus:border-amber-400 dark:border-white/[0.08] dark:bg-stone-900 dark:text-stone-100"
              />
            </div>
          </div>
        </div>

        {/* FEFO Batch Table */}
        <div className="overflow-x-auto p-0">
          <table className="table-zebra w-full border-collapse text-left">
            <thead>
              <tr className="border-y border-stone-100 bg-stone-50/60 text-[10px] font-semibold uppercase tracking-[0.08em] text-stone-400 dark:border-white/[0.06] dark:bg-white/[0.02]">
                <th className="py-2 px-3 font-semibold">FEFO Rank</th>
                <th className="py-2 px-3 font-semibold">Item Description</th>
                <th className="py-2 px-3 font-semibold">Batch / Lot & Zone</th>
                <th className="py-2 px-3 text-right font-semibold">Available Qty</th>
                <th className="py-2 px-3 font-semibold">Expiry Date</th>
                <th className="py-2 px-3 font-semibold">Shelf Life Status</th>
                <th className="py-2 px-3 text-right font-semibold">Action</th>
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
                      className="group transition-colors hover:bg-amber-50/60 dark:hover:bg-amber-500/[0.04]"
                    >
                      {/* Priority Rank */}
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5">
                          <span className={`flex h-5 w-5 items-center justify-center rounded-full font-mono text-[10px] font-semibold ${
                            idx === 0 && (isCritical || isExpired)
                              ? 'bg-white text-rose-700 shadow-sm dark:bg-rose-500/25 dark:text-rose-200'
                              : (idx < 3 && isCritical
                                ? 'bg-white text-stone-900 shadow-sm dark:bg-stone-700 dark:text-white'
                                : 'bg-stone-100 text-stone-500 dark:bg-white/[0.07] dark:text-stone-400')
                          }`}>
                            {idx + 1}
                          </span>
                          {idx === 0 && (isCritical || isExpired) && (
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-rose-600 dark:text-rose-400">
                              Priority 1
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Item Description */}
                      <td className="py-3 px-3 max-w-[240px]">
                        <div className="truncate text-[12px] font-medium text-stone-900 dark:text-stone-100">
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
                          <span className={item.source === 'Warehouse' ? 'text-sky-600 dark:text-sky-400' : 'text-stone-500 dark:text-stone-400'}>
                            {item.source}
                          </span>
                        </div>
                      </td>

                      {/* Quantity */}
                      <td className="py-3 px-3 text-right">
                        <span className="font-mono text-[13px] font-semibold text-stone-900 dark:text-stone-100">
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
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" aria-hidden="true"></span>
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
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-stone-500 opacity-80 transition-colors hover:bg-stone-100 hover:text-stone-900 group-hover:opacity-100 dark:text-stone-400 dark:hover:bg-white/10 dark:hover:text-white"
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
                  <td colSpan={7} className="px-4 py-12 text-center text-stone-400">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <PackageCheck size={28} className="text-emerald-500 opacity-80" />
                      <div className="text-[12px] font-medium text-stone-600 dark:text-stone-300">
                        No Batches Found in Selected Filter
                      </div>
                      <div className="text-[11px] text-stone-400 dark:text-stone-500">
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
          <div className="border-t border-stone-100 px-5 py-2.5 text-center dark:border-white/[0.06] md:px-6">
            <span className="text-[11px] text-stone-400 dark:text-stone-500">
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
        className="rounded-xl border border-stone-200/80 bg-white shadow-[0_1px_2px_rgba(28,25,23,0.04)] dark:border-white/[0.07] dark:bg-stone-900/85"
      >
        {/* PAR Monitor Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-stone-100 p-5 pb-4 dark:border-white/[0.06] md:p-6 md:pb-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400">
                <PackageMinus size={15} />
              </span>
              <h3 className="text-[13px] font-semibold tracking-tight text-stone-900 dark:text-stone-100">
                Department PAR Stock Warning Radar
              </h3>
            </div>
            <p className="mt-0.5 text-[11px] leading-relaxed text-stone-400 dark:text-stone-500">
              {isPurchasingOrAdmin
                ? 'Monitors items across all departments that have dropped below designated Minimum / PAR Stock thresholds.'
                : `Monitors items in ${defaultDept} inventory that have dropped below designated Minimum / PAR Stock thresholds.`}
            </p>
          </div>

          {/* PAR Metric Badges */}
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            <div className="rounded-lg border border-rose-200/70 bg-rose-50 px-2.5 py-1.5 dark:border-rose-500/20 dark:bg-rose-500/[0.08]">
              <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-rose-700/80 dark:text-rose-400/80">Out of Stock</div>
              <div className="font-mono text-lg font-medium text-rose-700 dark:text-rose-400">
                {parCounts.outOfStock}
              </div>
            </div>
            <div className="rounded-lg border border-amber-200/70 bg-amber-50 px-2.5 py-1.5 dark:border-amber-500/20 dark:bg-amber-500/[0.08]">
              <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-amber-700/80 dark:text-amber-400/80">Critical (≤50%)</div>
              <div className="font-mono text-lg font-medium text-amber-700 dark:text-amber-400">
                {parCounts.critical}
              </div>
            </div>
            <div className="rounded-lg border border-stone-200/70 bg-stone-50 px-2.5 py-1.5 dark:border-white/[0.06] dark:bg-white/[0.03]">
              <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-stone-400">Low Stock</div>
              <div className="font-mono text-lg font-medium text-stone-800 dark:text-stone-100">
                {parCounts.low}
              </div>
            </div>
            <div className="rounded-lg border border-stone-200/70 bg-stone-50 px-2.5 py-1.5 dark:border-white/[0.06] dark:bg-white/[0.03]">
              <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-stone-400">Total Under PAR</div>
              <div className="font-mono text-lg font-medium text-stone-700 dark:text-stone-200">
                {parCounts.total}
              </div>
            </div>
          </div>
        </div>

        {/* Filter Controls Bar */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 px-5 pb-3 pt-3 md:px-6">
          {/* Segmented Urgency Tabs */}
          <div className="flex items-center gap-0.5 overflow-x-auto rounded-lg bg-stone-100 p-0.5 text-[11px] dark:bg-white/[0.05] no-scrollbar">
            <button
              onClick={() => setParTab('all')}
              className={`flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                parTab === 'all'
                  ? 'bg-white text-stone-900 shadow-sm dark:bg-stone-700 dark:text-white'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <span>All Under PAR</span>
              <span className="rounded px-1.5 font-mono text-[10px] font-medium opacity-60">
                {parCounts.total}
              </span>
            </button>
            <button
              onClick={() => setParTab('out_of_stock')}
              className={`flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                parTab === 'out_of_stock'
                  ? 'bg-white text-rose-700 shadow-sm dark:bg-rose-500/25 dark:text-rose-200'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <span>Out of Stock (0)</span>
              <span className="rounded px-1.5 font-mono text-[10px] font-medium opacity-70">
                {parCounts.outOfStock}
              </span>
            </button>
            <button
              onClick={() => setParTab('critical')}
              className={`flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                parTab === 'critical'
                  ? 'bg-white text-stone-900 shadow-sm dark:bg-stone-700 dark:text-white'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <span>Critical (≤50%)</span>
              <span className="rounded px-1.5 font-mono text-[10px] font-medium opacity-70">
                {parCounts.critical}
              </span>
            </button>
            <button
              onClick={() => setParTab('low')}
              className={`flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                parTab === 'low'
                  ? 'bg-white text-stone-900 shadow-sm dark:bg-stone-700 dark:text-white'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <span>Below PAR</span>
              <span className="rounded px-1.5 font-mono text-[10px] font-medium opacity-60">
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
                className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-stone-700 outline-none transition-colors focus:border-amber-400 dark:border-white/[0.08] dark:bg-stone-900 dark:text-stone-300"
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
        <div className="overflow-x-auto p-0">
          <table className="table-zebra w-full border-collapse text-left">
            <thead>
              <tr className="border-y border-stone-100 bg-stone-50/60 text-[10px] font-semibold uppercase tracking-[0.08em] text-stone-400 dark:border-white/[0.06] dark:bg-white/[0.02]">
                <th className="py-2 px-3 font-semibold">Severity</th>
                <th className="py-2 px-3 font-semibold">Item Description</th>
                <th className="py-2 px-3 font-semibold">Department</th>
                <th className="py-2 px-3 text-center font-semibold">SOH vs PAR Target</th>
                <th className="py-2 px-3 text-right font-semibold">Deficit Qty</th>
                <th className="py-2 px-3 text-right font-semibold">Quick Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800/40 text-xs font-medium">
              {filteredParWarnings.length > 0 ? (
                filteredParWarnings.slice(0, 15).map((w, idx) => {
                  const pct = Math.min(100, Math.round(w.ratio * 100));

                  return (
                    <tr 
                      key={`${w.item.id}-${idx}`}
                      className="group transition-colors hover:bg-rose-50/60 dark:hover:bg-rose-500/[0.04]"
                    >
                      {/* Severity */}
                      <td className="py-3 px-3">
                        {w.urgency === 'OUT_OF_STOCK' ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                            <AlertOctagon size={11} /> OUT OF STOCK
                          </span>
                        ) : w.urgency === 'CRITICAL' ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                            <AlertTriangle size={11} /> CRITICAL (≤50%)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md bg-stone-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-stone-600 dark:bg-white/[0.06] dark:text-stone-300">
                            BELOW PAR
                          </span>
                        )}
                      </td>

                      {/* Description */}
                      <td className="py-3 px-3 max-w-[220px]">
                        <div className="truncate text-[12px] font-medium text-stone-900 dark:text-stone-100">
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
                        <div className="font-mono font-semibold text-stone-900 dark:text-stone-100">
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
                      <td className="py-3 px-3 text-right font-mono text-[13px] font-semibold text-rose-600 dark:text-rose-400">
                        -{w.deficit} {w.item.unit}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {onNavigate && (
                            <button
                              onClick={() => onNavigate('new-request')}
                              className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 transition-colors hover:bg-amber-100 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300"
                            >
                              + Request
                            </button>
                          )}
                          {onNavigate && (
                            <button
                              onClick={() => onNavigate('inventory')}
                              className="rounded-md px-2 py-1 text-[11px] font-medium text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-white/10 dark:hover:text-white"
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
                  <td colSpan={6} className="px-4 py-12 text-center text-stone-400">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <CheckCircle2 size={28} className="text-emerald-500 opacity-80" />
                      <div className="text-[12px] font-medium text-stone-600 dark:text-stone-300">
                        All Department PAR Stock Levels Healthy
                      </div>
                      <div className="text-[11px] text-stone-400 dark:text-stone-500">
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
          <div className="border-t border-stone-100 px-5 py-2.5 text-center dark:border-white/[0.06] md:px-6">
            <span className="text-[11px] text-stone-400 dark:text-stone-500">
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
          className="rounded-xl border border-stone-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)] dark:border-white/[0.07] dark:bg-stone-900/85 md:p-6 lg:col-span-2"
        >
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h3 className="text-[13px] font-semibold tracking-tight text-stone-900 dark:text-stone-100">
                Departmental Distribution
              </h3>
              <p className="mt-0.5 text-[11px] text-stone-400 dark:text-stone-500">
                Requests raised per department · {currentMonthName}
              </p>
            </div>
          </div>

          <div className="h-48 w-full md:h-60">
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={180}>
                <BarChart data={chartData}>
                  <CartesianGrid vertical={false} stroke="currentColor" className="text-stone-200/70 dark:text-white/10" />
                  <XAxis 
                    dataKey="name" 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{ fill: 'currentColor', fontSize: 10, fontWeight: 500 }}
                    className="text-stone-400 dark:text-stone-500"
                    dy={8}
                  />
                  <YAxis 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{ fill: 'currentColor', fontSize: 10, fontWeight: 500 }}
                    className="text-stone-400 dark:text-stone-500"
                    dx={-8}
                  />
                  <Tooltip 
                    cursor={{fill: 'rgba(168, 162, 158, 0.1)'}}
                    contentStyle={{ backgroundColor: 'rgb(255 255 255 / 0.97)', borderRadius: '10px', border: '1px solid #e7e5e4', boxShadow: '0 12px 32px -16px rgb(28 25 23 / 0.35)', fontSize: '11px', fontWeight: 600, padding: '8px 10px' }}
                    itemStyle={{ color: '#4a0404' }}
                  />
                  <Bar dataKey="value" radius={[4, 4, 0, 0]} barSize={36}>
                    {chartData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} className="hover:opacity-80 transition-opacity" />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full flex items-center justify-center text-stone-800 dark:text-stone-200 text-sm font-bold">
                No data available
              </div>
            )}
          </div>
        </motion.div>

        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.55 }}
          className="flex flex-col rounded-xl border border-stone-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)] dark:border-white/[0.07] dark:bg-stone-900/85 md:p-6"
        >
          <div className="mb-4">
            <h3 className="text-[13px] font-semibold tracking-tight text-stone-900 dark:text-stone-100">
              Status Overview
            </h3>
            <p className="text-[10px] text-stone-700 dark:text-stone-300 font-bold uppercase mt-1">
              Current State
            </p>
          </div>
          
          <div className="flex-1 min-h-[200px] relative">
            {statusData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={180}>
                <PieChart>
                  <text x="50%" y="47%" textAnchor="middle" dominantBaseline="middle" className="fill-stone-900 dark:fill-stone-100" style={{ fontSize: 22, fontWeight: 600 }}>
                    {deptRequisitions.length}
                  </text>
                  <text x="50%" y="58%" textAnchor="middle" dominantBaseline="middle" className="fill-stone-400" style={{ fontSize: 9, letterSpacing: '0.1em' }}>
                    REQUESTS
                  </text>
                  <Pie
                    data={statusData}
                    cx="50%"
                    cy="50%"
                    innerRadius={58}
                    outerRadius={78}
                    paddingAngle={3}
                    dataKey="value"
                  >
                    {statusData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={STATUS_COLORS[entry.name as keyof typeof STATUS_COLORS] || '#a8a29e'} />
                    ))}
                  </Pie>
                  <Tooltip 
                    contentStyle={{ backgroundColor: 'rgb(255 255 255 / 0.97)', borderRadius: '10px', border: '1px solid #e7e5e4', fontSize: '11px', fontWeight: 600, padding: '8px 10px' }}
                    itemStyle={{ color: '#4a0404' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-stone-800 dark:text-stone-200 text-sm font-bold">
                No data available
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </div>
  );
};

const StatCard: React.FC<{
  label: string;
  value: string | number;
  icon: React.ReactNode;
  hint: string;
  tone: 'neutral' | 'warning' | 'info' | 'success' | 'danger';
  index: number;
}> = ({ label, value, icon, hint, tone, index }) => {
  const tones: Record<string, { value: string; icon: string; dot: string }> = {
    neutral: { value: 'text-stone-900 dark:text-stone-50', icon: 'text-stone-500 dark:text-stone-400', dot: 'bg-stone-400' },
    warning: { value: 'text-amber-700 dark:text-amber-400', icon: 'text-amber-600 dark:text-amber-400', dot: 'bg-amber-500' },
    info: { value: 'text-sky-700 dark:text-sky-400', icon: 'text-sky-600 dark:text-sky-400', dot: 'bg-sky-500' },
    success: { value: 'text-emerald-700 dark:text-emerald-400', icon: 'text-emerald-600 dark:text-emerald-400', dot: 'bg-emerald-500' },
    danger: { value: 'text-rose-700 dark:text-rose-400', icon: 'text-rose-600 dark:text-rose-400', dot: 'bg-rose-500' },
  };
  const t = tones[tone];

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.04, 0.2), duration: 0.3, ease: 'easeOut' }}
      className="group relative p-4 transition-colors hover:bg-stone-50/70 dark:hover:bg-white/[0.03] md:p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-stone-500 dark:text-stone-400">{label}</p>
        <span className={`${t.icon} opacity-70 transition-opacity group-hover:opacity-100`}>{icon}</span>
      </div>
      <p className={`mt-2 font-serif text-[30px] leading-none tracking-tight ${t.value}`}>{value}</p>
      <p className="mt-2 flex items-center gap-1.5 text-[11px] text-stone-400 dark:text-stone-500">
        <span className={`h-1 w-1 rounded-full ${t.dot}`} aria-hidden="true" />
        {hint}
      </p>
    </motion.div>
  );
};

export default Dashboard;
