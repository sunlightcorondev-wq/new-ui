import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { 
  Requisition, 
  RequestStatus, 
  Department, 
  RequisitionItem, 
  InventoryItem, 
  PRForType, 
  RemarkType,
  parseQuantity,
  formatQuantity
} from '../types';
import { 
  Search, 
  Download, 
  Printer, 
  ChevronDown, 
  ChevronRight, 
  Filter, 
  Edit3, 
  Check, 
  X, 
  Trash2, 
  Sparkles, 
  CheckCircle2, 
  AlertTriangle, 
  Calendar, 
  ArrowUpDown, 
  PackageCheck,
  Plus,
  RefreshCw,
  Table as TableIcon,
  Layers,
  FileSpreadsheet,
  Maximize2,
  Minimize2,
  SlidersHorizontal,
  Paperclip,
  Eye,
  EyeOff,
  Minimize,
  Columns,
  GitMerge,
  ArrowRightLeft,
  ArrowDownAZ,
  ArrowRight
} from 'lucide-react';
import { getItemCategory, sortItemsByCategoryAndName, getCategoryBadgeStyle } from '../src/utils/itemCategory';
import { toast } from 'sonner';
import { syncManilaRequestsFromSheet } from '../services/googleSheetsService';
import { googleSignIn, getAccessToken } from '../src/utils/googleAuth';

interface RequisitionSpreadsheetViewProps {
  requisitions: Requisition[];
  onUpdateRequisition: (req: Requisition) => Promise<void> | void;
  onStatusUpdate: (id: string, status: RequestStatus, reason?: string) => void;
  onDeleteRequisition?: (id: string) => void;
  availableDepartments: Department[];
  defaultDept: Department | null;
  isAdmin?: boolean;
  inventory: InventoryItem[];
  onOpenModalEdit: (req: Requisition) => void;
  isMasterEditMode: boolean;
  onToggleMasterEditMode: () => void;
  onOpenCombineModal?: (req1Id?: string, req2Id?: string) => void;
  onOpenTransferModal?: (sourceReqId?: string, itemId?: string, targetReqId?: string) => void;
  onOpenMasterListModal?: () => void;
  onPrintVoucher?: (req: Requisition) => void;
}

