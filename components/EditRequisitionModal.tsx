import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  X, 
  Save, 
  Calendar, 
  User, 
  MapPin, 
  PenTool, 
  AlertTriangle, 
  CheckCircle2, 
  Clock, 
  Layers, 
  Plus, 
  Trash2, 
  FileText, 
  Paperclip, 
  Tag, 
  PackageCheck, 
  ShoppingBag,
  RotateCcw,
  Sparkles,
  ArrowDownAZ,
  FileSpreadsheet
} from 'lucide-react';
import { 
  Requisition, 
  Department, 
  RequestStatus, 
  RemarkType, 
  PRForType, 
  RequisitionItem, 
  InventoryItem, 
  ItemSource,
  parseQuantity,
  formatQuantity,
  StandardItemCategory
} from '../types';
import { toast } from 'sonner';
import { 
  getItemCategory, 
  sortItemsByCategoryAndName, 
  getCategoryBadgeStyle,
  normalizeItemName,
  normalizeUnit,
  findWarehouseMatch
} from '../src/utils/itemCategory';
import MasterRequestedItemsModal from './MasterRequestedItemsModal';

interface EditRequisitionModalProps {
  isOpen: boolean;
  onClose: () => void;
  requisition: Requisition | null;
  onSave: (updatedReq: Requisition) => Promise<void> | void;
  availableDepartments: Department[];
  inventory: InventoryItem[];
  defaultDept: Department | null;
  isAdmin?: boolean;
  allRequisitions?: Requisition[];
}

const ALL_STATUSES: RequestStatus[] = [
  'Pending',
  'For signing',
  'In Progress',
  'For Pick Up',
  'Completed',
  'Rejected',
  'For Justification'
];

const STANDARD_REMARKS: RemarkType[] = [
  'Urgent',
  'Stock Replenishment',
  'Event Stock',
  'New/Replacement Item',
  'Payment'
];

