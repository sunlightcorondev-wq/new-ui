import React, { useState, useMemo, useEffect } from 'react';
import { 
  X, 
  Search, 
  FileSpreadsheet, 
  Download, 
  ArrowDownAZ, 
  Plus, 
  Check, 
  CheckCircle2, 
  Filter, 
  Layers, 
  Sparkles, 
  Clock, 
  Calendar, 
  Building2, 
  Package, 
  TrendingUp, 
  Hash,
  ArrowUpDown,
  Tag,
  CornerDownRight,
  RotateCcw,
  Trash2,
  AlertTriangle
} from 'lucide-react';
import { 
  Requisition, 
  RequisitionItem, 
  InventoryItem, 
  StandardItemCategory, 
  ItemSource,
  formatQuantity,
  parseQuantity
} from '../types';
import { 
  getItemCategory, 
  sortItemsByCategoryAndName, 
  getCategoryBadgeStyle, 
  STANDARD_ITEM_CATEGORIES,
  normalizeItemName,
  normalizeUnit,
  getClearedMasterItemNames,
  saveClearedMasterItemNames,
  resetClearedMasterList,
  getMasterlistClearedTimestamp,
  setMasterlistClearedTimestamp
} from '../src/utils/itemCategory';
import { toast } from 'sonner';

export interface MasterRequestedItem {
  id: string;
  name: string;
  category: StandardItemCategory;
  unit: string;
  totalQuantity: number;
  timesRequested: number;
  lastRequestedDate: string;
  departments: string[];
  requesters: string[];
  recentPrNumbers: string[];
  latestEstimatedCost: number;
  source: ItemSource;
  soh?: number;
  lastRemarks?: string;
}

interface MasterRequestedItemsModalProps {
  isOpen: boolean;
  onClose: () => void;
  requisitions: Requisition[];
  inventory: InventoryItem[];
  onSelectItem?: (item: {
    name: string;
    unit: string;
    quantity?: number;
    soh?: number;
    source?: ItemSource;
    pricePerUnit?: number;
    remarks?: string;
  }) => void;
  onAddMultipleItems?: (items: RequisitionItem[]) => void;
  onClearMasterList?: () => void;
  isLightestMode?: boolean;
}

type SortField = 'category' | 'name' | 'timesRequested' | 'totalQuantity' | 'lastRequestedDate' | 'latestEstimatedCost';
type SortDirection = 'asc' | 'desc';

