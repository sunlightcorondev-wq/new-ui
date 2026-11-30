import React, { useState, useEffect, useMemo } from 'react';
import { 
  X, 
  GitMerge, 
  ArrowRightLeft, 
  Calendar, 
  User, 
  MapPin, 
  Check, 
  AlertTriangle, 
  Trash2, 
  Layers, 
  Sparkles, 
  FileText, 
  Package, 
  ArrowRight,
  Info,
  CheckCircle2,
  ArrowDownAZ
} from 'lucide-react';
import { 
  Requisition, 
  Department, 
  RequestStatus, 
  RemarkType, 
  PRForType, 
  RequisitionItem, 
  InventoryItem,
  formatQuantity,
  parseQuantity
} from '../types';
import { 
  getItemCategory, 
  sortItemsByCategoryAndName, 
  getCategoryBadgeStyle,
  normalizeItemName,
  normalizeUnit,
  findWarehouseMatch
} from '../src/utils/itemCategory';
import { toast } from 'sonner';

interface CombineRequisitionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  requisitions: Requisition[];
  initialReq1Id?: string | null;
  initialReq2Id?: string | null;
  onCombine: (combinedReq: Requisition, sourceReqId: string, deleteSource: boolean) => Promise<void> | void;
  availableDepartments: Department[];
  inventory: InventoryItem[];
}