export default function EditRequisitionModal({
  isOpen,
  onClose,
  requisition,
  onSave,
  availableDepartments,
  inventory,
  defaultDept,
  isAdmin,
  allRequisitions = []
}: EditRequisitionModalProps) {
  // Form State
  const [department, setDepartment] = useState<Department>(requisition?.department || 'Front Office');
  const [requester, setRequester] = useState(requisition?.requester || '');
  const [prFor, setPrFor] = useState<PRForType>(requisition?.prFor || 'Local');
  const [status, setStatus] = useState<RequestStatus>(requisition?.status || 'Pending');
  const [remarks, setRemarks] = useState<RemarkType | string>(requisition?.remarks || 'Stock Replenishment');
  const [description, setDescription] = useState(requisition?.description || '');
  const [eventDate, setEventDate] = useState(requisition?.eventDate || '');
  const [rejectionReason, setRejectionReason] = useState(requisition?.rejectionReason || '');
  const [attachment, setAttachment] = useState(requisition?.attachment || '');
  const [items, setItems] = useState<RequisitionItem[]>(() => 
    requisition ? sortItemsByCategoryAndName(requisition.items.map(item => ({ ...item })), inventory) : []
  );
  const [dateStr, setDateStr] = useState(() => {
    if (!requisition?.date) return '';
    const d = new Date(requisition.date);
    if (isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });

  // Master requested items spreadsheet modal state
  const [isMasterListOpen, setIsMasterListOpen] = useState(false);

  // New Item State
  const [newItemName, setNewItemName] = useState('');
  const [newItemQty, setNewItemQty] = useState<number | string>(1);
  const [newItemUnit, setNewItemUnit] = useState('UNITS');
  const [newItemSource, setNewItemSource] = useState<ItemSource>('Purchase');
  const [newItemSoh, setNewItemSoh] = useState<number>(0);
  const [newItemRemarks, setNewItemRemarks] = useState('');
  const [showItemSuggestions, setShowItemSuggestions] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const newItemInputRef = useRef<HTMLInputElement>(null);

  const handleSelectFromMasterList = (selected: {
    name: string;
    unit: string;
    quantity?: number;
    soh?: number;
    source?: ItemSource;
    pricePerUnit?: number;
    remarks?: string;
  }) => {
    setNewItemName(selected.name.toUpperCase());
    setNewItemUnit(selected.unit.toUpperCase());
    setNewItemQty(selected.quantity || 1);
    setNewItemSource(selected.source || 'Purchase');
    setNewItemSoh(selected.soh ?? 0);
    if (selected.remarks) {
      setNewItemRemarks(selected.remarks);
    }
  };

  const handleAddMultipleFromMasterList = (newItems: RequisitionItem[]) => {
    setItems(prev => {
      const merged = [...prev];
      newItems.forEach(newItem => {
        const cleanName = normalizeItemName(newItem.name);
        const existingIndex = merged.findIndex(i => normalizeItemName(i.name) === cleanName);
        if (existingIndex >= 0) {
          merged[existingIndex].quantity = Math.round((merged[existingIndex].quantity + newItem.quantity) * 1000) / 1000;
          merged[existingIndex].estimatedCost = (merged[existingIndex].estimatedCost || 0) + (newItem.estimatedCost || 0);
          merged[existingIndex].category = getItemCategory(merged[existingIndex], inventory, department);
        } else {
          merged.push({
            ...newItem,
            name: cleanName,
            unit: normalizeUnit(newItem.unit),
            category: getItemCategory(newItem, inventory, department)
          });
        }
      });
      return sortItemsByCategoryAndName(merged, inventory, department);
    });
  };

  // Sync state when requisition changes
  useEffect(() => {
    if (requisition) {
      setDepartment(requisition.department);
      setRequester(requisition.requester);
      setPrFor(requisition.prFor || 'Local');
      setStatus(requisition.status);
      setRemarks(requisition.remarks || 'Stock Replenishment');
      setDescription(requisition.description || '');
      setEventDate(requisition.eventDate || '');
      setRejectionReason(requisition.rejectionReason || '');
      setAttachment(requisition.attachment || '');
      setItems(sortItemsByCategoryAndName(requisition.items.map(item => ({ ...item })), inventory));
      
      const d = new Date(requisition.date);
      if (!isNaN(d.getTime())) {
        const pad = (n: number) => String(n).padStart(2, '0');
        setDateStr(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`);
      } else {
        setDateStr('');
      }
    }
  }, [requisition]);

  // Close item suggestions on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target as Node)) {
        setShowItemSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredInventory = useMemo(() => {
    if (!newItemName.trim()) return [];
    return inventory.filter(i => 
      i.name.toLowerCase().includes(newItemName.toLowerCase())
    ).slice(0, 8);
  }, [inventory, newItemName]);

  const handleSelectInventoryItem = (item: InventoryItem) => {
    setNewItemName(item.name.toUpperCase());
    setNewItemUnit(item.unit.toUpperCase());
    const hasStock = (item.stock || 0) > 0;
    setNewItemSource(hasStock ? 'Warehouse' : 'Purchase');
    setNewItemSoh(item.stock || 0);
    setShowItemSuggestions(false);
  };

  const handleAddNewItem = () => {
    if (!newItemName.trim()) {
      toast.error("Please enter an item name");
      return;
    }

    const inventoryItem = findWarehouseMatch(newItemName, inventory);
    const unitPrice = inventoryItem?.pricePerUnit || 0;
    const parsedQty = parseQuantity(newItemQty);
    if (!parsedQty || parsedQty <= 0) {
      toast.error("Please enter a valid quantity (e.g. 1, 0.25, or 1/4)");
      return;
    }
    const finalQty = Math.max(0.001, parsedQty);

    const cleanName = normalizeItemName(newItemName);
    const cleanUnit = normalizeUnit(newItemUnit);
    const detectedCategory = getItemCategory({ name: cleanName }, inventory, department);

    // Check if item with same normalized name already exists in current request
    const existingIndex = items.findIndex(it => normalizeItemName(it.name) === cleanName);

    if (existingIndex >= 0) {
      const updated = [...items];
      updated[existingIndex].quantity = Math.round((updated[existingIndex].quantity + finalQty) * 1000) / 1000;
      updated[existingIndex].estimatedCost = (updated[existingIndex].estimatedCost || 0) + (unitPrice * finalQty);
      updated[existingIndex].category = detectedCategory;
      if (newItemRemarks.trim()) {
        updated[existingIndex].remarks = [updated[existingIndex].remarks, newItemRemarks.trim().toUpperCase()].filter(Boolean).join('; ');
      }
      setItems(sortItemsByCategoryAndName(updated, inventory, department));
      toast.info(`Updated "${cleanName}" quantity to ${updated[existingIndex].quantity} ${updated[existingIndex].unit}`);
    } else {
      const newItem: RequisitionItem = {
        id: Math.random().toString(36).substring(2, 9),
        name: cleanName,
        quantity: finalQty,
        unit: cleanUnit,
        source: (prFor === 'Manila' || (newItemSoh !== undefined && newItemSoh <= 0) || ((inventoryItem?.stock ?? 0) <= 0)) ? 'Purchase' : newItemSource,
        soh: newItemSoh,
        estimatedCost: unitPrice * finalQty,
        availableStock: inventoryItem?.stock,
        remarks: newItemRemarks.trim() ? newItemRemarks.trim().toUpperCase() : undefined,
        category: detectedCategory
      };
      setItems(prev => sortItemsByCategoryAndName([...prev, newItem], inventory, department));
      toast.success(`Item "${newItem.name}" added`);
    }

    setNewItemName('');
    setNewItemQty(1);
    setNewItemUnit('UNITS');
    setNewItemSource('Purchase');
    setNewItemSoh(0);
    setNewItemRemarks('');
    setShowItemSuggestions(false);

    setTimeout(() => {
      newItemInputRef.current?.focus();
    }, 40);
  };

  const handleRemoveItem = (id: string) => {
    setItems(prev => prev.filter(it => it.id !== id));
  };

  const handleUpdateItemField = (id: string, field: keyof RequisitionItem, value: any) => {
    setItems(prev => prev.map(it => {
      if (it.id === id) {
        return { ...it, [field]: value };
      }
      return it;
    }));
  };

  const handleToggleItemReceived = (id: string) => {
    setItems(prev => prev.map(it => {
      if (it.id === id) {
        const isReceived = !(it.received || it.completed);
        return {
          ...it,
          received: isReceived,
          completed: isReceived,
          receivedAt: isReceived ? new Date().toISOString() : undefined,
          receivedBy: isReceived ? (defaultDept || 'Purchasing') : undefined
        };
      }
      return it;
    }));
  };

  const handleToggleItemBought = (id: string) => {
    setItems(prev => prev.map(it => {
      if (it.id === id) {
        return { ...it, bought: !it.bought };
      }
      return it;
    }));
  };

  const handleMarkAllReceived = (received: boolean) => {
    setItems(prev => prev.map(it => {
      if (it.rejected) return it;
      return {
        ...it,
        received,
        completed: received,
        receivedAt: received ? (it.receivedAt || new Date().toISOString()) : undefined,
        receivedBy: received ? (it.receivedBy || defaultDept || 'Purchasing') : undefined
      };
    }));
  };

  const handleMarkAllBought = (bought: boolean) => {
    setItems(prev => prev.map(it => {
      if (it.source !== 'Purchase') return it;
      return { ...it, bought };
    }));
  };

  const handleSave = async () => {
    if (!requester.trim()) {
      toast.error("Requester name is required");
      return;
    }
    if (items.length === 0) {
      toast.error("At least one item is required in the requisition");
      return;
    }

    setIsSaving(true);
    try {
      let finalDate = requisition.date;
      if (dateStr) {
        const parsed = new Date(dateStr);
        if (!isNaN(parsed.getTime())) {
          finalDate = parsed.toISOString();
        }
      }

      const updatedRequisition: Requisition = {
        ...requisition,
        department,
        requester: requester.trim().toUpperCase(),
        date: finalDate,
        prFor,
        status,
        remarks: remarks as RemarkType,
        description: description.trim() ? description.trim().toUpperCase() : '',
        eventDate: eventDate.trim() || undefined,
        rejectionReason: (status === 'Rejected' || status === 'For Justification') 
          ? (rejectionReason.trim() || undefined) 
          : undefined,
        attachment: attachment.trim() || undefined,
        items: sortItemsByCategoryAndName(
          prFor === 'Manila' ? items.map(i => ({ ...i, source: 'Purchase' as const })) : items,
          inventory,
          department
        )
      };

      await onSave(updatedRequisition);
      toast.success(`Requisition ${requisition.id} updated successfully`);
      onClose();
    } catch (err) {
      console.error("Save error:", err);
      toast.error("Failed to save requisition changes");
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen || !requisition) return null;

  return (
    <div 
      id="edit-requisition-modal"
      className="fixed inset-0 z-[120] flex items-center justify-center p-3 md:p-6 bg-stone-950/55 backdrop-blur-md overflow-y-auto animate-in fade-in duration-200"
    >
      <div className="bg-white dark:bg-stone-900 w-full max-w-4xl rounded-2xl shadow-2xl border border-stone-200 dark:border-stone-800 flex flex-col max-h-[92vh] overflow-hidden my-auto animate-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="px-6 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between bg-stone-50/70 dark:bg-stone-950/40">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="w-9 h-9 rounded-xl maroon-bg text-white dark:bg-gold-text dark:text-stone-950 flex items-center justify-center shadow-sm">
              <Sparkles size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-extrabold text-stone-900 dark:text-stone-100 uppercase tracking-tight">
                  Edit Any Detail • Requisition {requisition.id}
                </h3>
                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full uppercase bg-stone-200 dark:bg-stone-800 text-stone-700 dark:text-stone-300">
                  Full Access
                </span>
              </div>
              <p className="text-[10px] text-stone-500 dark:text-stone-400 font-medium">
                Modify any property, department, status, date, remarks, or items directly.
              </p>
            </div>
          </div>
          <button
            id="close-edit-modal-btn"
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-200/50 dark:hover:bg-stone-800 transition-colors"
            aria-label="Close edit dialog"
          >
            <X size={20} />
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar">

          {/* Section 1: Core Identification & Routing */}
          <div className="bg-stone-50/80 dark:bg-stone-950/40 p-4 rounded-2xl border border-stone-200/80 dark:border-stone-800 space-y-4">
            <h4 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-maroon-bg dark:text-gold-text flex items-center gap-1.5">
              <MapPin size={12} /> Requisition Routing & Core Info
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Department */}
              <div>
                <label className="block text-[10px] font-extrabold text-stone-500 uppercase tracking-wider mb-1">
                  Department
                </label>
                <select
                  id="edit-modal-department-select"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value as Department)}
                  className="w-full px-3 py-2.5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-maroon-bg/20"
                >
                  {availableDepartments.map(dept => (
                    <option key={dept} value={dept}>{dept}</option>
                  ))}
                </select>
              </div>

              {/* Requester */}
              <div>
                <label className="block text-[10px] font-extrabold text-stone-500 uppercase tracking-wider mb-1">
                  Requester Name
                </label>
                <input
                  id="edit-modal-requester-input"
                  type="text"
                  value={requester}
                  onChange={(e) => setRequester(e.target.value.toUpperCase())}
                  placeholder="REQUESTER NAME..."
                  className="w-full px-3 py-2.5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-maroon-bg/20 uppercase"
                />
              </div>

              {/* PR For */}
              <div>
                <label className="block text-[10px] font-extrabold text-stone-500 uppercase tracking-wider mb-1">
                  PR Location / Target
                </label>
                <select
                  id="edit-modal-prfor-select"
                  value={prFor}
                  onChange={(e) => setPrFor(e.target.value as PRForType)}
                  className="w-full px-3 py-2.5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-maroon-bg/20 uppercase"
                >
                  <option value="Local">Local</option>
                  <option value="Manila">Manila</option>
                </select>
              </div>

              {/* Date & Time */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[10px] font-extrabold text-stone-500 uppercase tracking-wider">
                    Date & Time
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date();
                      const pad = (n: number) => String(n).padStart(2, '0');
                      setDateStr(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`);
                    }}
                    className="text-[10px] font-extrabold text-maroon-bg dark:text-gold-text uppercase hover:underline"
                  >
                    Now
                  </button>
                </div>
                <input
                  id="edit-modal-date-input"
                  type="datetime-local"
                  value={dateStr}
                  onChange={(e) => setDateStr(e.target.value)}
                  className="w-full px-3 py-2.5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-maroon-bg/20"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Status, Purpose & Lifecycle */}
          <div className="bg-stone-50/80 dark:bg-stone-950/40 p-4 rounded-2xl border border-stone-200/80 dark:border-stone-800 space-y-4">
            <h4 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-maroon-bg dark:text-gold-text flex items-center gap-1.5">
              <Clock size={12} /> Status & Lifecycle Properties
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Status */}
              <div>
                <label className="block text-[10px] font-extrabold text-stone-500 uppercase tracking-wider mb-1">
                  Requisition Status
                </label>
                <select
                  id="edit-modal-status-select"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as RequestStatus)}
                  className="w-full px-3 py-2.5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-maroon-bg/20 uppercase"
                >
                  {ALL_STATUSES.map(st => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </div>

              {/* Purpose / Remarks */}
              <div>
                <label className="block text-[10px] font-extrabold text-stone-500 uppercase tracking-wider mb-1">
                  Purpose / Category
                </label>
                <select
                  id="edit-modal-remarks-select"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  className="w-full px-3 py-2.5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-maroon-bg/20"
                >
                  {STANDARD_REMARKS.map(rem => (
                    <option key={rem} value={rem}>{rem}</option>
                  ))}
                  {!STANDARD_REMARKS.includes(remarks as any) && (
                    <option value={remarks}>{remarks}</option>
                  )}
                </select>
              </div>

              {/* Event Date */}
              <div>
                <label className="block text-[10px] font-extrabold text-stone-500 uppercase tracking-wider mb-1">
                  Event Date (If applicable)
                </label>
                <input
                  id="edit-modal-eventdate-input"
                  type="date"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="w-full px-3 py-2.5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-maroon-bg/20"
                />
              </div>
            </div>

            {/* Rejection / Justification Reason (shown if status requires or if desired) */}
            {(status === 'Rejected' || status === 'For Justification' || rejectionReason) && (
              <div className="pt-1">
                <label className="block text-[10px] font-extrabold text-red-600 dark:text-red-400 uppercase tracking-wider mb-1 flex items-center gap-1">
                  <AlertTriangle size={11} /> Rejection / Justification Remarks
                </label>
                <input
                  id="edit-modal-rejection-input"
                  type="text"
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value.toUpperCase())}
                  placeholder="EXPLAIN REJECTION OR JUSTIFICATION REQUIREMENT..."
                  className="w-full px-3 py-2.5 bg-red-50/50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/40 rounded-xl text-xs font-bold text-red-900 dark:text-red-300 outline-none focus:ring-2 focus:ring-red-500/20 uppercase placeholder:normal-case"
                />
              </div>
            )}
          </div>

          {/* Section 3: Notes & Attachment */}
          <div className="bg-stone-50/80 dark:bg-stone-950/40 p-4 rounded-2xl border border-stone-200/80 dark:border-stone-800 space-y-3">
            <h4 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-maroon-bg dark:text-gold-text flex items-center gap-1.5">
              <FileText size={12} /> Notes & Attachment
            </h4>

            <div>
              <label className="block text-[10px] font-extrabold text-stone-500 uppercase tracking-wider mb-1">
                Request Details / Description
              </label>
              <textarea
                id="edit-modal-description-textarea"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value.toUpperCase())}
                placeholder="ENTER DETAILED JUSTIFICATION, SPECIFICATIONS, OR NOTES..."
                className="w-full px-3 py-2.5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-maroon-bg/20 uppercase placeholder:normal-case resize-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-extrabold text-stone-500 uppercase tracking-wider mb-1 flex items-center gap-1">
                <Paperclip size={11} /> Attachment File URL
              </label>
              <div className="flex gap-2">
                <input
                  id="edit-modal-attachment-input"
                  type="text"
                  value={attachment}
                  onChange={(e) => setAttachment(e.target.value)}
                  placeholder="HTTPS://... OR UPLOAD PATH"
                  className="flex-1 px-3 py-2 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-medium text-stone-900 dark:text-stone-100 outline-none"
                />
                {attachment && (
                  <button
                    type="button"
                    onClick={() => setAttachment('')}
                    className="px-3 py-2 text-[10px] font-extrabold uppercase rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-red-50 hover:text-red-600 text-stone-600 dark:text-stone-400 transition-colors"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Section 4: Requested Items Manager */}
          <div className="bg-stone-50/80 dark:bg-stone-950/40 p-4 rounded-2xl border border-stone-200/80 dark:border-stone-800 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h4 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-maroon-bg dark:text-gold-text flex items-center gap-1.5">
                <Layers size={12} /> Requested Items ({items.length})
              </h4>

              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => handleMarkAllReceived(true)}
                  className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg hover:bg-emerald-100 transition-colors flex items-center gap-1"
                >
                  <PackageCheck size={10} /> Mark All Received
                </button>
                <button
                  type="button"
                  onClick={() => handleMarkAllReceived(false)}
                  className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-700 rounded-lg hover:bg-stone-200 transition-colors"
                >
                  Reset Received
                </button>
                <button
                  type="button"
                  onClick={() => handleMarkAllBought(true)}
                  className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800 rounded-lg hover:bg-blue-100 transition-colors flex items-center gap-1"
                >
                  <ShoppingBag size={10} /> Mark All Bought
                </button>
              </div>
            </div>

            {/* Existing Items List */}
            <div className="flex items-center justify-between px-1 mb-1">
              <span className="text-[10px] font-extrabold uppercase text-amber-800 dark:text-amber-400 flex items-center gap-1.5">
                <ArrowDownAZ size={13} className="text-amber-600 dark:text-amber-400" />
                Line Items ({items.length}) • Sorted: Food → Beverages → Non-Food → Office Supplies (A–Z)
              </span>
            </div>

            <div className="space-y-2.5">
              {items.map((item, idx) => {
                const itemCat = getItemCategory(item, inventory, department);
                const catStyle = getCategoryBadgeStyle(itemCat);

                return (
                <div 
                  key={item.id}
                  className="p-3 bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 flex flex-col gap-2 shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                      <span className="text-[10px] font-bold text-stone-400 w-5">
                        #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const cycleOrder: StandardItemCategory[] = ['Food', 'Non-Food', 'Beverages', 'Office Supplies'];
                          const currentIndex = cycleOrder.indexOf(itemCat);
                          const nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % cycleOrder.length;
                          const nextCat = cycleOrder[nextIndex];
                          handleUpdateItemField(item.id, 'category', nextCat);
                          toast.success(`"${item.name}" category changed to ${nextCat}`);
                        }}
                        className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase border flex items-center gap-1 whitespace-nowrap cursor-pointer hover:opacity-85 hover:scale-105 active:scale-95 transition-all shadow-2xs select-none ${catStyle.badgeClass}`}
                        title="Click to toggle category (Food → Non-Food → Beverages → Office Supplies)"
                      >
                        <span className={`w-1 h-1 rounded-full ${catStyle.dotClass}`} />
                        {itemCat}
                      </button>
                      <input
                        type="text"
                        value={item.name}
                        onChange={(e) => handleUpdateItemField(item.id, 'name', e.target.value.toUpperCase())}
                        className="flex-1 px-2.5 py-1 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg text-xs font-bold text-stone-900 dark:text-stone-100 outline-none uppercase"
                        placeholder="ITEM NAME"
                      />
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {/* Qty */}
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] font-extrabold text-stone-400 uppercase">Qty:</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={item.quantity}
                          onChange={(e) => {
                            const parsed = parseQuantity(e.target.value);
                            handleUpdateItemField(item.id, 'quantity', parsed > 0 ? parsed : e.target.value);
                          }}
                          onBlur={(e) => {
                            const parsed = parseQuantity(e.target.value);
                            handleUpdateItemField(item.id, 'quantity', Math.max(0.001, parsed || 1));
                          }}
                          className="w-16 px-2 py-1 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg text-xs font-bold text-center text-stone-900 dark:text-stone-100 outline-none"
                        />
                      </div>

                      {/* Unit */}
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] font-extrabold text-stone-400 uppercase">Unit:</span>
                        <input
                          type="text"
                          value={item.unit}
                          onChange={(e) => handleUpdateItemField(item.id, 'unit', e.target.value.toUpperCase())}
                          className="w-20 px-2 py-1 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg text-xs font-bold text-center text-stone-900 dark:text-stone-100 outline-none uppercase"
                        />
                      </div>

                      {/* Source */}
                      <select
                        value={item.source || 'Purchase'}
                        onChange={(e) => handleUpdateItemField(item.id, 'source', e.target.value as ItemSource)}
                        className="px-2 py-1 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg text-[10px] font-bold text-stone-800 dark:text-stone-200 outline-none uppercase"
                        title="Source (Purchase / Warehouse / Department)"
                      >
                        <option value="Purchase">Purchase</option>
                        <option value="Warehouse">Warehouse</option>
                        <option value="Department">Department</option>
                      </select>

                      {/* Category Selector */}
                      <select
                        value={itemCat}
                        onChange={(e) => {
                          const newCat = e.target.value as StandardItemCategory;
                          handleUpdateItemField(item.id, 'category', newCat);
                          toast.success(`"${item.name}" category set to ${newCat}`);
                        }}
                        className="px-2 py-1 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg text-[10px] font-bold text-stone-800 dark:text-stone-200 outline-none uppercase"
                        title="Category (Food / Non-Food / Beverages / Office Supplies)"
                      >
                        <option value="Food">Food</option>
                        <option value="Non-Food">Non-Food</option>
                        <option value="Beverages">Beverages</option>
                        <option value="Office Supplies">Office Supplies</option>
                      </select>

                      {/* SOH */}
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] font-extrabold text-stone-400 uppercase">SOH:</span>
                        <input
                          type="number"
                          min="0"
                          value={item.soh || 0}
                          onChange={(e) => handleUpdateItemField(item.id, 'soh', Math.max(0, parseInt(e.target.value) || 0))}
                          className="w-16 px-2 py-1 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg text-xs font-bold text-center text-stone-900 dark:text-stone-100 outline-none"
                        />
                      </div>

                      {/* Delete Item */}
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(item.id)}
                        className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                        title="Delete Item"
                        aria-label={`Delete item ${item.name}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Secondary Item Row: Remarks & Interactive Status Toggles */}
                  <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-stone-100 dark:border-stone-800/80 text-[10px]">
                    <div className="flex-1 min-w-[180px]">
                      <input
                        type="text"
                        value={item.remarks || ''}
                        onChange={(e) => handleUpdateItemField(item.id, 'remarks', e.target.value ? e.target.value.toUpperCase() : undefined)}
                        placeholder="SPECIFIC REMARKS / BRAND / USAGE..."
                        className="w-full px-2.5 py-1 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg text-[10px] font-medium text-stone-700 dark:text-stone-300 outline-none uppercase placeholder:normal-case"
                      />
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {/* Received Toggle */}
                      <button
                        type="button"
                        onClick={() => handleToggleItemReceived(item.id)}
                        className={`px-2.5 py-1 rounded-lg font-extrabold text-[10px] uppercase tracking-wider flex items-center gap-1 border transition-colors ${
                          (item.received || item.completed)
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-stone-50 dark:bg-stone-800 text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                        }`}
                      >
                        <CheckCircle2 size={10} />
                        {(item.received || item.completed) ? 'Received' : 'Mark Received'}
                      </button>

                      {/* Bought Toggle */}
                      {item.source === 'Purchase' && (
                        <button
                          type="button"
                          onClick={() => handleToggleItemBought(item.id)}
                          className={`px-2.5 py-1 rounded-lg font-extrabold text-[10px] uppercase tracking-wider flex items-center gap-1 border transition-colors ${
                            item.bought
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-stone-50 dark:bg-stone-800 text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                          }`}
                        >
                          <ShoppingBag size={10} />
                          {item.bought ? 'Bought' : 'Mark Bought'}
                        </button>
                      )}

                      {/* Rejected Toggle */}
                      <button
                        type="button"
                        onClick={() => handleUpdateItemField(item.id, 'rejected', !item.rejected)}
                        className={`px-2 py-1 rounded-lg font-extrabold text-[10px] uppercase tracking-wider border transition-colors ${
                          item.rejected
                            ? 'bg-red-600 text-white border-red-600'
                            : 'bg-stone-50 dark:bg-stone-800 text-stone-400 border-stone-200 dark:border-stone-700 hover:text-red-500'
                        }`}
                      >
                        {item.rejected ? 'Rejected' : 'Reject'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
            </div>

            {/* Add New Item Sub-form */}
            <div className="pt-3 border-t border-stone-200 dark:border-stone-800 space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-stone-500 flex items-center gap-1">
                  <Plus size={11} /> Add Another Item
                </span>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setIsMasterListOpen(true)}
                    className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs"
                    title="Open Master Requested Items Spreadsheet"
                  >
                    <FileSpreadsheet size={11} className="text-amber-600 dark:text-amber-400" />
                    <span>Master List Spreadsheet</span>
                  </button>
                )}
              </div>

              <div className="relative" ref={searchContainerRef}>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <div className="sm:col-span-5 relative">
                    <input
                      ref={newItemInputRef}
                      type="text"
                      placeholder="ITEM NAME OR SEARCH INVENTORY..."
                      value={newItemName}
                      onFocus={() => setShowItemSuggestions(true)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddNewItem();
                        }
                      }}
                      onChange={(e) => {
                        setNewItemName(e.target.value.toUpperCase());
                        setShowItemSuggestions(true);
                      }}
                      className="w-full px-3 py-2 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 outline-none uppercase placeholder:normal-case"
                    />
                    
                    {/* Autocomplete Suggestions */}
                    {showItemSuggestions && filteredInventory.length > 0 && (
                      <div className="absolute left-0 right-0 top-full mt-1 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl shadow-xl z-50 max-h-48 overflow-y-auto">
                        {filteredInventory.map(item => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleSelectInventoryItem(item)}
                            className="w-full px-3 py-2 text-left hover:bg-stone-100 dark:hover:bg-stone-800 flex items-center justify-between border-b border-stone-100 dark:border-stone-800/50 last:border-0"
                          >
                            <span className="text-xs font-bold text-stone-900 dark:text-stone-100">{item.name}</span>
                            <span className="text-[10px] font-bold text-stone-400 uppercase">{item.stock} {item.unit}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="QTY"
                      value={newItemQty}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddNewItem();
                        }
                      }}
                      onChange={(e) => setNewItemQty(e.target.value)}
                      className="w-full px-2.5 py-2 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-bold text-center text-stone-900 dark:text-stone-100 outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <input
                      type="text"
                      placeholder="UNIT"
                      value={newItemUnit}
                      onChange={(e) => setNewItemUnit(e.target.value.toUpperCase())}
                      className="w-full px-2.5 py-2 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-bold text-center text-stone-900 dark:text-stone-100 outline-none uppercase"
                    />
                  </div>

                  <div className="sm:col-span-3 flex gap-1.5">
                    <select
                      value={newItemSource}
                      onChange={(e) => setNewItemSource(e.target.value as ItemSource)}
                      className="flex-1 px-2 py-2 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl text-[10px] font-bold text-stone-900 dark:text-stone-100 outline-none uppercase"
                    >
                      <option value="Purchase">Purchase</option>
                      <option value="Warehouse">Warehouse</option>
                    </select>

                    <button
                      type="button"
                      onClick={handleAddNewItem}
                      disabled={!newItemName.trim()}
                      className="px-4 py-2 maroon-bg text-white dark:bg-gold-text dark:text-stone-950 font-extrabold text-xs rounded-xl shadow-sm hover:opacity-90 disabled:opacity-40 transition-opacity flex items-center justify-center gap-1"
                    >
                      <Plus size={14} /> Add
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

        </div>

        {/* Modal Footer Controls */}
        <div className="px-6 py-4 border-t border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/40 flex items-center justify-between gap-3">
          <button
            id="cancel-edit-modal-btn"
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="px-5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 font-bold text-xs hover:bg-stone-100 dark:hover:bg-stone-700 transition-colors"
          >
            Cancel
          </button>

          <button
            id="save-edit-modal-btn"
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="px-6 py-2.5 rounded-xl maroon-bg text-white dark:bg-gold-text dark:text-stone-950 font-extrabold text-xs uppercase tracking-wider shadow-md hover:opacity-95 disabled:opacity-50 transition-all flex items-center gap-2"
          >
            {isSaving ? (
              <>Saving Changes...</>
            ) : (
              <>
                <Save size={14} /> Save All Changes
              </>
            )}
          </button>
        </div>

      </div>

      {/* Master Requested Items Spreadsheet Modal */}
      {isAdmin && (
        <MasterRequestedItemsModal
          isOpen={isMasterListOpen}
          onClose={() => setIsMasterListOpen(false)}
          requisitions={allRequisitions.length > 0 ? allRequisitions : (requisition ? [requisition] : [])}
          inventory={inventory}
          onSelectItem={handleSelectFromMasterList}
          onAddMultipleItems={handleAddMultipleFromMasterList}
        />
      )}
    </div>
  );
}