export default function MasterRequestedItemsModal({
  isOpen,
  onClose,
  requisitions,
  inventory,
  onSelectItem,
  onAddMultipleItems,
  onClearMasterList,
  isLightestMode = false
}: MasterRequestedItemsModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedDepartment, setSelectedDepartment] = useState<string>('All');
  const [sortField, setSortField] = useState<SortField>('category');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  // Display limit for virtualized/chunked rendering on tablets and low-spec devices
  const [displayLimit, setDisplayLimit] = useState<number>(() => isLightestMode ? 35 : 50);

  // Selected item IDs for bulk adding
  const [selectedItemIds, setSelectedItemIds] = useState<Record<string, { selected: boolean; qty: number }>>({});

  // Cleared master items state & timestamp (persisted to localStorage)
  const [clearedItemNames, setClearedItemNames] = useState<Set<string>>(() => getClearedMasterItemNames());
  const [clearedTimestamp, setClearedTimestamp] = useState<number>(() => getMasterlistClearedTimestamp());
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  useEffect(() => {
    setDisplayLimit(isLightestMode ? 35 : 50);
  }, [searchQuery, selectedCategory, selectedDepartment, sortField, sortDirection, isLightestMode]);

  const handleClearMasterList = () => {
    if (masterItems.length === 0) {
      toast.info("Masterlist spreadsheet is already empty.");
      return;
    }
    setShowClearConfirm(true);
  };

  const executeClearMasterList = () => {
    const now = Date.now();
    setClearedTimestamp(now);
    setMasterlistClearedTimestamp(now);
    const nextCleared = new Set(clearedItemNames);
    masterItems.forEach(it => {
      nextCleared.add(normalizeItemName(it.name));
    });
    setClearedItemNames(nextCleared);
    saveClearedMasterItemNames(nextCleared);
    setSearchQuery('');
    setSelectedCategory('All');
    setSelectedDepartment('All');
    setSelectedItemIds({});
    setSortField('category');
    setSortDirection('asc');
    setShowClearConfirm(false);
    if (onClearMasterList) {
      onClearMasterList();
    }
    toast.success("Masterlist cleared! All listed items removed from spreadsheet.");
  };

  const handleDeleteSingleItem = (itemName: string) => {
    const norm = normalizeItemName(itemName);
    const nextCleared = new Set(clearedItemNames);
    nextCleared.add(norm);
    setClearedItemNames(nextCleared);
    saveClearedMasterItemNames(nextCleared);
    toast.success(`Deleted "${itemName}" from Masterlist`);
  };

  const handleRestoreMasterList = () => {
    setClearedItemNames(new Set());
    setClearedTimestamp(0);
    resetClearedMasterList();
    toast.success("Restored all masterlist items from past requisitions.");
  };

  // 1. Aggregate all requested items from all requisitions
  const masterItems = useMemo<MasterRequestedItem[]>(() => {
    const itemsMap = new Map<string, {
      name: string;
      unit: string;
      totalQuantity: number;
      timesRequested: number;
      dates: string[];
      departments: Set<string>;
      requesters: Set<string>;
      prNumbers: Set<string>;
      latestCost: number;
      sources: ItemSource[];
      soh?: number;
      remarks?: string;
      unitsCount: Record<string, number>;
    }>();

    // Loop through all requisitions and their items
    const clearedTs = clearedTimestamp;
    requisitions.forEach(req => {
      if (clearedTs > 0) {
        const reqTime = new Date(req.date || '').getTime();
        if (!isNaN(reqTime) && reqTime <= clearedTs) return;
      }
      const reqDate = req.date || '';
      const rawDept = req.department || '';
      const reqDept = (rawDept === 'Kitchen' ? 'Main Kitchen' : rawDept === 'Kitchen-Cafeteria' ? 'Cafeteria' : rawDept);
      const reqUser = req.requester || '';
      const reqId = req.id || '';

      req.items.forEach(it => {
        if (!it.name || it.rejected) return;

        const cleanName = normalizeItemName(it.name);
        if (!cleanName) return;
        const cleanUnit = normalizeUnit(it.unit);
        
        // Group strictly by normalized item name to eliminate duplicate entries in the master list
        const key = cleanName;

        const existing = itemsMap.get(key);
        const qty = it.quantity || 0;
        const cost = it.quantity > 0 && it.estimatedCost ? (it.estimatedCost / it.quantity) : 0;

        if (existing) {
          existing.totalQuantity = Math.round((existing.totalQuantity + qty) * 1000) / 1000;
          existing.timesRequested += 1;
          existing.unitsCount[cleanUnit] = (existing.unitsCount[cleanUnit] || 0) + 1;
          
          // Preferred unit is the one used most frequently
          let topUnit = existing.unit;
          let maxU = 0;
          for (const [u, cnt] of Object.entries(existing.unitsCount)) {
            if (cnt > maxU) {
              maxU = cnt;
              topUnit = u;
            }
          }
          existing.unit = topUnit;

          if (reqDate) existing.dates.push(reqDate);
          if (reqDept) existing.departments.add(reqDept);
          if (reqUser) existing.requesters.add(reqUser);
          if (reqId) existing.prNumbers.add(reqId);
          if (cost > 0) existing.latestCost = cost;
          if (it.source) existing.sources.push(it.source);
          if (it.soh !== undefined && existing.soh === undefined) existing.soh = it.soh;
          if (it.remarks) existing.remarks = it.remarks;
        } else {
          itemsMap.set(key, {
            name: cleanName,
            unit: cleanUnit,
            totalQuantity: qty,
            timesRequested: 1,
            dates: reqDate ? [reqDate] : [],
            departments: reqDept ? new Set([reqDept]) : new Set(),
            requesters: reqUser ? new Set([reqUser]) : new Set(),
            prNumbers: reqId ? new Set([reqId]) : new Set(),
            latestCost: cost,
            sources: it.source ? [it.source] : ['Warehouse'],
            soh: it.soh,
            remarks: it.remarks,
            unitsCount: { [cleanUnit]: 1 }
          });
        }
      });
    });

    // Transform into MasterRequestedItem list with category and inventory matching (filtering out cleared master items)
    const list: MasterRequestedItem[] = Array.from(itemsMap.entries())
      .filter(([key]) => !clearedItemNames.has(key))
      .map(([key, data]) => {
      // Find matching inventory item for live stock and price
      const matchedInv = inventory.find(inv => normalizeItemName(inv.name) === data.name);
      const primaryDept = Array.from(data.departments)[0];
      const cat = getItemCategory({ name: data.name }, inventory, primaryDept);

      // Latest date
      const sortedDates = [...data.dates].sort().reverse();
      const latestDate = sortedDates[0] || '';

      // Most common source
      const isPurchaseCommon = data.sources.filter(s => s === 'Purchase').length >= (data.sources.length / 2);
      const primarySource: ItemSource = matchedInv ? 'Warehouse' : (isPurchaseCommon ? 'Purchase' : 'Warehouse');

      // Unit price
      const finalPrice = matchedInv?.pricePerUnit || data.latestCost || 0;
      const finalSoh = matchedInv?.stock !== undefined ? matchedInv.stock : (data.soh ?? 0);

      return {
        id: key,
        name: data.name,
        category: cat,
        unit: data.unit,
        totalQuantity: data.totalQuantity,
        timesRequested: data.timesRequested,
        lastRequestedDate: latestDate,
        departments: Array.from(data.departments),
        requesters: Array.from(data.requesters),
        recentPrNumbers: Array.from(data.prNumbers).slice(0, 4),
        latestEstimatedCost: finalPrice,
        source: primarySource,
        soh: finalSoh,
        lastRemarks: data.remarks
      };
    });

    return list;
  }, [requisitions, inventory, clearedItemNames, clearedTimestamp]);

  // All unique departments in master items
  const allDepartments = useMemo(() => {
    const depts = new Set<string>();
    masterItems.forEach(it => {
      it.departments.forEach(d => depts.add(d));
    });
    return Array.from(depts).sort();
  }, [masterItems]);

  // Filtered & Sorted items
  const filteredAndSortedItems = useMemo(() => {
    let result = masterItems.filter(item => {
      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = item.name.toLowerCase().includes(q);
        const matchesUnit = item.unit.toLowerCase().includes(q);
        const matchesDept = item.departments.some(d => d.toLowerCase().includes(q));
        const matchesPr = item.recentPrNumbers.some(p => p.toLowerCase().includes(q));
        if (!matchesName && !matchesUnit && !matchesDept && !matchesPr) {
          return false;
        }
      }

      // Category filter
      if (selectedCategory !== 'All' && item.category !== selectedCategory) {
        return false;
      }

      // Department filter
      if (selectedDepartment !== 'All' && !item.departments.includes(selectedDepartment)) {
        return false;
      }

      return true;
    });

    // Sorting
    result.sort((a, b) => {
      let comparison = 0;

      if (sortField === 'category') {
        // Standard category order: Food, Beverages, Non-Food, Office Supplies
        const orderMap: Record<string, number> = {
          'Food': 1,
          'Beverages': 2,
          'Non-Food': 3,
          'Office Supplies': 4
        };
        const rankA = orderMap[a.category] || 5;
        const rankB = orderMap[b.category] || 5;
        if (rankA !== rankB) {
          comparison = rankA - rankB;
        } else {
          comparison = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
        }
      } else if (sortField === 'name') {
        comparison = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      } else if (sortField === 'timesRequested') {
        comparison = a.timesRequested - b.timesRequested;
      } else if (sortField === 'totalQuantity') {
        comparison = a.totalQuantity - b.totalQuantity;
      } else if (sortField === 'lastRequestedDate') {
        comparison = (a.lastRequestedDate || '').localeCompare(b.lastRequestedDate || '');
      } else if (sortField === 'latestEstimatedCost') {
        comparison = a.latestEstimatedCost - b.latestEstimatedCost;
      }

      return sortDirection === 'asc' ? comparison : -comparison;
    });

    return result;
  }, [masterItems, searchQuery, selectedCategory, selectedDepartment, sortField, sortDirection]);

  // Chunked items to prevent DOM overload on Lenovo Tab M8 and low-spec tablets
  const visibleItems = useMemo(() => {
    return filteredAndSortedItems.slice(0, displayLimit);
  }, [filteredAndSortedItems, displayLimit]);

  // Counts by category
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {
      All: masterItems.length,
      'Food': 0,
      'Beverages': 0,
      'Non-Food': 0,
      'Office Supplies': 0
    };
    masterItems.forEach(it => {
      if (counts[it.category] !== undefined) {
        counts[it.category]++;
      }
    });
    return counts;
  }, [masterItems]);

  // Handle column header sort
  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection(field === 'timesRequested' || field === 'totalQuantity' || field === 'lastRequestedDate' ? 'desc' : 'asc');
    }
  };

  // Toggle selection
  const handleToggleSelect = (itemId: string, defaultQty: number = 1) => {
    setSelectedItemIds(prev => {
      const curr = prev[itemId];
      if (curr && curr.selected) {
        const next = { ...prev };
        delete next[itemId];
        return next;
      }
      return {
        ...prev,
        [itemId]: {
          selected: true,
          qty: defaultQty > 0 ? defaultQty : 1
        }
      };
    });
  };

  // Select all visible / Deselect all
  const handleSelectAll = (select: boolean) => {
    if (!select) {
      setSelectedItemIds({});
      return;
    }
    const next: Record<string, { selected: boolean; qty: number }> = {};
    filteredAndSortedItems.forEach(it => {
      next[it.id] = { selected: true, qty: 1 };
    });
    setSelectedItemIds(next);
  };

  const selectedCount = (Object.values(selectedItemIds) as { selected: boolean; qty: number }[]).filter(v => v.selected).length;

  // Single item select & add
  const handleUseItemInRequest = (item: MasterRequestedItem, customQty?: number) => {
    const qty = customQty && customQty > 0 ? customQty : 1;
    if (onSelectItem) {
      onSelectItem({
        name: item.name,
        unit: item.unit,
        quantity: qty,
        soh: item.soh,
        source: item.source,
        pricePerUnit: item.latestEstimatedCost,
        remarks: item.lastRemarks
      });
      toast.success(`Selected "${item.name}" (${item.unit})`);
      onClose();
    }
  };

  // Bulk add selected items
  const handleAddSelectedItems = () => {
    const selectedEntries = (Object.entries(selectedItemIds) as [string, { selected: boolean; qty: number }][]).filter(([_, val]) => val.selected);
    if (selectedEntries.length === 0) {
      toast.error("Please select at least one item from the master spreadsheet");
      return;
    }

    const itemsToAdd: RequisitionItem[] = [];

    selectedEntries.forEach(([id, val]) => {
      const item = masterItems.find(m => m.id === id);
      if (!item) return;

      const qty = val.qty > 0 ? val.qty : 1;
      const cost = item.latestEstimatedCost * qty;

      itemsToAdd.push({
        id: Math.random().toString(36).substr(2, 9),
        name: item.name,
        quantity: qty,
        unit: item.unit,
        estimatedCost: cost,
        source: item.source,
        soh: item.soh,
        category: item.category,
        remarks: item.lastRemarks
      });
    });

    if (onAddMultipleItems) {
      onAddMultipleItems(itemsToAdd);
      toast.success(`Added ${itemsToAdd.length} items to current requisition!`);
      setSelectedItemIds({});
      onClose();
    } else if (onSelectItem && itemsToAdd.length > 0) {
      // Fallback: select the first one
      const first = itemsToAdd[0];
      onSelectItem({
        name: first.name,
        unit: first.unit,
        quantity: first.quantity,
        soh: first.soh,
        source: first.source,
        pricePerUnit: first.estimatedCost / first.quantity
      });
      toast.success(`Selected "${first.name}"`);
      onClose();
    }
  };

  // Export to CSV
  const handleExportCSV = () => {
    if (masterItems.length === 0) {
      toast.error("No requested items to export");
      return;
    }

    const headers = [
      'Item Name',
      'Category',
      'Unit',
      'Times Requested',
      'Total Quantity Requested',
      'Last Requested Date',
      'Requesting Departments',
      'Estimated Unit Price (PHP)',
      'Warehouse Stock (SOH)',
      'Primary Source',
      'Recent PR Numbers'
    ];

    const rows = filteredAndSortedItems.map(it => [
      `"${it.name.replace(/"/g, '""')}"`,
      `"${it.category}"`,
      `"${it.unit}"`,
      it.timesRequested,
      it.totalQuantity,
      `"${it.lastRequestedDate || 'N/A'}"`,
      `"${it.departments.join('; ')}"`,
      it.latestEstimatedCost.toFixed(2),
      it.soh ?? 0,
      `"${it.source}"`,
      `"${it.recentPrNumbers.join('; ')}"`
    ]);

    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Sunlight_Master_Requested_Items_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    toast.success(`Exported ${filteredAndSortedItems.length} requested items to CSV!`);
  };

  // Rule of hooks: conditional render check after all hooks
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center p-2 sm:p-4 md:p-6 bg-stone-950/60 backdrop-blur-md animate-in fade-in duration-200">
      <div 
        className="bg-white dark:bg-stone-900 border border-stone-200/80 rounded-2xl shadow-[0_30px_80px_-30px_rgba(28,25,23,0.45)] dark:border-white/[0.08] w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 font-sans"
        role="dialog"
        aria-modal="true"
        aria-labelledby="master-items-title"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between bg-stone-50/90 dark:bg-stone-950/80 flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 dark:bg-amber-400/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shadow-xs">
              <FileSpreadsheet size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 id="master-items-title" className="text-base sm:text-lg font-extrabold text-stone-900 dark:text-stone-100 uppercase tracking-tight">
                  Master Requested Items Spreadsheet
                </h2>
                <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                  {masterItems.length} Unique Items
                </span>
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                <span>Comprehensive database of all items ever requested across departments.</span>
                <span className="text-stone-300 dark:text-stone-700 hidden sm:inline">•</span>
                <span className="font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1">
                  <ArrowDownAZ size={12} /> Sorted: Food → Beverages → Non-Food → Office Supplies (A–Z)
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {clearedItemNames.size > 0 && (
              <button
                type="button"
                onClick={handleRestoreMasterList}
                className="px-3.5 py-2 rounded-xl text-xs font-bold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors shadow-xs flex items-center gap-2 cursor-pointer"
                title="Restore default masterlist items from past requisitions"
              >
                <RotateCcw size={14} className="text-amber-600 dark:text-amber-400" />
                <span className="hidden sm:inline">Restore Items ({clearedItemNames.size})</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleClearMasterList}
              className="px-3.5 py-2 rounded-xl text-xs font-bold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 hover:bg-red-100 dark:hover:bg-red-900/60 transition-colors shadow-xs flex items-center gap-2 cursor-pointer"
              title="Delete all listed items from the Masterlist spreadsheet (Does NOT affect actual warehouse stock)"
            >
              <Trash2 size={14} className="text-red-600 dark:text-red-400" />
              <span>Clear Masterlist</span>
            </button>
            <button
              type="button"
              onClick={handleExportCSV}
              className="px-3.5 py-2 rounded-xl text-xs font-bold text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-750 transition-colors shadow-xs flex items-center gap-2 cursor-pointer"
              title="Download spreadsheet as CSV"
            >
              <Download size={14} className="text-amber-600 dark:text-amber-400" />
              <span className="hidden sm:inline">Export CSV</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-xl transition-colors"
              aria-label="Close modal"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Inline Confirmation Banner for Clear Masterlist */}
        {showClearConfirm && (
          <div className="px-6 py-3.5 bg-red-50 dark:bg-red-950/90 border-b border-red-200 dark:border-red-900 flex items-center justify-between flex-wrap gap-3 animate-in slide-in-from-top-2 duration-150 z-30">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-red-100 dark:bg-red-900/60 text-red-600 dark:text-red-300 flex items-center justify-center flex-shrink-0">
                <AlertTriangle size={20} />
              </div>
              <div>
                <p className="text-xs font-extrabold text-red-950 dark:text-red-100 uppercase tracking-tight">
                  Delete All {masterItems.length} Items Listed in Masterlist Spreadsheet?
                </p>
                <p className="text-[11px] text-red-700 dark:text-red-300">
                  This will remove all items from the master spreadsheet. <strong>Actual warehouse stock inventory will NOT be affected.</strong>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="px-3.5 py-1.5 rounded-xl text-xs font-bold text-stone-600 dark:text-stone-300 bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 hover:bg-stone-100 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={executeClearMasterList}
                className="px-4 py-1.5 rounded-xl text-xs font-extrabold text-white bg-red-600 hover:bg-red-700 transition-colors shadow-md flex items-center gap-1.5 cursor-pointer uppercase tracking-wider active:scale-95"
              >
                <Trash2 size={13} />
                <span>Yes, Delete All Masterlist Items</span>
              </button>
            </div>
          </div>
        )}

        {/* Toolbar: Category Filters, Department Filter, Search */}
        <div className="p-4 border-b border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 space-y-3">
          {/* Top row: Search and Department dropdown */}
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <div className="relative flex-1 w-full">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400" size={16} />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="SEARCH MASTER ITEMS BY NAME, UNIT, DEPT, OR PR NUMBER..."
                className="w-full pl-10 pr-10 py-2.5 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 uppercase placeholder:normal-case shadow-xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-red-500 p-1"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Department Filter */}
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Building2 size={16} className="text-stone-400 hidden sm:block flex-shrink-0" />
              <select
                value={selectedDepartment}
                onChange={e => setSelectedDepartment(e.target.value)}
                className="w-full sm:w-48 px-3 py-2.5 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-bold text-stone-800 dark:text-stone-200 outline-none"
              >
                <option value="All">All Departments</option>
                {allDepartments.map(dept => (
                  <option key={dept} value={dept}>{dept}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Category Tabs */}
          <div className="flex items-center justify-between flex-wrap gap-2 pt-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setSelectedCategory('All')}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold uppercase tracking-wider transition-all cursor-pointer ${
                  selectedCategory === 'All'
                    ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900 shadow-xs'
                    : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:bg-stone-200'
                }`}
              >
                All ({categoryCounts.All})
              </button>

              {STANDARD_ITEM_CATEGORIES.map(cat => {
                const count = categoryCounts[cat] || 0;
                const isSelected = selectedCategory === cat;
                const catStyle = getCategoryBadgeStyle(cat);

                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-extrabold uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer border ${
                      isSelected
                        ? `${catStyle.badgeClass} ring-2 ring-amber-500/30 font-bold shadow-xs`
                        : 'bg-stone-50 dark:bg-stone-800/60 text-stone-600 dark:text-stone-400 border-stone-200 dark:border-stone-700 hover:border-stone-300'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${catStyle.dotClass}`} />
                    <span>{cat}</span>
                    <span className="text-[10px] opacity-75 font-mono">({count})</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
              <span className="font-bold">{filteredAndSortedItems.length} items shown</span>
              {selectedCount > 0 && (
                <span className="font-extrabold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 px-2 py-0.5 rounded border border-amber-200 dark:border-amber-900">
                  {selectedCount} selected
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Bulk Action Banner when items are checked */}
        {selectedCount > 0 && (
          <div className="px-6 py-3 bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-900/60 flex items-center justify-between flex-wrap gap-3 animate-in slide-in-from-top-2 duration-150">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-amber-600 text-white font-mono font-extrabold text-xs flex items-center justify-center">
                {selectedCount}
              </span>
              <span className="text-xs font-bold text-amber-950 dark:text-amber-200">
                items selected for adding into your request
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedItemIds({})}
                className="px-3 py-1.5 text-xs font-bold text-stone-600 dark:text-stone-400 hover:underline cursor-pointer"
              >
                Clear Selection
              </button>
              <button
                type="button"
                onClick={handleAddSelectedItems}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-xs uppercase tracking-wider transition-all shadow-md flex items-center gap-2 cursor-pointer active:scale-95"
              >
                <Plus size={14} strokeWidth={3} />
                <span>Add Selected ({selectedCount}) to Request</span>
              </button>
            </div>
          </div>
        )}

        {/* Master Spreadsheet Table */}
        <div className="flex-1 overflow-auto custom-scrollbar bg-stone-50/50 dark:bg-stone-950/40">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-stone-100 dark:bg-stone-900/90 text-stone-600 dark:text-stone-400 font-extrabold uppercase tracking-wider text-[10px] sticky top-0 z-20 border-b border-stone-200 dark:border-stone-800 backdrop-blur-xs">
              <tr>
                <th className="p-3 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={filteredAndSortedItems.length > 0 && selectedCount === filteredAndSortedItems.length}
                    onChange={e => handleSelectAll(e.target.checked)}
                    className="rounded border-stone-300 accent-amber-600 cursor-pointer"
                    title="Select/Deselect all visible items"
                  />
                </th>
                <th className="p-3 w-10 text-center font-mono">#</th>
                <th 
                  className="p-3 cursor-pointer hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors select-none"
                  onClick={() => handleSort('category')}
                >
                  <div className="flex items-center gap-1.5">
                    <span>Category</span>
                    <ArrowUpDown size={11} className={sortField === 'category' ? 'text-amber-600' : 'opacity-40'} />
                  </div>
                </th>
                <th 
                  className="p-3 cursor-pointer hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors select-none min-w-[200px]"
                  onClick={() => handleSort('name')}
                >
                  <div className="flex items-center gap-1.5">
                    <span>Item Name & Specifications</span>
                    <ArrowUpDown size={11} className={sortField === 'name' ? 'text-amber-600' : 'opacity-40'} />
                  </div>
                </th>
                <th className="p-3 w-20 text-center">Unit</th>
                <th 
                  className="p-3 w-28 text-center cursor-pointer hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors select-none"
                  onClick={() => handleSort('timesRequested')}
                >
                  <div className="flex items-center justify-center gap-1">
                    <span>Requests</span>
                    <ArrowUpDown size={11} className={sortField === 'timesRequested' ? 'text-amber-600' : 'opacity-40'} />
                  </div>
                </th>
                <th 
                  className="p-3 w-28 text-right cursor-pointer hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors select-none"
                  onClick={() => handleSort('totalQuantity')}
                >
                  <div className="flex items-center justify-end gap-1">
                    <span>Total Qty</span>
                    <ArrowUpDown size={11} className={sortField === 'totalQuantity' ? 'text-amber-600' : 'opacity-40'} />
                  </div>
                </th>
                <th 
                  className="p-3 w-28 text-right cursor-pointer hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors select-none"
                  onClick={() => handleSort('latestEstimatedCost')}
                >
                  <div className="flex items-center justify-end gap-1">
                    <span>Est. Price</span>
                    <ArrowUpDown size={11} className={sortField === 'latestEstimatedCost' ? 'text-amber-600' : 'opacity-40'} />
                  </div>
                </th>
                <th className="p-3 w-20 text-center font-mono">SOH</th>
                <th className="p-3 min-w-[140px]">Departments</th>
                <th 
                  className="p-3 w-28 cursor-pointer hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors select-none"
                  onClick={() => handleSort('lastRequestedDate')}
                >
                  <div className="flex items-center gap-1">
                    <span>Last PR Date</span>
                    <ArrowUpDown size={11} className={sortField === 'lastRequestedDate' ? 'text-amber-600' : 'opacity-40'} />
                  </div>
                </th>
                <th className="p-3 w-32 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80 bg-white dark:bg-stone-900">
              {filteredAndSortedItems.length === 0 ? (
                <tr>
                  <td colSpan={12} className="p-12 text-center text-stone-400">
                    <Package size={36} className="mx-auto mb-2 text-stone-300 dark:text-stone-700" />
                    <p className="font-bold text-stone-600 dark:text-stone-300 uppercase tracking-wider text-xs">
                      {clearedItemNames.size > 0 && masterItems.length === 0
                        ? "Masterlist Spreadsheet Cleared"
                        : "No requested items found matching your filters"}
                    </p>
                    <p className="text-[11px] text-stone-400 mt-1 max-w-md mx-auto">
                      {clearedItemNames.size > 0 && masterItems.length === 0
                        ? "All listed items have been removed from the Masterlist spreadsheet. (Note: Actual warehouse stock inventory was not affected)."
                        : "Try clearing your search query or choosing another category."}
                    </p>
                    {clearedItemNames.size > 0 && (
                      <button
                        type="button"
                        onClick={handleRestoreMasterList}
                        className="mt-4 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-stone-950 font-extrabold text-xs uppercase tracking-wider transition-all shadow-md inline-flex items-center gap-2 cursor-pointer active:scale-95"
                      >
                        <RotateCcw size={14} />
                        <span>Restore Default Masterlist Items ({clearedItemNames.size})</span>
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                visibleItems.map((item, idx) => {
                  const isSelected = !!selectedItemIds[item.id]?.selected;
                  const itemQty = selectedItemIds[item.id]?.qty || 1;
                  const catStyle = getCategoryBadgeStyle(item.category);

                  return (
                    <tr 
                      key={item.id} 
                      className={`hover:bg-stone-50 dark:hover:bg-stone-850 transition-colors ${
                        isSelected ? 'bg-amber-50/50 dark:bg-amber-950/20' : ''
                      }`}
                    >
                      {/* Checkbox */}
                      <td className="p-3 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelect(item.id)}
                          className="rounded border-stone-300 accent-amber-600 cursor-pointer"
                        />
                      </td>

                      {/* Row Index */}
                      <td className="p-3 text-center font-mono text-[10px] text-stone-400">
                        {idx + 1}
                      </td>

                      {/* Category Badge */}
                      <td className="p-3 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase border flex items-center gap-1 w-fit ${catStyle.badgeClass}`}>
                          <span className={`w-1 h-1 rounded-full ${catStyle.dotClass}`} />
                          {item.category}
                        </span>
                      </td>

                      {/* Item Name & Details */}
                      <td className="p-3">
                        <div className="font-bold text-stone-900 dark:text-stone-100 uppercase">
                          {item.name}
                        </div>
                        {item.lastRemarks && (
                          <div className="text-[10px] text-stone-500 dark:text-stone-400 italic mt-0.5 line-clamp-1">
                            {item.lastRemarks}
                          </div>
                        )}
                        {item.recentPrNumbers.length > 0 && (
                          <div className="flex items-center gap-1 mt-1 flex-wrap">
                            <span className="text-[10px] font-bold text-stone-400 uppercase">PRs:</span>
                            {item.recentPrNumbers.map(pr => (
                              <span key={pr} className="text-[10px] font-mono font-bold text-stone-500 bg-stone-100 dark:bg-stone-800 px-1 py-0.2 rounded">
                                {pr}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>

                      {/* Unit */}
                      <td className="p-3 text-center font-semibold text-stone-600 dark:text-stone-300 uppercase text-[11px]">
                        {item.unit}
                      </td>

                      {/* Times Requested */}
                      <td className="p-3 text-center">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold font-mono bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                          {item.timesRequested}x
                        </span>
                      </td>

                      {/* Total Quantity */}
                      <td className="p-3 text-right font-mono font-bold text-stone-900 dark:text-stone-100">
                        {formatQuantity(item.totalQuantity)}
                      </td>

                      {/* Estimated Unit Price */}
                      <td className="p-3 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">
                        ₱{item.latestEstimatedCost > 0 ? item.latestEstimatedCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—'}
                      </td>

                      {/* SOH */}
                      <td className="p-3 text-center font-mono text-stone-500">
                        {item.soh ?? 0}
                      </td>

                      {/* Departments */}
                      <td className="p-3">
                        <div className="flex items-center gap-1 flex-wrap max-w-[200px]">
                          {item.departments.slice(0, 2).map(d => (
                            <span key={d} className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 rounded">
                              {d}
                            </span>
                          ))}
                          {item.departments.length > 2 && (
                            <span className="text-[10px] font-bold text-stone-400" title={item.departments.join(', ')}>
                              +{item.departments.length - 2}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Last Requested Date */}
                      <td className="p-3 font-mono text-[10px] text-stone-500 whitespace-nowrap">
                        {item.lastRequestedDate ? new Date(item.lastRequestedDate).toLocaleDateString() : '—'}
                      </td>

                      {/* Action */}
                      <td className="p-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleUseItemInRequest(item, itemQty)}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500 dark:bg-amber-400/10 dark:hover:bg-amber-400 text-amber-700 hover:text-white dark:text-amber-300 dark:hover:text-stone-950 font-extrabold text-[10px] uppercase tracking-wider transition-all flex items-center gap-1 shadow-2xs active:scale-95 cursor-pointer"
                            title="Select and add this item to your current request"
                          >
                            <Plus size={12} strokeWidth={3} />
                            <span>Add</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSingleItem(item.name)}
                            className="p-1.5 rounded-lg bg-red-50 hover:bg-red-500 text-red-600 hover:text-white dark:bg-red-950/40 dark:hover:bg-red-600 dark:text-red-400 dark:hover:text-white transition-all shadow-2xs active:scale-95 cursor-pointer"
                            title={`Delete "${item.name}" from Masterlist spreadsheet`}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Chunked Loading Bar for Tablets and Low-Spec Devices */}
        {filteredAndSortedItems.length > visibleItems.length && (
          <div className="px-6 py-2.5 bg-amber-500/10 dark:bg-stone-900 border-t border-stone-200 dark:border-stone-800 flex items-center justify-between flex-wrap gap-2 text-xs">
            <span className="text-[11px] font-bold text-stone-700 dark:text-stone-300">
              Showing <span className="font-extrabold text-amber-700 dark:text-amber-400">{visibleItems.length}</span> of <span className="font-extrabold">{filteredAndSortedItems.length}</span> items
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDisplayLimit(prev => Math.min(filteredAndSortedItems.length, prev + 50))}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-stone-950 font-extrabold text-[11px] uppercase tracking-wider transition-all shadow-xs cursor-pointer active:scale-95"
              >
                + Load Next 50 Items
              </button>
              <button
                type="button"
                onClick={() => setDisplayLimit(filteredAndSortedItems.length)}
                className="px-3 py-1.5 rounded-lg bg-stone-200 hover:bg-stone-300 dark:bg-stone-800 text-stone-700 dark:text-stone-300 font-bold text-[11px] uppercase transition-colors cursor-pointer"
              >
                Show All ({filteredAndSortedItems.length})
              </button>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-6 py-3 border-t border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950/70 flex items-center justify-between flex-wrap gap-2 text-xs">
          <div className="flex items-center gap-4 text-stone-500 dark:text-stone-400 text-[11px]">
            <span>Tip: Check multiple items to bulk-add them all to your request at once.</span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-bold text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
            >
              Close
            </button>
            {selectedCount > 0 && (
              <button
                type="button"
                onClick={handleAddSelectedItems}
                className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-xs uppercase tracking-wider transition-all shadow-md flex items-center gap-2 cursor-pointer active:scale-95"
              >
                <Check size={14} strokeWidth={3} />
                <span>Add Selected ({selectedCount}) to Request</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
