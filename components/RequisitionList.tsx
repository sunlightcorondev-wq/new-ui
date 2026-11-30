
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Requisition, RequestStatus, Department, RequisitionItem, InventoryItem, PRForType, RemarkType, parseQuantity, formatQuantity } from '../types';
import { Search, ChevronDown, ChevronUp, ArrowRight, Calendar, MapPin, Edit3, Ban, Trash2, Plus, Save, X, ShieldCheck, User, Layers, CalendarDays, AlertTriangle, CheckCircle2, PenTool, MessageSquare, RefreshCw, Paperclip, Package, PackageCheck, Check, Sparkles, FileSpreadsheet, LayoutList, GitMerge, ArrowRightLeft, ArrowDownAZ, Printer } from 'lucide-react';
import OrderTracker from './OrderTracker';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'framer-motion';
import AttachmentModal from './AttachmentModal';
import EditRequisitionModal from './EditRequisitionModal';
import CombineRequisitionsModal from './CombineRequisitionsModal';
import TransferItemsModal from './TransferItemsModal';
import RequisitionSpreadsheetView from './RequisitionSpreadsheetView';
import MasterRequestedItemsModal from './MasterRequestedItemsModal';
import PrintVoucherModal from './PrintVoucherModal';
import { getItemCategory, sortItemsByCategoryAndName, getCategoryBadgeStyle, findWarehouseMatch } from '../src/utils/itemCategory';

interface RequisitionListProps {
  requisitions: Requisition[];
  onStatusUpdate: (id: string, status: RequestStatus, reason?: string) => void;
  onUpdateRequisition: (req: Requisition) => void;
  onDeleteRequisition?: (id: string) => void;
  defaultDept: Department | null;
  availableDepartments: Department[];
  departmentHeads?: Record<string, string>;
  isAdmin?: boolean;
  inventory: InventoryItem[];
  isLightestMode: boolean;
  masterEditMode?: boolean;
  onToggleMasterEditMode?: () => void;
}

