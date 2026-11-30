import React, { useState, useMemo, useEffect } from 'react';
import { InventoryItem, Department, DeptStockTransaction, ItemSource } from '../types';
import { 
  Search, 
  Filter, 
  Layers, 
  X, 
  Check, 
  LayoutGrid, 
  List, 
  Building, 
  ArrowDownRight, 
  ArrowUpRight, 
  Plus, 
  Minus, 
  History, 
  AlertTriangle, 
  RefreshCw, 
  Calendar,
  ArrowUpDown,
  FileSpreadsheet,
  ShieldAlert,
  CheckCircle2,
  ArrowRightLeft,
  Clock,
  Sparkles,
  Download,
  Package,
  Edit2,
  Trash2,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { 
  getDepartmentInventory, 
  getDeptStockTransactions, 
  recordStockIn, 
  recordStockOut,
  addDepartmentItem,
  updateDepartmentItem,
  deleteDepartmentItem,
  resetDepartmentInventoryToDefaults,
  transferWarehouseToDept
} from '../services/deptInventory';
import { recordStockInDb, recordStockOutDb, addWarehouseItem, updateWarehouseItem, deleteWarehouseItem, getWarehouseTransactions } from '../services/database';
import { DEPARTMENTS } from '../constants';

interface InventoryProps {
  inventory: InventoryItem[];
  deptInventory?: InventoryItem[];
  setDeptInventory?: React.Dispatch<React.SetStateAction<InventoryItem[]>>;
  defaultDept: Department | null;
  availableDepartments?: Department[];
  isAdmin?: boolean;
  warehouseInventoryEnabled?: boolean;
  onRefresh?: () => void;
  isLightestMode?: boolean;
}

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

const MONTH_FULL_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const parseExpiryTime = (dateStr?: string | null): number => {
  if (!dateStr) return 9999999999999;
  const clean = String(dateStr).trim();
  if (!clean || clean === 'N/A' || clean === 'No Expiry' || clean === '2099-12-31') {
    return 9999999999999;
  }
  const time = new Date(clean).getTime();
  if (isNaN(time)) return 9999999999999;
  return time;
};

const Inventory: React.FC<InventoryProps> = ({ 
  inventory, 
  deptInventory: propDeptInventory, 
  setDeptInventory: propSetDeptInventory,
  defaultDept, 
  availableDepartments = DEPARTMENTS as unknown as Department[],
  isAdmin = false,
  warehouseInventoryEnabled = true,
  onRefresh,
  isLightestMode = false
}) => {
  // Active inventory mode: 'department' (1 Department = 1 Designated Inventory) or 'warehouse' (Central Warehouse SOH)
  const [activeInventoryType, setActiveInventoryType] = useState<'department' | 'warehouse'>(() => {
    return isAdmin ? 'warehouse' : 'department';
  });
  
  // Selected department: non-admins are locked/defaulted to their designated department
  const [selectedDept, setSelectedDept] = useState<Department>(() => {
    return defaultDept || 'Main Kitchen';
  });

  // Selected Month (0 = Jan, 10 = Nov, default to 10 for November as in screenshot or current month)
  const [selectedMonth, setSelectedMonth] = useState<number>(10); // November
  const selectedYear = 2026;

  // Sub-tabs: 'ledger' (Day-by-Day Stock In / Out), 'fefo' (FEFO Batch Summary), 'catalog' (Traditional Catalog)
  const [subTab, setSubTab] = useState<'ledger' | 'fefo' | 'catalog'>('ledger');

  // Decade Day selection: '1-10' | '11-20' | '21-30' | 'all'
  const [activeDecade, setActiveDecade] = useState<'1-10' | '11-20' | '21-30' | 'all'>('1-10');

  // FEFO Priority Sort toggle (default ON matching the screenshot)
  const [fefoSortActive, setFefoSortActive] = useState<boolean>(true);

  // Search query (e.g. "Search Nov items, batches")
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | 'All'>('All');
  const [showLowStockOnly, setShowLowStockOnly] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');

  // Local state for department items & transactions
  const [localDeptItems, setLocalDeptItems] = useState<InventoryItem[]>([]);
  const [transactions, setTransactions] = useState<DeptStockTransaction[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Modals state
  const [isStockInOpen, setIsStockInOpen] = useState(false);
  const [isStockOutOpen, setIsStockOutOpen] = useState(false);
  const [isAddItemOpen, setIsAddItemOpen] = useState(false);
  const [isEditItemOpen, setIsEditItemOpen] = useState(false);
  const [selectedItemForAction, setSelectedItemForAction] = useState<InventoryItem | null>(null);

  // Quick Day Log Modal state (targeted from the "Log Day In/Out" button on any item)
  const [isDayLogOpen, setIsDayLogOpen] = useState(false);
  const [dayLogItem, setDayLogItem] = useState<InventoryItem | null>(null);
  const [dayLogType, setDayLogType] = useState<'IN' | 'OUT'>('IN');
  const [dayLogDate, setDayLogDate] = useState<string>('2026-11-03');
  const [dayLogQty, setDayLogQty] = useState<string>('');
  const [dayLogRefNo, setDayLogRefNo] = useState<string>('');
  const [dayLogReason, setDayLogReason] = useState<string>('Warehouse Withdrawal Delivery');
  const [dayLogPerson, setDayLogPerson] = useState<string>('Duty Staff');
  const [dayLogNotes, setDayLogNotes] = useState<string>('');
  const [dayLogLot, setDayLogLot] = useState<string>('');
  const [dayLogExpiry, setDayLogExpiry] = useState<string>('');

  // Transfer Modal State
  const [isTransferOpen, setIsTransferOpen] = useState(false);
  const [transferItem, setTransferItem] = useState<InventoryItem | null>(null);
  const [transferTargetDept, setTransferTargetDept] = useState<Department>('Housekeeping');
  const [transferQty, setTransferQty] = useState<string>('');
  const [transferNotes, setTransferNotes] = useState<string>('');
  const [isTransferring, setIsTransferring] = useState(false);

  // Delete Confirmation Modal state
  const [isDeleteItemConfirmOpen, setIsDeleteItemConfirmOpen] = useState(false);
  const [deleteItemTarget, setDeleteItemTarget] = useState<InventoryItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  // Form states for Stock In / Out
  const [stockInItemId, setStockInItemId] = useState('');
  const [stockInCustomName, setStockInCustomName] = useState('');
  const [stockInQty, setStockInQty] = useState<string>('');
  const [stockInUnit, setStockInUnit] = useState('PCS');
  const [stockInCategory, setStockInCategory] = useState('Food');
  const [stockInSource, setStockInSource] = useState('Warehouse Withdrawal Delivery');
  const [stockInRefNo, setStockInRefNo] = useState('');
  const [stockInReceivedFrom, setStockInReceivedFrom] = useState('Main Warehouse');
  const [stockInNotes, setStockInNotes] = useState('');
  const [stockInDate, setStockInDate] = useState(() => '2026-11-03');

  const [stockOutItemId, setStockOutItemId] = useState('');
  const [stockOutQty, setStockOutQty] = useState<string>('');
  const [stockOutReason, setStockOutReason] = useState('Daily Operations / Kitchen Prep');
  const [stockOutReleasedTo, setStockOutReleasedTo] = useState('');
  const [stockOutNotes, setStockOutNotes] = useState('');
  const [stockOutDate, setStockOutDate] = useState(() => '2026-11-05');

  // Form states for Add / Edit Item
  const [newItemName, setNewItemName] = useState('');
  const [newItemCategory, setNewItemCategory] = useState('Food');
  const [newItemUnit, setNewItemUnit] = useState('PCS');
  const [newItemInitialStock, setNewItemInitialStock] = useState<string>('0');
  const [newItemMinStock, setNewItemMinStock] = useState<string>('5');
  const [newItemPrice, setNewItemPrice] = useState<string>('0');
  const [newItemLot, setNewItemLot] = useState<string>('');
  const [newItemExpiry, setNewItemExpiry] = useState<string>('');

  // Synchronize department when defaultDept changes
  useEffect(() => {
    if (defaultDept && !isAdmin) {
      setSelectedDept(defaultDept);
    }
  }, [defaultDept, isAdmin]);

  // Load inventory transactions (Main Warehouse DB in warehouse mode; Departments DB in department mode)
  const loadDeptData = async () => {
    setIsLoading(true);
    try {
      if (activeInventoryType === 'warehouse') {
        setLocalDeptItems([]);
        const whTxns = await getWarehouseTransactions();
        setTransactions(whTxns);
      } else {
        const allDeptItems = await getDepartmentInventory();
        if (propSetDeptInventory) {
          propSetDeptInventory(allDeptItems);
        }
        const filtered = allDeptItems.filter(item => item.department === selectedDept);
        setLocalDeptItems(filtered);

        const deptTxns = await getDeptStockTransactions(selectedDept);
        setTransactions(deptTxns);
      }
    } catch (e) {
      console.error("Failed to load inventory data:", e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadDeptData();
  }, [selectedDept, activeInventoryType]);

  // Days in selected month
  const daysInCurrentMonth = useMemo(() => {
    return new Date(selectedYear, selectedMonth + 1, 0).getDate();
  }, [selectedYear, selectedMonth]);

  // Count of transactions per month for the department
  const monthTransactionCounts = useMemo(() => {
    const counts: number[] = new Array(12).fill(0);
    transactions.forEach(t => {
      if (!t.date) return;
      const parts = t.date.split('-');
      if (parts.length >= 2) {
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10) - 1;
        if (y === selectedYear && m >= 0 && m < 12) {
          counts[m] = (counts[m] || 0) + 1;
        }
      }
    });
    return counts;
  }, [transactions, selectedYear]);

  // Decade day range
  const decadeDays = useMemo(() => {
    if (activeDecade === 'all') {
      return Array.from({ length: daysInCurrentMonth }, (_, i) => i + 1);
    } else if (activeDecade === '1-10') {
      return Array.from({ length: 10 }, (_, i) => i + 1);
    } else if (activeDecade === '11-20') {
      return Array.from({ length: 10 }, (_, i) => i + 11);
    } else {
      const count = daysInCurrentMonth - 20;
      return Array.from({ length: Math.max(1, count) }, (_, i) => i + 21);
    }
  }, [activeDecade, daysInCurrentMonth]);

  // Transaction counts per decade in the selected month/year
  const decadeTxCounts = useMemo(() => {
    const monthPrefix = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}`;
    let d1 = 0, d2 = 0, d3 = 0;
    transactions.forEach(t => {
      if (!t.date || !t.date.startsWith(monthPrefix)) return;
      const day = parseInt(t.date.split('-')[2], 10);
      if (day >= 1 && day <= 10) d1++;
      else if (day >= 11 && day <= 20) d2++;
      else if (day >= 21 && day <= daysInCurrentMonth) d3++;
    });
    return { d1, d2, d3, all: d1 + d2 + d3 };
  }, [transactions, selectedYear, selectedMonth, daysInCurrentMonth]);

  // Available categories
  const categories = useMemo(() => {
    if (activeInventoryType === 'department') {
      const cats = new Set(localDeptItems.map(item => item.category).filter(Boolean));
      return ['All', ...Array.from(cats).sort()];
    }
    const cats = new Set(inventory.map(item => item.category).filter(Boolean));
    return ['All', ...Array.from(cats).sort()];
  }, [localDeptItems, inventory, activeInventoryType]);

  // Department-specific items with FEFO attributes & monthly ledger calculations
  const itemsWithLedgerData = useMemo(() => {
    const list = activeInventoryType === 'department' ? [...localDeptItems] : [...inventory];

    // Filter by search query
    let filtered = list.filter(item => {
      const nameMatch = item.name.toLowerCase().includes(searchQuery.toLowerCase());
      const lotMatch = (item.lotNumber || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
                       (item.batchNumber || '').toLowerCase().includes(searchQuery.toLowerCase());
      const catMatch = selectedCategory === 'All' || item.category === selectedCategory;
      const lowStockMatch = !showLowStockOnly || (item.stock <= (item.minStock || 0));
      return (nameMatch || lotMatch) && catMatch && lowStockMatch;
    });

    // FEFO Sort (First-Expired, First-Out)
    if (fefoSortActive) {
      filtered.sort((a, b) => {
        const expA = parseExpiryTime(a.expiryDate);
        const expB = parseExpiryTime(b.expiryDate);
        if (expA !== expB) return expA - expB;
        return a.name.localeCompare(b.name);
      });
    } else {
      filtered.sort((a, b) => a.name.localeCompare(b.name));
    }

    const normName = (s?: string) => (s || '').replace(/\s+/g, ' ').trim().toUpperCase();
    const normSku = (s?: string) => (s || '').replace(/\s+/g, '').trim().toUpperCase();

    const txnsBySkuOrId = new Map<string, DeptStockTransaction[]>();
    const txnsByName = new Map<string, DeptStockTransaction[]>();
    transactions.forEach(t => {
      if (!t.date) return;
      const skuKey = normSku(t.itemId);
      if (skuKey) {
        const arr = txnsBySkuOrId.get(skuKey);
        if (arr) arr.push(t);
        else txnsBySkuOrId.set(skuKey, [t]);
      }
      const nameKey = normName(t.itemName);
      if (nameKey) {
        const arr = txnsByName.get(nameKey);
        if (arr) arr.push(t);
        else txnsByName.set(nameKey, [t]);
      }
    });

    // Map each item to its daily and monthly figures for selectedMonth with cascading monthly opening/closing stocks
    return filtered.map(item => {
      // Find all transactions across all dates for this item to determine inception date
      const matchedSet = new Set<DeptStockTransaction>();
      const addMatches = (arr?: DeptStockTransaction[]) => {
        if (!arr) return;
        for (const t of arr) matchedSet.add(t);
      };
      addMatches(txnsBySkuOrId.get(normSku(item.id)));
      if (item.sku) addMatches(txnsBySkuOrId.get(normSku(item.sku)));
      addMatches(txnsByName.get(normName(item.name)));
      const itemTxnsAll = Array.from(matchedSet);

      let inceptionYear = selectedYear;
      let inceptionMonth = 0;
      const hasInception = itemTxnsAll.length > 0;

      if (hasInception) {
        const inceptionDateStr = itemTxnsAll.reduce((min, t) => (t.date < min ? t.date : min), '9999-12-31');
        if (inceptionDateStr !== '9999-12-31') {
          const parts = inceptionDateStr.split('-');
          if (parts.length === 3) {
            inceptionYear = parseInt(parts[0], 10);
            inceptionMonth = parseInt(parts[1], 10) - 1;
          }
        }
      }

      const targetAbsMonth = selectedYear * 12 + selectedMonth;
      const inceptionAbsMonth = inceptionYear * 12 + inceptionMonth;

      // Net movement across all recorded transactions for this item
      const totalNetTxns = itemTxnsAll.reduce((acc, t) => {
        return acc + (t.type === 'IN' ? t.quantity : -t.quantity);
      }, 0);

      // Baseline stock prior to earliest recorded transaction, or live stock when no transactions exist.
      // Newly stocked-in items from 0 prior stock naturally yield (liveStock - totalNetTxns) = 0 at inception,
      // while pre-existing Main Warehouse or Department stock without prior IN logs retains its actual opening stock.
      const liveStock = Number(item.stock ?? 0);
      const baselineStock = !hasInception
        ? Number(item.openingStock !== undefined ? item.openingStock : liveStock)
        : Math.max(0, Math.round((liveStock - totalNetTxns) * 1000) / 1000);

      let runningOpen = baselineStock;

      if (!hasInception || targetAbsMonth <= inceptionAbsMonth) {
        runningOpen = baselineStock;
      } else {
        for (let m = inceptionAbsMonth; m < targetAbsMonth; m++) {
          const mYear = Math.floor(m / 12);
          const mMonth = m % 12;
          const mPrefix = `${mYear}-${String(mMonth + 1).padStart(2, '0')}`;
          const mTxns = itemTxnsAll.filter(t => t.date.startsWith(mPrefix));
          let mIn = 0;
          let mOut = 0;
          mTxns.forEach(t => {
            if (t.type === 'IN') mIn += t.quantity;
            else if (t.type === 'OUT') mOut += t.quantity;
          });
          runningOpen = Math.max(0, Math.round((runningOpen + mIn - mOut) * 1000) / 1000);
        }
      }

      const openStock = runningOpen;
      const currentMonthPrefix = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}`;

      // Find all transactions for this item in selected month
      const itemTxns = itemTxnsAll.filter(t => t.date.startsWith(currentMonthPrefix));

      // Calculate daily In and Out
      const dailyMap: Record<number, { in: number; out: number }> = {};
      for (let day = 1; day <= daysInCurrentMonth; day++) {
        dailyMap[day] = { in: 0, out: 0 };
      }

      let monthIn = 0;
      let monthOut = 0;

      itemTxns.forEach(t => {
        const day = parseInt(t.date.split('-')[2], 10);
        if (day >= 1 && day <= daysInCurrentMonth) {
          if (t.type === 'IN') {
            dailyMap[day].in += t.quantity;
            monthIn += t.quantity;
          } else if (t.type === 'OUT') {
            dailyMap[day].out += t.quantity;
            monthOut += t.quantity;
          }
        }
      });

      monthIn = Math.round(monthIn * 1000) / 1000;
      monthOut = Math.round(monthOut * 1000) / 1000;
      const closeStock = Math.max(0, Math.round((openStock + monthIn - monthOut) * 1000) / 1000);

      // FEFO Days remaining
      let daysToExpiry: number | null = null;
      let expiryStatus: 'EXPIRED' | 'CRITICAL' | 'WARNING' | 'GOOD' = 'GOOD';
      const expTime = parseExpiryTime(item.expiryDate);
      if (expTime < 9999999999999) {
        const nowTime = new Date().getTime();
        daysToExpiry = Math.ceil((expTime - nowTime) / (1000 * 60 * 60 * 24));
        if (daysToExpiry < 0) {
          expiryStatus = 'EXPIRED';
        } else if (daysToExpiry <= 30) {
          expiryStatus = 'CRITICAL';
        } else if (daysToExpiry <= 90) {
          expiryStatus = 'WARNING';
        } else {
          expiryStatus = 'GOOD';
        }
      }

      return {
        ...item,
        openStock,
        closeStock,
        monthIn,
        monthOut,
        dailyMap,
        daysToExpiry,
        expiryStatus
      };
    });
  }, [localDeptItems, inventory, activeInventoryType, searchQuery, selectedCategory, showLowStockOnly, fefoSortActive, transactions, selectedMonth, selectedYear, daysInCurrentMonth]);

  // Tablet & low-spec device pagination for ledger table to prevent rendering thousands of cells
  const [ledgerPage, setLedgerPage] = useState(1);
  const ledgerPageSize = isLightestMode ? 25 : 40;

  useEffect(() => {
    setLedgerPage(1);
  }, [searchQuery, selectedCategory, showLowStockOnly, activeInventoryType, selectedDept]);

  const totalLedgerPages = Math.ceil(itemsWithLedgerData.length / ledgerPageSize) || 1;
  const paginatedLedgerItems = useMemo(() => {
    if (itemsWithLedgerData.length <= ledgerPageSize) return itemsWithLedgerData;
    const start = (ledgerPage - 1) * ledgerPageSize;
    return itemsWithLedgerData.slice(start, start + ledgerPageSize);
  }, [itemsWithLedgerData, ledgerPage, ledgerPageSize]);

  // Overall sheet totals for footer row
  const sheetTotals = useMemo(() => {
    let totalOpen = 0;
    let totalClose = 0;
    let totalMonthIn = 0;
    let totalMonthOut = 0;

    const dailyTotals: Record<number, { in: number; out: number }> = {};
    for (let day = 1; day <= daysInCurrentMonth; day++) {
      dailyTotals[day] = { in: 0, out: 0 };
    }

    const round3 = (n: number) => Math.round(n * 1000) / 1000;

    itemsWithLedgerData.forEach(item => {
      totalOpen += item.openStock;
      totalClose += item.closeStock;
      totalMonthIn += item.monthIn;
      totalMonthOut += item.monthOut;

      for (let day = 1; day <= daysInCurrentMonth; day++) {
        if (item.dailyMap[day]) {
          dailyTotals[day].in += item.dailyMap[day].in;
          dailyTotals[day].out += item.dailyMap[day].out;
        }
      }
    });

    for (let day = 1; day <= daysInCurrentMonth; day++) {
      dailyTotals[day].in = round3(dailyTotals[day].in);
      dailyTotals[day].out = round3(dailyTotals[day].out);
    }

    return {
      totalOpen: round3(totalOpen),
      totalClose: round3(totalClose),
      totalMonthIn: round3(totalMonthIn),
      totalMonthOut: round3(totalMonthOut),
      dailyTotals
    };
  }, [itemsWithLedgerData, daysInCurrentMonth]);

  const handleExportMonthly = () => {
    const wb = XLSX.utils.book_new();
    const monthPrefix = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}`;

    // Determine departments to export
    const departmentsToExport: readonly (Department | null)[] =
      activeInventoryType === 'warehouse'
        ? ['Main Warehouse']
        : (isAdmin ? (availableDepartments || DEPARTMENTS) : [defaultDept]);

    departmentsToExport.forEach(dept => {
      if (!dept) return;

      // Filter transactions for this dept and month/year
      const deptTxns = transactions.filter(t => 
        t.department === dept && 
        t.date &&
        t.date.startsWith(monthPrefix)
      );

      if (deptTxns.length === 0) return;

      // Create data for Excel
      const wsData = deptTxns.map(t => ({
        Date: t.date,
        'Item Name': t.itemName,
        Category: t.category || 'General',
        Type: t.type,
        Quantity: t.quantity,
        Unit: t.unit,
        'Previous Stock': t.previousStock
      }));

      const ws = XLSX.utils.json_to_sheet(wsData);
      XLSX.utils.book_append_sheet(wb, ws, dept.substring(0, 31)); // Sheet name max 31 chars
    });

    XLSX.writeFile(wb, `Stock_Ledger_${selectedYear}_${selectedMonth + 1}.xlsx`);
  };

  // Open Log Day In/Out modal for a specific item
  const openDayLogModal = (item: InventoryItem, initialType: 'IN' | 'OUT' = 'IN', dayNumber?: number) => {
    setDayLogItem(item);
    setDayLogType(initialType);
    const day = dayNumber || (decadeDays[0] || 1);
    const dateStr = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    setDayLogDate(dateStr);
    setDayLogQty('');
    setDayLogRefNo(initialType === 'IN' ? `WH-${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-00${day}` : `OUT-REQ-${day}`);
    setDayLogReason(initialType === 'IN' ? 'Warehouse Withdrawal Delivery' : 'Daily Operations / Consumption');
    setDayLogPerson(initialType === 'IN' ? 'Warehouse Driver' : 'Duty Staff');
    setDayLogNotes('');
    setDayLogLot(item.lotNumber || item.batchNumber || '');
    setDayLogExpiry(item.expiryDate || '');
    setIsDayLogOpen(true);
  };

  // Submit Day Log Modal
  const handleConfirmDayLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dayLogItem) return;
    const qty = parseFloat(dayLogQty);
    if (isNaN(qty) || qty <= 0) {
      toast.error('Please enter a valid quantity greater than 0.');
      return;
    }

    try {
      if (activeInventoryType === 'warehouse') {
        if (dayLogType === 'IN') {
          await recordStockInDb(dayLogItem.id, qty, dayLogExpiry.trim() || undefined, {
            department: 'Main Warehouse',
            receiverName: dayLogPerson.trim() || 'Main Warehouse',
            referenceId: dayLogRefNo.trim() || undefined,
            user: defaultDept || 'HOTEL STAFF',
            date: dayLogDate
          });
          toast.success(`Recorded +${qty} ${dayLogItem.unit} Stock In for ${dayLogItem.name} on ${dayLogDate}!`);
        } else {
          await recordStockOutDb(dayLogItem.id, qty, {
            department: 'Main Warehouse',
            receiverName: dayLogPerson.trim() || 'Department Staff',
            referenceId: dayLogRefNo.trim() || undefined,
            user: defaultDept || 'HOTEL STAFF',
            action: 'ISSUE',
            date: dayLogDate
          });
          toast.success(`Recorded -${qty} ${dayLogItem.unit} Stock Out for ${dayLogItem.name} on ${dayLogDate}!`);
        }
      } else {
        if (dayLogType === 'IN') {
          await recordStockIn({
            itemId: dayLogItem.id,
            itemName: dayLogItem.name,
            department: selectedDept,
            quantity: qty,
            unit: dayLogItem.unit,
            category: dayLogItem.category,
            referenceNo: dayLogRefNo.trim(),
            reason: dayLogReason,
            receivedFrom: dayLogPerson.trim() || 'Central Warehouse',
            performedBy: defaultDept || 'Authorized Staff',
            notes: dayLogNotes.trim(),
            date: dayLogDate,
            lotNumber: dayLogLot.trim(),
            expiryDate: dayLogExpiry.trim()
          });
          toast.success(`Recorded +${qty} ${dayLogItem.unit} Stock In for ${dayLogItem.name} on ${dayLogDate}!`);
        } else {
          await recordStockOut({
            itemId: dayLogItem.id,
            department: selectedDept,
            quantity: qty,
            reason: dayLogReason,
            releasedTo: dayLogPerson.trim() || 'Department Staff',
            performedBy: defaultDept || 'Authorized Staff',
            referenceNo: dayLogRefNo.trim(),
            notes: dayLogNotes.trim(),
            date: dayLogDate
          });
          toast.success(`Recorded -${qty} ${dayLogItem.unit} Stock Out for ${dayLogItem.name} on ${dayLogDate}!`);
        }
      }

      setIsDayLogOpen(false);
      await loadDeptData();
      if (onRefresh) onRefresh();
    } catch (err: any) {
      toast.error(err.message || 'Failed to record entry.');
    }
  };

  // Export 31-Day CSV
  const handleExportCsv = () => {
    const monthStr = MONTH_NAMES[selectedMonth];
    const headers = [
      'Item Name',
      'FEFO Lot / Batch',
      'Expiration Date',
      'Category',
      'Unit',
      'Opening Stock',
      ...Array.from({ length: daysInCurrentMonth }, (_, i) => `${monthStr} ${String(i + 1).padStart(2, '0')} In`),
      ...Array.from({ length: daysInCurrentMonth }, (_, i) => `${monthStr} ${String(i + 1).padStart(2, '0')} Out`),
      'Total Month In',
      'Total Month Out',
      'Closing Stock'
    ];

    const rows = itemsWithLedgerData.map(item => {
      const inColumns = Array.from({ length: daysInCurrentMonth }, (_, i) => item.dailyMap[i + 1]?.in || 0);
      const outColumns = Array.from({ length: daysInCurrentMonth }, (_, i) => item.dailyMap[i + 1]?.out || 0);
      return [
        `"${item.name.replace(/"/g, '""')}"`,
        `"${(item.lotNumber || '').replace(/"/g, '""')}"`,
        `"${item.expiryDate || ''}"`,
        `"${item.category || ''}"`,
        `"${item.unit || 'PCS'}"`,
        item.openStock,
        ...inColumns,
        ...outColumns,
        item.monthIn,
        item.monthOut,
        item.closeStock
      ].join(',');
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    const scopeLabel = activeInventoryType === 'warehouse' ? 'Main Warehouse' : selectedDept;
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Sunlight_${scopeLabel.replace(/\s+/g, '_')}_Stock_Ledger_${monthStr}_${selectedYear}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success(`Exported ${monthStr} 31-Day Ledger CSV for ${scopeLabel}!`);
  };

  // Add Item to Catalog
  const handleAddNewItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemName.trim()) {
      toast.error('Please provide an item name.');
      return;
    }

    const initStock = parseFloat(newItemInitialStock) || 0;
    const minStock = parseFloat(newItemMinStock) || 0;
    const price = parseFloat(newItemPrice) || 0;

    try {
      const deptCode = selectedDept.replace(/[^A-Z]/gi, '').substring(0, 3).toUpperCase() || 'DPT';
      const lot = newItemLot.trim() || `LOT-${deptCode}-26${Math.floor(10 + Math.random() * 90)}X`;
      const exp = newItemExpiry.trim();

      if (activeInventoryType === 'warehouse') {
        const created = await addWarehouseItem({
          name: newItemName.trim().toUpperCase(),
          category: newItemCategory,
          stock: initStock,
          minStock: minStock,
          unit: newItemUnit.trim().toUpperCase() || 'PCS',
          pricePerUnit: price,
          source: 'Warehouse' as ItemSource,
          lotNumber: lot,
          batchNumber: lot,
          expiryDate: exp,
          openingStock: initStock
        });
        toast.success(`Added "${created.name}" to Main Warehouse inventory!`);
      } else {
        const created = await addDepartmentItem({
          name: newItemName.trim().toUpperCase(),
          category: newItemCategory,
          stock: initStock,
          minStock: minStock,
          unit: newItemUnit.trim().toUpperCase() || 'PCS',
          pricePerUnit: price,
          department: selectedDept,
          lotNumber: lot,
          batchNumber: lot,
          expiryDate: exp,
          openingStock: initStock
        });

        if (initStock > 0) {
          await recordStockIn({
            itemId: created.id,
            itemName: created.name,
            department: selectedDept,
            quantity: initStock,
            unit: created.unit,
            category: created.category,
            reason: 'Initial Designated Inventory Count',
            receivedFrom: 'Starting Inventory Balance',
            performedBy: defaultDept || 'Department In-Charge',
            notes: 'Initial inventory baseline setup',
            date: `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-01`
          });
        }
        toast.success(`Added "${created.name}" to ${selectedDept} designated inventory!`);
      }

      setIsAddItemOpen(false);
      setNewItemName('');
      setNewItemInitialStock('0');
      await loadDeptData();
      if (onRefresh) onRefresh();
    } catch (err: any) {
      toast.error(err.message || 'Failed to add item.');
    }
  };

  // Update existing item
  const handleUpdateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItemForAction) return;

    try {
      if (activeInventoryType === 'warehouse') {
        await updateWarehouseItem(selectedItemForAction.id, {
          name: newItemName.trim().toUpperCase(),
          category: newItemCategory,
          unit: newItemUnit.trim().toUpperCase(),
          minStock: parseFloat(newItemMinStock) || 0,
          pricePerUnit: parseFloat(newItemPrice) || 0
        });
      } else {
        await updateDepartmentItem(selectedItemForAction.id, {
          name: newItemName.trim().toUpperCase(),
          category: newItemCategory,
          unit: newItemUnit.trim().toUpperCase(),
          minStock: parseFloat(newItemMinStock) || 0,
          pricePerUnit: parseFloat(newItemPrice) || 0,
          lotNumber: newItemLot.trim() || selectedItemForAction.lotNumber,
          batchNumber: newItemLot.trim() || selectedItemForAction.batchNumber,
          expiryDate: newItemExpiry.trim() || selectedItemForAction.expiryDate
        });
      }

      toast.success(`Updated item "${newItemName.toUpperCase()}"!`);
      setIsEditItemOpen(false);
      await loadDeptData();
      if (onRefresh) onRefresh();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update item.');
    }
  };

  const handleDeleteItem = (item: InventoryItem) => {
    setDeleteItemTarget(item);
    setIsDeleteItemConfirmOpen(true);
  };

  const executeDeleteItem = async () => {
    if (!deleteItemTarget) return;
    
    setIsDeleting(true);
    try {
      if (activeInventoryType === 'warehouse') {
        await deleteWarehouseItem(deleteItemTarget.id);
      } else {
        await deleteDepartmentItem(deleteItemTarget.id, selectedDept);
        setLocalDeptItems(prev => prev.filter(i => i.id !== deleteItemTarget.id));
      }
      toast.success(`Deleted item "${deleteItemTarget.name}"!`);
      setIsDeleteItemConfirmOpen(false);
      setDeleteItemTarget(null);
      await loadDeptData();
      if (onRefresh) onRefresh();
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete item.');
    } finally {
      setIsDeleting(false);
    }
  };

  const openEditModal = (item: InventoryItem) => {
    setSelectedItemForAction(item);
    setNewItemName(item.name);
    setNewItemCategory(item.category || 'Food');
    setNewItemUnit(item.unit || 'PCS');
    setNewItemMinStock(String(item.minStock || 0));
    setNewItemPrice(String(item.pricePerUnit || 0));
    setNewItemLot(item.lotNumber || item.batchNumber || '');
    setNewItemExpiry(item.expiryDate || '');
    setIsEditItemOpen(true);
  };

  const openTransferModal = (item: InventoryItem) => {
    setTransferItem(item);
    setTransferTargetDept(availableDepartments.find(d => d !== 'Purchasing' && d !== 'Admin') || 'Housekeeping');
    setTransferQty('');
    setTransferNotes('');
    setIsTransferOpen(true);
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferItem) return;
    const qty = parseFloat(transferQty);
    if (isNaN(qty) || qty <= 0) {
      toast.error("Please enter a valid quantity");
      return;
    }

    if (qty > transferItem.stock) {
      toast.error(`Insufficient stock. Available: ${transferItem.stock}`);
      return;
    }

    setIsTransferring(true);
    try {
      await transferWarehouseToDept({
        warehouseItemId: transferItem.id,
        department: transferTargetDept,
        quantity: qty,
        performedBy: defaultDept || 'Admin',
        notes: transferNotes.trim()
      });

      toast.success(`Transferred ${qty} ${transferItem.unit} of ${transferItem.name} to ${transferTargetDept}!`);
      setIsTransferOpen(false);
      await loadDeptData();
      if (onRefresh) onRefresh();
    } catch (err: any) {
      toast.error(err.message || "Transfer failed");
    } finally {
      setIsTransferring(false);
    }
  };

  const handleResetDefaults = () => {
    setIsResetConfirmOpen(true);
  };

  const executeResetDefaults = async () => {
    setIsResetting(true);
    try {
      await resetDepartmentInventoryToDefaults(selectedDept);
      toast.success(`Reinitiated designated inventory for ${selectedDept}!`);
      setIsResetConfirmOpen(false);
      await loadDeptData();
      if (onRefresh) onRefresh();
    } catch (err: any) {
      toast.error(err.message || "Failed to reset inventory");
    } finally {
      setIsResetting(false);
    }
  };

  const monthShort = MONTH_NAMES[selectedMonth];
  const monthFull = MONTH_FULL_NAMES[selectedMonth];

  return (
    <div className="space-y-4 max-w-[1440px] mx-auto pb-12 font-sans">
      {/* Top Header Card: Mode & Department Selector */}
      <div className="bg-white dark:bg-stone-900 border border-slate-200 dark:border-stone-800 rounded-2xl p-4 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#091e3a] text-white flex items-center justify-center font-black shadow-xs">
              {activeInventoryType === 'warehouse' ? <Package size={20} /> : <FileSpreadsheet size={20} />}
            </div>
            <div>
              <h2 className="text-lg font-black text-slate-900 dark:text-white uppercase tracking-tight">
                {activeInventoryType === 'warehouse' ? 'MAIN WAREHOUSE' : `${selectedDept} DEPARTMENT`} Stock Matrix
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Department Selector - Admin Only */}
            {isAdmin && (
              <div className="relative">
                <select
                  value={selectedDept}
                  onChange={(e) => setSelectedDept(e.target.value as Department)}
                  className="bg-slate-50 dark:bg-stone-950 border border-slate-300 dark:border-stone-700 text-slate-900 dark:text-stone-100 font-bold text-xs rounded-xl px-3 py-2 pr-8 appearance-none focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer shadow-xs"
                >
                  {availableDepartments.map(dept => (
                    <option key={dept} value={dept}>
                      {dept} {dept === defaultDept ? '★ (Your Department)' : ''}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
              </div>
            )}

            {/* Mode Toggle: Department vs Warehouse - Restricted to Admin/Purchasing only */}
            {isAdmin && (
              <div className="flex items-center bg-slate-100 dark:bg-stone-950 p-1 rounded-xl border border-slate-300 dark:border-stone-700 shadow-sm">
                <button
                  onClick={() => setActiveInventoryType('department')}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all flex items-center gap-1.5 ${
                    activeInventoryType === 'department'
                      ? 'bg-white dark:bg-stone-800 text-[#091e3a] dark:text-white shadow-xs'
                      : 'text-slate-500 hover:text-slate-700 dark:hover:text-stone-300'
                  }`}
                >
                  <Building size={12} />
                  Dept
                </button>
                <button
                  onClick={() => setActiveInventoryType('warehouse')}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all flex items-center gap-1.5 ${
                    activeInventoryType === 'warehouse'
                      ? 'bg-white dark:bg-stone-800 text-[#091e3a] dark:text-white shadow-xs'
                      : 'text-slate-500 hover:text-slate-700 dark:hover:text-stone-300'
                  }`}
                >
                  <Package size={12} />
                  Warehouse
                </button>
              </div>
            )}

            <button
              onClick={loadDeptData}
              title="Refresh Ledger Data"
              className="p-2 bg-slate-100 dark:bg-stone-800 hover:bg-slate-200 dark:hover:bg-stone-700 text-slate-700 dark:text-stone-300 rounded-xl border border-slate-300 dark:border-stone-700 transition-colors"
            >
              <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
            </button>

            <button
              onClick={() => setIsAddItemOpen(true)}
              className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-colors flex items-center gap-1.5 shadow-xs"
            >
              <Plus size={14} /> Add Item
            </button>
          </div>
        </div>
      </div>

      {/* TOP MONTH BAR (01 Jan, 02 Feb, ..., 11 Nov (1), 12 Dec) */}
      <div className="bg-slate-50/80 dark:bg-stone-900/80 backdrop-blur-md border border-slate-200 dark:border-stone-800 rounded-2xl p-1.5 shadow-xs overflow-x-auto scrollbar-none">
        <div className="flex items-center gap-1 min-w-[760px] justify-between">
          {MONTH_NAMES.map((m, idx) => {
            const count = monthTransactionCounts[idx] || 0;
            const isSelected = selectedMonth === idx;
            const numStr = String(idx + 1).padStart(2, '0');

            return (
              <button
                key={m}
                onClick={() => setSelectedMonth(idx)}
                className={`flex-1 py-2 px-2.5 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  isSelected
                    ? 'bg-white dark:bg-stone-800 text-slate-900 dark:text-white shadow-xs border border-slate-200 dark:border-stone-700 font-bold'
                    : 'text-slate-500 dark:text-stone-400 hover:text-slate-900 dark:hover:text-stone-200 hover:bg-white/50 dark:hover:bg-stone-800/50'
                }`}
              >
                <span>{numStr} {m}</span>
                {count > 0 && (
                  <span className={`text-[11px] ${isSelected ? 'text-amber-600 dark:text-amber-400 font-bold' : 'text-slate-400'}`}>
                    ({count})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Search Input - Full Width */}
      <div className="relative w-full mb-4">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
        <input
          type="text"
          placeholder={`Search ${monthShort} items, batches...`}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full pl-10 pr-4 py-3 bg-white dark:bg-stone-900 border border-slate-200 dark:border-stone-800 rounded-xl text-xs font-medium text-slate-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-emerald-500 shadow-sm"
        />
        {searchQuery && (
          <button
            onClick={() => setSearchQuery('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {/* SUB-HEADER CONTROLS BAR */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        {/* Left Toggle Tabs: FEFO Batch Summary vs Day-by-Day Stock In / Out */}
        <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-stone-900 p-1 rounded-xl border border-slate-200 dark:border-stone-800 self-start">
          <button
            onClick={() => setSubTab('fefo')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              subTab === 'fefo'
                ? 'bg-white dark:bg-stone-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-stone-400 hover:text-slate-900 dark:hover:text-stone-200'
            }`}
          >
            FEFO Batch Summary
          </button>
          <button
            onClick={() => setSubTab('ledger')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
              subTab === 'ledger'
                ? 'bg-[#0f172a] text-white shadow-xs'
                : 'text-slate-600 dark:text-stone-400 hover:text-slate-900 dark:hover:text-stone-200'
            }`}
          >
            <Calendar size={14} />
            Day-by-Day Stock In / Out (1-{daysInCurrentMonth})
          </button>
          <button
            onClick={() => setSubTab('catalog')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              subTab === 'catalog'
                ? 'bg-white dark:bg-stone-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-stone-400 hover:text-slate-900 dark:hover:text-stone-200'
            }`}
          >
            Catalog View
          </button>
          {subTab === 'ledger' && (
            <button
              onClick={handleExportMonthly}
              className="px-3.5 py-1.5 ml-2 rounded-lg text-xs font-bold bg-[#047857] text-white hover:bg-[#065f46] transition-all flex items-center gap-1.5"
            >
              <FileSpreadsheet size={14} />
              Export Monthly
            </button>
          )}
        </div>

        {/* Right Actions: FEFO Priority Sort Toggle & CSV Export Button */}
        <div className="flex items-center gap-2 self-end lg:self-auto">
          <button
            onClick={() => setFefoSortActive(!fefoSortActive)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1.5 transition-all shadow-xs ${
              fefoSortActive
                ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                : 'border-slate-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-slate-600 dark:text-stone-300 hover:bg-slate-50'
            }`}
          >
            <ArrowUpDown size={14} className={fefoSortActive ? 'text-emerald-600' : 'text-slate-400'} />
            FEFO Priority Sort: {fefoSortActive ? 'ON' : 'OFF'}
          </button>

          <button
            onClick={handleExportCsv}
            className="px-3.5 py-1.5 bg-white dark:bg-stone-800 hover:bg-slate-50 dark:hover:bg-stone-700 text-slate-700 dark:text-stone-200 border border-slate-300 dark:border-stone-700 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs"
          >
            <Download size={14} />
            Export {monthShort} + 31-Day CSV
          </button>
        </div>
      </div>

      {/* DECADE DAY PAGINATION PILLS (Days 01-10, Days 11-20, Days 21-30, All Days) */}
      {subTab === 'ledger' && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            onClick={() => setActiveDecade('1-10')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeDecade === '1-10'
                ? 'bg-[#047857] text-white shadow-xs'
                : 'text-slate-700 dark:text-stone-300 hover:bg-slate-100 dark:hover:bg-stone-800 border border-slate-200 dark:border-stone-800'
            }`}
          >
            Days 01–10 {decadeTxCounts.d1 > 0 ? `(${decadeTxCounts.d1})` : ''}
          </button>
          <button
            onClick={() => setActiveDecade('11-20')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeDecade === '11-20'
                ? 'bg-[#047857] text-white shadow-xs'
                : 'text-slate-700 dark:text-stone-300 hover:bg-slate-100 dark:hover:bg-stone-800 border border-slate-200 dark:border-stone-800'
            }`}
          >
            Days 11–20 {decadeTxCounts.d2 > 0 ? `(${decadeTxCounts.d2})` : ''}
          </button>
          <button
            onClick={() => setActiveDecade('21-30')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeDecade === '21-30'
                ? 'bg-[#047857] text-white shadow-xs'
                : 'text-slate-700 dark:text-stone-300 hover:bg-slate-100 dark:hover:bg-stone-800 border border-slate-200 dark:border-stone-800'
            }`}
          >
            Days 21–{daysInCurrentMonth} {decadeTxCounts.d3 > 0 ? `(${decadeTxCounts.d3})` : ''}
          </button>
          <button
            onClick={() => setActiveDecade('all')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeDecade === 'all'
                ? 'bg-[#091e3a] text-white shadow-xs'
                : 'text-slate-700 dark:text-stone-300 hover:bg-slate-100 dark:hover:bg-stone-800 border border-slate-200 dark:border-stone-800'
            }`}
          >
            All Days (1–{daysInCurrentMonth}) {decadeTxCounts.all > 0 ? `(${decadeTxCounts.all})` : ''}
          </button>
        </div>
      )}

      {/* VIEW: DAY-BY-DAY STOCK IN / OUT MATRIX SHEET */}
      {subTab === 'ledger' && (
        <div className="bg-white dark:bg-stone-900 border border-slate-200 dark:border-stone-800 rounded-2xl shadow-xs overflow-hidden">
          <div className="overflow-x-auto scrollbar-thin">
            <table className={`w-full text-left border-collapse table-fixed ${activeDecade === 'all' ? 'min-w-[1850px]' : ''}`}>
              <thead>
                {/* Tier 1 Header: 3 Major Blocks */}
                <tr className="border-b border-slate-200 dark:border-stone-800">
                  <th colSpan={2} className={`bg-[#091e3a] text-white text-[10px] font-black uppercase tracking-wider py-1.5 px-2 text-left border-r border-slate-700 ${activeDecade === 'all' ? 'w-[280px]' : 'w-[31%]'}`}>
                    1. ITEM & OPENING STOCK
                  </th>
                  <th colSpan={decadeDays.length} className={`bg-[#064e3b] text-white text-[10px] font-black uppercase tracking-wider py-1.5 px-1 text-center border-r border-slate-700 ${activeDecade === 'all' ? '' : 'w-[44%]'}`}>
                    2. DAILY STOCK IN (+) & OUT (-) LEDGER ({monthShort.toUpperCase()} DAYS {activeDecade === 'all' ? `01-${daysInCurrentMonth}` : activeDecade === '1-10' ? '01-10' : activeDecade === '11-20' ? '11-20' : `21-${daysInCurrentMonth}`})
                  </th>
                  <th colSpan={3} className={`bg-[#091e3a] text-white text-[10px] font-black uppercase tracking-wider py-1.5 px-2 text-center ${activeDecade === 'all' ? 'w-[245px]' : 'w-[25%]'}`}>
                    3. MONTHLY RECONCILIATION
                  </th>
                </tr>

                {/* Tier 2 Header: Individual Columns */}
                <tr className="bg-slate-50 dark:bg-stone-950 border-b border-slate-200 dark:border-stone-800 text-[10px] font-bold text-slate-700 dark:text-stone-300">
                  <th className={`py-1.5 px-2 border-r border-slate-200 dark:border-stone-800 truncate ${activeDecade === 'all' ? 'w-[220px]' : 'w-[25%]'}`} title="Item Name & FEFO Batch">
                    Item Name & FEFO Batch
                  </th>
                  <th className={`py-1.5 px-1 text-center border-r border-slate-200 dark:border-stone-800 truncate ${activeDecade === 'all' ? 'w-[60px]' : 'w-[6%]'}`} title="Opening Stock">
                    Open
                  </th>
                  {/* Daily Columns */}
                  {decadeDays.map(day => (
                    <th key={day} className={`py-1.5 px-0.5 text-center border-r border-slate-200 dark:border-stone-800 truncate ${activeDecade === 'all' ? 'w-[44px]' : 'w-[4.4%]'}`} title={`${monthShort} ${String(day).padStart(2, '0')} (+In / -Out)`}>
                      <div className="font-bold text-slate-800 dark:text-stone-200 text-[10px]">
                        {activeDecade === 'all' ? String(day).padStart(2, '0') : `${monthShort} ${String(day).padStart(2, '0')}`}
                      </div>
                    </th>
                  ))}
                  <th className={`py-1.5 px-1 text-center border-r border-slate-200 dark:border-stone-800 truncate ${activeDecade === 'all' ? 'w-[95px]' : 'w-[10%]'}`} title={`Full Month (Days 1–${daysInCurrentMonth}) In / Out`}>
                    Month (1–{daysInCurrentMonth})
                  </th>
                  <th className={`py-1.5 px-1 text-center border-r border-slate-200 dark:border-stone-800 truncate ${activeDecade === 'all' ? 'w-[65px]' : 'w-[6%]'}`} title="Closing Stock">
                    Close
                  </th>
                  <th className={`py-1.5 px-1 text-center truncate ${activeDecade === 'all' ? 'w-[85px]' : 'w-[9%]'}`} title="Daily Ledger">
                    Action
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 dark:divide-stone-800 text-xs">
                {paginatedLedgerItems.map(item => {
                  let visibleIn = 0;
                  let visibleOut = 0;
                  decadeDays.forEach(d => {
                    const cell = item.dailyMap[d];
                    if (cell) {
                      visibleIn += cell.in;
                      visibleOut += cell.out;
                    }
                  });
                  const otherIn = Math.max(0, Math.round((item.monthIn - visibleIn) * 1000) / 1000);
                  const otherOut = Math.max(0, Math.round((item.monthOut - visibleOut) * 1000) / 1000);
                  const hasHiddenOtherDays = activeDecade !== 'all' && (otherIn > 0 || otherOut > 0);

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-stone-800/40 transition-colors">
                      {/* Item Details & Lot */}
                      <td className="py-2 px-2 border-r border-slate-200 dark:border-stone-800 overflow-hidden">
                        <div className="font-bold text-slate-900 dark:text-stone-100 text-xs truncate" title={item.name}>
                          {item.name}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 dark:text-stone-400 mt-0.5 flex items-center gap-1 truncate">
                          <span className="truncate">{item.lotNumber || `LOT-${(activeInventoryType === 'warehouse' ? 'WH' : selectedDept.substring(0, 3)).toUpperCase()}-2609X`}</span>
                          <span>•</span>
                          <span className="whitespace-nowrap">{item.expiryDate ? `Exp ${item.expiryDate}` : 'No Expiry'}</span>
                        </div>
                      </td>

                      {/* Opening Stock */}
                      <td className="py-2 px-1 text-center font-semibold text-slate-700 dark:text-stone-300 border-r border-slate-200 dark:border-stone-800 text-xs">
                        {item.openStock}
                      </td>

                      {/* Daily Cells */}
                      {decadeDays.map(day => {
                        const m = item.dailyMap[day] || { in: 0, out: 0 };
                        const hasIn = m.in > 0;
                        const hasOut = m.out > 0;

                        return (
                          <td
                            key={day}
                            onClick={() => openDayLogModal(item, hasOut && !hasIn ? 'OUT' : 'IN', day)}
                            title={`Click to log In/Out for ${item.name} on ${monthShort} ${day}`}
                            className="py-2 px-0.5 text-center border-r border-slate-200 dark:border-stone-800 cursor-pointer hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20 transition-colors"
                          >
                            {!hasIn && !hasOut ? (
                              <span className="text-slate-300 dark:text-stone-600 font-bold select-none text-[11px]">—</span>
                            ) : hasIn && !hasOut ? (
                              <span className="text-emerald-600 dark:text-emerald-400 font-bold text-[10px] whitespace-nowrap">
                                +{m.in}
                              </span>
                            ) : !hasIn && hasOut ? (
                              <span className="text-amber-700 dark:text-amber-500 font-bold text-[10px] whitespace-nowrap">
                                -{m.out}
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold whitespace-nowrap">
                                <span className="text-emerald-600">+{m.in}</span>
                                <span className="text-slate-300 mx-0.5">/</span>
                                <span className="text-amber-700">-{m.out}</span>
                              </span>
                            )}
                          </td>
                        );
                      })}

                      {/* Month In / Out Aggregated */}
                      <td className="py-2 px-1 text-center border-r border-slate-200 dark:border-stone-800 whitespace-nowrap text-[10px]">
                        <div>
                          <span className="font-bold text-emerald-600 dark:text-emerald-400">
                            +{item.monthIn}
                          </span>
                          <span className="text-slate-400 mx-0.5">/</span>
                          <span className="font-bold text-amber-700 dark:text-amber-500">
                            -{item.monthOut}
                          </span>
                        </div>
                        {hasHiddenOtherDays && (
                          <button
                            type="button"
                            onClick={() => setActiveDecade('all')}
                            title="Includes movements on other days of this month — click to show all days"
                            className="text-[9px] text-slate-400 hover:text-emerald-600 dark:text-stone-500 dark:hover:text-emerald-400 underline decoration-dotted cursor-pointer"
                          >
                            Other days: {otherIn > 0 ? `+${otherIn}` : ''}{otherIn > 0 && otherOut > 0 ? '/' : ''}{otherOut > 0 ? `-${otherOut}` : ''}
                          </button>
                        )}
                      </td>

                      {/* Close Balance */}
                      <td className="py-2 px-1 text-center font-black text-slate-900 dark:text-white border-r border-slate-200 dark:border-stone-800 text-xs">
                        {item.closeStock}
                      </td>

                      {/* Action Button: Log Day In/Out */}
                      <td className="py-2 px-1 text-center">
                        <button
                          onClick={() => openDayLogModal(item, 'IN')}
                          title={`Log Day In/Out for ${item.name}`}
                          className="w-full border border-emerald-500 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-[10px] font-bold px-1 py-1 rounded-md flex items-center justify-center gap-1 transition-all shadow-2xs"
                        >
                          <Calendar size={12} className="shrink-0" />
                          <span className="truncate">Log Day</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>

              {/* SHEET TOTALS FOOTER ROW */}
              <tfoot>
                <tr className="bg-slate-50 dark:bg-stone-950 border-t-2 border-slate-300 dark:border-stone-700 text-xs font-bold">
                  <td className="py-2 px-2 font-black text-slate-900 dark:text-white border-r border-slate-200 dark:border-stone-800 text-[11px] truncate">
                    Sheet Totals ({itemsWithLedgerData.length})
                  </td>
                  <td className="py-2 px-1 text-center font-black text-slate-900 dark:text-white border-r border-slate-200 dark:border-stone-800 text-xs">
                    {sheetTotals.totalOpen}
                  </td>
                  {decadeDays.map(day => {
                    const dt = sheetTotals.dailyTotals[day] || { in: 0, out: 0 };
                    const hasIn = dt.in > 0;
                    const hasOut = dt.out > 0;

                    return (
                      <td key={day} className="py-2 px-0.5 text-center font-bold border-r border-slate-200 dark:border-stone-800 text-[10px]">
                        {!hasIn && !hasOut ? (
                          <span className="text-slate-400 dark:text-stone-500">0</span>
                        ) : (
                          <span className="whitespace-nowrap">
                            <span className="text-emerald-600 dark:text-emerald-400">+{dt.in}</span>
                            <span className="text-slate-400 mx-0.5">/</span>
                            <span className="text-amber-700 dark:text-amber-500">-{dt.out}</span>
                          </span>
                        )}
                      </td>
                    );
                  })}
                  <td className="py-2 px-1 text-center font-black border-r border-slate-200 dark:border-stone-800 whitespace-nowrap text-[10px]">
                    <div>
                      <span className="text-emerald-600 dark:text-emerald-400">+{sheetTotals.totalMonthIn}</span>
                      <span className="text-slate-400 mx-0.5">/</span>
                      <span className="text-amber-700 dark:text-amber-500">-{sheetTotals.totalMonthOut}</span>
                    </div>
                  </td>
                  <td className="py-2 px-1 text-center font-black text-slate-900 dark:text-white border-r border-slate-200 dark:border-stone-800 text-xs">
                    {sheetTotals.totalClose}
                  </td>
                  <td className="py-2 px-1 text-center text-[9px] text-slate-400 dark:text-stone-500 font-medium truncate" title="Synced with 31-Day Sheet">
                    Synced
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Tablet & Low-Spec Ledger Pagination Controls */}
          {totalLedgerPages > 1 && (
            <div className="px-4 py-2 bg-slate-50 dark:bg-stone-950 border-t border-slate-200 dark:border-stone-800 flex items-center justify-between flex-wrap gap-2 text-xs">
              <span className="text-[11px] font-bold text-slate-600 dark:text-stone-400">
                Showing items <span className="font-black text-slate-900 dark:text-stone-100">{(ledgerPage - 1) * ledgerPageSize + 1}–{Math.min(ledgerPage * ledgerPageSize, itemsWithLedgerData.length)}</span> of <span className="font-black">{itemsWithLedgerData.length}</span>
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={ledgerPage === 1}
                  onClick={() => setLedgerPage(p => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-stone-800 bg-white dark:bg-stone-900 font-bold text-xs disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed hover:bg-slate-100 dark:hover:bg-stone-800 transition-colors"
                >
                  Prev
                </button>
                <span className="text-xs font-bold px-2 text-slate-700 dark:text-stone-300">
                  {ledgerPage} / {totalLedgerPages}
                </span>
                <button
                  type="button"
                  disabled={ledgerPage >= totalLedgerPages}
                  onClick={() => setLedgerPage(p => Math.min(totalLedgerPages, p + 1))}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-stone-800 bg-white dark:bg-stone-900 font-bold text-xs disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed hover:bg-slate-100 dark:hover:bg-stone-800 transition-colors"
                >
                  Next
                </button>
              </div>
            </div>
          )}

          {itemsWithLedgerData.length === 0 && (
            <div className="py-16 text-center text-slate-400">
              <Package size={36} className="mx-auto mb-2 opacity-40" />
              <p className="text-sm font-semibold">No items match your filter criteria.</p>
              <button
                onClick={() => setIsAddItemOpen(true)}
                className="mt-3 px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold"
              >
                Add Item to {selectedDept}
              </button>
            </div>
          )}
        </div>
      )}

      {/* VIEW: FEFO BATCH SUMMARY */}
      {subTab === 'fefo' && (
        <div className="bg-white dark:bg-stone-900 border border-slate-200 dark:border-stone-800 rounded-2xl shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-stone-800 bg-slate-50/70 dark:bg-stone-950/70 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white uppercase tracking-tight">
                First-Expired, First-Out (FEFO) Batch Inventory Summary
              </h3>
              <p className="text-xs text-slate-500">
                Sorted by nearest expiration date to avoid inventory spoilage or write-offs
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                {itemsWithLedgerData.filter(i => i.daysToExpiry !== null && i.daysToExpiry <= 90).length} Near-Expiry Batches (≤90d)
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100/70 dark:bg-stone-950/70 border-b border-slate-200 dark:border-stone-800 text-[10px] font-black uppercase text-slate-500 tracking-wider">
                  <th className="py-3 px-4">FEFO Lot / Batch Code</th>
                  <th className="py-3 px-4">Item Name & Department</th>
                  <th className="py-3 px-4 text-center">Current SOH</th>
                  <th className="py-3 px-4">Expiration Date</th>
                  <th className="py-3 px-4 text-center">Days to Expiry</th>
                  <th className="py-3 px-4 text-center">Shelf Life Risk</th>
                  <th className="py-3 px-4 text-right">Batch Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-stone-800 text-xs">
                {itemsWithLedgerData.filter(item => item.daysToExpiry !== null && item.daysToExpiry <= 90).length > 0 ? (
                  itemsWithLedgerData.filter(item => item.daysToExpiry !== null && item.daysToExpiry <= 90).map(item => {
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-stone-800/40 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-slate-900 dark:text-stone-100">
                          {item.lotNumber || 'LOT-2609X'}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900 dark:text-white">{item.name}</div>
                          <div className="text-[10px] text-slate-400">{item.category} • {item.department}</div>
                        </td>
                        <td className="py-3 px-4 text-center font-black text-slate-900 dark:text-white">
                          {item.stock} <span className="text-[10px] text-slate-400 font-normal">{item.unit}</span>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-700 dark:text-stone-300">
                          {item.expiryDate || 'N/A'}
                        </td>
                        <td className="py-3 px-4 text-center font-bold">
                          {item.daysToExpiry !== null ? (
                            <span className={item.daysToExpiry < 0 ? 'text-rose-600' : item.daysToExpiry <= 30 ? 'text-amber-600' : 'text-slate-700 dark:text-stone-300'}>
                              {item.daysToExpiry} days
                            </span>
                          ) : '—'}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {item.expiryStatus === 'EXPIRED' ? (
                            <span className="px-2.5 py-0.5 rounded text-[10px] font-black uppercase bg-rose-100 text-rose-700 border border-rose-200">
                              EXPIRED
                            </span>
                          ) : item.expiryStatus === 'CRITICAL' ? (
                            <span className="px-2.5 py-0.5 rounded text-[10px] font-black uppercase bg-amber-100 text-amber-800 border border-amber-300">
                              CRITICAL (&lt;30D)
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 rounded text-[10px] font-black uppercase bg-yellow-100 text-yellow-800 border border-yellow-200">
                              ATTENTION (31–90D)
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => openDayLogModal(item, 'OUT')}
                              className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 rounded-lg text-xs font-bold"
                            >
                              Consume Batch
                            </button>
                            <button
                              onClick={() => openDayLogModal(item, 'IN')}
                              className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg text-xs font-bold"
                            >
                              + Stock In
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400 font-medium">
                      No batches expiring within 90 days found for this view.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW: CATALOG (Standard cards / table) */}
      {subTab === 'catalog' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-stone-900 rounded-2xl border border-slate-200 dark:border-stone-800 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
              <span className="text-[10px] font-black uppercase text-slate-400 mr-1 flex items-center gap-1">
                <Filter size={12} /> Category:
              </span>
              {categories.map(cat => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1 rounded-lg font-bold uppercase transition-all whitespace-nowrap ${
                    selectedCategory === cat
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-stone-800 text-slate-600 dark:text-stone-400 hover:bg-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowLowStockOnly(!showLowStockOnly)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 border ${
                  showLowStockOnly
                    ? 'bg-amber-500 text-stone-950 border-amber-600 font-black shadow-xs'
                    : 'bg-white dark:bg-stone-950 text-slate-600 border-slate-200 dark:border-stone-800'
                }`}
              >
                <AlertTriangle size={14} /> Low Stock Alert
              </button>

              <div className="flex items-center bg-slate-100 dark:bg-stone-950 rounded-xl border border-slate-200 dark:border-stone-800 p-0.5">
                <button
                  onClick={() => setViewMode('list')}
                  className={`p-1.5 rounded-lg text-xs ${viewMode === 'list' ? 'bg-white dark:bg-stone-800 shadow-xs text-slate-900' : 'text-slate-400'}`}
                >
                  <List size={14} />
                </button>
                <button
                  onClick={() => setViewMode('grid')}
                  className={`p-1.5 rounded-lg text-xs ${viewMode === 'grid' ? 'bg-white dark:bg-stone-800 shadow-xs text-slate-900' : 'text-slate-400'}`}
                >
                  <LayoutGrid size={14} />
                </button>
              </div>
            </div>
          </div>

          {viewMode === 'list' ? (
            <div className="bg-white dark:bg-stone-900 rounded-2xl border border-slate-200 dark:border-stone-800 shadow-xs overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100/70 dark:bg-stone-950/70 border-b border-slate-200 dark:border-stone-800 text-[10px] font-black uppercase text-slate-500 tracking-wider">
                    <th className="py-3 px-4">Item Details</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4 text-center">Opening ({monthShort})</th>
                    <th className="py-3 px-4 text-center">Current SOH</th>
                    <th className="py-3 px-4 text-center">Par / Min</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-stone-800 text-xs">
                  {itemsWithLedgerData.map(item => (
                    <tr key={item.id} className="hover:bg-slate-50/80 dark:hover:bg-stone-800/40">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 dark:text-white uppercase">{item.name}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {item.lotNumber && <span>Lot: {item.lotNumber}</span>}
                          {item.lotNumber && item.expiryDate && <span className="mx-1">•</span>}
                          {item.expiryDate && <span>Exp: {item.expiryDate}</span>}
                          {!item.lotNumber && !item.expiryDate && <span className="italic opacity-50">No batch info</span>}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="text-[10px] font-bold uppercase bg-slate-100 dark:bg-stone-800 px-2 py-0.5 rounded">
                          {item.category}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center font-bold text-slate-700 dark:text-stone-300">
                        {item.openStock} <span className="text-[10px] text-slate-400 font-normal">{item.unit}</span>
                      </td>
                      <td className="py-3 px-4 text-center font-black text-sm">
                        {item.stock} <span className="text-[10px] text-slate-400 font-normal">{item.unit}</span>
                      </td>
                      <td className="py-3 px-4 text-center text-slate-500 font-medium">
                        {item.minStock || 0} {item.unit}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => openDayLogModal(item, 'IN')}
                            className="px-2.5 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg font-bold text-xs"
                          >
                            + IN
                          </button>
                          <button
                            onClick={() => openDayLogModal(item, 'OUT')}
                            className="px-2.5 py-1 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg font-bold text-xs"
                          >
                            - OUT
                          </button>
                          <button
                            onClick={() => openEditModal(item)}
                            className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
                            title="Edit Item"
                          >
                            <Edit2 size={13} />
                          </button>
                          {isAdmin && (
                            <button
                              onClick={() => handleDeleteItem(item)}
                              className="p-1 text-slate-300 hover:text-rose-600 rounded-lg"
                              title="Delete Item"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                          {isAdmin && activeInventoryType === 'warehouse' && (
                            <button
                              onClick={() => openTransferModal(item)}
                              className="p-1 text-blue-400 hover:text-blue-600 rounded-lg"
                              title="Transfer to Department"
                            >
                              <ArrowRightLeft size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {itemsWithLedgerData.map(item => (
                <div key={item.id} className="bg-white dark:bg-stone-900 rounded-2xl border border-slate-200 dark:border-stone-800 p-4 shadow-xs flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 mb-2">
                      <span className="bg-slate-100 dark:bg-stone-800 px-2 py-0.5 rounded uppercase">{item.category}</span>
                      <span className="font-mono">{item.lotNumber || ''}</span>
                    </div>
                    <h4 className="font-bold text-sm text-slate-900 dark:text-white uppercase leading-tight">{item.name}</h4>
                    {item.expiryDate && <p className="text-[11px] text-slate-400 mt-1">Exp: {item.expiryDate}</p>}
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-stone-800">
                    <div className="flex items-baseline justify-between mb-3">
                      <div>
                        <span className="text-[10px] uppercase font-bold text-slate-400 block">Current Stock</span>
                        <span className="text-[10px] font-semibold text-slate-500">Open ({monthShort}): {item.openStock} {item.unit}</span>
                      </div>
                      <div className="text-right">
                        <span className="text-xl font-black text-slate-900 dark:text-white">{item.stock}</span>{' '}
                        <span className="text-xs font-bold text-slate-400">{item.unit}</span>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 mt-2">
                      <button
                        onClick={() => openDayLogModal(item, 'IN')}
                        className="py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[10px] font-bold uppercase"
                      >
                        + Stock In
                      </button>
                      <button
                        onClick={() => openDayLogModal(item, 'OUT')}
                        className="py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-[10px] font-bold uppercase"
                      >
                        - Stock Out
                      </button>
                    </div>
                    {isAdmin && (
                      <div className="flex items-center justify-end gap-2 mt-3 pt-2 border-t border-slate-100 dark:border-stone-800">
                        <button
                          onClick={() => openEditModal(item)}
                          className="flex items-center gap-1 px-2 py-1 text-[10px] font-bold text-slate-500 hover:text-slate-800 dark:hover:text-stone-300 transition-colors"
                        >
                          <Edit2 size={12} /> Edit
                        </button>
                        <button
                          onClick={() => handleDeleteItem(item)}
                          className="flex items-center gap-1 px-2 py-1 text-[10px] font-bold text-slate-300 hover:text-rose-600 transition-colors"
                        >
                          <Trash2 size={12} /> Delete
                        </button>
                        {activeInventoryType === 'warehouse' && (
                          <button
                            onClick={() => openTransferModal(item)}
                            className="flex items-center gap-1 px-2 py-1 text-[10px] font-bold text-blue-500 hover:text-blue-700 transition-colors"
                          >
                            <ArrowRightLeft size={12} /> Transfer
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODAL: QUICK DAY LOG (Log Day In/Out) */}
      <AnimatePresence>
        {isDayLogOpen && dayLogItem && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-stone-900 rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 dark:border-stone-800"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-stone-800">
                <div className="flex items-center gap-2">
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${dayLogType === 'IN' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                    {dayLogType === 'IN' ? <ArrowDownRight size={18} /> : <ArrowUpRight size={18} />}
                  </div>
                  <div>
                    <h3 className="font-bold text-base text-slate-900 dark:text-white">
                      Log Day {dayLogType === 'IN' ? 'Stock In (+)' : 'Stock Out (-)'}
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      {selectedDept} • {dayLogItem.name}
                    </p>
                  </div>
                </div>
                <button onClick={() => setIsDayLogOpen(false)} className="text-slate-400 hover:text-slate-600">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleConfirmDayLog} className="space-y-4 mt-4">
                {/* Movement Type Switcher */}
                <div className="grid grid-cols-2 gap-2 bg-slate-100 dark:bg-stone-950 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setDayLogType('IN')}
                    className={`py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                      dayLogType === 'IN'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-stone-400 hover:text-slate-900'
                    }`}
                  >
                    <Plus size={14} /> Stock In (+)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDayLogType('OUT')}
                    className={`py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                      dayLogType === 'OUT'
                        ? 'bg-rose-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-stone-400 hover:text-slate-900'
                    }`}
                  >
                    <Minus size={14} /> Stock Out (-)
                  </button>
                </div>

                <div className="bg-slate-50 dark:bg-stone-800/60 p-3 rounded-xl border border-slate-200 dark:border-stone-700 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold text-slate-800 dark:text-stone-200 uppercase">{dayLogItem.name}</div>
                    <div className="text-[10px] text-slate-400 font-mono mt-0.5">{dayLogItem.lotNumber} • Exp {dayLogItem.expiryDate}</div>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] uppercase font-bold text-slate-400">Available:</span>
                    <div className="font-black text-slate-900 dark:text-white text-sm">
                      {dayLogItem.stock} {dayLogItem.unit}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Entry Date</label>
                    <input
                      type="date"
                      required
                      value={dayLogDate}
                      onChange={(e) => setDayLogDate(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-stone-950 border border-slate-200 dark:border-stone-800 rounded-xl p-2.5 text-xs text-slate-900 dark:text-white font-medium"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                      Quantity ({dayLogItem.unit})
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0.001"
                      required
                      placeholder="e.g. 4 or 12"
                      value={dayLogQty}
                      onChange={(e) => setDayLogQty(e.target.value)}
                      className={`w-full bg-slate-50 dark:bg-stone-950 border border-slate-200 dark:border-stone-800 rounded-xl p-2.5 text-sm font-black outline-none focus:ring-2 ${
                        dayLogType === 'IN' ? 'text-emerald-600 focus:ring-emerald-500' : 'text-rose-600 focus:ring-rose-500'
                      }`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                      Reference / Voucher #
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. WH-2026-11-001"
                      value={dayLogRefNo}
                      onChange={(e) => setDayLogRefNo(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-stone-950 border border-slate-200 dark:border-stone-800 rounded-xl p-2.5 text-xs font-mono uppercase"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                      {dayLogType === 'IN' ? 'Received From' : 'Released To / Station'}
                    </label>
                    <input
                      type="text"
                      placeholder={dayLogType === 'IN' ? 'e.g. Warehouse Driver' : 'e.g. Chef Juan / Service Bar'}
                      value={dayLogPerson}
                      onChange={(e) => setDayLogPerson(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-stone-950 border border-slate-200 dark:border-stone-800 rounded-xl p-2.5 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                    {dayLogType === 'IN' ? 'Delivery Source' : 'Usage Reason / Purpose'}
                  </label>
                  <input
                    type="text"
                    value={dayLogReason}
                    onChange={(e) => setDayLogReason(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-stone-950 border border-slate-200 dark:border-stone-800 rounded-xl p-2.5 text-xs"
                  />
                </div>

                {dayLogType === 'IN' && (
                  <div className="grid grid-cols-2 gap-3 p-3 bg-amber-50/50 dark:bg-amber-950/20 rounded-xl border border-amber-200/30 dark:border-amber-800/30">
                    <div>
                      <label className="block text-[10px] font-black uppercase text-amber-700 dark:text-amber-400 mb-1">Update Batch / Lot #</label>
                      <input
                        type="text"
                        value={dayLogLot}
                        onChange={(e) => setDayLogLot(e.target.value.toUpperCase())}
                        className="w-full bg-white dark:bg-stone-900 border border-amber-200 dark:border-stone-800 rounded-lg p-2 text-xs font-mono uppercase"
                        placeholder="LOT-SG-26..."
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-black uppercase text-amber-700 dark:text-amber-400 mb-1">Update Expiry Date</label>
                      <input
                        type="date"
                        value={dayLogExpiry}
                        onChange={(e) => setDayLogExpiry(e.target.value)}
                        className="w-full bg-white dark:bg-stone-900 border border-amber-200 dark:border-stone-800 rounded-lg p-2 text-xs"
                      />
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-stone-800">
                  <button
                    type="button"
                    onClick={() => setIsDayLogOpen(false)}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-stone-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className={`px-5 py-2.5 text-white rounded-xl text-xs font-bold uppercase tracking-wider shadow-md transition-all ${
                      dayLogType === 'IN' ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-rose-600 hover:bg-rose-500'
                    }`}
                  >
                    Record Day {dayLogType === 'IN' ? 'Stock In (+)' : 'Stock Out (-)'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL: ADD NEW ITEM */}
      <AnimatePresence>
        {isAddItemOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-stone-900 rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 dark:border-stone-800"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-stone-800">
                <div>
                  <h3 className="font-bold text-base text-slate-900 dark:text-white">
                    Add Item to {selectedDept} Designated Inventory
                  </h3>
                  <p className="text-[11px] text-slate-400">Track a new specific item with FEFO lot tracking</p>
                </div>
                <button onClick={() => setIsAddItemOpen(false)} className="text-slate-400 hover:text-slate-600">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleAddNewItem} className="space-y-4 mt-4">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Item Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. MOISTURE-BARRIER FLUX GEL CARTRIDGE"
                    value={newItemName}
                    onChange={(e) => setNewItemName(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-stone-950 border border-slate-200 dark:border-stone-800 rounded-xl p-2.5 text-xs font-bold uppercase text-slate-900 dark:text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">FEFO Lot / Batch Code</label>
                    <input
                      type="text"
                      placeholder="e.g. LOT-ENG-2609X"
                      value={newItemLot}
                      onChange={(e) => setNewItemLot(e.target.value.toUpperCase())}
                      className="w-full bg-slate-50 dark:bg-stone-950 border border-slate-200 dark:border-stone-800 rounded-xl p-2.5 text-xs font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Expiration Date</label>
                    <input
                      type="date"
                      value={newItemExpiry}
                      onChange={(e) => setNewItemExpiry(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-stone-950 border border-slate-200 dark:border-stone-800 rounded-xl p-2.5 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Category</label>
                    <select
                      value={newItemCategory}
                      onChange={(e) => setNewItemCategory(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-stone-950 border border-slate-200 dark:border-stone-800 rounded-xl p-2.5 text-xs"
                    >
                      <option value="Food">Food</option>
                      <option value="Beverages">Beverages</option>
                      <option value="Non-Food">Non-Food</option>
                      <option value="Office Supplies">Office Supplies</option>
                      <option value="Operating Supplies">Operating Supplies</option>
                      <option value="Engineering & Maintenance">Engineering & Maintenance</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Unit of Measure</label>
                    <input
                      type="text"
                      required
                      placeholder="PCS, KGS, PACKS..."
                      value={newItemUnit}
                      onChange={(e) => setNewItemUnit(e.target.value.toUpperCase())}
                      className="w-full bg-slate-50 dark:bg-stone-950 border border-slate-200 dark:border-stone-800 rounded-xl p-2.5 text-xs font-bold uppercase"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Starting Opening Stock</label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={newItemInitialStock}
                      onChange={(e) => setNewItemInitialStock(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-stone-950 border border-slate-200 dark:border-stone-800 rounded-xl p-2.5 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Par / Minimum Stock</label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={newItemMinStock}
                      onChange={(e) => setNewItemMinStock(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-stone-950 border border-slate-200 dark:border-stone-800 rounded-xl p-2.5 text-xs"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-stone-800">
                  <button
                    type="button"
                    onClick={() => setIsAddItemOpen(false)}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-stone-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold uppercase tracking-wider shadow-md transition-all"
                  >
                    Save Item to {selectedDept}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL: EDIT ITEM */}
      <AnimatePresence>
        {isEditItemOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-stone-900 rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 dark:border-stone-800"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-stone-800">
                <div>
                  <h3 className="font-bold text-base text-slate-900 dark:text-white">
                    Edit Catalog Item
                  </h3>
                  <p className="text-[11px] text-slate-400">ID: {selectedItemForAction?.id}</p>
                </div>
                <button onClick={() => setIsEditItemOpen(false)} className="text-slate-400 hover:text-slate-600">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleUpdateItem} className="space-y-4 mt-4">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Item Name</label>
                  <input
                    type="text"
                    required
                    value={newItemName}
                    onChange={(e) => setNewItemName(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-stone-950 border border-slate-200 dark:border-stone-800 rounded-xl p-2.5 text-xs font-bold uppercase"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">FEFO Lot / Batch</label>
                    <input
                      type="text"
                      value={newItemLot}
                      onChange={(e) => setNewItemLot(e.target.value.toUpperCase())}
                      className="w-full bg-slate-50 dark:bg-stone-950 border border-slate-200 dark:border-stone-800 rounded-xl p-2.5 text-xs font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Expiration Date</label>
                    <input
                      type="date"
                      value={newItemExpiry}
                      onChange={(e) => setNewItemExpiry(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-stone-950 border border-slate-200 dark:border-stone-800 rounded-xl p-2.5 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Category</label>
                    <select
                      value={newItemCategory}
                      onChange={(e) => setNewItemCategory(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-stone-950 border border-slate-200 dark:border-stone-800 rounded-xl p-2.5 text-xs"
                    >
                      <option value="Food">Food</option>
                      <option value="Beverages">Beverages</option>
                      <option value="Non-Food">Non-Food</option>
                      <option value="Office Supplies">Office Supplies</option>
                      <option value="Operating Supplies">Operating Supplies</option>
                      <option value="Engineering & Maintenance">Engineering & Maintenance</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Unit</label>
                    <input
                      type="text"
                      required
                      value={newItemUnit}
                      onChange={(e) => setNewItemUnit(e.target.value.toUpperCase())}
                      className="w-full bg-slate-50 dark:bg-stone-950 border border-slate-200 dark:border-stone-800 rounded-xl p-2.5 text-xs font-bold uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-amber-700 dark:text-amber-400 mb-1">PAR / Min Stock</label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={newItemMinStock}
                      onChange={(e) => setNewItemMinStock(e.target.value)}
                      placeholder="e.g. 10"
                      className="w-full bg-slate-50 dark:bg-stone-950 border border-amber-300 dark:border-amber-700/60 rounded-xl p-2.5 text-xs font-bold text-amber-900 dark:text-amber-200"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-stone-800">
                  <button
                    type="button"
                    onClick={() => setIsEditItemOpen(false)}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-stone-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold uppercase tracking-wider shadow-md transition-all"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL: TRANSFER FROM WAREHOUSE TO DEPARTMENT */}
      <AnimatePresence>
        {isTransferOpen && transferItem && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-stone-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-stone-800"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-stone-800">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
                    <ArrowRightLeft size={18} />
                  </div>
                  <div>
                    <h3 className="font-bold text-base text-slate-900 dark:text-white">Warehouse Transfer</h3>
                    <p className="text-[11px] text-slate-400">Move stock to a specific department</p>
                  </div>
                </div>
                <button onClick={() => setIsTransferOpen(false)} className="text-slate-400 hover:text-slate-600">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleTransferSubmit} className="space-y-4 mt-4">
                <div className="bg-blue-50 dark:bg-blue-900/20 p-3 rounded-xl border border-blue-100 dark:border-blue-800/50">
                  <div className="text-[10px] font-black uppercase text-blue-600 dark:text-blue-400 mb-1">Source Item (Main Warehouse)</div>
                  <div className="font-bold text-slate-900 dark:text-white text-sm uppercase">{transferItem.name}</div>
                  <div className="flex justify-between items-center mt-2">
                    <span className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Available Stock:</span>
                    <span className="text-xs font-black text-slate-900 dark:text-white">{transferItem.stock} {transferItem.unit}</span>
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Target Department</label>
                    <select
                      required
                      value={transferTargetDept}
                      onChange={(e) => setTransferTargetDept(e.target.value as Department)}
                      className="w-full bg-slate-50 dark:bg-stone-950 border border-slate-200 dark:border-stone-800 rounded-xl p-2.5 text-xs font-bold"
                    >
                      {availableDepartments.filter(d => d !== 'Purchasing' && d !== 'Admin').map(dept => (
                        <option key={dept} value={dept}>{dept}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Transfer Quantity ({transferItem.unit})</label>
                    <input
                      type="number"
                      step="any"
                      required
                      max={transferItem.stock}
                      min="0.001"
                      placeholder={`Max: ${transferItem.stock}`}
                      value={transferQty}
                      onChange={(e) => setTransferQty(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-stone-950 border border-slate-200 dark:border-stone-800 rounded-xl p-2.5 text-sm font-black text-blue-600 focus:ring-2 focus:ring-blue-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Transfer Notes (Optional)</label>
                    <textarea
                      value={transferNotes}
                      onChange={(e) => setTransferNotes(e.target.value)}
                      placeholder="e.g. Weekly requisition fulfillment"
                      className="w-full bg-slate-50 dark:bg-stone-950 border border-slate-200 dark:border-stone-800 rounded-xl p-2.5 text-xs h-20 resize-none"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-stone-800">
                  <button
                    type="button"
                    onClick={() => setIsTransferOpen(false)}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-stone-800 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isTransferring}
                    className="px-6 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:bg-blue-400 text-white rounded-xl text-xs font-bold uppercase tracking-widest shadow-lg transition-all flex items-center gap-2"
                  >
                    {isTransferring ? (
                      <RefreshCw size={14} className="animate-spin" />
                    ) : (
                      <ArrowRightLeft size={14} />
                    )}
                    Complete Transfer
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL: DELETE ITEM CONFIRMATION */}
      <AnimatePresence>
        {isDeleteItemConfirmOpen && deleteItemTarget && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="bg-white dark:bg-stone-900 rounded-[32px] max-w-sm w-full overflow-hidden shadow-2xl border border-slate-200 dark:border-stone-800"
            >
              <div className="p-8 text-center">
                <div className="w-16 h-16 bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 rounded-full flex items-center justify-center mx-auto mb-6 shadow-sm">
                  <AlertTriangle size={32} />
                </div>
                <h3 className="text-xl font-black text-slate-900 dark:text-white uppercase tracking-tight mb-2">Delete Item?</h3>
                <p className="text-slate-500 dark:text-stone-400 text-xs font-medium leading-relaxed">
                  Are you sure you want to remove <span className="font-bold text-slate-900 dark:text-white uppercase">"{deleteItemTarget.name}"</span>? 
                  This action is permanent and will remove it from the {activeInventoryType === 'warehouse' ? 'Main Warehouse' : `${selectedDept} catalog`}.
                </p>
              </div>
              
              <div className="flex border-t border-slate-100 dark:border-stone-800">
                <button 
                  onClick={() => setIsDeleteItemConfirmOpen(false)}
                  disabled={isDeleting}
                  className="flex-1 py-5 text-slate-500 dark:text-stone-400 text-[10px] font-black uppercase tracking-widest hover:bg-slate-50 dark:hover:bg-stone-800/50 transition-colors border-r border-slate-100 dark:border-stone-800 outline-none"
                >
                  Keep Item
                </button>
                <button 
                  onClick={executeDeleteItem}
                  disabled={isDeleting}
                  className="flex-1 py-5 text-rose-600 dark:text-rose-400 text-[10px] font-black uppercase tracking-widest hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors flex items-center justify-center gap-2 outline-none"
                >
                  {isDeleting ? (
                    <RefreshCw size={14} className="animate-spin" />
                  ) : (
                    <Trash2 size={14} />
                  )}
                  {isDeleting ? 'Deleting...' : 'Delete Now'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* MODAL: RESET INVENTORY CONFIRMATION */}
      <AnimatePresence>
        {isResetConfirmOpen && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="bg-white dark:bg-stone-900 rounded-[32px] max-w-sm w-full overflow-hidden shadow-2xl border border-slate-200 dark:border-stone-800"
            >
              <div className="p-8 text-center">
                <div className="w-16 h-16 bg-amber-50 dark:bg-amber-950/30 text-amber-600 dark:text-amber-400 rounded-full flex items-center justify-center mx-auto mb-6 shadow-sm">
                  <ShieldAlert size={32} />
                </div>
                <h3 className="text-xl font-black text-slate-900 dark:text-white uppercase tracking-tight mb-2">Reset Catalog?</h3>
                <p className="text-slate-500 dark:text-stone-400 text-xs font-medium leading-relaxed">
                  Are you sure you want to reset <span className="font-bold text-slate-900 dark:text-white">{selectedDept}</span> designated inventory to the official Sunlight standard starter catalog? 
                  <span className="block mt-2 text-rose-500 font-bold">This will overwrite all current stock levels and custom items for this department.</span>
                </p>
              </div>
              
              <div className="flex border-t border-slate-100 dark:border-stone-800">
                <button 
                  onClick={() => setIsResetConfirmOpen(false)}
                  disabled={isResetting}
                  className="flex-1 py-5 text-slate-500 dark:text-stone-400 text-[10px] font-black uppercase tracking-widest hover:bg-slate-50 dark:hover:bg-stone-800/50 transition-colors border-r border-slate-100 dark:border-stone-800 outline-none"
                >
                  Cancel
                </button>
                <button 
                  onClick={executeResetDefaults}
                  disabled={isResetting}
                  className="flex-1 py-5 text-amber-600 dark:text-amber-400 text-[10px] font-black uppercase tracking-widest hover:bg-amber-50 dark:hover:bg-amber-950/30 transition-colors flex items-center justify-center gap-2 outline-none font-bold"
                >
                  {isResetting ? (
                    <RefreshCw size={14} className="animate-spin" />
                  ) : (
                    <RefreshCw size={14} />
                  )}
                  {isResetting ? 'Resetting...' : 'Reset Now'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default Inventory;