export default function RequisitionSpreadsheetView({
  requisitions,
  onUpdateRequisition,
  onStatusUpdate,
  onDeleteRequisition,
  availableDepartments,
  defaultDept,
  isAdmin,
  inventory,
  onOpenModalEdit,
  isMasterEditMode,
  onToggleMasterEditMode,
  onOpenCombineModal,
  onOpenTransferModal,
  onOpenMasterListModal,
  onPrintVoucher
}: RequisitionSpreadsheetViewProps) {
  // Spreadsheet mode: 'requisitions' (1 row per PR) or 'items' (flat line-item table)
  const [sheetMode, setSheetMode] = useState<'requisitions' | 'items'>('requisitions');
  
  // Window Fit & Display Options
  const [isMaximized, setIsMaximized] = useState<boolean>(false);
  const [fitToWindow, setFitToWindow] = useState<boolean>(true);
  const [density, setDensity] = useState<'compact' | 'standard'>('compact');
  const [showAllItemDetails, setShowAllItemDetails] = useState<boolean>(true);
  const [showFilters, setShowFilters] = useState<boolean>(true);

  // Filtering & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState<Department | 'All'>('All');
  const [statusFilter, setStatusFilter] = useState<RequestStatus | 'All'>('All');
  const [prForFilter, setPrForFilter] = useState<PRForType | 'All'>('All');
  
  // Sorting
  const [sortField, setSortField] = useState<string>('date');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');

  // Expanded rows in requisition mode (for nested full-detail view)
  const [expandedRowIds, setExpandedRowIds] = useState<Set<string>>(new Set());

  // In-cell editing
  const [editingCell, setEditingCell] = useState<{
    rowKey: string; // req.id or `${req.id}-${item.id}`
    field: string;
    reqId: string;
    itemId?: string;
  } | null>(null);

  const [draftValue, setDraftValue] = useState<any>('');
  const [isSaving, setIsSaving] = useState(false);

  // Google Sheets sync state
  const [isSyncingSheet, setIsSyncingSheet] = useState(false);
  const [showSheetSyncModal, setShowSheetSyncModal] = useState(false);
  const [sheetIdInput, setSheetIdInput] = useState(() => localStorage.getItem('manila_google_sheet_id') || '');

  // Active cell tracker for formula bar
  const [activeCellInfo, setActiveCellInfo] = useState<string>('Select any cell to inspect or edit directly');

  // Pagination / Infinite Scroll
  const [visibleCount, setVisibleCount] = useState(20);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  // Reset pagination when filters or search change
  useEffect(() => {
    setVisibleCount(20);
  }, [searchQuery, deptFilter, statusFilter, prForFilter]);

  // Selection for bulk actions
  const [selectedReqIds, setSelectedReqIds] = useState<Set<string>>(new Set());

  // Toggle row expansion
  const toggleRowExpansion = (id: string) => {
    setExpandedRowIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  // Expand / Collapse all
  const toggleAllExpansion = () => {
    if (expandedRowIds.size === filteredRequisitions.length) {
      setExpandedRowIds(new Set());
    } else {
      setExpandedRowIds(new Set(filteredRequisitions.map(r => r.id)));
    }
  };

  // Filtered Requisitions
  const filteredRequisitions = useMemo(() => {
    return requisitions.filter(req => {
      // Dept visibility: If master edit mode or admin or deptFilter is 'All', allow user filter.
      if (!isMasterEditMode && !isAdmin && defaultDept && defaultDept !== 'Purchasing' && defaultDept !== 'Admin') {
        if (req.department !== defaultDept) return false;
      }

      if (deptFilter !== 'All' && req.department !== deptFilter) return false;
      if (statusFilter !== 'All' && req.status !== statusFilter) return false;
      if (prForFilter !== 'All') {
        const isWh = req.prFor === 'Warehouse' || req.id.includes('-WH-');
        if (prForFilter === 'Warehouse' && !isWh) return false;
        if (prForFilter === 'Local' && (req.prFor !== 'Local' && isWh)) return false;
        if (prForFilter === 'Manila' && req.prFor !== 'Manila') return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesId = req.id.toLowerCase().includes(q);
        const matchesDept = req.department.toLowerCase().includes(q);
        const matchesRequester = req.requester.toLowerCase().includes(q);
        const matchesDesc = (req.description || '').toLowerCase().includes(q);
        const matchesRemarks = (req.remarks || '').toLowerCase().includes(q);
        const matchesItems = req.items.some(item => 
          item.name.toLowerCase().includes(q) || 
          item.unit.toLowerCase().includes(q)
        );
        return matchesId || matchesDept || matchesRequester || matchesDesc || matchesRemarks || matchesItems;
      }

      return true;
    });
  }, [requisitions, isMasterEditMode, isAdmin, defaultDept, deptFilter, statusFilter, prForFilter, searchQuery]);

  // Sorted Requisitions (all matches)
  const allSortedRequisitions = useMemo(() => {
    return [...filteredRequisitions].sort((a, b) => {
      let valA: any = a[sortField as keyof Requisition];
      let valB: any = b[sortField as keyof Requisition];

      if (sortField === 'date') {
        valA = new Date(a.date).getTime();
        valB = new Date(b.date).getTime();
      } else if (sortField === 'itemsCount') {
        valA = a.items.length;
        valB = b.items.length;
      } else if (typeof valA === 'string') {
        valA = (valA || '').toLowerCase();
        valB = (valB || '').toLowerCase();
      }

      if (valA < valB) return sortDirection === 'asc' ? -1 : 1;
      if (valA > valB) return sortDirection === 'asc' ? 1 : -1;
      return 0;
    });
  }, [filteredRequisitions, sortField, sortDirection]);

  // Paginated Requisitions
  const sortedRequisitions = useMemo(() => {
    return allSortedRequisitions.slice(0, visibleCount);
  }, [allSortedRequisitions, visibleCount]);

  // Flat Line Items for 'items' sheet mode
  const allFlatLineItems = useMemo(() => {
    const rows: {
      req: Requisition;
      item: RequisitionItem;
      itemIndex: number;
    }[] = [];

    allSortedRequisitions.forEach(req => {
      const sortedReqItems = sortItemsByCategoryAndName(req.items, inventory) as RequisitionItem[];
      sortedReqItems.forEach((item, itemIndex) => {
        rows.push({ req, item, itemIndex });
      });
    });

    return rows;
  }, [allSortedRequisitions, inventory]);

  // Paginated Line Items
  const flatLineItems = useMemo(() => {
    return allFlatLineItems.slice(0, visibleCount * 2); // Items usually have more rows, so load more
  }, [allFlatLineItems, visibleCount]);

  // Intersection Observer for Infinite Scroll
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setVisibleCount(prev => prev + 20);
        }
      },
      { threshold: 0.1 }
    );

    if (loadMoreRef.current) {
      observer.observe(loadMoreRef.current);
    }

    return () => {
      if (loadMoreRef.current) {
        observer.unobserve(loadMoreRef.current);
      }
    };
  }, [sheetMode]); // Re-observe if mode changes (since DOM structure might change)

  // Handle Sort Click
  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  // Start Editing a Cell
  const startCellEdit = (
    rowKey: string,
    field: string,
    reqId: string,
    currentValue: any,
    itemId?: string
  ) => {
    setEditingCell({ rowKey, field, reqId, itemId });
    setDraftValue(currentValue);
    setActiveCellInfo(`Editing [${field}] for PR ${reqId}: ${currentValue}`);
  };

  // Cancel Cell Edit
  const cancelCellEdit = () => {
    setEditingCell(null);
    setDraftValue('');
  };

  // Save Cell Edit
  const saveCellEdit = async (val?: any) => {
    if (!editingCell) return;
    const valueToSave = val !== undefined ? val : draftValue;
    const { reqId, field, itemId } = editingCell;
    const req = requisitions.find(r => r.id === reqId);
    if (!req) return;

    setIsSaving(true);
    try {
      let updatedReq: Requisition = { ...req };

      if (field === 'id') {
        const newId = String(valueToSave).trim();
        if (newId) updatedReq.id = newId;
      } else if (field === 'department') {
        updatedReq.department = valueToSave as Department;
      } else if (field === 'requester') {
        updatedReq.requester = String(valueToSave).trim().toUpperCase();
      } else if (field === 'date') {
        const parsed = new Date(valueToSave);
        updatedReq.date = !isNaN(parsed.getTime()) ? parsed.toISOString() : valueToSave;
      } else if (field === 'prFor') {
        updatedReq.prFor = valueToSave as PRForType;
      } else if (field === 'status') {
        updatedReq.status = valueToSave as RequestStatus;
      } else if (field === 'remarks') {
        updatedReq.remarks = valueToSave as RemarkType;
      } else if (field === 'description') {
        updatedReq.description = String(valueToSave).trim();
      } else if (itemId) {
        // Editing item property
        const updatedItems = req.items.map(it => {
          if (it.id === itemId) {
            if (field === 'itemName') return { ...it, name: String(valueToSave).trim() };
            if (field === 'itemQty') {
              const parsed = parseQuantity(valueToSave);
              return { ...it, quantity: Math.max(0.001, parsed || 1) };
            }
            if (field === 'itemUnit') return { ...it, unit: String(valueToSave).trim() };
            if (field === 'itemSoh') return { ...it, soh: Math.max(0, Number(valueToSave) || 0) };
            if (field === 'itemReceived') return { ...it, received: Boolean(valueToSave), completed: Boolean(valueToSave) };
          }
          return it;
        });
        updatedReq.items = updatedItems;
      }

      await onUpdateRequisition(updatedReq);
      toast.success(`Cell saved for PR ${req.id}`);
      setEditingCell(null);
      setDraftValue('');
    } catch (err) {
      toast.error('Failed to update cell');
    } finally {
      setIsSaving(false);
    }
  };

  function InlineEditor({
    initialValue,
    type = 'text',
    options = [],
    onSave,
    onCancel,
    className = ""
  }: {
    initialValue: any;
    type?: 'text' | 'number' | 'select' | 'date';
    options?: { label: string; value: string }[];
    onSave: (val: any) => void;
    onCancel: () => void;
    className?: string;
  }) {
    const inputRef = useRef<HTMLInputElement | HTMLSelectElement>(null);

    return (
      <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
        {type === 'select' ? (
          <select
            ref={inputRef as React.RefObject<HTMLSelectElement>}
            defaultValue={initialValue}
            className={`px-1.5 py-0.5 bg-white dark:bg-stone-950 border border-emerald-500 rounded text-xs font-bold outline-none ${className}`}
            autoFocus
          >
            {options.map(opt => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        ) : (
          <input
            ref={inputRef as React.RefObject<HTMLInputElement>}
            type={type}
            defaultValue={initialValue}
            className={`px-1.5 py-0.5 bg-white dark:bg-stone-950 border border-emerald-500 rounded text-xs font-bold outline-none ${className}`}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                onSave(inputRef.current?.value);
              } else if (e.key === 'Escape') {
                onCancel();
              }
            }}
          />
        )}
        <button
          type="button"
          onClick={() => onSave(inputRef.current?.value)}
          className="p-0.5 text-emerald-600 hover:text-emerald-700 cursor-pointer flex-shrink-0"
          title="Save"
        >
          <Check size={13} />
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="p-0.5 text-stone-400 hover:text-stone-600 cursor-pointer flex-shrink-0"
          title="Cancel"
        >
          <X size={13} />
        </button>
      </div>
    );
  }

  // Toggle single item received for Manila
  const toggleItemReceived = async (req: Requisition, itemId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const updatedItems = req.items.map(it => {
      if (it.id === itemId) {
        const nextReceived = !it.received;
        return {
          ...it,
          received: nextReceived,
          completed: nextReceived,
          receivedAt: nextReceived ? new Date().toISOString() : undefined,
          receivedBy: nextReceived ? (defaultDept || 'Purchasing') : undefined
        };
      }
      return it;
    });

    const updatedReq: Requisition = {
      ...req,
      items: updatedItems
    };

    try {
      await onUpdateRequisition(updatedReq);
      toast.success(`Updated item fulfillment status`);
    } catch (err) {
      toast.error('Failed to update fulfillment');
    }
  };

  // Select all or toggle single row
  const toggleSelectRow = (id: string) => {
    setSelectedReqIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedReqIds.size === filteredRequisitions.length) {
      setSelectedReqIds(new Set());
    } else {
      setSelectedReqIds(new Set(filteredRequisitions.map(r => r.id)));
    }
  };

  // Bulk status update
  const handleBulkStatus = async (status: RequestStatus) => {
    if (selectedReqIds.size === 0) return;
    setIsSaving(true);
    try {
      for (const id of Array.from(selectedReqIds) as string[]) {
        const req = requisitions.find(r => r.id === id);
        if (req) {
          await onUpdateRequisition({ ...req, status });
        }
      }
      toast.success(`Updated ${selectedReqIds.size} requisitions to ${status}`);
      setSelectedReqIds(new Set());
    } catch (err) {
      toast.error('Bulk update encountered an error');
    } finally {
      setIsSaving(false);
    }
  };

  // Export to CSV
  const exportToCSV = () => {
    try {
      let csvContent = '\uFEFF'; // BOM for proper Excel UTF-8 display

      if (sheetMode === 'requisitions') {
        const headers = [
          'PR Number',
          'Date',
          'Department',
          'Requester',
          'PR For',
          'Purpose / Remarks',
          'Status',
          'Items Count',
          'Items Details (Qty, Unit, Name, SOH, Received)',
          'Description',
          'Rejection Reason'
        ];
        csvContent += headers.map(h => `"${h}"`).join(',') + '\n';

        sortedRequisitions.forEach(req => {
          const itemsStr = req.items
            .map(i => `${i.quantity} ${i.unit} ${i.name} [SOH: ${i.soh ?? 0}] ${i.received ? '(Received)' : ''}`)
            .join('; ');

          const row = [
            req.id,
            new Date(req.date).toLocaleString(),
            req.department,
            req.requester,
            req.prFor || 'Local',
            req.remarks,
            req.status,
            req.items.length,
            itemsStr,
            req.description || '',
            req.rejectionReason || ''
          ];
          csvContent += row.map(val => `"${String(val).replace(/"/g, '""')}"`).join(',') + '\n';
        });
      } else {
        const headers = [
          'Line #',
          'PR Number',
          'Date',
          'Department',
          'Requester',
          'PR For',
          'Item Name',
          'Quantity',
          'Unit',
          'SOH',
          'Received (Manila)',
          'Purpose / Category',
          'Status',
          'Description'
        ];
        csvContent += headers.map(h => `"${h}"`).join(',') + '\n';

        flatLineItems.forEach(({ req, item }, index) => {
          const row = [
            index + 1,
            req.id,
            new Date(req.date).toLocaleString(),
            req.department,
            req.requester,
            req.prFor || 'Local',
            item.name,
            item.quantity,
            item.unit,
            item.soh ?? 0,
            item.received ? 'Yes' : 'No',
            req.remarks,
            req.status,
            req.description || ''
          ];
          csvContent += row.map(val => `"${String(val).replace(/"/g, '""')}"`).join(',') + '\n';
        });
      }

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const filename = `Sunlight_Requisitions_${sheetMode}_${new Date().toISOString().slice(0, 10)}.csv`;
      link.setAttribute('href', url);
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast.success(`Exported ${filename} successfully!`);
    } catch (err) {
      toast.error('Failed to export CSV');
    }
  };

  // Print view
  const handlePrint = () => {
    if (onPrintVoucher && filteredRequisitions.length > 0) {
      const selectedId = selectedReqIds.size > 0 
        ? (Array.from(selectedReqIds) as string[])[0] 
        : (expandedRowIds.size > 0 ? (Array.from(expandedRowIds) as string[])[0] : null);
      const target = (selectedId ? filteredRequisitions.find(r => r.id === selectedId) : null) || filteredRequisitions[0];
      if (target) {
        onPrintVoucher(target);
        return;
      }
    }
    window.print();
  };

  // Status badge colors
  const getStatusBadge = (status: RequestStatus) => {
    switch (status) {
      case 'Pending':
        return 'bg-stone-100 text-stone-600 border-stone-200 dark:bg-white/[0.07] dark:text-stone-300 dark:border-white/10';
      case 'For signing':
        return 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/10 dark:text-purple-300 dark:border-purple-500/25';
      case 'In Progress':
        return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/25';
      case 'For Pick Up':
        return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/25';
      case 'Completed':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/25';
      case 'Rejected':
        return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/25';
      case 'For Justification':
        return 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-500/10 dark:text-orange-300 dark:border-orange-500/25';
      default:
        return 'bg-stone-100 text-stone-600 border-stone-200 dark:bg-white/[0.07] dark:text-stone-300 dark:border-white/10';
    }
  };

  // Format compact date & time (e.g. 09/16 02:45 PM)
  const formatCompactDate = (isoString: string) => {
    try {
      const d = new Date(isoString);
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      return `${m}/${day} ${time}`;
    } catch {
      return isoString;
    }
  };

  const isCompact = density === 'compact';
  const cellPadding = isCompact ? 'px-2 py-1.5' : 'px-3 py-2.5';
  const fontSize = isCompact ? 'text-[11px]' : 'text-xs';

  return (
    <div className={isMaximized ? "fixed inset-0 z-[80] bg-stone-100 dark:bg-stone-950 p-2 sm:p-4 overflow-hidden flex flex-col font-sans" : "space-y-2 font-sans w-full"}>
      {/* SPREADSHEET TOOLBAR & FORMULA BAR */}
      <div className={`bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl shadow-xs overflow-hidden flex flex-col ${isMaximized ? "flex-1 h-full" : ""}`}>
        
        {/* Top Control Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 bg-stone-50/60 px-2.5 py-2 dark:border-white/[0.06] dark:bg-white/[0.02] sm:px-3">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
              <FileSpreadsheet size={14} />
              <span>Spreadsheet</span>
            </div>

            {/* Mode Switcher: Requisitions vs Flat Line Items */}
            <div className="flex items-center gap-0.5 rounded-lg bg-stone-200/60 p-0.5 dark:bg-white/[0.05]">
              <button
                id="btn-sheet-mode-requisitions"
                onClick={() => setSheetMode('requisitions')}
                className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-all cursor-pointer ${
                  sheetMode === 'requisitions'
                    ? 'bg-white dark:bg-stone-900 text-stone-950 dark:text-stone-50 shadow-2xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                }`}
                title="1 row per purchase request, with all line items visible in the row"
              >
                PRs Overview ({requisitions.length})
              </button>
              <button
                id="btn-sheet-mode-items"
                onClick={() => setSheetMode('items')}
                className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-all cursor-pointer ${
                  sheetMode === 'items'
                    ? 'bg-white dark:bg-stone-900 text-stone-950 dark:text-stone-50 shadow-2xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                }`}
                title="Every line item listed on its own row with full metadata"
              >
                Itemized Lines ({flatLineItems.length})
              </button>
            </div>

            {/* Window Fit Layout Toggle */}
            <button
              onClick={() => setFitToWindow(!fitToWindow)}
              className={`px-2.5 py-1 text-[11px] font-bold rounded-xl border flex items-center gap-1.5 transition-colors cursor-pointer ${
                fitToWindow
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800'
                  : 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
              }`}
              title={fitToWindow ? "Auto-fit columns to current window width (no horizontal scrolling)" : "Wide columns with horizontal scroll"}
            >
              <Columns size={12} />
              <span>{fitToWindow ? 'Fit Window Width' : 'Scrollable'}</span>
            </button>

            {/* Density Toggle */}
            <button
              onClick={() => setDensity(density === 'compact' ? 'standard' : 'compact')}
              className="px-2 py-1 text-[11px] font-bold rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 transition-colors border border-stone-200 dark:border-stone-700 cursor-pointer"
              title="Toggle row density (Compact / Standard)"
            >
              <span>{density === 'compact' ? 'Compact' : 'Standard'}</span>
            </button>

            {/* Toggle show all item details vs summary in PR mode */}
            {sheetMode === 'requisitions' && (
              <button
                onClick={() => setShowAllItemDetails(!showAllItemDetails)}
                className={`px-2 py-1 text-[11px] font-bold rounded-xl border flex items-center gap-1 transition-colors cursor-pointer ${
                  showAllItemDetails 
                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-800'
                    : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 border-stone-200 dark:border-stone-700'
                }`}
                title="Show all individual items and quantities directly in each row"
              >
                {showAllItemDetails ? <Eye size={12} /> : <EyeOff size={12} />}
                <span>All Item Details</span>
              </button>
            )}

            {/* Filter bar toggle */}
            <button
              onClick={() => setShowFilters(!showFilters)}
              className={`p-1.5 rounded-xl border transition-colors cursor-pointer ${
                showFilters 
                  ? 'bg-stone-200/80 dark:bg-stone-800 text-stone-800 dark:text-stone-200 border-stone-300 dark:border-stone-700'
                  : 'bg-stone-100 dark:bg-stone-900 text-stone-500 border-stone-200 dark:border-stone-800'
              }`}
              title="Toggle search and filters bar"
            >
              <Filter size={13} />
            </button>
          </div>

          {/* Export, Print, Combine, and Full Window Maximize */}
          <div className="flex items-center gap-1.5">
            {isAdmin && onOpenCombineModal && (
              <button
                id="btn-sheet-combine-requests"
                onClick={() => {
                  const selected = Array.from(selectedReqIds) as string[];
                  onOpenCombineModal(selected[0], selected[1]);
                }}
                className="px-2.5 py-1.2 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-900/60 text-amber-900 dark:text-amber-200 text-[11px] font-bold flex items-center gap-1.5 border border-amber-300 dark:border-amber-800 transition-colors shadow-2xs cursor-pointer"
                title="Combine 2 purchase requisitions into one consolidated request"
              >
                <GitMerge size={13} className="text-amber-600 dark:text-amber-400" />
                <span>Combine PRs</span>
              </button>
            )}

            {isAdmin && onOpenTransferModal && (
              <button
                id="btn-sheet-transfer-items"
                onClick={() => {
                  const selected = Array.from(selectedReqIds) as string[];
                  onOpenTransferModal(selected[0]);
                }}
                className="px-2.5 py-1.2 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/40 dark:hover:bg-blue-900/60 text-blue-900 dark:text-blue-200 text-[11px] font-bold flex items-center gap-1.5 border border-blue-300 dark:border-blue-800 transition-colors shadow-2xs cursor-pointer"
                title="Transfer items from one purchase request to another"
              >
                <ArrowRightLeft size={13} className="text-blue-600 dark:text-blue-400" />
                <span>Transfer Items</span>
              </button>
            )}

            {isAdmin && onOpenMasterListModal && (
              <button
                id="btn-sheet-master-items"
                onClick={onOpenMasterListModal}
                className="px-2.5 py-1.2 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-900/60 text-amber-900 dark:text-amber-200 text-[11px] font-bold flex items-center gap-1.5 border border-amber-300 dark:border-amber-800 transition-colors shadow-2xs cursor-pointer"
                title="Open master spreadsheet of all unique items ever requested across requisitions"
              >
                <FileSpreadsheet size={13} className="text-amber-600 dark:text-amber-400" />
                <span>Master Items</span>
              </button>
            )}

            <button
              id="btn-sync-manila-sheet"
              onClick={() => setShowSheetSyncModal(true)}
              className="px-2.5 py-1.2 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/60 text-emerald-900 dark:text-emerald-200 text-[11px] font-bold flex items-center gap-1.5 border border-emerald-300 dark:border-emerald-800 transition-colors shadow-2xs cursor-pointer"
              title="Sync Manila Requisitions Received & Completed status from Google Sheet"
            >
              <RefreshCw size={13} className={`text-emerald-600 dark:text-emerald-400 ${isSyncingSheet ? 'animate-spin' : ''}`} />
              <span>Sync Manila Sheet</span>
            </button>

            <button
              id="btn-sync-manila-sheet"
              onClick={() => setShowSheetSyncModal(true)}
              className="px-2.5 py-1.2 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/60 text-emerald-900 dark:text-emerald-200 text-[11px] font-bold flex items-center gap-1.5 border border-emerald-300 dark:border-emerald-800 transition-colors shadow-2xs cursor-pointer"
              title="Sync Manila Requisitions Received & Completed status from Google Sheet"
            >
              <RefreshCw size={13} className={`text-emerald-600 dark:text-emerald-400 ${isSyncingSheet ? 'animate-spin' : ''}`} />
              <span>Sync Manila Sheet</span>
            </button>

            <button
              id="btn-export-csv"
              onClick={exportToCSV}
              className="px-2.5 py-1.2 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-200 text-[11px] font-bold flex items-center gap-1 border border-stone-300 dark:border-stone-700 transition-colors shadow-2xs cursor-pointer"
              title="Download sheet data as CSV (compatible with Excel and Google Sheets)"
            >
              <Download size={13} className="text-emerald-600 dark:text-emerald-400" />
              <span>CSV</span>
            </button>

            {isAdmin && (
              <button
                onClick={handlePrint}
                className="p-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 border border-stone-300 dark:border-stone-700 transition-colors cursor-pointer"
                title="Print spreadsheet"
              >
                <Printer size={13} />
              </button>
            )}

            {/* Full Window / Maximize Button */}
            <button
              onClick={() => setIsMaximized(!isMaximized)}
              className={`px-2.5 py-1.2 rounded-xl font-bold text-[11px] flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer ${
                isMaximized
                  ? 'bg-amber-500 hover:bg-amber-600 text-stone-950 ring-2 ring-amber-400/50'
                  : 'bg-stone-800 hover:bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-white'
              }`}
              title={isMaximized ? "Exit full-window spreadsheet" : "Maximize spreadsheet to fill full window"}
            >
              {isMaximized ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
              <span>{isMaximized ? 'Exit Full Window' : 'Full Window'}</span>
            </button>
          </div>
        </div>

        {/* Search and Filters Bar (Compact & Responsive) */}
        {showFilters && (
          <div className="p-2 border-b border-stone-200 dark:border-stone-800 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 bg-white dark:bg-stone-900 text-xs">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400" size={13} />
              <input
                type="text"
                placeholder="Search PR, item, requester..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-xl text-xs text-stone-900 dark:text-stone-100 outline-none focus:ring-1 focus:ring-emerald-500"
              />
              {searchQuery && (
                <button 
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            {/* Department Filter */}
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value as any)}
              className="px-2 py-1 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-semibold text-stone-800 dark:text-stone-200 outline-none focus:ring-1 focus:ring-emerald-500"
            >
              <option value="All">All Departments</option>
              {availableDepartments.map(d => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>

            {/* Status Filter */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-2 py-1 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-semibold text-stone-800 dark:text-stone-200 outline-none focus:ring-1 focus:ring-emerald-500"
            >
              <option value="All">All Statuses</option>
              {(['Pending', 'For signing', 'In Progress', 'For Pick Up', 'Completed', 'Rejected', 'For Justification'] as RequestStatus[]).map(st => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>

            {/* PR Destination Filter */}
            <select
              value={prForFilter}
              onChange={(e) => setPrForFilter(e.target.value as any)}
              className="px-2 py-1 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-semibold text-stone-800 dark:text-stone-200 outline-none focus:ring-1 focus:ring-emerald-500"
            >
              <option value="All">All Types (Manila / Local / Warehouse)</option>
              <option value="Local">Local PRs</option>
              <option value="Manila">Manila PRs</option>
              <option value="Warehouse">Warehouse PRs</option>
            </select>
          </div>
        )}

        {/* Formula / Cell Inspector Bar */}
        <div className="px-2.5 py-1.5 bg-stone-100/80 dark:bg-stone-950/80 border-b border-stone-200 dark:border-stone-800 flex items-center gap-2 text-xs text-stone-600 dark:text-stone-400">
          <div className="flex items-center gap-1 font-mono text-[10px] font-bold px-1.5 py-0.5 bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded text-stone-800 dark:text-stone-200">
            <span>fx</span>
          </div>
          <div className="flex-1 truncate font-mono text-[11px] text-stone-700 dark:text-stone-300">
            {activeCellInfo}
          </div>
          <div className="text-[10px] text-stone-500 font-bold uppercase tracking-wider whitespace-nowrap">
            {sheetMode === 'requisitions' ? `${sortedRequisitions.length} PRs` : `${flatLineItems.length} items`}
          </div>
        </div>

        {/* Bulk Action Bar (when rows are selected) */}
        {selectedReqIds.size > 0 && (
          <div className="p-2 bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-800 flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-bold text-amber-950 dark:text-amber-200">
              {selectedReqIds.size} requisition{selectedReqIds.size > 1 ? 's' : ''} selected:
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              {isAdmin && selectedReqIds.size === 2 && onOpenCombineModal && (
                <button
                  id="btn-bulk-combine-selected-two"
                  onClick={() => {
                    const ids = Array.from(selectedReqIds) as string[];
                    onOpenCombineModal(ids[0], ids[1]);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-amber-500 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-stone-950 transition-colors hover:bg-amber-600"
                  title="Combine these 2 selected requisitions into a single order"
                >
                  <GitMerge size={11} />
                  <span>Combine 2 Selected</span>
                </button>
              )}
              <button
                onClick={() => handleBulkStatus('In Progress')}
                className="px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] rounded bg-blue-600 text-white hover:bg-blue-700"
              >
                In Progress
              </button>
              <button
                onClick={() => handleBulkStatus('For Pick Up')}
                className="px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] rounded bg-emerald-600 text-white hover:bg-emerald-700"
              >
                For Pick Up
              </button>
              <button
                onClick={() => handleBulkStatus('Completed')}
                className="px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] rounded bg-stone-700 text-white hover:bg-stone-800"
              >
                Completed
              </button>
              <button
                onClick={() => setSelectedReqIds(new Set())}
                className="px-2 py-0.5 text-[10px] font-bold text-stone-500 hover:text-stone-800 dark:hover:text-stone-200"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {/* SPREADSHEET TABLE CONTAINER */}
        <div className={`overflow-auto flex-1 ${isMaximized ? "h-full" : "max-h-[calc(100vh-270px)] min-h-[380px]"}`}>
          {sheetMode === 'requisitions' ? (
            /* MODE 1: REQUISITIONS OVERVIEW SHEET (SHOWS ALL DETAILS IN WINDOW) */
            <table className={`w-full text-left border-collapse ${fontSize} select-text ${fitToWindow ? 'table-auto' : 'min-w-[1050px]'}`}>
              <thead className="sticky top-0 z-20 border-b border-stone-200 bg-stone-50 text-[10px] font-semibold uppercase tracking-[0.06em] text-stone-500 dark:border-white/[0.07] dark:bg-stone-900 dark:text-stone-400">
                <tr>
                  <th className={`${cellPadding} w-8 text-center border-r border-stone-200 dark:border-stone-800`}>
                    <input
                      type="checkbox"
                      checked={selectedReqIds.size > 0 && selectedReqIds.size === filteredRequisitions.length}
                      onChange={toggleSelectAll}
                      className="rounded border-stone-300 accent-maroon-bg cursor-pointer"
                    />
                  </th>
                  <th className={`${cellPadding} w-9 text-center border-r border-stone-200 dark:border-stone-800 font-mono`}>
                    #
                  </th>
                  <th 
                    onClick={() => handleSort('id')}
                    className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 cursor-pointer hover:bg-stone-200/60 dark:hover:bg-stone-800 whitespace-nowrap`}
                  >
                    <div className="flex items-center gap-1">
                      <span>PR # & For</span>
                      <ArrowUpDown size={11} />
                    </div>
                  </th>
                  <th 
                    onClick={() => handleSort('date')}
                    className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 cursor-pointer hover:bg-stone-200/60 dark:hover:bg-stone-800 whitespace-nowrap`}
                  >
                    <div className="flex items-center gap-1">
                      <span>Date & Dept</span>
                      <ArrowUpDown size={11} />
                    </div>
                  </th>
                  <th 
                    onClick={() => handleSort('requester')}
                    className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 cursor-pointer hover:bg-stone-200/60 dark:hover:bg-stone-800 whitespace-nowrap`}
                  >
                    <div className="flex items-center gap-1">
                      <span>Requester</span>
                      <ArrowUpDown size={11} />
                    </div>
                  </th>
                  <th className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 min-w-[130px]`}>
                    Purpose, Notes & Justification
                  </th>
                  <th className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 min-w-[260px]`}>
                    <div className="flex items-center justify-between">
                      <span>All Items & Fulfillment Details</span>
                      <button
                        onClick={toggleAllExpansion}
                        className="text-[10px] font-bold text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 underline"
                      >
                        {expandedRowIds.size === filteredRequisitions.length ? 'Collapse Rows' : 'Expand Rows'}
                      </button>
                    </div>
                  </th>
                  <th 
                    onClick={() => handleSort('status')}
                    className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 cursor-pointer hover:bg-stone-200/60 dark:hover:bg-stone-800 whitespace-nowrap w-24`}
                  >
                    <div className="flex items-center gap-1">
                      <span>Status</span>
                      <ArrowUpDown size={11} />
                    </div>
                  </th>
                  <th className={`${cellPadding} text-center w-16 whitespace-nowrap`}>
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200 dark:divide-stone-800 bg-white dark:bg-stone-900">
                {sortedRequisitions.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-stone-400 italic">
                      No requisitions match the current criteria.
                    </td>
                  </tr>
                ) : (
                  sortedRequisitions.map((req, idx) => {
                    const isExpanded = expandedRowIds.has(req.id);
                    const isSelected = selectedReqIds.has(req.id);
                    const isManila = req.prFor === 'Manila';
                    const receivedCount = req.items.filter(i => i.received).length;

                    return (
                      <React.Fragment key={req.id}>
                        <tr 
                          onClick={() => setActiveCellInfo(`Row ${idx + 1}: PR ${req.id} | ${req.department} | ${req.requester} | ${req.status} | Items: ${req.items.length}`)}
                          className={`hover:bg-stone-50 dark:hover:bg-stone-800/60 transition-colors ${
                            isSelected ? 'bg-amber-50/50 dark:bg-amber-950/20' : ''
                          }`}
                        >
                          {/* Checkbox */}
                          <td className={`${cellPadding} text-center border-r border-stone-200 dark:border-stone-800 align-top`}>
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleSelectRow(req.id)}
                              className="rounded border-stone-300 accent-maroon-bg cursor-pointer mt-1"
                            />
                          </td>

                          {/* Row Number */}
                          <td className={`${cellPadding} text-center font-mono text-[10px] text-stone-400 border-r border-stone-200 dark:border-stone-800 align-top`}>
                            {idx + 1}
                          </td>

                          {/* PR Number & Destination */}
                          <td className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 align-top`}>
                            <div className="flex flex-col gap-1">
                              <div className="flex items-center gap-1 group relative">
                                <button
                                  onClick={() => toggleRowExpansion(req.id)}
                                  className="p-0.5 hover:bg-stone-200 dark:hover:bg-stone-800 rounded text-stone-400"
                                  title="Toggle nested row details"
                                >
                                  {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                                </button>
                                <span className="text-maroon-bg dark:text-gold-text font-extrabold font-mono whitespace-nowrap">
                                  {req.id}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); startCellEdit(req.id, 'id', req.id, req.id); }}
                                  className="opacity-0 group-hover:opacity-100 text-stone-400 hover:text-amber-600 transition-opacity ml-1 inline-flex items-center cursor-pointer"
                                  title="Edit PR Number"
                                >
                                  <Edit3 size={10} />
                                </button>
                              </div>
                              
                              <div className="flex items-center gap-1">
                                <span className={`px-1.5 py-0.2 rounded text-[11px] font-semibold uppercase tracking-[0.08em] border ${
                                  isManila
                                    ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700'
                                    : 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                                }`}>
                                  {req.prFor || 'Local'}
                                </span>
                                {req.attachment && (
                                  <span title="File attached" className="text-stone-400 hover:text-stone-600">
                                    <Paperclip size={11} />
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* Date & Department */}
                          <td 
                            className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 align-top`}
                            onDoubleClick={() => startCellEdit(req.id, 'department', req.id, req.department)}
                          >
                            <div className="flex flex-col gap-0.5">
                              <span className="font-mono text-[10px] text-stone-500 dark:text-stone-400 whitespace-nowrap">
                                {formatCompactDate(req.date)}
                              </span>
                              
                              {editingCell?.rowKey === req.id && editingCell?.field === 'department' ? (
                                <InlineEditor
                                  initialValue={req.department}
                                  type="select"
                                  options={availableDepartments.map(d => ({ label: d, value: d }))}
                                  onSave={saveCellEdit}
                                  onCancel={cancelCellEdit}
                                />
                              ) : (
                                <div className="flex items-center gap-1 group relative">
                                  <span className="font-bold text-stone-800 dark:text-stone-200 whitespace-nowrap">
                                    {req.department}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); startCellEdit(req.id, 'department', req.id, req.department); }}
                                    className="opacity-0 group-hover:opacity-100 text-stone-400 hover:text-amber-600 transition-opacity ml-1 inline-flex items-center cursor-pointer"
                                    title="Edit Department"
                                  >
                                    <Edit3 size={10} />
                                  </button>
                                </div>
                              )}
                            </div>
                          </td>

                          {/* Requester */}
                          <td 
                            className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 font-bold uppercase text-stone-800 dark:text-stone-200 align-top`}
                            onDoubleClick={() => startCellEdit(req.id, 'requester', req.id, req.requester)}
                          >
                            {editingCell?.rowKey === req.id && editingCell?.field === 'requester' ? (
                              <InlineEditor
                                initialValue={req.requester}
                                onSave={saveCellEdit}
                                onCancel={cancelCellEdit}
                              />
                            ) : (
                              <div className="flex items-center gap-1 group relative">
                                <span className="block truncate" title={req.requester}>
                                  {req.requester}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); startCellEdit(req.id, 'requester', req.id, req.requester); }}
                                  className="opacity-0 group-hover:opacity-100 text-stone-400 hover:text-amber-600 transition-opacity ml-1 inline-flex items-center cursor-pointer"
                                  title="Edit Requester"
                                >
                                  <Edit3 size={10} />
                                </button>
                              </div>
                            )}
                          </td>

                          {/* Purpose, Notes & Justification (ALL details visible) */}
                          <td 
                            className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 align-top`}
                            onDoubleClick={() => startCellEdit(req.id, 'remarks', req.id, req.remarks || 'Stock Replenishment')}
                          >
                            {editingCell?.rowKey === req.id && editingCell?.field === 'remarks' ? (
                              <InlineEditor
                                initialValue={req.remarks}
                                type="select"
                                options={[
                                  { label: 'Stock Replenishment', value: 'Stock Replenishment' },
                                  { label: 'Urgent', value: 'Urgent' },
                                  { label: 'Event Stock', value: 'Event Stock' },
                                  { label: 'New/Replacement Item', value: 'New/Replacement Item' },
                                  { label: 'Payment', value: 'Payment' }
                                ]}
                                onSave={saveCellEdit}
                                onCancel={cancelCellEdit}
                              />
                            ) : (
                              <div className="space-y-1 group relative">
                                <div className="flex items-center gap-1 flex-wrap">
                                  <span className={`px-1.5 py-0.2 rounded text-[11px] font-semibold uppercase tracking-[0.08em] ${
                                    req.remarks === 'Urgent' 
                                      ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300 font-bold'
                                      : req.remarks === 'Payment'
                                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-bold'
                                      : 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300'
                                  }`}>
                                    {req.remarks}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); startCellEdit(req.id, 'remarks', req.id, req.remarks); }}
                                    className="opacity-0 group-hover:opacity-100 text-stone-400 hover:text-amber-600 transition-opacity ml-1 inline-flex items-center cursor-pointer"
                                    title="Edit Remarks"
                                  >
                                    <Edit3 size={10} />
                                  </button>
                                  {req.eventDate && (
                                    <span className="text-[10px] font-mono text-amber-700 dark:text-gold-text">
                                      📅 {req.eventDate}
                                    </span>
                                  )}
                                </div>

                                {req.description && (
                                  <p className="text-[10px] text-stone-600 dark:text-stone-400 break-words leading-tight" title={req.description}>
                                    {req.description}
                                  </p>
                                )}

                                {req.rejectionReason && (
                                  <p className="text-[10px] text-red-600 dark:text-red-400 font-semibold bg-red-50 dark:bg-red-950/40 px-1.5 py-0.5 rounded border border-red-200 dark:border-red-900">
                                    Reason: {req.rejectionReason}
                                  </p>
                                )}
                              </div>
                            )}
                          </td>

                          {/* ALL Items & Line Item Details (NO TRUNCATION!) */}
                          <td className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 align-top`}>
                            {showAllItemDetails ? (
                              <div className="space-y-1">
                                {(sortItemsByCategoryAndName(req.items, inventory) as RequisitionItem[]).map((item, itemIdx) => {
                                  const itemCat = getItemCategory(item, inventory);
                                  const catStyle = getCategoryBadgeStyle(itemCat);

                                  return (
                                  <div 
                                    key={item.id || itemIdx}
                                    className="flex items-center justify-between gap-1.5 bg-stone-50 dark:bg-stone-800/60 px-2 py-1 rounded text-[11px] border border-stone-200/70 dark:border-stone-700/60"
                                  >
                                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                      {editingCell?.rowKey === `${req.id}-${item.id}` && editingCell?.field === 'itemQty' ? (
                                        <InlineEditor
                                          initialValue={item.quantity}
                                          onSave={saveCellEdit}
                                          onCancel={cancelCellEdit}
                                        />
                                      ) : (
                                        <div className="flex items-center gap-1 group relative">
                                          <span 
                                            className="font-mono font-extrabold text-maroon-bg dark:text-gold-text whitespace-nowrap cursor-pointer hover:underline"
                                            title="Double-click to edit quantity"
                                            onDoubleClick={() => startCellEdit(`${req.id}-${item.id}`, 'itemQty', req.id, item.quantity, item.id)}
                                          >
                                            {item.quantity} {item.unit}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={(e) => { e.stopPropagation(); startCellEdit(`${req.id}-${item.id}`, 'itemQty', req.id, item.quantity, item.id); }}
                                            className="opacity-0 group-hover:opacity-100 text-stone-400 hover:text-amber-600 transition-opacity ml-1 inline-flex items-center cursor-pointer"
                                            title="Edit Quantity"
                                          >
                                            <Edit3 size={10} />
                                          </button>
                                        </div>
                                      )}
                                      <span className={`px-1 py-0.2 rounded text-[11px] font-semibold uppercase tracking-[0.08em] border flex items-center gap-0.5 flex-shrink-0 ${catStyle.badgeClass}`}>
                                        <span className={`w-1 h-1 rounded-full ${catStyle.dotClass}`} />
                                        {itemCat}
                                      </span>
                                      {editingCell?.rowKey === `${req.id}-${item.id}` && editingCell?.field === 'itemName' ? (
                                        <InlineEditor
                                          initialValue={item.name}
                                          onSave={saveCellEdit}
                                          onCancel={cancelCellEdit}
                                          className="w-32"
                                        />
                                      ) : (
                                        <div className="flex items-center gap-1 group relative min-w-0 flex-1">
                                          <span className="font-semibold text-stone-900 dark:text-stone-100 truncate" title={item.name}>
                                            {item.name}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={(e) => { e.stopPropagation(); startCellEdit(`${req.id}-${item.id}`, 'itemName', req.id, item.name, item.id); }}
                                            className="opacity-0 group-hover:opacity-100 text-stone-400 hover:text-amber-600 transition-opacity ml-1 inline-flex items-center cursor-pointer flex-shrink-0"
                                            title="Edit Item Name"
                                          >
                                            <Edit3 size={10} />
                                          </button>
                                        </div>
                                      )}
                                    </div>

                                    <div className="flex items-center gap-1.5 flex-shrink-0 text-[10px]">
                                      {item.soh !== undefined && (
                                        <span className="text-stone-400 font-mono" title="Stock on Hand">
                                          SOH: {item.soh}
                                        </span>
                                      )}

                                      {isManila && (
                                        <button
                                          type="button"
                                          onClick={(e) => toggleItemReceived(req, item.id, e)}
                                          className={`px-1.5 py-0.2 rounded text-[11px] font-semibold uppercase tracking-[0.08em] flex items-center gap-0.5 transition-colors cursor-pointer ${
                                            item.received 
                                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' 
                                              : 'bg-stone-200 dark:bg-stone-700 text-stone-600 dark:text-stone-300 hover:bg-emerald-100 hover:text-emerald-800'
                                          }`}
                                          title="Click to toggle received status"
                                        >
                                          {item.received ? <Check size={10} /> : null}
                                          <span>{item.received ? 'Rcvd' : 'Pending'}</span>
                                        </button>
                                      )}

                                      {isAdmin && onOpenTransferModal && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            onOpenTransferModal(req.id, item.id);
                                          }}
                                          className="p-1 rounded text-stone-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                                          title={`Transfer "${item.name}" to another request`}
                                        >
                                          <ArrowRightLeft size={10} />
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                              </div>
                            ) : (
                              /* Summary mode when item details toggled off */
                              <div className="flex items-center gap-2">
                                <span className="font-bold px-1.5 py-0.2 rounded bg-stone-100 dark:bg-stone-800 text-[10px]">
                                  {req.items.length} item{req.items.length > 1 ? 's' : ''}
                                </span>
                                {isManila && (
                                  <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                                    receivedCount === req.items.length
                                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                  }`}>
                                    {receivedCount}/{req.items.length} Rcvd
                                  </span>
                                )}
                                <span className="text-stone-600 dark:text-stone-400 text-[10px] truncate">
                                  {req.items.map(i => `${i.quantity}x ${i.name}`).join(', ')}
                                </span>
                              </div>
                            )}
                          </td>

                          {/* Status */}
                          <td 
                            className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 whitespace-nowrap align-top`}
                            onDoubleClick={() => startCellEdit(req.id, 'status', req.id, req.status)}
                          >
                            {editingCell?.rowKey === req.id && editingCell?.field === 'status' ? (
                              <InlineEditor
                                initialValue={req.status}
                                type="select"
                                options={(['Pending', 'For signing', 'In Progress', 'For Pick Up', 'Completed', 'Rejected', 'For Justification'] as RequestStatus[]).map(st => ({ label: st, value: st }))}
                                onSave={saveCellEdit}
                                onCancel={cancelCellEdit}
                              />
                            ) : (
                              <div className="flex items-center gap-1 group relative">
                                <span className={`flex-1 rounded-md border px-2 py-0.5 text-center text-[10px] font-semibold uppercase tracking-wide ${getStatusBadge(req.status)}`}>
                                  {req.status}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); startCellEdit(req.id, 'status', req.id, req.status); }}
                                  className="opacity-0 group-hover:opacity-100 text-stone-400 hover:text-amber-600 transition-opacity ml-1 inline-flex items-center cursor-pointer"
                                  title="Edit Status"
                                >
                                  <Edit3 size={10} />
                                </button>
                              </div>
                            )}
                          </td>

                          {/* Actions */}
                          <td className={`${cellPadding} text-center whitespace-nowrap align-top`}>
                            <div className="flex flex-col gap-1 items-center justify-center">
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  onClick={() => onOpenModalEdit(req)}
                                  className="px-1.5 py-0.5 text-[10px] font-extrabold uppercase rounded bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-800 hover:bg-amber-100 transition-colors"
                                  title="Edit any detail for this requisition"
                                >
                                  Edit
                                </button>
                                {isAdmin && onPrintVoucher && (
                                  <button
                                    onClick={() => onPrintVoucher(req)}
                                    className="px-1.5 py-0.5 text-[10px] font-extrabold uppercase rounded bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-700 hover:border-amber-400 hover:text-amber-600 dark:hover:text-amber-400 transition-colors flex items-center gap-0.5 cursor-pointer"
                                    title="Print Official Hotel Voucher"
                                  >
                                    <Printer size={9} className="text-amber-500" />
                                    <span>Print</span>
                                  </button>
                                )}
                                {isAdmin && onOpenCombineModal && (
                                  <button
                                    onClick={() => onOpenCombineModal(req.id)}
                                    className="px-1.5 py-0.5 text-[10px] font-extrabold uppercase rounded bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-700 hover:border-amber-400 hover:text-amber-600 dark:hover:text-amber-400 transition-colors flex items-center gap-0.5"
                                    title="Combine this requisition with another request"
                                  >
                                    <GitMerge size={9} className="text-amber-500" />
                                    <span>Combine</span>
                                  </button>
                                )}
                                {isAdmin && onOpenTransferModal && (
                                  <button
                                    onClick={() => onOpenTransferModal(req.id)}
                                    className="px-1.5 py-0.5 text-[10px] font-extrabold uppercase rounded bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-700 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors flex items-center gap-0.5"
                                    title="Transfer items from this request to another"
                                  >
                                    <ArrowRightLeft size={9} className="text-blue-500" />
                                    <span>Transfer</span>
                                  </button>
                                )}
                                {isAdmin && onDeleteRequisition && (
                                  <button
                                    onClick={() => onDeleteRequisition(req.id)}
                                    className="p-1 text-stone-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded"
                                    title="Delete Requisition"
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                )}
                              </div>

                              {/* Quick Workflow Action Button */}
                              {isAdmin && (() => {
                                const getNextStatus = (r: Requisition): RequestStatus | null => {
                                  if (r.prFor === 'Manila') {
                                    if (r.status === 'Pending') return 'For signing';
                                    if (r.status === 'For signing') return 'In Progress';
                                    if (r.status === 'In Progress') return 'Completed';
                                    return null;
                                  }
                                  const nextMap: Record<RequestStatus, RequestStatus | null> = {
                                    'Pending': 'For signing',
                                    'For signing': 'In Progress',
                                    'In Progress': 'For Pick Up',
                                    'For Pick Up': 'Completed',
                                    'Completed': null,
                                    'Rejected': 'Pending',
                                    'For Justification': 'Pending'
                                  };
                                  return nextMap[r.status] || null;
                                };

                                const next = getNextStatus(req);
                                if (!next) return null;

                                const isWH = req.id.includes('-WH-');
                                const isRelease = isWH && (next === 'For Pick Up' || next === 'Completed');

                                return (
                                  <button
                                    onClick={(e) => { e.stopPropagation(); onStatusUpdate(req.id, next); }}
                                    className={`w-full py-1 rounded text-[10px] font-extrabold uppercase tracking-tighter flex items-center justify-center gap-1 border shadow-xs active:scale-95 transition-all ${
                                      isRelease
                                        ? 'bg-blue-600 text-white border-blue-700 hover:bg-blue-700'
                                        : 'bg-stone-800 text-gold-text border-stone-700 hover:bg-black'
                                    }`}
                                  >
                                    {isRelease ? 'RELEASE STOCK' : `Process to ${next}`}
                                    <ArrowRight size={10} />
                                  </button>
                                );
                              })()}
                            </div>
                          </td>
                        </tr>

                        {/* SUB-TABLE: EXPANDED DETAILED LINE ITEMS SPREADSHEET */}
                        {isExpanded && (
                          <tr className="bg-stone-50/90 dark:bg-stone-950/90">
                            <td colSpan={9} className="p-2.5 border-b border-stone-200 dark:border-stone-800 pl-8 sm:pl-12">
                              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-2.5 shadow-2xs space-y-2">
                                <div className="flex items-center justify-between text-xs font-bold text-stone-700 dark:text-stone-300 border-b border-stone-100 dark:border-stone-800 pb-1.5">
                                  <span className="flex items-center gap-1.5 uppercase tracking-wider text-[10px] text-stone-400">
                                    <Layers size={12} /> Complete Breakdown for PR {req.id} ({req.department})
                                  </span>
                                  <div className="flex items-center gap-3">
                                    {isAdmin && onPrintVoucher && (
                                      <button
                                        onClick={() => onPrintVoucher(req)}
                                        className="text-[10px] font-extrabold text-amber-700 dark:text-gold-text hover:underline flex items-center gap-1 cursor-pointer"
                                      >
                                        <Printer size={11} /> Print Voucher
                                      </button>
                                    )}
                                    <button
                                      onClick={() => onOpenModalEdit(req)}
                                      className="text-[10px] font-extrabold text-amber-700 dark:text-gold-text hover:underline flex items-center gap-1"
                                    >
                                      <Edit3 size={11} /> Edit in Full Modal
                                    </button>
                                  </div>
                                </div>

                                <table className="w-full text-left text-xs border-collapse">
                                  <thead className="text-[10px] font-extrabold uppercase text-stone-400 border-b border-stone-200 dark:border-stone-800">
                                    <tr>
                                      <th className="py-1 px-2">#</th>
                                      <th className="py-1 px-2">Item Description</th>
                                      <th className="py-1 px-2">Quantity</th>
                                      <th className="py-1 px-2">Unit</th>
                                      <th className="py-1 px-2">SOH</th>
                                      <th className="py-1 px-2">Source</th>
                                      {isManila && <th className="py-1 px-2">Manila Fulfillment</th>}
                                      <th className="py-1 px-2 text-center">Action</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800/60">
                                    {(sortItemsByCategoryAndName(req.items, inventory) as RequisitionItem[]).map((item, itemIdx) => {
                                      const isEditingQty = editingCell?.rowKey === `${req.id}-${item.id}` && editingCell?.field === 'itemQty';
                                      const itemCat = getItemCategory(item, inventory);
                                      const catStyle = getCategoryBadgeStyle(itemCat);

                                      return (
                                        <tr key={item.id || itemIdx} className="hover:bg-stone-50 dark:hover:bg-stone-800/40">
                                          <td className="py-1 px-2 font-mono text-[10px] text-stone-400">{itemIdx + 1}</td>
                                          <td className="py-1 px-2">
                                            {editingCell?.rowKey === `${req.id}-${item.id}` && editingCell?.field === 'itemName' ? (
                                              <InlineEditor
                                                initialValue={item.name}
                                                onSave={saveCellEdit}
                                                onCancel={cancelCellEdit}
                                                className="w-full"
                                              />
                                            ) : (
                                              <div className="flex items-center gap-1.5 flex-wrap group relative">
                                                <span className="font-bold text-stone-900 dark:text-stone-100">{item.name}</span>
                                                <button
                                                  type="button"
                                                  onClick={(e) => { e.stopPropagation(); startCellEdit(`${req.id}-${item.id}`, 'itemName', req.id, item.name, item.id); }}
                                                  className="opacity-0 group-hover:opacity-100 text-stone-400 hover:text-amber-600 transition-opacity ml-1 inline-flex items-center cursor-pointer"
                                                  title="Edit Item Name"
                                                >
                                                  <Edit3 size={10} />
                                                </button>
                                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold uppercase border flex items-center gap-0.5 ${catStyle.badgeClass}`}>
                                                  <span className={`w-1 h-1 rounded-full ${catStyle.dotClass}`} />
                                                  {itemCat}
                                                </span>
                                              </div>
                                            )}
                                          </td>
                                          
                                          {/* Quantity cell */}
                                          <td 
                                            className="py-1 px-2 font-mono font-bold text-maroon-bg dark:text-gold-text"
                                            onDoubleClick={() => startCellEdit(`${req.id}-${item.id}`, 'itemQty', req.id, item.quantity, item.id)}
                                          >
                                            {isEditingQty ? (
                                              <InlineEditor
                                                initialValue={item.quantity}
                                                onSave={saveCellEdit}
                                                onCancel={cancelCellEdit}
                                              />
                                            ) : (
                                              <div className="flex items-center gap-1 group relative">
                                                <span title="Double-click to edit quantity">{item.quantity}</span>
                                                <button
                                                  type="button"
                                                  onClick={(e) => { e.stopPropagation(); startCellEdit(`${req.id}-${item.id}`, 'itemQty', req.id, item.quantity, item.id); }}
                                                  className="opacity-0 group-hover:opacity-100 text-stone-400 hover:text-amber-600 transition-opacity ml-1 inline-flex items-center cursor-pointer"
                                                  title="Edit Quantity"
                                                >
                                                  <Edit3 size={10} />
                                                </button>
                                              </div>
                                            )}
                                          </td>

                                          <td 
                                            className="py-1 px-2 text-stone-600 dark:text-stone-400 uppercase text-[10px]"
                                            onDoubleClick={() => startCellEdit(`${req.id}-${item.id}`, 'itemUnit', req.id, item.unit, item.id)}
                                          >
                                            {editingCell?.rowKey === `${req.id}-${item.id}` && editingCell?.field === 'itemUnit' ? (
                                              <InlineEditor
                                                initialValue={item.unit}
                                                onSave={saveCellEdit}
                                                onCancel={cancelCellEdit}
                                                className="w-16 uppercase"
                                              />
                                            ) : (
                                              <div className="flex items-center gap-1 group relative">
                                                <span>{item.unit}</span>
                                                <button
                                                  type="button"
                                                  onClick={(e) => { e.stopPropagation(); startCellEdit(`${req.id}-${item.id}`, 'itemUnit', req.id, item.unit, item.id); }}
                                                  className="opacity-0 group-hover:opacity-100 text-stone-400 hover:text-amber-600 transition-opacity ml-1 inline-flex items-center cursor-pointer"
                                                  title="Edit Unit"
                                                >
                                                  <Edit3 size={10} />
                                                </button>
                                              </div>
                                            )}
                                          </td>
                                          <td 
                                            className="py-1 px-2 font-mono text-stone-500"
                                            onDoubleClick={() => startCellEdit(`${req.id}-${item.id}`, 'itemSoh', req.id, item.soh ?? 0, item.id)}
                                          >
                                            {editingCell?.rowKey === `${req.id}-${item.id}` && editingCell?.field === 'itemSoh' ? (
                                              <InlineEditor
                                                initialValue={item.soh ?? 0}
                                                type="number"
                                                onSave={saveCellEdit}
                                                onCancel={cancelCellEdit}
                                                className="w-16"
                                              />
                                            ) : (
                                              <div className="flex items-center gap-1 group relative">
                                                <span>{item.soh ?? 0}</span>
                                                <button
                                                  type="button"
                                                  onClick={(e) => { e.stopPropagation(); startCellEdit(`${req.id}-${item.id}`, 'itemSoh', req.id, item.soh ?? 0, item.id); }}
                                                  className="opacity-0 group-hover:opacity-100 text-stone-400 hover:text-amber-600 transition-opacity ml-1 inline-flex items-center cursor-pointer"
                                                  title="Edit SOH"
                                                >
                                                  <Edit3 size={10} />
                                                </button>
                                              </div>
                                            )}
                                          </td>
                                          <td className="py-1 px-2 text-stone-600 dark:text-stone-400">
                                            {(() => {
                                              const isZeroStock = item.soh !== undefined ? Number(item.soh) <= 0 : (item.availableStock !== undefined ? Number(item.availableStock) <= 0 : false);
                                              return (isManila || isZeroStock) ? 'Purchase' : (item.source || 'Purchase');
                                            })()}
                                          </td>
                                          
                                          {/* Manila Fulfillment Checkbox */}
                                          {isManila && (
                                            <td className="py-1 px-2">
                                              <button
                                                onClick={(e) => toggleItemReceived(req, item.id, e)}
                                                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-[0.08em] flex items-center gap-1 transition-all border ${
                                                  item.received
                                                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                                                    : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 border-stone-300 dark:border-stone-700 hover:border-emerald-500'
                                                }`}
                                              >
                                                <PackageCheck size={11} className={item.received ? 'text-emerald-600' : 'text-stone-400'} />
                                                <span>{item.received ? 'Received' : 'Pending Receipt'}</span>
                                              </button>
                                            </td>
                                          )}

                                          <td className="py-1 px-2 text-center">
                                            <button
                                              onClick={() => onOpenModalEdit(req)}
                                              className="text-[10px] font-bold text-stone-500 hover:text-amber-700"
                                            >
                                              Edit
                                            </button>
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : (
            /* MODE 2: DETAILED FLAT LINE-ITEM SPREADSHEET (ALL DETAILS) */
            <table className={`w-full text-left border-collapse ${fontSize} select-text ${fitToWindow ? 'table-auto' : 'min-w-[1100px]'}`}>
              <thead className="sticky top-0 z-20 border-b border-stone-200 bg-stone-50 text-[10px] font-semibold uppercase tracking-[0.06em] text-stone-500 dark:border-white/[0.07] dark:bg-stone-900 dark:text-stone-400">
                <tr>
                  <th className={`${cellPadding} w-8 text-center border-r border-stone-200 dark:border-stone-800 font-mono`}>#</th>
                  <th className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 whitespace-nowrap`}>PR #</th>
                  <th className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 whitespace-nowrap`}>Date</th>
                  <th className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 whitespace-nowrap`}>Dept</th>
                  <th className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 whitespace-nowrap`}>Requester</th>
                  <th className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 whitespace-nowrap`}>Destination</th>
                  <th className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 min-w-[160px]`}>Item Description</th>
                  <th className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 text-right whitespace-nowrap`}>Qty</th>
                  <th className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 whitespace-nowrap`}>Unit</th>
                  <th className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 text-right whitespace-nowrap`}>SOH</th>
                  <th className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 text-center whitespace-nowrap`}>Manila Status</th>
                  <th className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 min-w-[130px]`}>Purpose & Notes</th>
                  <th className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 whitespace-nowrap w-24`}>Status</th>
                  <th className={`${cellPadding} text-center whitespace-nowrap w-16`}>Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200 dark:divide-stone-800 bg-white dark:bg-stone-900">
                {flatLineItems.length === 0 ? (
                  <tr>
                    <td colSpan={14} className="p-8 text-center text-stone-400 italic">
                      No line items match the current filters.
                    </td>
                  </tr>
                ) : (
                  flatLineItems.map(({ req, item, itemIndex }, index) => {
                    const rowKey = `${req.id}-${item.id}`;
                    const isManila = req.prFor === 'Manila';

                    return (
                      <tr 
                        key={`${req.id}-${item.id}-${index}`}
                        onClick={() => setActiveCellInfo(`Line Item ${index + 1}: ${item.name} (${item.quantity} ${item.unit}) in PR ${req.id} [${req.department}]`)}
                        className="hover:bg-stone-50 dark:hover:bg-stone-800/60 transition-colors"
                      >
                        <td className={`${cellPadding} text-center font-mono text-[10px] text-stone-400 border-r border-stone-200 dark:border-stone-800`}>
                          {index + 1}
                        </td>
                        <td 
                          className={`${cellPadding} font-bold font-mono text-maroon-bg dark:text-gold-text border-r border-stone-200 dark:border-stone-800 whitespace-nowrap`}
                          onDoubleClick={() => startCellEdit(req.id, 'id', req.id, req.id)}
                        >
                          {editingCell?.rowKey === req.id && editingCell?.field === 'id' ? (
                            <InlineEditor
                              initialValue={req.id}
                              onSave={saveCellEdit}
                              onCancel={cancelCellEdit}
                              className="w-24 uppercase"
                            />
                          ) : (
                            <div className="flex items-center gap-1 group relative">
                              <span>{req.id}</span>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); startCellEdit(req.id, 'id', req.id, req.id); }}
                                className="opacity-0 group-hover:opacity-100 text-stone-400 hover:text-amber-600 transition-opacity ml-1 inline-flex items-center cursor-pointer"
                                title="Edit PR Number"
                              >
                                <Edit3 size={10} />
                              </button>
                            </div>
                          )}
                        </td>
                        <td className={`${cellPadding} font-mono text-[10px] border-r border-stone-200 dark:border-stone-800 whitespace-nowrap text-stone-500`}>
                          {formatCompactDate(req.date)}
                        </td>
                        <td 
                          className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 whitespace-nowrap font-semibold`}
                          onDoubleClick={() => startCellEdit(req.id, 'department', req.id, req.department)}
                        >
                          {editingCell?.rowKey === req.id && editingCell?.field === 'department' ? (
                            <InlineEditor
                              initialValue={req.department}
                              type="select"
                              options={availableDepartments.map(d => ({ label: d, value: d }))}
                              onSave={saveCellEdit}
                              onCancel={cancelCellEdit}
                            />
                          ) : (
                            <div className="flex items-center gap-1 group relative">
                              <span>{req.department}</span>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); startCellEdit(req.id, 'department', req.id, req.department); }}
                                className="opacity-0 group-hover:opacity-100 text-stone-400 hover:text-amber-600 transition-opacity ml-1 inline-flex items-center cursor-pointer"
                                title="Edit Department"
                              >
                                <Edit3 size={10} />
                              </button>
                            </div>
                          )}
                        </td>
                        <td 
                          className={`${cellPadding} font-bold border-r border-stone-200 dark:border-stone-800 uppercase whitespace-nowrap`}
                          onDoubleClick={() => startCellEdit(req.id, 'requester', req.id, req.requester)}
                        >
                          {editingCell?.rowKey === req.id && editingCell?.field === 'requester' ? (
                            <InlineEditor
                              initialValue={req.requester}
                              onSave={saveCellEdit}
                              onCancel={cancelCellEdit}
                              className="uppercase w-24"
                            />
                          ) : (
                            <div className="flex items-center gap-1 group relative">
                              <span>{req.requester}</span>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); startCellEdit(req.id, 'requester', req.id, req.requester); }}
                                className="opacity-0 group-hover:opacity-100 text-stone-400 hover:text-amber-600 transition-opacity ml-1 inline-flex items-center cursor-pointer"
                                title="Edit Requester"
                              >
                                <Edit3 size={10} />
                              </button>
                            </div>
                          )}
                        </td>
                        <td className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 whitespace-nowrap`}>
                          <span className={`px-1.5 py-0.2 rounded text-[10px] font-extrabold uppercase border ${
                            isManila
                              ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border-amber-300'
                              : 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200'
                          }`}>
                            {req.prFor || 'Local'}
                          </span>
                        </td>
                        <td 
                          className={`${cellPadding} font-bold text-stone-900 dark:text-stone-100 border-r border-stone-200 dark:border-stone-800`}
                          onDoubleClick={() => startCellEdit(rowKey, 'itemName', req.id, item.name, item.id)}
                        >
                          {editingCell?.rowKey === rowKey && editingCell?.field === 'itemName' ? (
                            <InlineEditor
                              initialValue={item.name}
                              onSave={saveCellEdit}
                              onCancel={cancelCellEdit}
                              className="w-full"
                            />
                          ) : (
                            <div className="flex items-center gap-1 group relative">
                              <span>{item.name}</span>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); startCellEdit(rowKey, 'itemName', req.id, item.name, item.id); }}
                                className="opacity-0 group-hover:opacity-100 text-stone-400 hover:text-amber-600 transition-opacity ml-1 inline-flex items-center cursor-pointer"
                                title="Edit Item Name"
                              >
                                <Edit3 size={10} />
                              </button>
                            </div>
                          )}
                        </td>
                        <td 
                          className={`${cellPadding} text-right font-mono font-bold text-maroon-bg dark:text-gold-text border-r border-stone-200 dark:border-stone-800`}
                          onDoubleClick={() => startCellEdit(rowKey, 'itemQty', req.id, item.quantity, item.id)}
                        >
                          {editingCell?.rowKey === rowKey && editingCell?.field === 'itemQty' ? (
                            <InlineEditor
                              initialValue={item.quantity}
                              onSave={saveCellEdit}
                              onCancel={cancelCellEdit}
                            />
                          ) : (
                            <div className="flex items-center justify-end gap-1 group relative">
                              <span title="Double-click to edit quantity">{item.quantity}</span>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); startCellEdit(rowKey, 'itemQty', req.id, item.quantity, item.id); }}
                                className="opacity-0 group-hover:opacity-100 text-stone-400 hover:text-amber-600 transition-opacity ml-1 inline-flex items-center cursor-pointer"
                                title="Edit Quantity"
                              >
                                <Edit3 size={10} />
                              </button>
                            </div>
                          )}
                        </td>
                        <td 
                          className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 uppercase text-[10px] text-stone-500 whitespace-nowrap`}
                          onDoubleClick={() => startCellEdit(rowKey, 'itemUnit', req.id, item.unit, item.id)}
                        >
                          {editingCell?.rowKey === rowKey && editingCell?.field === 'itemUnit' ? (
                            <InlineEditor
                              initialValue={item.unit}
                              onSave={saveCellEdit}
                              onCancel={cancelCellEdit}
                              className="w-16 uppercase"
                            />
                          ) : (
                            <div className="flex items-center gap-1 group relative">
                              <span>{item.unit}</span>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); startCellEdit(rowKey, 'itemUnit', req.id, item.unit, item.id); }}
                                className="opacity-0 group-hover:opacity-100 text-stone-400 hover:text-amber-600 transition-opacity ml-1 inline-flex items-center cursor-pointer"
                                title="Edit Unit"
                              >
                                <Edit3 size={10} />
                              </button>
                            </div>
                          )}
                        </td>
                        <td 
                          className={`${cellPadding} text-right font-mono text-stone-500 border-r border-stone-200 dark:border-stone-800 whitespace-nowrap`}
                          onDoubleClick={() => startCellEdit(rowKey, 'itemSoh', req.id, item.soh ?? 0, item.id)}
                        >
                          {editingCell?.rowKey === rowKey && editingCell?.field === 'itemSoh' ? (
                            <InlineEditor
                              initialValue={item.soh ?? 0}
                              type="number"
                              onSave={saveCellEdit}
                              onCancel={cancelCellEdit}
                              className="w-16"
                            />
                          ) : (
                            <div className="flex items-center justify-end gap-1 group relative">
                              <span>{item.soh ?? 0}</span>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); startCellEdit(rowKey, 'itemSoh', req.id, item.soh ?? 0, item.id); }}
                                className="opacity-0 group-hover:opacity-100 text-stone-400 hover:text-amber-600 transition-opacity ml-1 inline-flex items-center cursor-pointer"
                                title="Edit SOH"
                              >
                                <Edit3 size={10} />
                              </button>
                            </div>
                          )}
                        </td>
                        <td className={`${cellPadding} text-center border-r border-stone-200 dark:border-stone-800 whitespace-nowrap`}>
                          {isManila ? (
                            <button
                              onClick={() => toggleItemReceived(req, item.id)}
                              className={`px-1.5 py-0.2 rounded text-[11px] font-semibold uppercase tracking-[0.08em] inline-flex items-center gap-1 border cursor-pointer ${
                                item.received
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-300'
                                  : 'bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-400 border-stone-300 hover:border-emerald-500'
                              }`}
                            >
                              <PackageCheck size={10} className={item.received ? 'text-emerald-600' : 'text-stone-400'} />
                              <span>{item.received ? 'Received' : 'Pending'}</span>
                            </button>
                          ) : (
                            <span className="text-stone-400 text-[10px]">—</span>
                          )}
                        </td>
                        <td 
                          className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-400`}
                          onDoubleClick={() => startCellEdit(req.id, 'remarks', req.id, req.remarks || 'Stock Replenishment')}
                        >
                          {editingCell?.rowKey === req.id && editingCell?.field === 'remarks' ? (
                            <InlineEditor
                              initialValue={req.remarks}
                              type="select"
                              options={[
                                { label: 'Stock Replenishment', value: 'Stock Replenishment' },
                                { label: 'Urgent', value: 'Urgent' },
                                { label: 'Event Stock', value: 'Event Stock' },
                                { label: 'New/Replacement Item', value: 'New/Replacement Item' },
                                { label: 'Payment', value: 'Payment' }
                              ]}
                              onSave={saveCellEdit}
                              onCancel={cancelCellEdit}
                            />
                          ) : (
                            <div className="space-y-0.5 group relative">
                              <div className="flex items-center gap-1">
                                <span className="font-semibold text-[10px]">{req.remarks}</span>
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); startCellEdit(req.id, 'remarks', req.id, req.remarks); }}
                                  className="opacity-0 group-hover:opacity-100 text-stone-400 hover:text-amber-600 transition-opacity ml-1 inline-flex items-center cursor-pointer"
                                  title="Edit Remarks"
                                >
                                  <Edit3 size={10} />
                                </button>
                              </div>
                              {req.description && (
                                <p className="text-[10px] text-stone-500 truncate" title={req.description}>
                                  {req.description}
                                </p>
                              )}
                            </div>
                          )}
                        </td>
                        <td 
                          className={`${cellPadding} border-r border-stone-200 dark:border-stone-800 whitespace-nowrap`}
                          onDoubleClick={() => startCellEdit(req.id, 'status', req.id, req.status)}
                        >
                          {editingCell?.rowKey === req.id && editingCell?.field === 'status' ? (
                            <InlineEditor
                              initialValue={req.status}
                              type="select"
                              options={(['Pending', 'For signing', 'In Progress', 'For Pick Up', 'Completed', 'Rejected', 'For Justification'] as RequestStatus[]).map(st => ({ label: st, value: st }))}
                              onSave={saveCellEdit}
                              onCancel={cancelCellEdit}
                            />
                          ) : (
                            <div className="flex items-center gap-1 group relative">
                              <span className={`flex-1 rounded-md border px-2 py-0.5 text-center text-[10px] font-semibold uppercase tracking-wide ${getStatusBadge(req.status)}`}>
                                {req.status}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); startCellEdit(req.id, 'status', req.id, req.status); }}
                                className="opacity-0 group-hover:opacity-100 text-stone-400 hover:text-amber-600 transition-opacity ml-1 inline-flex items-center cursor-pointer"
                                title="Edit Status"
                              >
                                <Edit3 size={10} />
                              </button>
                            </div>
                          )}
                        </td>
                        <td className={`${cellPadding} text-center whitespace-nowrap`}>
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => onOpenModalEdit(req)}
                              className="px-1.5 py-0.5 text-[10px] font-extrabold uppercase rounded bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-800 hover:bg-amber-100 transition-colors"
                            >
                              Edit
                            </button>
                            {isAdmin && onPrintVoucher && (
                              <button
                                onClick={() => onPrintVoucher(req)}
                                className="px-1.5 py-0.5 text-[10px] font-extrabold uppercase rounded bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-700 hover:border-amber-400 hover:text-amber-600 dark:hover:text-amber-400 transition-colors flex items-center gap-0.5 cursor-pointer"
                                title="Print Official Hotel Voucher"
                              >
                                <Printer size={9} className="text-amber-500" />
                                <span>Print</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
          {/* Infinite Scroll Trigger */}
          <div ref={loadMoreRef} className="h-4 w-full" />
        </div>

        {/* SPREADSHEET FOOTER / STATS BAR */}
        <div className="p-2 sm:p-2.5 bg-stone-50 dark:bg-stone-950 border-t border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600 dark:text-stone-400 font-medium">
          <div className="flex items-center gap-3 sm:gap-4 flex-wrap text-[11px]">
            <span>Loaded: <strong className="text-emerald-600 dark:text-emerald-400">{sheetMode === 'requisitions' ? sortedRequisitions.length : flatLineItems.length}</strong> / {sheetMode === 'requisitions' ? allSortedRequisitions.length : allFlatLineItems.length}</span>
            <span>Total PRs: <strong className="text-stone-900 dark:text-stone-100">{requisitions.length}</strong></span>
            <span>Total Items: <strong className="text-stone-900 dark:text-stone-100">{allFlatLineItems.length}</strong></span>
            <span>Manila Orders: <strong className="text-amber-700 dark:text-gold-text">{requisitions.filter(r => r.prFor === 'Manila').length}</strong></span>
            <span>Completed: <strong className="text-emerald-700 dark:text-emerald-400">{requisitions.filter(r => r.status === 'Completed').length}</strong></span>
          </div>

          <div className="flex items-center gap-3 text-[10px] text-stone-400">
            <span>Tip: Double-click any cell to edit inline</span>
            <button 
              onClick={() => setIsMaximized(!isMaximized)} 
              className="text-emerald-600 dark:text-emerald-400 font-bold hover:underline"
            >
              {isMaximized ? 'Minimize' : 'Click "Full Window" for maximum space'}
            </button>
          </div>
        </div>
      </div>

      {/* Google Sheet Sync Modal */}
      {showSheetSyncModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-fade-in">
          <div className="bg-white dark:bg-stone-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-stone-200 dark:border-stone-800">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                  <FileSpreadsheet size={20} />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-stone-900 dark:text-stone-100">Sync Manila Requests</h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400">Import received & completed status from Google Sheets</p>
                </div>
              </div>
              <button
                onClick={() => setShowSheetSyncModal(false)}
                className="p-1 text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                  Google Sheet ID or Full URL
                </label>
                <input
                  type="text"
                  placeholder="e.g. 1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms or paste URL"
                  value={sheetIdInput}
                  onChange={(e) => setSheetIdInput(e.target.value)}
                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-950 border border-stone-300 dark:border-stone-700 rounded-xl text-xs text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                />
                <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-1">
                  Paste the spreadsheet URL or ID from your browser address bar. We use Column B (PR REFERENCE), Column E (ITEMS), Column H (QTY DELIVERED), and Column N (DATE DELIVERED).
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-200 dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => setShowSheetSyncModal(false)}
                  className="px-4 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 text-xs font-bold hover:bg-stone-200 dark:hover:bg-stone-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSyncingSheet || !sheetIdInput.trim()}
                  onClick={async () => {
                    let idToUse = sheetIdInput.trim();
                    if (idToUse.includes('/spreadsheets/d/')) {
                      const match = idToUse.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
                      if (match && match[1]) {
                        idToUse = match[1];
                      }
                    }

                    localStorage.setItem('manila_google_sheet_id', idToUse);
                    setIsSyncingSheet(true);
                    try {
                      let token = await getAccessToken();
                      if (!token) {
                        const authRes = await googleSignIn();
                        if (!authRes) {
                          toast.error('Google Sign-In required for Google Sheets access.');
                          setIsSyncingSheet(false);
                          return;
                        }
                        token = authRes.accessToken;
                      }

                      const result = await syncManilaRequestsFromSheet(
                        idToUse,
                        'PURCHASING!A:N',
                        requisitions,
                        token
                      );

                      for (const updatedReq of result.updatedRequisitions) {
                        const original = requisitions.find(r => r.id === updatedReq.id);
                        if (original && JSON.stringify(original.items) !== JSON.stringify(updatedReq.items)) {
                          await onUpdateRequisition(updatedReq);
                        }
                      }

                      toast.success(result.message);
                      setShowSheetSyncModal(false);
                    } catch (err: any) {
                      console.error(err);
                      toast.error(`Sheet sync failed: ${err.message || 'Unknown error'}`);
                    } finally {
                      setIsSyncingSheet(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-md cursor-pointer disabled:opacity-50"
                >
                  {isSyncingSheet ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" />
                      <span>Syncing Sheet...</span>
                    </>
                  ) : (
                    <>
                      <Check size={14} />
                      <span>Sync Now</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