export default function CombineRequisitionsModal({
  isOpen,
  onClose,
  requisitions,
  initialReq1Id,
  initialReq2Id,
  onCombine,
  availableDepartments,
  inventory
}: CombineRequisitionsModalProps) {
  // Selected request IDs
  const [req1Id, setReq1Id] = useState<string>(() => {
    if (initialReq1Id && requisitions.some(r => r.id === initialReq1Id)) {
      return initialReq1Id;
    }
    return requisitions.length > 0 ? requisitions[0].id : '';
  });

  const [req2Id, setReq2Id] = useState<string>(() => {
    if (initialReq2Id && initialReq2Id !== initialReq1Id && requisitions.some(r => r.id === initialReq2Id)) {
      return initialReq2Id;
    }
    const other = requisitions.find(r => r.id !== (initialReq1Id || (requisitions[0]?.id)));
    return other ? other.id : '';
  });

  // Settings
  const [mergeIdenticalItems, setMergeIdenticalItems] = useState<boolean>(true);
  const [deleteSourceReq, setDeleteSourceReq] = useState<boolean>(true);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);

  // Form overrides for combined requisition
  const req1 = requisitions.find(r => r.id === req1Id);
  const req2 = requisitions.find(r => r.id === req2Id);

  const [targetId, setTargetId] = useState<string>('');
  const [department, setDepartment] = useState<Department>('Front Office');
  const [requester, setRequester] = useState<string>('');
  const [remarks, setRemarks] = useState<RemarkType>('Stock Replenishment');
  const [prFor, setPrFor] = useState<PRForType>('Local');
  const [status, setStatus] = useState<RequestStatus>('Pending');
  const [description, setDescription] = useState<string>('');
  const [eventDate, setEventDate] = useState<string>('');
  
  // Custom combined items preview & editable list
  const [previewItems, setPreviewItems] = useState<RequisitionItem[]>([]);

  // When initial IDs or selected IDs change, initialize or update fields
  useEffect(() => {
    if (initialReq1Id && requisitions.some(r => r.id === initialReq1Id)) {
      setReq1Id(initialReq1Id);
    }
    if (initialReq2Id && requisitions.some(r => r.id === initialReq2Id)) {
      setReq2Id(initialReq2Id);
    }
  }, [initialReq1Id, initialReq2Id, requisitions]);

  // Ensure req2Id is different from req1Id
  useEffect(() => {
    if (req1Id && req2Id === req1Id) {
      const nextOther = requisitions.find(r => r.id !== req1Id);
      if (nextOther) {
        setReq2Id(nextOther.id);
      }
    }
  }, [req1Id, req2Id, requisitions]);

  // Recalculate combined preview items and default metadata whenever req1, req2, or merge mode changes
  useEffect(() => {
    if (!req1 || !req2) {
      setPreviewItems([]);
      return;
    }

    setTargetId(req1.id);
    setDepartment(req1.department);
    
    // Suggest combined requester if different
    if (req1.requester && req2.requester && req1.requester !== req2.requester) {
      setRequester(`${req1.requester} / ${req2.requester}`);
    } else {
      setRequester(req1.requester || req2.requester || '');
    }

    // Default remarks
    setRemarks(req1.remarks || req2.remarks || 'Stock Replenishment');

    // Manila if either request is Manila
    setPrFor((req1.prFor === 'Manila' || req2.prFor === 'Manila') ? 'Manila' : 'Local');
    
    // Status
    setStatus(req1.status || 'Pending');

    // Combined notes/description
    const notesParts: string[] = [];
    notesParts.push(`[Combined ${req1.id} + ${req2.id}]`);
    if (req1.description?.trim()) notesParts.push(req1.description.trim());
    if (req2.description?.trim()) notesParts.push(`(From ${req2.id}: ${req2.description.trim()})`);
    setDescription(notesParts.join(' '));

    setEventDate(req1.eventDate || req2.eventDate || '');

    // Combine Items
    if (mergeIdenticalItems) {
      const combinedMap = new Map<string, RequisitionItem>();
      
      const processItem = (item: RequisitionItem, fromReqId: string) => {
        const cleanName = normalizeItemName(item.name);
        if (!cleanName) return;
        const cleanUnit = normalizeUnit(item.unit);
        const key = cleanName;

        if (combinedMap.has(key)) {
          const existing = combinedMap.get(key)!;
          const mergedQty = Math.round((existing.quantity + item.quantity) * 1000) / 1000;
          
          // Recalculate cost
          const invMatch = findWarehouseMatch(cleanName, inventory);
          const unitPrice = invMatch?.pricePerUnit || (item.quantity > 0 ? (item.estimatedCost / item.quantity) : 0);
          const totalCost = unitPrice > 0 ? unitPrice * mergedQty : (existing.estimatedCost + item.estimatedCost);

          const combinedRemarks = [existing.remarks, item.remarks, `Combined ${existing.quantity}+${item.quantity}`]
            .filter(Boolean)
            .join('; ');

          const detectedCategory = getItemCategory({ name: cleanName, category: existing.category || item.category }, inventory, department);

          combinedMap.set(key, {
            ...existing,
            name: cleanName,
            unit: cleanUnit,
            quantity: mergedQty,
            estimatedCost: totalCost,
            remarks: combinedRemarks,
            availableStock: existing.availableStock ?? item.availableStock,
            soh: existing.soh ?? item.soh,
            category: detectedCategory
          });
        } else {
          const detectedCategory = getItemCategory({ name: cleanName, category: item.category }, inventory, department);
          combinedMap.set(key, {
            ...item,
            name: cleanName,
            unit: cleanUnit,
            id: `item-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
            remarks: item.remarks ? `${item.remarks} (from ${fromReqId})` : undefined,
            category: detectedCategory
          });
        }
      };

      req1.items.forEach(it => processItem(it, req1.id));
      req2.items.forEach(it => processItem(it, req2.id));

      setPreviewItems(sortItemsByCategoryAndName(Array.from(combinedMap.values()), inventory, department));
    } else {
      // Keep all items separate
      const allItems: RequisitionItem[] = [
        ...req1.items.map(it => ({
          ...it,
          id: `item-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
          remarks: it.remarks ? `${it.remarks} (from ${req1.id})` : `From ${req1.id}`
        })),
        ...req2.items.map(it => ({
          ...it,
          id: `item-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
          remarks: it.remarks ? `${it.remarks} (from ${req2.id})` : `From ${req2.id}`
        }))
      ];
      setPreviewItems(sortItemsByCategoryAndName(allItems, inventory));
    }
  }, [req1Id, req2Id, mergeIdenticalItems, requisitions, inventory]);

  // Swap Request 1 and Request 2
  const handleSwapRequests = () => {
    const temp = req1Id;
    setReq1Id(req2Id);
    setReq2Id(temp);
    toast.info("Swapped Primary and Secondary requests");
  };

  // Item modifications in preview
  const handleItemQtyChange = (itemId: string, newQtyStr: string) => {
    const parsed = parseQuantity(newQtyStr);
    if (parsed <= 0) return;
    setPreviewItems(prev => prev.map(item => {
      if (item.id === itemId) {
        const invMatch = findWarehouseMatch(item.name, inventory);
        const unitPrice = invMatch?.pricePerUnit || (item.quantity > 0 ? (item.estimatedCost / item.quantity) : 0);
        return {
          ...item,
          quantity: parsed,
          estimatedCost: unitPrice > 0 ? unitPrice * parsed : item.estimatedCost
        };
      }
      return item;
    }));
  };

  const handleRemovePreviewItem = (itemId: string) => {
    setPreviewItems(prev => prev.filter(item => item.id !== itemId));
    toast.info("Item removed from combined request");
  };

  // Submit combination
  const handleConfirmCombine = async () => {
    if (!req1 || !req2) {
      toast.error("Please select two distinct requisitions to combine");
      return;
    }

    if (req1.id === req2.id) {
      toast.error("Please select two different requisitions to combine");
      return;
    }

    if (previewItems.length === 0) {
      toast.error("Combined requisition must have at least one line item");
      return;
    }

    setIsProcessing(true);
    try {
      const combinedReq: Requisition = {
        ...req1,
        id: targetId.trim() || req1.id,
        department,
        requester: requester.trim().toUpperCase() || req1.requester,
        remarks,
        prFor,
        status,
        description: description.trim() || undefined,
        eventDate: eventDate.trim() || undefined,
        items: sortItemsByCategoryAndName(previewItems, inventory),
        // Preserve attachment if exists
        attachment: req1.attachment || req2.attachment
      };

      await onCombine(combinedReq, req2.id, deleteSourceReq);
      toast.success(`Successfully combined ${req2.id} into ${combinedReq.id}!`);
      onClose();
    } catch (err) {
      console.error("Failed to combine requisitions:", err);
      toast.error("Failed to combine requisitions");
    } finally {
      setIsProcessing(false);
    }
  };

  const totalCost = useMemo(() => {
    return previewItems.reduce((sum, it) => sum + (it.estimatedCost || 0), 0);
  }, [previewItems]);

  const req1TotalCost = useMemo(() => {
    return req1 ? req1.items.reduce((sum, it) => sum + (it.estimatedCost || 0), 0) : 0;
  }, [req1]);

  const req2TotalCost = useMemo(() => {
    return req2 ? req2.items.reduce((sum, it) => sum + (it.estimatedCost || 0), 0) : 0;
  }, [req2]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-6 bg-stone-950/55 backdrop-blur-sm animate-in fade-in duration-200">
      <div 
        className="bg-white dark:bg-stone-900 border border-stone-200/80 rounded-2xl shadow-[0_30px_80px_-30px_rgba(28,25,23,0.45)] dark:border-white/[0.08] w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
        role="dialog"
        aria-modal="true"
        aria-labelledby="combine-modal-title"
      >
        {/* Header */}
        <div className="px-6 py-4.5 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between bg-stone-50/80 dark:bg-stone-950/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 dark:bg-amber-400/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shadow-xs">
              <GitMerge size={20} />
            </div>
            <div>
              <h2 id="combine-modal-title" className="text-base sm:text-lg font-extrabold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                Combine 2 Requests
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-800 uppercase tracking-wider">
                  Consolidation
                </span>
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Merge two purchase requisitions into a single order with consolidated quantities and line items.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-xl hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-xs">
          
          {/* SELECTION BOX: Request 1 & Request 2 with Swap */}
          <div className="grid grid-cols-1 md:grid-cols-11 gap-3 items-center">
            
            {/* Request 1 (Primary / Destination) */}
            <div className="md:col-span-5 bg-stone-50 dark:bg-stone-950/60 border-2 border-amber-500/40 dark:border-amber-500/30 rounded-2xl p-4 space-y-2.5 relative">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                  <CheckCircle2 size={12} /> Target Request (Keep)
                </span>
                <span className="text-[10px] font-bold text-stone-400">Request 1</span>
              </div>

              <select
                value={req1Id}
                onChange={(e) => setReq1Id(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-amber-500"
              >
                {requisitions.map(r => (
                  <option key={r.id} value={r.id} disabled={r.id === req2Id}>
                    {r.id} • {r.department} • {r.requester} ({r.items.length} items)
                  </option>
                ))}
              </select>

              {req1 && (
                <div className="p-2.5 bg-white dark:bg-stone-900/90 rounded-xl border border-stone-200/80 dark:border-stone-800 space-y-1 text-[11px]">
                  <div className="flex justify-between items-center font-bold">
                    <span className="text-stone-800 dark:text-stone-200">{req1.department}</span>
                    <span className="px-1.5 py-0.2 rounded bg-stone-100 dark:bg-stone-800 font-mono text-[10px]">
                      {req1.status}
                    </span>
                  </div>
                  <div className="flex justify-between text-stone-500">
                    <span>Requester: {req1.requester}</span>
                    <span>{req1.items.length} line items</span>
                  </div>
                  <div className="flex justify-between text-stone-500 text-[10px]">
                    <span>PR For: {req1.prFor || 'Local'}</span>
                    <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      ₱{req1TotalCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Swap Button */}
            <div className="md:col-span-1 flex justify-center py-1">
              <button
                type="button"
                onClick={handleSwapRequests}
                className="p-2.5 rounded-2xl bg-stone-100 dark:bg-stone-800 hover:bg-amber-100 dark:hover:bg-amber-950/60 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:text-amber-700 transition-all shadow-xs cursor-pointer active:scale-95"
                title="Swap Target and Source requests"
              >
                <ArrowRightLeft size={16} />
              </button>
            </div>

            {/* Request 2 (Secondary / Merged Source) */}
            <div className="md:col-span-5 bg-stone-50 dark:bg-stone-950/60 border border-stone-200 dark:border-stone-800 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-stone-600 dark:text-stone-400 flex items-center gap-1.5">
                  <GitMerge size={12} /> Source Request (Merge in)
                </span>
                <span className="text-[10px] font-bold text-stone-400">Request 2</span>
              </div>

              <select
                value={req2Id}
                onChange={(e) => setReq2Id(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-amber-500"
              >
                {requisitions.map(r => (
                  <option key={r.id} value={r.id} disabled={r.id === req1Id}>
                    {r.id} • {r.department} • {r.requester} ({r.items.length} items)
                  </option>
                ))}
              </select>

              {req2 && (
                <div className="p-2.5 bg-white dark:bg-stone-900/90 rounded-xl border border-stone-200/80 dark:border-stone-800 space-y-1 text-[11px]">
                  <div className="flex justify-between items-center font-bold">
                    <span className="text-stone-800 dark:text-stone-200">{req2.department}</span>
                    <span className="px-1.5 py-0.2 rounded bg-stone-100 dark:bg-stone-800 font-mono text-[10px]">
                      {req2.status}
                    </span>
                  </div>
                  <div className="flex justify-between text-stone-500">
                    <span>Requester: {req2.requester}</span>
                    <span>{req2.items.length} line items</span>
                  </div>
                  <div className="flex justify-between text-stone-500 text-[10px]">
                    <span>PR For: {req2.prFor || 'Local'}</span>
                    <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      ₱{req2TotalCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>
              )}
            </div>

          </div>

          {/* MERGE PREFERENCES & LOGIC */}
          <div className="bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 rounded-2xl p-4 space-y-3">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-950 dark:text-amber-200 flex items-center gap-2">
              <Sparkles size={14} className="text-amber-600 dark:text-gold-text" /> Combination Preferences
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Toggle 1: Merge Identical Items */}
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-white dark:bg-stone-900 border border-amber-200/70 dark:border-amber-900/40 cursor-pointer hover:bg-amber-50/30 transition-colors">
                <input
                  type="checkbox"
                  checked={mergeIdenticalItems}
                  onChange={(e) => setMergeIdenticalItems(e.target.checked)}
                  className="rounded border-stone-300 accent-amber-600 mt-0.5 cursor-pointer"
                />
                <div className="space-y-0.5">
                  <span className="font-bold text-stone-900 dark:text-stone-100 block">
                    Combine Identical Items (Sum Quantities)
                  </span>
                  <span className="text-[11px] text-stone-500 leading-tight block">
                    If both requests contain the same item and unit, sum their quantities together into one line item.
                  </span>
                </div>
              </label>

              {/* Toggle 2: Remove Source Requisition after Combine */}
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-white dark:bg-stone-900 border border-amber-200/70 dark:border-amber-900/40 cursor-pointer hover:bg-amber-50/30 transition-colors">
                <input
                  type="checkbox"
                  checked={deleteSourceReq}
                  onChange={(e) => setDeleteSourceReq(e.target.checked)}
                  className="rounded border-stone-300 accent-amber-600 mt-0.5 cursor-pointer"
                />
                <div className="space-y-0.5">
                  <span className="font-bold text-stone-900 dark:text-stone-100 block">
                    Remove Second Request from Active Queue
                  </span>
                  <span className="text-[11px] text-stone-500 leading-tight block">
                    {deleteSourceReq 
                      ? "Delete Request 2 from database to prevent duplicate purchasing." 
                      : "Keep Request 2 and mark as Completed (Merged into Request 1)."}
                  </span>
                </div>
              </label>
            </div>
          </div>

          {/* COMBINED REQUISITION DETAILS FORM */}
          <div className="space-y-3">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-stone-700 dark:text-stone-300 flex items-center gap-2">
              <FileText size={14} /> Consolidated Order Details
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              {/* Target PR ID */}
              <div>
                <label className="block text-[10px] font-extrabold uppercase text-stone-500 mb-1">Preserved PR ID</label>
                <input
                  type="text"
                  value={targetId}
                  onChange={(e) => setTargetId(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-xl font-mono font-bold text-stone-900 dark:text-stone-100"
                />
              </div>

              {/* Department */}
              <div>
                <label className="block text-[10px] font-extrabold uppercase text-stone-500 mb-1">Department</label>
                <select
                  value={department}
                  onChange={(e) => setDepartment(e.target.value as Department)}
                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-xl font-bold text-stone-900 dark:text-stone-100"
                >
                  {availableDepartments.map(d => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>

              {/* Requester */}
              <div>
                <label className="block text-[10px] font-extrabold uppercase text-stone-500 mb-1">Requester Name</label>
                <input
                  type="text"
                  value={requester}
                  onChange={(e) => setRequester(e.target.value)}
                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-xl font-bold text-stone-900 dark:text-stone-100"
                />
              </div>

              {/* PR Destination */}
              <div>
                <label className="block text-[10px] font-extrabold uppercase text-stone-500 mb-1">PR Destination</label>
                <select
                  value={prFor}
                  onChange={(e) => setPrFor(e.target.value as PRForType)}
                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-xl font-bold text-stone-900 dark:text-stone-100"
                >
                  <option value="Local">Local</option>
                  <option value="Manila">Manila</option>
                </select>
              </div>

              {/* Remarks */}
              <div>
                <label className="block text-[10px] font-extrabold uppercase text-stone-500 mb-1">Classification Remarks</label>
                <select
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value as RemarkType)}
                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-xl font-bold text-stone-900 dark:text-stone-100"
                >
                  {(['Urgent', 'Stock Replenishment', 'Event Stock', 'New/Replacement Item', 'Payment'] as RemarkType[]).map(rm => (
                    <option key={rm} value={rm}>{rm}</option>
                  ))}
                </select>
              </div>

              {/* Status */}
              <div>
                <label className="block text-[10px] font-extrabold uppercase text-stone-500 mb-1">Initial Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as RequestStatus)}
                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-xl font-bold text-stone-900 dark:text-stone-100"
                >
                  {(['Pending', 'For signing', 'In Progress', 'For Pick Up', 'Completed'] as RequestStatus[]).map(st => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </div>

              {/* Combined Notes / Description */}
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-extrabold uppercase text-stone-500 mb-1">Combined Purpose / Notes</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-xl text-stone-900 dark:text-stone-100"
                />
              </div>
            </div>
          </div>

          {/* COMBINED LINE ITEMS PREVIEW */}
          <div className="space-y-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-stone-700 dark:text-stone-300 flex items-center gap-2">
                  <Package size={14} /> Consolidated Items ({previewItems.length} lines)
                </h3>
                <span className="text-[10px] font-extrabold uppercase text-amber-800 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 px-2 py-0.5 rounded-md border border-amber-200 dark:border-amber-900 flex items-center gap-1">
                  <ArrowDownAZ size={11} /> Food → Beverages → Non-Food → Office Supplies (A–Z)
                </span>
              </div>
              <div className="text-[11px] font-bold text-stone-500">
                Combined Est. Total: <span className="text-emerald-600 dark:text-emerald-400 font-mono font-extrabold">₱{totalCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              </div>
            </div>

            <div className="border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden bg-white dark:bg-stone-900">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-stone-100 dark:bg-stone-950 text-stone-500 font-extrabold uppercase tracking-wider text-[10px] border-b border-stone-200 dark:border-stone-800">
                  <tr>
                    <th className="p-2.5 w-8 text-center">#</th>
                    <th className="p-2.5">Item Name & Details</th>
                    <th className="p-2.5 w-24 text-right">Quantity</th>
                    <th className="p-2.5 w-20">Unit</th>
                    <th className="p-2.5 w-28 text-right">Est. Cost</th>
                    <th className="p-2.5 w-24 text-center">Source</th>
                    <th className="p-2.5 w-12 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                  {previewItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-stone-400 italic">
                        No items in combined list.
                      </td>
                    </tr>
                  ) : (
                    previewItems.map((item, idx) => {
                      const itemCat = getItemCategory(item, inventory);
                      const catStyle = getCategoryBadgeStyle(itemCat);

                      return (
                      <tr key={item.id} className="hover:bg-stone-50 dark:hover:bg-stone-800/50">
                        <td className="p-2.5 text-center text-stone-400 font-mono text-[10px]">
                          {idx + 1}
                        </td>
                        <td className="p-2.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-stone-900 dark:text-stone-100">{item.name}</span>
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold uppercase border flex items-center gap-1 ${catStyle.badgeClass}`}>
                              <span className={`w-1 h-1 rounded-full ${catStyle.dotClass}`} />
                              {itemCat}
                            </span>
                          </div>
                          {item.remarks && (
                            <div className="text-[10px] text-amber-700 dark:text-amber-400 italic mt-0.5">
                              {item.remarks}
                            </div>
                          )}
                        </td>
                        <td className="p-2.5 text-right">
                          <input
                            type="text"
                            defaultValue={formatQuantity(item.quantity)}
                            onBlur={(e) => handleItemQtyChange(item.id, e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                handleItemQtyChange(item.id, (e.target as HTMLInputElement).value);
                              }
                            }}
                            className="w-20 px-2 py-1 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg text-right font-mono font-bold"
                          />
                        </td>
                        <td className="p-2.5 text-stone-500 uppercase font-semibold">
                          {item.unit}
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold text-stone-700 dark:text-stone-300">
                          ₱{(item.estimatedCost || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="p-2.5 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                            item.source === 'Warehouse'
                              ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                              : 'bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300'
                          }`}>
                            {item.source}
                          </span>
                        </td>
                        <td className="p-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemovePreviewItem(item.id)}
                            className="p-1 text-stone-400 hover:text-red-600 rounded transition-colors"
                            title="Remove item from combined request"
                          >
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                  )}
                </tbody>
              </table>
            </div>
          </div>

        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-stone-950/70 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 font-bold transition-colors cursor-pointer"
          >
            Cancel
          </button>

          <button
            type="button"
            id="btn-confirm-combine-requests"
            onClick={handleConfirmCombine}
            disabled={isProcessing || !req1 || !req2 || req1.id === req2.id || previewItems.length === 0}
            className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 active:scale-95 text-stone-950 font-extrabold uppercase tracking-wider flex items-center gap-2 shadow-md transition-all disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
          >
            <GitMerge size={16} />
            <span>
              {isProcessing ? 'Combining Requests...' : `Confirm & Combine into ${targetId || req1?.id || 'Request'}`}
            </span>
          </button>
        </div>

      </div>
    </div>
  );
}