export default function RequisitionList({ 
  requisitions, 
  onStatusUpdate, 
  onUpdateRequisition, 
  onDeleteRequisition,
  defaultDept, 
  availableDepartments,
  departmentHeads,
  isAdmin,
  inventory,
  isLightestMode,
  masterEditMode,
  onToggleMasterEditMode
}: RequisitionListProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [printingReq, setPrintingReq] = useState<Requisition | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState<Department | 'All'>(
    (defaultDept === 'Purchasing' || defaultDept === 'Admin') ? 'All' : (defaultDept || 'All')
  );
  const [statusFilter, setStatusFilter] = useState<RequestStatus | 'All'>('All');
  const [prForFilter, setPrForFilter] = useState<PRForType | 'All'>('All');

  const [internalMasterEditMode, setInternalMasterEditMode] = useState(false);
  const isMasterEditMode = !!isAdmin && (masterEditMode !== undefined ? masterEditMode : internalMasterEditMode);
  const toggleMasterEditMode = () => {
    if (!isAdmin) return;
    if (onToggleMasterEditMode) {
      onToggleMasterEditMode();
    } else {
      setInternalMasterEditMode(prev => {
        const next = !prev;
        if (next) {
          setDeptFilter('All');
          toast.info("All requisitions displayed. Universal editing unlocked.");
        }
        return next;
      });
    }
  };

  const [modalEditingReq, setModalEditingReq] = useState<Requisition | null>(null);
  
  // Combine Requisitions State
  const [isCombineModalOpen, setIsCombineModalOpen] = useState(false);
  const [combineReq1Id, setCombineReq1Id] = useState<string | null>(null);
  const [combineReq2Id, setCombineReq2Id] = useState<string | null>(null);

  const handleOpenCombineModal = (req1Id?: string, req2Id?: string) => {
    setCombineReq1Id(req1Id || null);
    setCombineReq2Id(req2Id || null);
    setIsCombineModalOpen(true);
  };

  const handleCombineRequisitions = async (
    combinedReq: Requisition, 
    sourceReqId: string, 
    deleteSource: boolean
  ) => {
    await onUpdateRequisition(combinedReq);
    if (deleteSource && onDeleteRequisition) {
      await onDeleteRequisition(sourceReqId);
    } else if (!deleteSource) {
      onStatusUpdate(sourceReqId, 'Completed', `Merged into ${combinedReq.id}`);
    }
  };

  // Transfer Items State
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [transferSourceReqId, setTransferSourceReqId] = useState<string | null>(null);
  const [transferItemId, setTransferItemId] = useState<string | null>(null);
  const [transferTargetReqId, setTransferTargetReqId] = useState<string | null>(null);

  const handleOpenTransferModal = (sourceReqId?: string, itemId?: string, targetReqId?: string) => {
    setTransferSourceReqId(sourceReqId || null);
    setTransferItemId(itemId || null);
    setTransferTargetReqId(targetReqId || null);
    setIsTransferModalOpen(true);
  };

  const handleTransferItems = async (
    sourceReqId: string,
    targetReqId: string,
    updatedSourceReq: Requisition,
    updatedTargetReq: Requisition
  ) => {
    await onUpdateRequisition(updatedSourceReq);
    await onUpdateRequisition(updatedTargetReq);
  };
  
  // Master Requested Items Spreadsheet Modal State
  const [isMasterItemsModalOpen, setIsMasterItemsModalOpen] = useState(false);

  // Format layout: 'spreadsheet' (Excel/Google Sheets grid) or 'cards' (card list)
  const [viewLayout, setViewLayout] = useState<'spreadsheet' | 'cards'>(() => {
    if (!isAdmin) return 'cards';
    const saved = localStorage.getItem('sunlight_req_view_layout');
    return (saved === 'cards') ? 'cards' : 'spreadsheet'; // Default to spreadsheet for admin
  });

  useEffect(() => {
    if (!isAdmin && viewLayout !== 'cards') {
      setViewLayout('cards');
    }
  }, [isAdmin, viewLayout]);
  
  useEffect(() => {
    if (isMasterEditMode) {
      setDeptFilter('All');
    } else {
      setDeptFilter((defaultDept === 'Purchasing' || defaultDept === 'Admin') ? 'All' : (defaultDept || 'All'));
    }
  }, [defaultDept, isMasterEditMode]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editItems, setEditItems] = useState<RequisitionItem[]>([]);
  const [editDescription, setEditDescription] = useState('');
  const [editRequester, setEditRequester] = useState('');
  const [editPrFor, setEditPrFor] = useState<PRForType>('Local');
  const [editDate, setEditDate] = useState('');
  const [editDepartment, setEditDepartment] = useState<Department>('Front Office');
  const [editStatus, setEditStatus] = useState<RequestStatus>('Pending');
  const [editRemarks, setEditRemarks] = useState<RemarkType | string>('Stock Replenishment');
  const [editEventDate, setEditEventDate] = useState('');
  const [editRejectionReason, setEditRejectionReason] = useState('');
  const [confirmAction, setConfirmAction] = useState<{ id: string, status: RequestStatus } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [rejectionType, setRejectionType] = useState<'Rejected' | 'For Justification'>('Rejected');
  const [selectedAttachment, setSelectedAttachment] = useState<string | null>(null);

  // Helper to format date string to YYYY-MM-DDTHH:mm for datetime-local input
  const formatForDateTimeLocal = (dateStr?: string) => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    const year = d.getFullYear();
    const month = pad(d.getMonth() + 1);
    const day = pad(d.getDate());
    const hours = pad(d.getHours());
    const minutes = pad(d.getMinutes());
    return `${year}-${month}-${day}T${hours}:${minutes}`;
  };
  
  // Edit mode add item state
  const [newItemName, setNewItemName] = useState('');
  const [newItemQty, setNewItemQty] = useState<number | string>(1);
  const [newItemUnit, setNewItemUnit] = useState('UNITS');
  const [showSearchResults, setShowSearchResults] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Admin decrease/reject specific items state
  const [adminItemForm, setAdminItemForm] = useState<{
    reqId: string;
    itemId: string;
    type: 'decrease' | 'reject';
  } | null>(null);
  const [adminFormQty, setAdminFormQty] = useState<number | string>(1);
  const [adminFormRemarks, setAdminFormRemarks] = useState<string>('');

  // Close search results when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target as Node)) {
        setShowSearchResults(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const toggleExpand = (id: string) => {
    if (expandedId === id) {
      setExpandedId(null);
      setEditingId(null);
    } else {
      setExpandedId(id);
    }
  };

  const startEditing = (req: Requisition) => {
    setEditingId(req.id);
    setEditItems([...req.items]);
    setEditDepartment(req.department);
    setEditStatus(req.status);
    setEditRemarks(req.remarks || 'Stock Replenishment');
    setEditEventDate(req.eventDate || '');
    setEditRejectionReason(req.rejectionReason || '');
    setEditDescription(req.description || '');
    setEditRequester(req.requester || '');
    setEditPrFor(req.prFor || 'Local');
    setEditDate(formatForDateTimeLocal(req.date));
    setNewItemName('');
    setNewItemQty(1);
    setNewItemUnit('UNITS');
    setShowSearchResults(false);
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditItems([]);
    setEditDescription('');
    setEditRequester('');
    setEditPrFor('Local');
    setEditDate('');
    setEditEventDate('');
    setEditRejectionReason('');
    setNewItemName('');
    setShowSearchResults(false);
  };

  const saveEdits = async (req: Requisition) => {
    setIsProcessing(true);
    try {
      let newDate = req.date;
      if (editDate) {
        const parsed = new Date(editDate);
        if (!isNaN(parsed.getTime())) {
          newDate = parsed.toISOString();
        }
      }

      const updatedReq: Requisition = {
        ...req,
        department: editDepartment,
        requester: editRequester.trim() ? editRequester.trim().toUpperCase() : req.requester,
        date: newDate,
        prFor: editPrFor,
        status: editStatus,
        remarks: editRemarks as RemarkType,
        description: editDescription.trim() ? editDescription.trim().toUpperCase() : '',
        eventDate: editEventDate.trim() || undefined,
        items: editItems,
        rejectionReason: (editStatus === 'Rejected' || editStatus === 'For Justification') 
          ? (editRejectionReason.trim() || undefined) 
          : undefined
      };

      await onUpdateRequisition(updatedReq);
      setEditingId(null);
      toast.success(`Requisition ${req.id} updated`);
    } catch (error) {
      toast.error("Failed to save changes");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleAdminItemAction = (
    req: Requisition,
    itemId: string,
    actionType: 'decrease' | 'reject' | 'reset',
    newQty?: number,
    remarks?: string
  ) => {
    const updatedItems = req.items.map(item => {
      if (item.id === itemId) {
        if (actionType === 'reject') {
          return {
            ...item,
            rejected: true,
            adminRemarks: remarks || 'Rejected by Admin',
            originalQuantity: item.originalQuantity || item.quantity
          };
        } else if (actionType === 'decrease') {
          return {
            ...item,
            rejected: false,
            quantity: newQty || item.quantity,
            adminRemarks: remarks || 'Quantity decreased by Admin',
            originalQuantity: item.originalQuantity || item.quantity
          };
        } else if (actionType === 'reset') {
          const restoredQty = item.originalQuantity || item.quantity;
          return {
            ...item,
            rejected: false,
            quantity: restoredQty,
            originalQuantity: undefined,
            adminRemarks: undefined
          };
        }
      }
      return item;
    });

    onUpdateRequisition({
      ...req,
      items: updatedItems
    });
    
    toast.success(`Item successfully updated`);
  };

  const handleStatusUpdate = (id: string, status: RequestStatus) => {
    setConfirmAction({ id, status });
  };

  const executeStatusUpdate = async () => {
    if (!confirmAction) return;
    setIsProcessing(true);
    try {
      const req = requisitions.find(r => r.id === confirmAction.id);
      const isWarehouseReq = req?.id.includes('-WH-');
      const isCompleting = confirmAction.status === 'For Pick Up' || confirmAction.status === 'Completed';

      const reasonToPass = confirmAction.status === 'Pending' ? null : undefined;
      await onStatusUpdate(confirmAction.id, confirmAction.status, reasonToPass as any);
      toast.success(`Requisition moved to ${confirmAction.status}`);
      setConfirmAction(null);
    } catch (error) {
      console.error("Status update error:", error);
      toast.error("Failed to update status");
    } finally {
      setIsProcessing(false);
    }
  };

  const executeDelete = async () => {
    if (!confirmDelete || !onDeleteRequisition) return;
    setIsProcessing(true);
    try {
      await onDeleteRequisition(confirmDelete);
      setConfirmDelete(null);
    } catch (error) {
      toast.error("Failed to delete requisition");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReject = async () => {
    if (!rejectId || !rejectionReason.trim()) {
      toast.error("Please provide a reason for rejection");
      return;
    }
    setIsProcessing(true);
    try {
      await onStatusUpdate(rejectId, rejectionType, rejectionReason);
      toast.success(`Requisition marked as ${rejectionType}`);
      setRejectId(null);
      setRejectionReason('');
    } catch (error) {
      toast.error("Failed to update status");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRemoveItem = (itemId: string) => {
    setEditItems(prev => prev.filter(i => i.id !== itemId));
  };

  const handleUpdateQty = (itemId: string, qty: number) => {
    setEditItems(prev => prev.map(i => {
      if (i.id === itemId) {
        const newQty = Math.max(0.001, qty);
        // Recalculate cost based on inventory unit price if available
        const invItem = findWarehouseMatch(i.name, inventory);
        let newCost = i.estimatedCost;
        if (invItem && invItem.pricePerUnit) {
           newCost = invItem.pricePerUnit * newQty;
        }
        return { ...i, quantity: newQty, estimatedCost: newCost };
      }
      return i;
    }));
  };

  const handleUpdateItemRemarks = (itemId: string, remarks: string) => {
    setEditItems(prev => prev.map(i => {
      if (i.id === itemId) {
        return { ...i, remarks: remarks ? remarks.toUpperCase() : undefined };
      }
      return i;
    }));
  };

  const handleUpdateItemSoh = (itemId: string, soh: number) => {
    setEditItems(prev => prev.map(i => {
      if (i.id === itemId) {
        return { ...i, soh: Math.max(0, soh) };
      }
      return i;
    }));
  };

  const handleToggleItemReceived = (req: Requisition, itemId: string) => {
    const currentItem = req.items.find(i => i.id === itemId);
    if (!currentItem) return;
    const isNowReceived = !(currentItem.received || currentItem.completed);

    const updatedItems = req.items.map(item => {
      if (item.id === itemId) {
        return {
          ...item,
          received: isNowReceived,
          completed: isNowReceived,
          receivedAt: isNowReceived ? new Date().toISOString() : undefined,
          receivedBy: isNowReceived ? (defaultDept || 'Purchasing') : undefined
        };
      }
      return item;
    });

    onUpdateRequisition({
      ...req,
      items: updatedItems
    });

    toast.success(isNowReceived ? `"${currentItem.name}" marked as received` : `"${currentItem.name}" marked as pending`);
  };

  const handleMarkAllItemsReceived = (req: Requisition, markReceived: boolean) => {
    const updatedItems = req.items.map(item => {
      if (item.rejected) return item;
      return {
        ...item,
        received: markReceived,
        completed: markReceived,
        receivedAt: markReceived ? (item.receivedAt || new Date().toISOString()) : undefined,
        receivedBy: markReceived ? (item.receivedBy || defaultDept || 'Purchasing') : undefined
      };
    });

    onUpdateRequisition({
      ...req,
      items: updatedItems
    });

    toast.success(markReceived ? "All items marked as received" : "All items reset to pending");
  };

  const handleToggleEditItemReceived = (itemId: string) => {
    setEditItems(prev => prev.map(item => {
      if (item.id === itemId) {
        const isNowReceived = !(item.received || item.completed);
        return {
          ...item,
          received: isNowReceived,
          completed: isNowReceived,
          receivedAt: isNowReceived ? new Date().toISOString() : undefined,
          receivedBy: isNowReceived ? (defaultDept || 'Purchasing') : undefined
        };
      }
      return item;
    }));
  };

  const handleAddItem = () => {
    if (!newItemName) return;
    const parsedQty = parseQuantity(newItemQty);
    if (!parsedQty || parsedQty <= 0) {
      toast.error("Please enter a valid quantity (e.g. 1, 0.25, or 1/4)");
      return;
    }
    const finalQty = Math.max(0.001, parsedQty);
    
    const inventoryItem = findWarehouseMatch(newItemName, inventory);
    const unitPrice = inventoryItem ? inventoryItem.pricePerUnit : 0;
    const hasStock = (inventoryItem?.stock ?? 0) > 0;
    
    const item: RequisitionItem = {
      id: Math.random().toString(36).substr(2, 9),
      name: newItemName.toUpperCase(),
      quantity: finalQty,
      unit: newItemUnit.toUpperCase(),
      estimatedCost: unitPrice * finalQty,
      source: hasStock ? 'Warehouse' : 'Purchase',
      availableStock: inventoryItem?.stock,
      soh: inventoryItem?.stock
    };
    setEditItems([...editItems, item]);
    setNewItemName('');
    setNewItemQty(1);
    setNewItemUnit('UNITS');
    setShowSearchResults(false);
  };

  const selectInventoryItem = (item: InventoryItem) => {
    setNewItemName(item.name.toUpperCase());
    setNewItemUnit(item.unit.toUpperCase());
    setShowSearchResults(false);
    setNewItemQty(1);
  };

  const filteredInventoryForEdit = useMemo(() => {
    return inventory.filter(i => 
      i.name.toLowerCase().includes(newItemName.toLowerCase())
    );
  }, [inventory, newItemName]);

  const getStatusColor = (status: RequestStatus) => {
    switch (status) {
      case 'Pending': return 'bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-400';
      case 'For signing': return 'bg-purple-50 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400';
      case 'In Progress': return 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400';
      case 'For Pick Up': return 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400';
      case 'Completed': return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400';
      case 'Rejected': return 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400';
      case 'For Justification': return 'bg-orange-50 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400';
      default: return 'bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400';
    }
  };

  const getRemarkColor = (remark: string) => {
    switch (remark) {
      case 'Urgent': return 'bg-red-50 text-red-800 dark:bg-red-900/30 dark:text-red-400';
      case 'Stock Replenishment': return 'bg-blue-50 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400';
      case 'Event Stock': return 'bg-amber-50 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400';
      case 'New/Replacement Item': return 'bg-purple-50 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400';
      case 'Payment': return 'bg-emerald-50 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400';
      default: return 'bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-400';
    }
  };

  const getNextStatus = (req: Requisition): RequestStatus | null => {
    if (req.prFor === 'Manila') {
      if (req.status === 'Pending') return 'For signing';
      if (req.status === 'For signing') return 'In Progress';
      if (req.status === 'In Progress') return 'Completed';
      return null;
    }
    
    const nextStatusMap: Record<RequestStatus, RequestStatus | null> = {
      'Pending': 'For signing',
      'For signing': 'In Progress',
      'In Progress': 'For Pick Up',
      'For Pick Up': 'Completed',
      'Completed': null,
      'Rejected': 'Pending',
      'For Justification': 'Pending'
    };
    return nextStatusMap[req.status] || null;
  };



  const filteredRequisitions = useMemo(() => {
    return requisitions.filter(req => {
      const query = searchQuery.toLowerCase();
      const matchesSearch = 
        req.requester.toLowerCase().includes(query) || 
        req.id.toLowerCase().includes(query) ||
        (req.prFor && req.prFor.toLowerCase().includes(query)) ||
        req.items.some(item => item.name.toLowerCase().includes(query));
      
      // If master edit mode or admin, can view all departments or specific filter
      const deptVisibility = (isMasterEditMode || isAdmin) 
        ? (deptFilter === 'All' || req.department === deptFilter) 
        : (req.department === defaultDept);
      
      const matchesStatus = statusFilter === 'All' || req.status === statusFilter;

      const matchesPrFor = prForFilter === 'All' || 
        req.prFor === prForFilter || 
        (prForFilter === 'Warehouse' && (req.id.includes('-WH-') || req.prFor === 'Warehouse')) ||
        (prForFilter === 'Local' && (req.prFor === 'Local' || (!req.prFor && !req.id.includes('-WH-')))) ||
        (prForFilter === 'Manila' && req.prFor === 'Manila');
      
      return matchesSearch && deptVisibility && matchesStatus && matchesPrFor;
    });
  }, [requisitions, searchQuery, deptFilter, statusFilter, prForFilter, isAdmin, defaultDept, isMasterEditMode]);

  // Sorting Logic: Active first, then by Date DESC (Newest First)
  const sortedRequisitions = useMemo(() => {
    return [...filteredRequisitions].sort((a, b) => {
      const isInactive = (status: RequestStatus) => status === 'Completed' || status === 'Rejected' || status === 'For Justification';
      const aInactive = isInactive(a.status);
      const bInactive = isInactive(b.status);

      if (aInactive !== bInactive) {
        return aInactive ? 1 : -1;
      }

      return new Date(b.date).getTime() - new Date(a.date).getTime();
    });
  }, [filteredRequisitions]);

  const [visibleCount, setVisibleCount] = useState(20);

  useEffect(() => {
    setVisibleCount(20);
  }, [searchQuery, deptFilter, statusFilter, prForFilter, viewLayout]);

  const visibleRequisitions = useMemo(() => {
    return sortedRequisitions.slice(0, visibleCount);
  }, [sortedRequisitions, visibleCount]);

  useEffect(() => {
    const handleScroll = () => {
      if ((window.innerHeight + window.scrollY) >= document.body.offsetHeight - 500) {
        if (visibleCount < sortedRequisitions.length) {
          setVisibleCount(prev => Math.min(sortedRequisitions.length, prev + 20));
        }
      }
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, [visibleCount, sortedRequisitions.length]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-1">
        <div>
          <h2 className="text-2xl font-bold text-stone-900 dark:text-stone-100 tracking-tight">Purchase Request Tracking</h2>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
            Monitor, approve, and manage resort purchase requests and item fulfillment.
          </p>
        </div>

        {isAdmin && (
          <div className="flex items-center gap-2 flex-wrap">
            {/* Format Switcher: Spreadsheet vs Cards */}
            <div className="flex items-center bg-stone-100 dark:bg-stone-900 p-1 rounded-2xl border border-stone-200 dark:border-stone-800 shadow-2xs">
              <button
                id="btn-switch-spreadsheet-view"
                type="button"
                onClick={() => {
                  setViewLayout('spreadsheet');
                  localStorage.setItem('sunlight_req_view_layout', 'spreadsheet');
                }}
                className={`px-3 py-1.5 rounded-xl font-black text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer ${
                  viewLayout === 'spreadsheet'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                }`}
                title="Spreadsheet Format (Grid, In-cell editing, CSV export)"
              >
                <FileSpreadsheet size={15} />
                <span>Spreadsheet</span>
              </button>
              <button
                id="btn-switch-cards-view"
                type="button"
                onClick={() => {
                  setViewLayout('cards');
                  localStorage.setItem('sunlight_req_view_layout', 'cards');
                }}
                className={`px-3 py-1.5 rounded-xl font-black text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer ${
                  viewLayout === 'cards'
                    ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                }`}
                title="Card View (Expandable cards)"
              >
                <LayoutList size={15} />
                <span>Cards</span>
              </button>
            </div>

            {/* Combine Requests button */}
            <button
              id="btn-open-combine-requests"
              onClick={() => handleOpenCombineModal()}
              className="px-3.5 py-2.5 rounded-2xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 bg-white dark:bg-stone-800 text-stone-800 dark:text-stone-200 border border-stone-200 dark:border-stone-700 hover:border-amber-400 hover:text-amber-600 dark:hover:text-amber-400 shadow-xs transition-all active:scale-95 cursor-pointer"
              title="Combine two purchase requests into one consolidated requisition"
            >
              <GitMerge size={15} className="text-amber-500" />
              <span className="hidden sm:inline">Combine Requests</span>
              <span className="sm:hidden">Combine</span>
            </button>

            {/* Transfer Items button */}
            <button
              id="btn-open-transfer-requests"
              onClick={() => handleOpenTransferModal()}
              className="px-3.5 py-2.5 rounded-2xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 bg-white dark:bg-stone-800 text-stone-800 dark:text-stone-200 border border-stone-200 dark:border-stone-700 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400 shadow-xs transition-all active:scale-95 cursor-pointer"
              title="Transfer specific items to another purchase request"
            >
              <ArrowRightLeft size={15} className="text-blue-500" />
              <span className="hidden sm:inline">Transfer Items</span>
              <span className="sm:hidden">Transfer</span>
            </button>

            {/* Master Requested Items Spreadsheet */}
            <button
              id="btn-open-master-items-spreadsheet"
              onClick={() => setIsMasterItemsModalOpen(true)}
              className="px-3.5 py-2.5 rounded-2xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/60 shadow-xs transition-all active:scale-95 cursor-pointer"
              title="Open master spreadsheet of all items ever requested across departments"
            >
              <FileSpreadsheet size={15} className="text-amber-600 dark:text-amber-400" />
              <span className="hidden sm:inline">Master Items</span>
              <span className="sm:hidden">Items</span>
            </button>

            {/* Master button: Display all requisitions and edit any detail */}
            <button
              id="btn-display-all-requisitions"
              onClick={toggleMasterEditMode}
              className={`px-4 py-2.5 rounded-2xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-sm transition-all active:scale-95 cursor-pointer ${
                isMasterEditMode
                  ? 'bg-amber-500 hover:bg-amber-600 text-stone-950 ring-2 ring-amber-400/50 shadow-md'
                  : 'maroon-bg text-white dark:bg-gold-text dark:text-stone-950 hover:opacity-95'
              }`}
              title="Display all requisitions across all departments and unlock editing for any detail"
            >
              <Sparkles size={16} className={isMasterEditMode ? "animate-spin text-stone-950" : "text-gold-text"} />
              <span>{isMasterEditMode ? 'All Requisitions Active • Full Edit Mode' : 'Display All Requisitions & Edit Any Detail'}</span>
            </button>
          </div>
        )}
      </div>

      {isAdmin && isMasterEditMode && (
        <div className="p-3.5 bg-amber-50/90 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-2xl flex items-center justify-between gap-3 flex-wrap animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center gap-2.5 text-xs text-amber-950 dark:text-amber-200">
            <Sparkles size={16} className="text-amber-600 dark:text-gold-text flex-shrink-0" />
            <span>
              <strong>All Requisitions Displayed:</strong> Showing all {requisitions.length} requests across every department in {viewLayout === 'spreadsheet' ? 'spreadsheet grid' : 'card list'}. Double-click cells to edit directly or use <strong>"Edit Any Detail"</strong>.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setDeptFilter('All');
                setSearchQuery('');
              }}
              className="text-[10px] font-black uppercase tracking-wider px-3 py-1 bg-white dark:bg-stone-800 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 rounded-lg hover:bg-amber-100 dark:hover:bg-stone-700 transition-colors"
            >
              Reset Filters
            </button>
            <button
              onClick={toggleMasterEditMode}
              className="text-[10px] font-black uppercase tracking-wider px-3 py-1 bg-amber-600 text-white rounded-lg hover:bg-amber-700 transition-colors"
            >
              Exit All Mode
            </button>
          </div>
        </div>
      )}

      {isAdmin && viewLayout === 'spreadsheet' ? (
        <RequisitionSpreadsheetView
          requisitions={requisitions}
          onUpdateRequisition={onUpdateRequisition}
          onStatusUpdate={onStatusUpdate}
          onDeleteRequisition={isAdmin ? onDeleteRequisition : undefined}
          availableDepartments={availableDepartments}
          defaultDept={defaultDept}
          isAdmin={isAdmin}
          inventory={inventory}
          onOpenModalEdit={(req) => setModalEditingReq(req)}
          isMasterEditMode={isMasterEditMode}
          onToggleMasterEditMode={toggleMasterEditMode}
          onOpenCombineModal={handleOpenCombineModal}
          onOpenTransferModal={handleOpenTransferModal}
          onOpenMasterListModal={() => setIsMasterItemsModalOpen(true)}
          onPrintVoucher={isAdmin ? (req) => setPrintingReq(req) : undefined}
        />
      ) : (
        <>
          <div className="flex flex-col gap-3">
            {/* Filter Controls Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {/* Search */}
              <div className="relative col-span-1 sm:col-span-2 lg:col-span-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400" size={15} />
                <input 
                  type="text" 
                  placeholder="SEARCH REQUESTER, ID, OR ITEM..."
                  className="w-full pl-10 pr-4 py-2.5 bg-white/80 dark:bg-stone-900/80 backdrop-blur-sm border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-medium text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-amber-500/20 shadow-xs uppercase placeholder:normal-case transition-all"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value.toUpperCase())}
                />
              </div>

              {/* Department Filter */}
              <div className="relative">
                <select 
                  className="w-full px-3.5 py-2.5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-semibold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-amber-500/20 appearance-none shadow-xs transition-all cursor-pointer"
                  value={(isAdmin || isMasterEditMode) ? deptFilter : (defaultDept || 'All')}
                  onChange={(e) => setDeptFilter(e.target.value as any)}
                  disabled={!isAdmin && !isMasterEditMode}
                >
                  <option value="All">All Departments</option>
                  {availableDepartments.map(d => <option key={d} value={d} className="bg-white dark:bg-stone-900">{d}</option>)}
                </select>
                <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none" size={14} />
              </div>

              {/* PR Source / Destination Filter (Manila / Local / Warehouse) */}
              <div className="relative">
                <select 
                  className="w-full px-3.5 py-2.5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-semibold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-amber-500/20 appearance-none shadow-xs transition-all cursor-pointer"
                  value={prForFilter}
                  onChange={(e) => setPrForFilter(e.target.value as any)}
                >
                  <option value="All">All Types (Manila / Local / Warehouse)</option>
                  <option value="Local">Local PRs</option>
                  <option value="Manila">Manila PRs</option>
                  <option value="Warehouse">Warehouse Withdrawal PRs</option>
                </select>
                <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none" size={14} />
              </div>

              {/* Status Filter */}
              <div className="relative">
                <select 
                  className="w-full px-3.5 py-2.5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-semibold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-amber-500/20 appearance-none shadow-xs transition-all cursor-pointer"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as any)}
                >
                  <option value="All">All Statuses</option>
                  <option value="Pending">Pending</option>
                  <option value="For signing">For signing</option>
                  <option value="In Progress">In Progress</option>
                  <option value="For Pick Up">For Pick Up</option>
                  <option value="Completed">Completed</option>
                  <option value="Rejected">Rejected</option>
                  <option value="For Justification">For Justification</option>
                </select>
                <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none" size={14} />
              </div>
            </div>

            {/* Active Filter Clear Button (if filters active) */}
            {(statusFilter !== 'All' || prForFilter !== 'All' || searchQuery !== '' || (isAdmin && deptFilter !== 'All')) && (
              <div className="flex justify-end pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('All');
                    setPrForFilter('All');
                    setSearchQuery('');
                    if (isAdmin) setDeptFilter('All');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-stone-200/70 dark:bg-stone-800 hover:bg-stone-300 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 text-[10px] font-black uppercase tracking-wider transition-colors flex items-center gap-1 cursor-pointer"
                >
                  <X size={12} />
                  <span>Clear Filters</span>
                </button>
              </div>
            )}
          </div>

          <div className="space-y-2 pb-6">
            <AnimatePresence mode="popLayout">
          {visibleRequisitions.map((req, index) => {
            // Edit is allowed if:
            // 1. isMasterEditMode is true (universal unlock)
            // 2. User is Purchasing or Admin
            // 3. Status is Pending/Rejected/Justification AND user belongs to the dept
            const isEditable = isMasterEditMode || 
                               (defaultDept === 'Purchasing' || isAdmin) || 
                               (['Pending', 'Rejected', 'For Justification'].includes(req.status) && (defaultDept && req.department === defaultDept));

            const isCurrentlyEditing = editingId === req.id;

            return (
              <motion.div 
                key={req.id}
                initial={isLightestMode ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={isLightestMode ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.98 }}
                transition={isLightestMode ? { duration: 0 } : { delay: Math.min(index * 0.05, 0.3) }}
                className="bg-white/70 dark:bg-stone-900/70 backdrop-blur-sm rounded-2xl border-t border-b border-stone-200 dark:border-stone-800 shadow-sm overflow-hidden transition-all hover:shadow-md"
              >
                <div className="p-4 active:bg-stone-50 dark:active:bg-stone-800 cursor-pointer" onClick={() => toggleExpand(req.id)}>
                  <div className="flex justify-between items-start mb-3">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono font-bold bg-stone-100 dark:bg-stone-800 px-2 py-1 rounded-md text-stone-500 dark:text-stone-400">{req.id}</span>
                      {req.id.includes('-WH-') && (
                        <span className="flex items-center gap-1 px-2 py-1 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 rounded-md text-[8px] font-black uppercase tracking-widest">
                          <Package size={10} /> Warehouse
                        </span>
                      )}
                      <span className={`px-2 py-1 rounded-full text-[9px] font-black uppercase ${getStatusColor(req.status)}`}>
                        {req.status}
                      </span>
                      {isAdmin && (defaultDept === null || req.department !== defaultDept) && req.status === 'Pending' && (
                        <div className="flex items-center gap-1 px-2 py-1 bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400 rounded-md text-[8px] font-black uppercase tracking-widest">
                          <ShieldCheck size={10} /> Admin
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <div className={`text-[9px] font-bold px-2 py-1 rounded-md uppercase ${getRemarkColor(req.remarks)}`}>
                        {req.remarks}
                      </div>
                      {req.prFor && (
                        <div className={`text-[9px] font-bold px-2 py-1 rounded-md uppercase flex items-center gap-1 ${
                          req.prFor === 'Manila'
                            ? 'bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                            : 'bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-400'
                        }`}>
                          {req.prFor}
                          {req.prFor === 'Manila' && req.items && req.items.length > 0 && (
                            <span className="ml-0.5 text-[8px] opacity-90 font-black">
                              ({req.items.filter(it => !it.rejected && (it.received || it.completed)).length}/{req.items.filter(it => !it.rejected).length})
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  
                  <div className="flex justify-between items-end">
                    <div>
                      <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                        <MapPin size={12} className="text-maroon-bg/60 dark:text-gold-text/80"/> {req.department}
                      </h3>
                      <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                        <span className="text-[10px] text-stone-500 dark:text-stone-400 flex items-center gap-1.5 font-medium italic"><User size={10}/> {req.requester}</span>
                        <span className="text-[10px] text-stone-500 dark:text-stone-400 flex items-center gap-1.5 font-medium">
                          <Calendar size={10}/> {new Date(req.date).toLocaleString()}
                          {(defaultDept === 'Purchasing' || isAdmin) && !isCurrentlyEditing && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                if (expandedId !== req.id) {
                                  setExpandedId(req.id);
                                }
                                startEditing(req);
                              }}
                              className="p-1 text-stone-400 hover:text-maroon-bg dark:hover:text-gold-text transition-colors rounded hover:bg-stone-100 dark:hover:bg-stone-800"
                              title="Edit Request Date"
                              aria-label={`Edit Date for requisition ${req.id}`}
                            >
                              <Edit3 size={10} />
                            </button>
                          )}
                        </span>
                        {req.eventDate && (
                           <span className="text-[10px] text-stone-700 dark:text-stone-300 flex items-center gap-1.5 font-bold bg-stone-100 dark:bg-stone-800 px-2 py-0.5 rounded-md"><CalendarDays size={10}/> Event: {req.eventDate}</span>
                        )}
                        {req.description && (
                           <span className="text-[10px] text-stone-500 dark:text-stone-400 flex items-center gap-1.5 font-medium truncate max-w-[150px]"><PenTool size={10}/> {req.description}</span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {isAdmin && (
                        <>
                          <button 
                            id={`btn-transfer-req-${req.id}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenTransferModal(req.id);
                            }}
                            className="min-h-[32px] px-2.5 py-1 text-[9px] font-black uppercase tracking-wider rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-700 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400 transition-all flex items-center gap-1.5 shadow-2xs active:scale-95 cursor-pointer"
                            title="Transfer items from this requisition to another request"
                            aria-label={`Transfer items from requisition ${req.id}`}
                          >
                            <ArrowRightLeft size={11} className="text-blue-500" />
                            <span className="hidden sm:inline">Transfer</span>
                          </button>
                          <button 
                            id={`btn-combine-request-${req.id}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenCombineModal(req.id);
                            }}
                            className="min-h-[32px] px-2.5 py-1 text-[9px] font-black uppercase tracking-wider rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-700 hover:border-amber-400 hover:text-amber-600 dark:hover:text-amber-400 transition-all flex items-center gap-1.5 shadow-2xs active:scale-95 cursor-pointer"
                            title="Combine this requisition with another request"
                            aria-label={`Combine requisition ${req.id} with another`}
                          >
                            <GitMerge size={11} className="text-amber-500" />
                            <span className="hidden sm:inline">Combine</span>
                          </button>
                          <button 
                            id={`btn-print-voucher-${req.id}`}
                            onClick={(e) => { 
                              e.stopPropagation(); 
                              setPrintingReq(req); 
                            }}
                            className="min-h-[32px] px-2.5 py-1 text-[9px] font-black uppercase tracking-wider rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-700 hover:border-amber-400 hover:text-amber-600 dark:hover:text-amber-400 transition-all flex items-center gap-1.5 shadow-2xs active:scale-95 cursor-pointer"
                            title="Print Official Hotel Requisition Voucher"
                            aria-label={`Print voucher for requisition ${req.id}`}
                          >
                            <Printer size={11} className="text-amber-500" />
                            <span className="hidden sm:inline">Print Voucher</span>
                            <span className="sm:hidden">Print</span>
                          </button>
                          <button 
                            id={`btn-edit-any-detail-${req.id}`}
                            onClick={(e) => { 
                              e.stopPropagation(); 
                              setModalEditingReq(req); 
                            }}
                            className="min-h-[32px] px-2.5 py-1 text-[9px] font-black uppercase tracking-wider rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-all flex items-center gap-1.5 shadow-2xs active:scale-95"
                            title="Edit any detail (Department, Status, Dates, Requester, Items, Remarks)"
                            aria-label={`Edit any detail for requisition ${req.id}`}
                          >
                            <Sparkles size={11} className="text-amber-600 dark:text-gold-text" />
                            <span className="hidden sm:inline">Edit Any Detail</span>
                            <span className="sm:hidden">Edit</span>
                          </button>
                        </>
                      )}
                      {isAdmin && (
                        <button 
                          onClick={(e) => { e.stopPropagation(); setConfirmDelete(req.id); }}
                          className="p-2 text-stone-400 dark:text-stone-500 hover:text-red-600 dark:hover:text-red-500 transition-colors flex items-center justify-center bg-stone-50 dark:bg-stone-800/50 rounded-lg border border-stone-100 dark:border-stone-800"
                          title="Delete Requisition"
                          aria-label={`Delete requisition ${req.id}`}
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                      {isAdmin && req.status === 'Pending' && (
                        <button 
                          onClick={(e) => { e.stopPropagation(); setRejectId(req.id); }}
                          className="p-2 text-stone-400 dark:text-stone-500 hover:text-red-500 dark:hover:text-red-400 transition-colors flex items-center justify-center bg-stone-50 dark:bg-stone-800/50 rounded-lg border border-stone-100 dark:border-stone-800"
                          title="Reject Requisition"
                          aria-label={`Reject requisition ${req.id}`}
                        >
                          <Ban size={16} />
                        </button>
                      )}
                      <div className="text-stone-400 dark:text-stone-500">
                        {expandedId === req.id ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                      </div>
                    </div>
                  </div>
                </div>

                <AnimatePresence>
                  {expandedId === req.id && (
                    <motion.div 
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={isLightestMode ? { duration: 0 } : { duration: 0.3, ease: "easeInOut" }}
                      className="overflow-hidden"
                    >
                      <div className="p-3 bg-stone-50 border-t border-stone-100 space-y-4">
                        <div className="overflow-hidden">
                          <OrderTracker status={req.status} prFor={req.prFor} />
                        </div>

                        {req.rejectionReason && (req.status === 'Rejected' || req.status === 'For Justification') && (
                          <div className={`p-3 rounded-lg border animate-in slide-in-from-top-2 duration-300 ${
                            req.status === 'For Justification' 
                              ? 'bg-orange-50 border-orange-100' 
                              : 'bg-red-50 border-red-100'
                          }`}>
                            <h4 className={`text-[8px] font-black uppercase tracking-widest mb-1 flex items-center gap-1 ${
                              req.status === 'For Justification' ? 'text-orange-700' : 'text-red-700'
                            }`}>
                              <AlertTriangle size={10} /> {req.status} Reason
                            </h4>
                            <p className={`text-xs font-bold uppercase leading-tight ${
                              req.status === 'For Justification' ? 'text-orange-900' : 'text-red-900'
                            }`}>{req.rejectionReason}</p>
                          </div>
                        )}

                        {isCurrentlyEditing ? (
                          <div className="bg-white dark:bg-stone-900 p-4 rounded-xl border border-maroon-bg/30 dark:border-gold-bg/30 space-y-3.5 shadow-sm">
                            <div className="flex items-center justify-between pb-2 border-b border-stone-200 dark:border-stone-800">
                              <h4 className="text-[10px] font-black text-maroon-bg dark:text-gold-text uppercase tracking-widest flex items-center gap-1.5">
                                <PenTool size={12} /> Edit Requisition Details
                              </h4>
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModalEditingReq(req);
                                    cancelEditing();
                                  }}
                                  className="text-[9px] font-black text-amber-700 dark:text-amber-300 hover:underline uppercase flex items-center gap-1"
                                >
                                  <Sparkles size={11} /> Open in Modal Editor
                                </button>
                              )}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              {/* Department */}
                              <div className="space-y-1">
                                <label className="block text-[8px] font-black text-stone-400 dark:text-stone-500 uppercase tracking-widest">Department</label>
                                <select
                                  value={editDepartment}
                                  onChange={(e) => setEditDepartment(e.target.value as Department)}
                                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-maroon-bg/10"
                                >
                                  {availableDepartments.map(d => (
                                    <option key={d} value={d}>{d}</option>
                                  ))}
                                </select>
                              </div>

                              {/* Status */}
                              <div className="space-y-1">
                                <label className="block text-[8px] font-black text-stone-400 dark:text-stone-500 uppercase tracking-widest">Status</label>
                                <select
                                  value={editStatus}
                                  onChange={(e) => setEditStatus(e.target.value as RequestStatus)}
                                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-maroon-bg/10 uppercase"
                                >
                                  {(['Pending', 'For signing', 'In Progress', 'For Pick Up', 'Completed', 'Rejected', 'For Justification'] as RequestStatus[]).map(st => (
                                    <option key={st} value={st}>{st}</option>
                                  ))}
                                </select>
                              </div>

                              {/* Request Date & Time */}
                              <div className="space-y-1 sm:col-span-2">
                                <div className="flex items-center justify-between">
                                  <label className="block text-[8px] font-black text-stone-400 dark:text-stone-500 uppercase tracking-widest flex items-center gap-1">
                                    <Calendar size={10} className="text-maroon-bg dark:text-gold-text" /> Request Date & Time
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => setEditDate(formatForDateTimeLocal(new Date().toISOString()))}
                                    className="text-[8px] font-black text-maroon-bg dark:text-gold-text hover:underline uppercase tracking-wider bg-stone-100 dark:bg-stone-800 px-2 py-0.5 rounded transition-colors"
                                  >
                                    Set to Now
                                  </button>
                                </div>
                                <input 
                                  type="datetime-local"
                                  value={editDate}
                                  onChange={(e) => setEditDate(e.target.value)}
                                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-maroon-bg/10"
                                />
                              </div>

                              {/* PR For */}
                              <div className="space-y-1">
                                <label className="block text-[8px] font-black text-stone-400 dark:text-stone-500 uppercase tracking-widest">PR For (Local / Manila)</label>
                                <select 
                                  value={editPrFor}
                                  onChange={(e) => setEditPrFor(e.target.value as PRForType)}
                                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-maroon-bg/10 uppercase"
                                >
                                  <option value="Local">Local</option>
                                  <option value="Manila">Manila</option>
                                </select>
                              </div>

                              {/* Requester Name */}
                              <div className="space-y-1">
                                <label className="block text-[8px] font-black text-stone-400 dark:text-stone-500 uppercase tracking-widest">Requester Name</label>
                                <input 
                                  type="text"
                                  value={editRequester}
                                  onChange={(e) => setEditRequester(e.target.value.toUpperCase())}
                                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-maroon-bg/10 uppercase"
                                  placeholder="ENTER REQUESTER NAME..."
                                />
                              </div>

                              {/* Purpose / Remarks */}
                              <div className="space-y-1">
                                <label className="block text-[8px] font-black text-stone-400 dark:text-stone-500 uppercase tracking-widest">Purpose / Category</label>
                                <select
                                  value={editRemarks}
                                  onChange={(e) => setEditRemarks(e.target.value)}
                                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-maroon-bg/10 uppercase"
                                >
                                  <option value="Stock Replenishment">Stock Replenishment</option>
                                  <option value="Urgent">Urgent</option>
                                  <option value="Event Stock">Event Stock</option>
                                  <option value="New/Replacement Item">New/Replacement Item</option>
                                  <option value="Payment">Payment</option>
                                </select>
                              </div>

                              {/* Event Date */}
                              <div className="space-y-1">
                                <label className="block text-[8px] font-black text-stone-400 dark:text-stone-500 uppercase tracking-widest">Event Date (Optional)</label>
                                <input 
                                  type="date"
                                  value={editEventDate}
                                  onChange={(e) => setEditEventDate(e.target.value)}
                                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-maroon-bg/10"
                                />
                              </div>

                              {/* Request Description */}
                              <div className="space-y-1 sm:col-span-2">
                                <label className="block text-[8px] font-black text-stone-400 dark:text-stone-500 uppercase tracking-widest">Request Details / Reason</label>
                                <input 
                                  type="text"
                                  value={editDescription}
                                  onChange={(e) => setEditDescription(e.target.value.toUpperCase())}
                                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-maroon-bg/10 uppercase"
                                  placeholder="ENTER REQUEST DETAILS..."
                                />
                              </div>

                              {/* Rejection / Justification Remarks */}
                              {(editStatus === 'Rejected' || editStatus === 'For Justification') && (
                                <div className="space-y-1 sm:col-span-2">
                                  <label className="block text-[8px] font-black text-red-500 dark:text-red-400 uppercase tracking-widest flex items-center gap-1">
                                    <AlertTriangle size={10} /> Reason for {editStatus}
                                  </label>
                                  <input 
                                    type="text"
                                    value={editRejectionReason}
                                    onChange={(e) => setEditRejectionReason(e.target.value.toUpperCase())}
                                    className="w-full px-3 py-2 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-lg text-xs font-bold text-red-900 dark:text-red-200 outline-none focus:ring-2 focus:ring-red-500/20 uppercase"
                                    placeholder={`ENTER REASON FOR ${editStatus.toUpperCase()}...`}
                                  />
                                </div>
                              )}
                            </div>
                          </div>
                        ) : req.description && (
                          <div className="bg-stone-100/50 p-3 rounded-lg border border-stone-200/50">
                            <h4 className="text-[8px] font-black text-stone-400 uppercase tracking-widest mb-1 flex items-center gap-1">
                              <PenTool size={10} /> Request Details
                            </h4>
                            <p className="text-xs font-bold text-stone-800 uppercase leading-tight">{req.description}</p>
                          </div>
                        )}

                        {req.attachment && (isAdmin || req.department === defaultDept) && (console.log('Attachment found:', req.attachment, 'isAdmin:', isAdmin, 'department:', req.department, 'defaultDept:', defaultDept), true) && (
                          <div className="bg-stone-100/50 p-3 rounded-lg border border-stone-200/50">
                            <h4 className="text-[8px] font-black text-stone-400 uppercase tracking-widest mb-1 flex items-center gap-1">
                              <Paperclip size={10} /> Attachment
                            </h4>
                            <button onClick={() => setSelectedAttachment(req.attachment!)} className="text-xs font-bold text-maroon-bg uppercase underline">
                              View Attached File
                            </button>
                          </div>
                        )}

                        <div className="bg-white p-3 rounded-lg border border-stone-200 space-y-2.5 shadow-sm">
                          <div className="flex justify-between items-center mb-0.5">
                            <h4 className="text-[9px] font-black text-stone-400 uppercase tracking-widest">Requested Items</h4>
                            <div className="flex items-center gap-2">
                              {isAdmin && (
                                <button 
                                  onClick={(e) => { e.stopPropagation(); setModalEditingReq(req); }}
                                  className="min-h-[30px] px-2.5 py-1 text-[8px] font-black text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors flex items-center gap-1 uppercase tracking-tight shadow-2xs"
                                  aria-label={`Open Full Editor for requisition ${req.id}`}
                                >
                                  <Sparkles size={10} className="text-amber-600 dark:text-gold-text" /> Modal Editor
                                </button>
                              )}
                              {isEditable && !isCurrentlyEditing && (
                                <button 
                                  onClick={(e) => { e.stopPropagation(); startEditing(req); }}
                                  className="min-h-[30px] px-2.5 py-1 text-[8px] font-bold text-maroon-bg/80 hover:text-maroon-bg dark:text-gold-text flex items-center gap-1 uppercase tracking-tight transition-colors bg-stone-50 dark:bg-stone-800 rounded-lg border border-stone-200 dark:border-stone-700"
                                  aria-label={`Edit requisition ${req.id}`}
                                >
                                  <Edit3 size={10} /> Quick Edit
                                </button>
                              )}
                            </div>
                          </div>

                          {(req.prFor === 'Manila' || (isCurrentlyEditing && editPrFor === 'Manila')) && (() => {
                            const displayedItems = isCurrentlyEditing ? editItems : req.items;
                            const activeManilaItems = displayedItems.filter(it => !it.rejected);
                            const receivedManilaCount = activeManilaItems.filter(it => it.received || it.completed).length;
                            const totalActiveManila = activeManilaItems.length;
                            const allManilaReceived = totalActiveManila > 0 && receivedManilaCount === totalActiveManila;

                            return (
                              <div className="p-3 mb-2 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-900/50">
                                <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
                                  <div className="flex items-center gap-2">
                                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
                                      <PackageCheck size={14} className="text-amber-700 dark:text-gold-text" /> Manila Items Receiving Status
                                    </span>
                                    <span className={`text-[8px] font-black px-2 py-0.5 rounded-md uppercase tracking-tight ${
                                      allManilaReceived 
                                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300'
                                        : receivedManilaCount > 0
                                        ? 'bg-amber-100 text-amber-800 border border-amber-300 dark:bg-amber-900/50 dark:text-amber-300'
                                        : 'bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-400'
                                    }`}>
                                      {receivedManilaCount} of {totalActiveManila} Received
                                    </span>
                                  </div>

                                  {!isCurrentlyEditing && (isAdmin || defaultDept === 'Purchasing' || req.department === defaultDept) && (
                                    <div className="flex items-center gap-1.5">
                                      {!allManilaReceived ? (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleMarkAllItemsReceived(req, true);
                                          }}
                                          className="text-[8px] font-black uppercase tracking-wider px-2.5 py-1 rounded-lg bg-white dark:bg-stone-800 border border-amber-200 dark:border-stone-700 text-amber-900 dark:text-stone-200 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 transition-all shadow-xs flex items-center gap-1"
                                        >
                                          <Check size={10} /> Mark All Received
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleMarkAllItemsReceived(req, false);
                                          }}
                                          className="text-[8px] font-black uppercase tracking-wider px-2.5 py-1 rounded-lg bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-700 transition-all shadow-xs"
                                        >
                                          Reset All
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>

                                <div className="w-full bg-stone-200/80 dark:bg-stone-800 h-1.5 rounded-full overflow-hidden">
                                  <div 
                                    className="h-full bg-emerald-500 rounded-full transition-all duration-500" 
                                    style={{ width: `${totalActiveManila > 0 ? (receivedManilaCount / totalActiveManila) * 100 : 0}%` }}
                                  />
                                </div>

                                {allManilaReceived && totalActiveManila > 0 && req.status !== 'Completed' && !isCurrentlyEditing && (isAdmin || defaultDept === 'Purchasing') && (
                                  <div className="mt-2.5 pt-2 border-t border-amber-200/60 dark:border-amber-900/40 flex items-center justify-between gap-2 flex-wrap text-[10px]">
                                    <span className="text-emerald-800 dark:text-emerald-400 font-bold flex items-center gap-1">
                                      <CheckCircle2 size={12} className="text-emerald-600" /> All items received! Ready to complete this request?
                                    </span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleStatusUpdate(req.id, 'Completed');
                                      }}
                                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[9px] uppercase tracking-wider shadow-sm transition-colors flex items-center gap-1"
                                    >
                                      <CheckCircle2 size={10} /> Mark Request as Completed
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })()}

                          <div className="space-y-3">
                            <div className="flex items-center justify-between text-[9px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-400">
                              <span className="flex items-center gap-1">
                                <ArrowDownAZ size={11} className="text-amber-600 dark:text-amber-400" />
                                Requested Items • Food → Beverages → Non-Food → Office Supplies (A–Z)
                              </span>
                            </div>
                            {(sortItemsByCategoryAndName(isCurrentlyEditing ? editItems : req.items, inventory) as RequisitionItem[]).map(i => {
                              const itemCat = getItemCategory(i, inventory);
                              const catStyle = getCategoryBadgeStyle(itemCat);

                              return (
                              <div key={i.id} className="flex flex-col border-b border-stone-100 dark:border-stone-800 last:border-0 py-2.5">
                                <div className="flex items-center justify-between text-[11px] group">
                                  <div className="flex-1">
                                    <div className="flex items-center gap-1.5 mb-0.5 flex-wrap">
                                      <span className={`${i.rejected ? 'line-through text-stone-400' : 'text-stone-800 dark:text-stone-200'} font-bold text-xs uppercase`}>
                                        {i.name}
                                      </span>
                                      <span className={`text-[7px] font-black px-1.5 py-0.5 rounded-sm uppercase tracking-tighter border flex items-center gap-1 ${catStyle.badgeClass}`}>
                                        <span className={`w-1 h-1 rounded-full ${catStyle.dotClass}`} />
                                        {itemCat}
                                      </span>
                                      {(() => {
                                        const isReqManila = (req.prFor || (req.id.includes('MNL') ? 'Manila' : 'Local')) === 'Manila';
                                        const isWarehouseReq = req.id.includes('-WH-') || req.prFor === 'Warehouse';
                                        const itemSrc = isReqManila ? 'Purchase' : (isWarehouseReq || i.source === 'Warehouse' ? 'Warehouse' : (i.source || 'Purchase'));
                                        return (
                                          <span className={`text-[7px] font-black px-1.5 py-0.5 rounded-sm uppercase tracking-tighter ${
                                            itemSrc === 'Purchase' ? 'bg-amber-100 text-amber-700 border border-amber-200' : 'bg-blue-50 text-blue-700 border border-blue-100'
                                          }`}>
                                            {itemSrc}
                                          </span>
                                        );
                                      })()}
                                      {!isCurrentlyEditing && i.source === 'Purchase' && i.bought && (
                                        <span className="text-[7px] font-black px-1.5 py-0.5 rounded-sm uppercase tracking-tighter bg-green-100 text-green-700 border border-green-200">
                                          BOUGHT
                                        </span>
                                      )}
                                      {!isCurrentlyEditing && (i.received || i.completed) && (
                                        <span className="text-[7px] font-black px-1.5 py-0.5 rounded-sm uppercase tracking-tighter bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800 flex items-center gap-1">
                                          <CheckCircle2 size={8} /> RECEIVED
                                        </span>
                                      )}
                                      {!isCurrentlyEditing && i.rejected && (
                                        <span className="text-[7px] font-black px-1.5 py-0.5 rounded-sm uppercase tracking-tighter bg-red-100 text-red-700 border border-red-200">
                                          REJECTED
                                        </span>
                                      )}
                                      {!isCurrentlyEditing && !i.rejected && i.originalQuantity !== undefined && i.originalQuantity !== i.quantity && (
                                        <span className="text-[7px] font-black px-1.5 py-0.5 rounded-sm uppercase tracking-tighter bg-orange-100 text-orange-700 border border-orange-200">
                                          DECREASED
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[9px] text-stone-400 font-bold uppercase flex items-center gap-2 flex-wrap">
                                      <span>{i.unit}</span>
                                      {!isCurrentlyEditing && i.soh !== undefined && (
                                        <span className="bg-stone-100 dark:bg-stone-900 px-1.5 py-0.5 rounded text-[8px] font-black text-stone-600 dark:text-stone-400">
                                          SOH: {i.soh}
                                        </span>
                                      )}
                                      {!isCurrentlyEditing && (i.received || i.completed) && i.receivedAt && (
                                        <span className="text-[8px] font-medium text-emerald-700 dark:text-emerald-400">
                                          • Received {new Date(i.receivedAt).toLocaleDateString()}{i.receivedBy ? ` (${i.receivedBy})` : ''}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-3">
                                    {isCurrentlyEditing ? (
                                      <div className="flex flex-col gap-2 w-full my-1">
                                        <div className="flex items-center justify-between gap-2">
                                         <div className="flex items-center gap-2 flex-wrap">
                                           <div>
                                             <label className="block text-[8px] font-black text-stone-400 uppercase tracking-widest">QTY</label>
                                             <input 
                                               type="text"
                                               inputMode="decimal"
                                               value={i.quantity}
                                               onChange={(e) => {
                                                 const parsed = parseQuantity(e.target.value);
                                                 handleUpdateQty(i.id, parsed > 0 ? parsed : (e.target.value as any));
                                               }}
                                               onBlur={(e) => {
                                                 const parsed = parseQuantity(e.target.value);
                                                 handleUpdateQty(i.id, Math.max(0.001, parsed || 1));
                                               }}
                                               className="w-16 text-center py-1.5 bg-stone-50 border border-stone-200 rounded-lg text-stone-900 font-bold outline-none text-[11px] focus:ring-1 focus:ring-maroon-bg/10"
                                             />
                                           </div>
                                           <div>
                                             <label className="block text-[8px] font-black text-stone-400 uppercase tracking-widest">SOH</label>
                                             <input 
                                               type="number"
                                               min="0"
                                               value={i.soh !== undefined ? i.soh : ''}
                                               onChange={(e) => handleUpdateItemSoh(i.id, e.target.value === '' ? 0 : (parseInt(e.target.value) || 0))}
                                               className="w-16 text-center py-1.5 bg-stone-50 border border-stone-200 rounded-lg text-stone-900 font-bold outline-none text-[11px] focus:ring-1 focus:ring-maroon-bg/10"
                                               placeholder="0"
                                             />
                                           </div>
                                           {(req.prFor === 'Manila' || editPrFor === 'Manila') && (
                                             <div>
                                               <label className="block text-[8px] font-black text-stone-400 uppercase tracking-widest">STATUS</label>
                                               <button
                                                 type="button"
                                                 onClick={() => handleToggleEditItemReceived(i.id)}
                                                 className={`py-1.5 px-2.5 rounded-lg text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 border transition-colors ${
                                                   (i.received || i.completed)
                                                     ? 'bg-emerald-600 text-white border-emerald-600'
                                                     : 'bg-stone-50 text-stone-600 border-stone-200 hover:border-emerald-300'
                                                 }`}
                                               >
                                                 <CheckCircle2 size={11} />
                                                 {(i.received || i.completed) ? 'Received' : 'Pending'}
                                               </button>
                                             </div>
                                           )}
                                         </div>
                                          <button 
                                            onClick={() => handleRemoveItem(i.id)} 
                                            className="text-stone-300 hover:text-red-600 p-2 rounded-lg hover:bg-stone-50 transition-colors"
                                            aria-label={`Remove ${i.name}`}
                                          >
                                            <Trash2 size={14} />
                                          </button>
                                        </div>
                                        <input 
                                          type="text"
                                          placeholder="ITEM REMARKS (OPTIONAL)"
                                          value={i.remarks || ''}
                                          onChange={(e) => handleUpdateItemRemarks(i.id, e.target.value)}
                                          className="w-full px-3 py-1.5 bg-stone-50 border border-stone-200 rounded-lg text-xs font-bold text-stone-900 outline-none uppercase"
                                        />
                                      </div>
                                    ) : (
                                      <div className="flex items-center gap-2">
                                        <div className="flex items-center gap-1.5">
                                          {i.rejected ? (
                                            <span className="font-black text-stone-400 line-through">x{i.originalQuantity || i.quantity}</span>
                                          ) : i.originalQuantity !== undefined && i.originalQuantity !== i.quantity ? (
                                            <>
                                              <span className="text-stone-400 line-through text-[10px]">x{i.originalQuantity}</span>
                                              <span className="font-black text-orange-700 dark:text-orange-400">x{i.quantity}</span>
                                            </>
                                          ) : (
                                            <span className="font-black maroon-text dark:text-gold-text">x{i.quantity}</span>
                                          )}
                                        </div>

                                        {/* For Manila requests: Mark as Completed / Received button */}
                                        {req.prFor === 'Manila' && !i.rejected && (isAdmin || defaultDept === 'Purchasing' || req.department === defaultDept) && (
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleToggleItemReceived(req, i.id);
                                            }}
                                            className={`px-2.5 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all shadow-xs ${
                                              (i.received || i.completed)
                                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-700/20'
                                                : 'bg-stone-50 hover:bg-emerald-50 dark:bg-stone-800 dark:hover:bg-emerald-950/40 text-stone-600 dark:text-stone-300 hover:text-emerald-700 dark:hover:text-emerald-400 border border-stone-200 dark:border-stone-700 hover:border-emerald-300 dark:hover:border-emerald-700'
                                            }`}
                                            title={(i.received || i.completed) ? "Click to unmark as received" : "Click to mark as received / completed"}
                                            aria-label={`Toggle received status for ${i.name}`}
                                          >
                                            <CheckCircle2 size={11} className={(i.received || i.completed) ? 'text-white' : 'text-stone-400'} />
                                            <span>{(i.received || i.completed) ? 'Received' : 'Receive'}</span>
                                          </button>
                                        )}

                                        {/* Transfer item to another request button */}
                                        {!i.rejected && (
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleOpenTransferModal(req.id, i.id);
                                            }}
                                            className="px-2 py-1.5 rounded-lg text-[9px] font-bold text-stone-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 border border-transparent hover:border-blue-200 transition-colors flex items-center gap-1 cursor-pointer"
                                            title={`Transfer "${i.name}" to another request`}
                                            aria-label={`Transfer ${i.name} to another request`}
                                          >
                                            <ArrowRightLeft size={10} className="text-blue-500" />
                                            <span className="hidden sm:inline">Transfer</span>
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {/* Item level remarks */}
                                {!isCurrentlyEditing && i.remarks && (
                                  <div className="mt-1.5 text-[10px] text-stone-500 dark:text-stone-400 font-bold uppercase bg-stone-50 dark:bg-stone-900 px-2.5 py-1 rounded border border-stone-200/50 dark:border-stone-800">
                                    <span className="text-[8px] text-stone-400 mr-1.5">Remarks:</span> {i.remarks}
                                  </div>
                                )}

                                {/* Admin item level remarks */}
                                {!isCurrentlyEditing && i.adminRemarks && (
                                  <div className="mt-1 flex items-start gap-1 text-[10px] text-orange-700 dark:text-orange-400 bg-orange-50/50 dark:bg-orange-950/20 px-2 py-1 rounded border border-orange-100/50 dark:border-orange-900/30">
                                    <MessageSquare size={10} className="mt-0.5 flex-shrink-0 text-orange-500" />
                                    <span>
                                      <strong className="font-black uppercase tracking-tight text-[8px] mr-1">Admin Remark:</strong> 
                                      {i.adminRemarks}
                                    </span>
                                  </div>
                                )}

                                {/* Admin interactive controls per item */}
                                {!isCurrentlyEditing && isAdmin && (defaultDept === 'Purchasing' || defaultDept === 'Admin') && ['Pending', 'For signing', 'In Progress'].includes(req.status) && (
                                  <div className="flex items-center gap-2 mt-1.5">
                                    {(i.rejected || i.originalQuantity !== undefined) ? (
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleAdminItemAction(req, i.id, 'reset');
                                        }}
                                        className="text-[8px] font-black uppercase text-blue-700 hover:text-blue-900 bg-blue-50 dark:bg-blue-950/30 px-2 py-1 rounded border border-blue-100 dark:border-blue-900 flex items-center gap-1"
                                      >
                                        <RefreshCw size={8} /> Restore Item
                                      </button>
                                    ) : (
                                      <>
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setAdminItemForm({ reqId: req.id, itemId: i.id, type: 'decrease' });
                                            setAdminFormQty(Math.max(0.01, i.quantity > 1 ? i.quantity - 1 : Math.round(i.quantity * 50) / 100));
                                            setAdminFormRemarks('');
                                          }}
                                          className="text-[8px] font-black uppercase text-orange-700 hover:text-orange-900 bg-orange-50 dark:bg-orange-950/30 px-2 py-1 rounded border border-orange-100 dark:border-orange-900/50"
                                        >
                                          Decrease Qty
                                        </button>
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setAdminItemForm({ reqId: req.id, itemId: i.id, type: 'reject' });
                                            setAdminFormQty(1);
                                            setAdminFormRemarks('');
                                          }}
                                          className="text-[8px] font-black uppercase text-red-700 hover:text-red-900 bg-red-50 dark:bg-red-950/30 px-2 py-1 rounded border border-red-100 dark:border-red-900/50"
                                        >
                                          Reject Item
                                        </button>
                                      </>
                                    )}
                                  </div>
                                )}

                                {/* Admin Action input form for specific item */}
                                {adminItemForm?.reqId === req.id && adminItemForm?.itemId === i.id && (
                                  <div className="mt-2.5 p-3 bg-stone-50 dark:bg-stone-900/60 rounded-xl border border-stone-200 dark:border-stone-800 space-y-2.5">
                                    <div className="flex items-center gap-1.5">
                                      <ShieldCheck size={12} className="text-orange-500" />
                                      <span className="text-[9px] font-black uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                        Admin Action: {adminItemForm.type === 'decrease' ? 'Decrease Quantity' : 'Reject Item'}
                                      </span>
                                    </div>

                                    {adminItemForm.type === 'decrease' && (
                                      <div className="space-y-1">
                                        <label className="block text-[8px] font-black text-stone-400 dark:text-stone-500 uppercase tracking-widest">
                                          New Quantity (Current: {i.quantity})
                                        </label>
                                        <input 
                                          type="text"
                                          inputMode="decimal"
                                          placeholder="e.g. 0.25, 1/4"
                                          value={adminFormQty}
                                          onChange={(e) => setAdminFormQty(e.target.value)}
                                          onBlur={(e) => {
                                            const val = parseQuantity(e.target.value);
                                            setAdminFormQty(Math.min(i.quantity, Math.max(0.001, val || 0.001)));
                                          }}
                                          className="w-24 px-2.5 py-1.5 bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg text-xs font-bold text-stone-900 dark:text-stone-100 outline-none"
                                        />
                                      </div>
                                    )}

                                    <div className="space-y-1">
                                      <label className="block text-[8px] font-black text-stone-400 dark:text-stone-500 uppercase tracking-widest">
                                        Remarks / Justification
                                      </label>
                                      <input 
                                        type="text"
                                        placeholder="ENTER THE REASON FOR THIS CHANGE..."
                                        value={adminFormRemarks}
                                        onChange={(e) => setAdminFormRemarks(e.target.value.toUpperCase())}
                                        className="w-full px-3 py-2 bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg text-xs font-bold text-stone-900 dark:text-stone-100 outline-none uppercase placeholder:normal-case"
                                      />
                                    </div>

                                    <div className="flex justify-end gap-2">
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setAdminItemForm(null);
                                        }}
                                        className="px-2.5 py-1 text-[9px] font-black uppercase text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 rounded"
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          if (!adminFormRemarks.trim()) {
                                            toast.error("Please enter admin remarks");
                                            return;
                                          }
                                          handleAdminItemAction(
                                            req,
                                            i.id,
                                            adminItemForm.type,
                                            adminItemForm.type === 'decrease' ? Math.max(0.001, parseQuantity(adminFormQty) || 0.001) : undefined,
                                            adminFormRemarks
                                          );
                                          setAdminItemForm(null);
                                        }}
                                        className="px-3 py-1 text-[9px] font-black uppercase maroon-bg text-white dark:bg-gold-text dark:text-stone-950 rounded shadow-sm"
                                      >
                                        Confirm
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                            })}
                          </div>

                          {isCurrentlyEditing && (
                            <div className="pt-4 mt-2 space-y-2 border-t border-stone-100">
                               {/* Search/Add Input */}
                              <div className="relative" ref={searchContainerRef}>
                                  <input 
                                      type="text"
                                      placeholder="Search for items..."
                                      value={newItemName}
                                      onFocus={() => setShowSearchResults(true)}
                                      onChange={(e) => {
                                          setNewItemName(e.target.value.toUpperCase());
                                          setShowSearchResults(true);
                                      }}
                                      className="w-full px-4 py-3 bg-stone-50 border border-stone-200 rounded-xl text-[11px] font-bold text-stone-900 outline-none focus:ring-2 focus:ring-maroon-bg/5 transition-all uppercase placeholder:normal-case"
                                  />
                                   {showSearchResults && newItemName && (
                                      <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-stone-200 rounded-xl shadow-2xl z-50 flex flex-col max-h-[160px] overflow-hidden animate-in fade-in slide-in-from-top-1">
                                          <div className="overflow-y-auto custom-scrollbar">
                                              <button 
                                                  type="button" 
                                                  onClick={() => { setShowSearchResults(false); }} 
                                                  className="w-full flex items-center gap-3 p-3 hover:bg-stone-50 transition-colors border-b border-stone-50 group text-left"
                                              >
                                                  <div className="w-6 h-6 flex items-center justify-center rounded-lg bg-red-50 text-red-700 transition-colors group-hover:bg-maroon-bg group-hover:text-gold-text"><Plus size={12} strokeWidth={3} /></div>
                                                  <div className="flex-1">
                                                      <p className="text-[7px] font-black text-red-700 uppercase tracking-widest">Use Custom</p>
                                                      <p className="text-[10px] font-bold maroon-text italic leading-none">"{newItemName}"</p>
                                                  </div>
                                              </button>
                                              {filteredInventoryForEdit.map(item => (
                                                  <button key={item.id} type="button" onClick={() => selectInventoryItem(item)} className="w-full flex items-center gap-3 p-3 hover:bg-stone-50 transition-colors border-b border-stone-50 last:border-0 group text-left">
                                                      <div className="w-6 h-6 flex items-center justify-center rounded-lg bg-stone-100 text-stone-400 transition-colors group-hover:bg-maroon-bg group-hover:text-gold-text"><Layers size={12} /></div>
                                                      <div className="flex-1">
                                                          <p className="text-[10px] font-bold text-stone-800 leading-tight">{item.name}</p>
                                                          <p className="text-[8px] font-bold text-stone-400 mt-0.5 uppercase tracking-widest">{item.stock} {item.unit} available</p>
                                                      </div>
                                                  </button>
                                              ))}
                                          </div>
                                      </div>
                                  )}
                              </div>

                              {/* Qty, Unit, Add Button Row */}
                              <div className="flex gap-2">
                                <input 
                                  type="number"
                                  min="1"
                                  value={newItemQty}
                                  onChange={(e) => setNewItemQty(parseInt(e.target.value) || 1)}
                                  className="w-16 px-3 py-3 bg-stone-50 border border-stone-200 rounded-xl text-[11px] text-center font-bold outline-none focus:ring-2 focus:ring-maroon-bg/5"
                                />
                                <input 
                                  type="text" 
                                  placeholder="UNITS"
                                  value={newItemUnit}
                                  onChange={(e) => setNewItemUnit(e.target.value.toUpperCase())}
                                  className="flex-1 px-4 py-3 bg-stone-50 border border-stone-200 rounded-xl text-[11px] font-bold outline-none focus:ring-2 focus:ring-maroon-bg/5 uppercase"
                                />
                                <button 
                                  onClick={handleAddItem} 
                                  disabled={!newItemName} 
                                  className="w-12 h-12 flex items-center justify-center maroon-bg text-white rounded-xl active:scale-95 transition-transform disabled:opacity-50 shadow-md"
                                  aria-label="Add item to edit list"
                                >
                                  <Plus size={18} strokeWidth={3} />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>

                        {isCurrentlyEditing && (
                          <div className="grid grid-cols-2 gap-3 pt-2">
                            <button 
                              onClick={cancelEditing} 
                              className="py-3 bg-white border border-stone-200 text-stone-600 rounded-xl font-bold text-[11px] flex items-center justify-center gap-2 active:scale-95 transition-transform hover:bg-stone-50"
                            >
                              <X size={14} /> Cancel
                            </button>
                            <button 
                              onClick={() => saveEdits(req)} 
                              className="py-3 maroon-bg gold-text rounded-xl font-bold text-[11px] flex items-center justify-center gap-2 active:scale-95 transition-transform shadow-lg"
                            >
                              <Save size={14} /> Save
                            </button>
                          </div>
                        )}

                        {!isCurrentlyEditing && isAdmin && defaultDept === 'Purchasing' && getNextStatus(req) && (() => {
                          const nextStatus = getNextStatus(req)!;
                          const isWarehouseReq = req.id.includes('-WH-');
                          const isReleaseAction = isWarehouseReq && (nextStatus === 'For Pick Up' || nextStatus === 'Completed');

                          return (
                            <div className="pt-2">
                              <button 
                                onClick={(e) => { e.stopPropagation(); handleStatusUpdate(req.id, nextStatus); }}
                                disabled={isProcessing}
                                className={`w-full py-4 rounded-xl font-black text-[10px] flex items-center justify-center gap-2 active:scale-95 transition-transform shadow-lg border disabled:opacity-50 ${
                                  isReleaseAction 
                                    ? 'bg-blue-600 text-white border-blue-700 hover:bg-blue-700' 
                                    : 'maroon-accent-bg gold-text border-red-900/10'
                                }`}
                              >
                                {isProcessing ? 'Processing...' : isReleaseAction ? `RELEASE STOCK & MOVE TO ${nextStatus}` : `Process to ${nextStatus}`} 
                                {!isProcessing && <ArrowRight size={14} strokeWidth={3} />}
                              </button>
                            </div>
                          );
                        })()}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </AnimatePresence>
        {visibleCount < sortedRequisitions.length && (
          <div className="py-4 text-center">
            <button
              onClick={() => setVisibleCount(prev => Math.min(sortedRequisitions.length, prev + 20))}
              className="px-4 py-2 bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-xs"
            >
              Load More Requisitions ({visibleCount} of {sortedRequisitions.length} shown)
            </button>
          </div>
        )}
        {filteredRequisitions.length === 0 && (
          <motion.div 
            initial={isLightestMode ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            className="py-20 text-center bg-white rounded-2xl border border-stone-100 border-dashed"
          >
            <Search className="mx-auto mb-2 text-stone-200" size={32} />
            <p className="text-stone-400 text-[10px] font-black uppercase tracking-[0.3em]">No requisitions found</p>
          </motion.div>
        )}
      </div>
    </>
  )}

      {/* Status Update Confirmation Modal */}
      {confirmAction && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-300">
          <div className="bg-white w-full max-w-sm rounded-[32px] overflow-hidden shadow-2xl border border-stone-100 animate-in zoom-in-95 duration-300">
            <div className="p-8 text-center">
              <div className="w-16 h-16 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center mx-auto mb-6">
                <ShieldCheck size={32} />
              </div>
              <h3 className="text-xl font-black text-stone-900 uppercase tracking-tight mb-2">Update Status?</h3>
              <p className="text-stone-500 text-xs font-medium leading-relaxed">
                You are about to move requisition <span className="font-black text-stone-800">{confirmAction.id}</span> to <span className="font-black text-stone-800">{confirmAction.status}</span>.
              </p>
            </div>
            <div className="flex border-t border-stone-100">
              <button 
                onClick={() => setConfirmAction(null)}
                className="flex-1 py-5 text-stone-400 text-[10px] font-black uppercase tracking-widest hover:bg-stone-50 transition-colors"
              >
                Cancel
              </button>
              <button 
                onClick={executeStatusUpdate}
                className="flex-1 py-5 maroon-accent-bg gold-text text-[10px] font-black uppercase tracking-widest hover:bg-black transition-colors flex items-center justify-center gap-2"
              >
                <CheckCircle2 size={14} />
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rejection Modal */}
      {rejectId && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-300">
          <div className="bg-white w-full max-w-sm rounded-[32px] overflow-hidden shadow-2xl border border-stone-100 animate-in zoom-in-95 duration-300">
            <div className="p-8 text-center">
              <div className="w-16 h-16 bg-red-50 text-red-600 rounded-full flex items-center justify-center mx-auto mb-6">
                <Ban size={32} />
              </div>
              <h3 className="text-xl font-black text-stone-900 uppercase tracking-tight mb-2">Reject Request?</h3>
              <p className="text-stone-500 text-xs font-medium leading-relaxed mb-6">
                Provide a reason for rejecting requisition <span className="font-black text-stone-800">{rejectId}</span>.
              </p>
              
              <div className="relative mb-6">
                <MessageSquare className="absolute left-3 top-3 text-stone-400" size={14} />
                <textarea 
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value.toUpperCase())}
                  placeholder="ENTER REASON FOR REJECTION..."
                  className="w-full pl-9 pr-3 py-3 bg-stone-50 border border-stone-200 rounded-2xl text-[11px] font-bold text-stone-900 outline-none focus:ring-2 focus:ring-maroon-bg/5 min-h-[100px] uppercase"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button 
                  onClick={() => setRejectionType('Rejected')}
                  className={`py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border ${
                    rejectionType === 'Rejected' 
                    ? 'bg-red-600 text-white border-red-600 shadow-md' 
                    : 'bg-white text-stone-400 border-stone-200 hover:border-red-200'
                  }`}
                >
                  Rejected
                </button>
                <button 
                  onClick={() => setRejectionType('For Justification')}
                  className={`py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border ${
                    rejectionType === 'For Justification' 
                    ? 'bg-orange-500 text-white border-orange-500 shadow-md' 
                    : 'bg-white text-stone-400 border-stone-200 hover:border-orange-200'
                  }`}
                >
                  Justification
                </button>
              </div>
            </div>
            <div className="flex border-t border-stone-100">
              <button 
                onClick={() => { setRejectId(null); setRejectionReason(''); }}
                className="flex-1 py-5 text-stone-400 text-[10px] font-black uppercase tracking-widest hover:bg-stone-50 transition-colors"
              >
                Cancel
              </button>
              <button 
                onClick={handleReject}
                disabled={isProcessing || !rejectionReason.trim()}
                className="flex-1 py-5 maroon-accent-bg gold-text text-[10px] font-black uppercase tracking-widest hover:bg-black transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <CheckCircle2 size={14} />
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-300">
          <div className="bg-white w-full max-w-sm rounded-[32px] overflow-hidden shadow-2xl border border-stone-100 animate-in zoom-in-95 duration-300">
            <div className="p-8 text-center">
              <div className="w-16 h-16 bg-red-50 text-red-600 rounded-full flex items-center justify-center mx-auto mb-6">
                <AlertTriangle size={32} />
              </div>
              <h3 className="text-xl font-black text-stone-900 uppercase tracking-tight mb-2">Delete Requisition?</h3>
              <p className="text-stone-500 text-xs font-medium leading-relaxed">
                Are you sure you want to delete requisition <span className="font-black text-stone-800">{confirmDelete}</span>? This action cannot be undone.
              </p>
            </div>
            <div className="flex border-t border-stone-100">
              <button 
                onClick={() => setConfirmDelete(null)}
                className="flex-1 py-5 text-stone-400 text-[10px] font-black uppercase tracking-widest hover:bg-stone-50 transition-colors"
              >
                Cancel
              </button>
              <button 
                onClick={executeDelete}
                className="flex-1 py-5 bg-red-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-red-700 transition-colors flex items-center justify-center gap-2"
              >
                <Trash2 size={14} />
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
      <AttachmentModal 
          isOpen={!!selectedAttachment} 
          onClose={() => setSelectedAttachment(null)} 
          attachmentUrl={selectedAttachment || ''} 
        />
      {isAdmin && modalEditingReq && (
        <EditRequisitionModal
          isOpen={!!modalEditingReq}
          onClose={() => setModalEditingReq(null)}
          requisition={modalEditingReq}
          onSave={async (updatedReq) => {
            await onUpdateRequisition(updatedReq);
            setModalEditingReq(null);
          }}
          availableDepartments={availableDepartments}
          inventory={inventory}
          defaultDept={defaultDept}
          isAdmin={isAdmin}
          allRequisitions={requisitions}
        />
      )}
      {isAdmin && isCombineModalOpen && (
        <CombineRequisitionsModal
          isOpen={isCombineModalOpen}
          onClose={() => setIsCombineModalOpen(false)}
          requisitions={requisitions}
          initialReq1Id={combineReq1Id}
          initialReq2Id={combineReq2Id}
          onCombine={handleCombineRequisitions}
          availableDepartments={availableDepartments}
          inventory={inventory}
        />
      )}
      {isAdmin && isTransferModalOpen && (
        <TransferItemsModal
          isOpen={isTransferModalOpen}
          onClose={() => setIsTransferModalOpen(false)}
          requisitions={requisitions}
          initialSourceReqId={transferSourceReqId}
          initialItemId={transferItemId}
          initialTargetReqId={transferTargetReqId}
          onTransfer={handleTransferItems}
          inventory={inventory}
        />
      )}
      {isAdmin && isMasterItemsModalOpen && (
        <MasterRequestedItemsModal
          isOpen={isMasterItemsModalOpen}
          onClose={() => setIsMasterItemsModalOpen(false)}
          requisitions={requisitions}
          inventory={inventory}
        />
      )}
      {isAdmin && printingReq && (
        <PrintVoucherModal
          requisition={printingReq}
          allRequisitions={requisitions}
          departmentHeads={departmentHeads}
          onClose={() => setPrintingReq(null)}
          onStatusUpdate={onStatusUpdate}
        />
      )}
    </div>
  );
}
