import React, { useState, useEffect, useMemo } from 'react';
import { 
  X, 
  ArrowRightLeft, 
  MoveRight, 
  Package, 
  Check, 
  AlertTriangle, 
  Sparkles, 
  CheckCircle2, 
  Layers,
  ArrowRight,
  Info,
  CornerUpRight,
  ArrowDownAZ
} from 'lucide-react';
import { 
  Requisition, 
  RequisitionItem, 
  InventoryItem, 
  formatQuantity, 
  parseQuantity 
} from '../types';
import { toast } from 'sonner';
import { getItemCategory, sortItemsByCategoryAndName, getCategoryBadgeStyle, findWarehouseMatch } from '../src/utils/itemCategory';

interface TransferItemsModalProps {
  isOpen: boolean;
  onClose: () => void;
  requisitions: Requisition[];
  initialSourceReqId?: string | null;
  initialItemId?: string | null;
  initialTargetReqId?: string | null;
  onTransfer: (
    sourceReqId: string,
    targetReqId: string,
    updatedSourceReq: Requisition,
    updatedTargetReq: Requisition
  ) => Promise<void> | void;
  inventory: InventoryItem[];
}

interface TransferItemRow {
  item: RequisitionItem;
  selected: boolean;
  transferQty: number;
}

export default function TransferItemsModal({
  isOpen,
  onClose,
  requisitions,
  initialSourceReqId,
  initialItemId,
  initialTargetReqId,
  onTransfer,
  inventory
}: TransferItemsModalProps) {
  // Source & Destination Request IDs
  const [sourceId, setSourceId] = useState<string>(() => {
    if (initialSourceReqId && requisitions.some(r => r.id === initialSourceReqId)) {
      return initialSourceReqId;
    }
    return requisitions.length > 0 ? requisitions[0].id : '';
  });

  const [targetId, setTargetId] = useState<string>(() => {
    if (initialTargetReqId && initialTargetReqId !== initialSourceReqId && requisitions.some(r => r.id === initialTargetReqId)) {
      return initialTargetReqId;
    }
    const other = requisitions.find(r => r.id !== (initialSourceReqId || requisitions[0]?.id));
    return other ? other.id : '';
  });

  const [mergeIdentical, setMergeIdentical] = useState<boolean>(true);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);

  // Selected item states: map of itemId -> TransferItemRow
  const [transferRows, setTransferRows] = useState<Record<string, TransferItemRow>>({});

  const sourceReq = useMemo(() => requisitions.find(r => r.id === sourceId), [requisitions, sourceId]);
  const targetReq = useMemo(() => requisitions.find(r => r.id === targetId), [requisitions, targetId]);

  // Sync initial props
  useEffect(() => {
    if (initialSourceReqId && requisitions.some(r => r.id === initialSourceReqId)) {
      setSourceId(initialSourceReqId);
    }
    if (initialTargetReqId && requisitions.some(r => r.id === initialTargetReqId)) {
      setTargetId(initialTargetReqId);
    }
  }, [initialSourceReqId, initialTargetReqId, requisitions]);

  // Keep targetId distinct from sourceId
  useEffect(() => {
    if (sourceId && targetId === sourceId) {
      const nextOther = requisitions.find(r => r.id !== sourceId);
      if (nextOther) {
        setTargetId(nextOther.id);
      }
    }
  }, [sourceId, targetId, requisitions]);

  // Populate transfer rows when source requisition changes or initialItemId changes
  useEffect(() => {
    if (!sourceReq) {
      setTransferRows({});
      return;
    }

    const rows: Record<string, TransferItemRow> = {};
    sourceReq.items.forEach(it => {
      // If initialItemId is specified, select only that item by default; otherwise select all
      const isInitial = initialItemId ? (it.id === initialItemId) : true;
      rows[it.id] = {
        item: it,
        selected: isInitial,
        transferQty: it.quantity
      };
    });
    setTransferRows(rows);
  }, [sourceReq, initialItemId]);

  // Toggle selection for an item
  const handleToggleSelect = (itemId: string) => {
    setTransferRows(prev => {
      const curr = prev[itemId];
      if (!curr) return prev;
      return {
        ...prev,
        [itemId]: {
          ...curr,
          selected: !curr.selected
        }
      };
    });
  };

  // Select all / Deselect all
  const handleSelectAll = (select: boolean) => {
    setTransferRows(prev => {
      const next: Record<string, TransferItemRow> = {};
      Object.keys(prev).forEach(key => {
        next[key] = {
          ...prev[key],
          selected: select
        };
      });
      return next;
    });
  };

  // Update transfer quantity
  const handleQtyChange = (itemId: string, rawVal: string) => {
    const parsed = parseQuantity(rawVal);
    setTransferRows(prev => {
      const curr = prev[itemId];
      if (!curr) return prev;
      const maxQty = curr.item.quantity;
      const validQty = Math.max(0.001, Math.min(parsed || 0, maxQty));
      return {
        ...prev,
        [itemId]: {
          ...curr,
          transferQty: validQty
        }
      };
    });
  };

  // Swap Source and Target
  const handleSwap = () => {
    const temp = sourceId;
    setSourceId(targetId);
    setTargetId(temp);
    toast.info("Swapped Source and Destination requests");
  };

  // Calculate items to transfer
  const selectedTransferItems = useMemo(() => {
    return (Object.values(transferRows) as TransferItemRow[]).filter(r => r.selected && r.transferQty > 0);
  }, [transferRows]);

  // Submit transfer
  const handleConfirmTransfer = async () => {
    if (!sourceReq || !targetReq) {
      toast.error("Please select valid source and destination requisitions");
      return;
    }

    if (sourceReq.id === targetReq.id) {
      toast.error("Source and destination requisitions must be different");
      return;
    }

    if (selectedTransferItems.length === 0) {
      toast.error("Please select at least one item to transfer");
      return;
    }

    setIsProcessing(true);
    try {
      // 1. Prepare updated Source items
      const updatedSourceItems: RequisitionItem[] = [];
      const transferredMap = new Map<string, number>(); // itemId -> qtyTransferred

      selectedTransferItems.forEach(r => {
        transferredMap.set(r.item.id, r.transferQty);
      });

      sourceReq.items.forEach(origItem => {
        const transferQty = transferredMap.get(origItem.id);
        if (transferQty !== undefined) {
          const remainingQty = Math.round((origItem.quantity - transferQty) * 1000) / 1000;
          if (remainingQty > 0) {
            // Keep reduced item
            const unitPrice = origItem.quantity > 0 ? (origItem.estimatedCost / origItem.quantity) : 0;
            updatedSourceItems.push({
              ...origItem,
              quantity: remainingQty,
              estimatedCost: unitPrice > 0 ? unitPrice * remainingQty : origItem.estimatedCost,
              remarks: origItem.remarks ? `${origItem.remarks} (Transferred ${transferQty} to ${targetReq.id})` : `Transferred ${transferQty} to ${targetReq.id}`
            });
          }
          // If remainingQty <= 0, item is fully transferred out of sourceReq
        } else {
          updatedSourceItems.push(origItem);
        }
      });

      // 2. Prepare updated Target items
      let updatedTargetItems = [...targetReq.items.map(it => ({ ...it }))];

      selectedTransferItems.forEach(r => {
        const { item: transItem, transferQty } = r;
        const key = `${transItem.name.trim().toUpperCase()}__${transItem.unit.trim().toUpperCase()}`;
        
        let merged = false;
        if (mergeIdentical) {
          const existingIdx = updatedTargetItems.findIndex(
            it => `${it.name.trim().toUpperCase()}__${it.unit.trim().toUpperCase()}` === key
          );

          if (existingIdx !== -1) {
            const existing = updatedTargetItems[existingIdx];
            const newQty = Math.round((existing.quantity + transferQty) * 1000) / 1000;
            const invMatch = findWarehouseMatch(existing.name, inventory);
            const unitPrice = invMatch?.pricePerUnit || (existing.quantity > 0 ? (existing.estimatedCost / existing.quantity) : 0);
            
            updatedTargetItems[existingIdx] = {
              ...existing,
              quantity: newQty,
              estimatedCost: unitPrice > 0 ? unitPrice * newQty : (existing.estimatedCost + (transItem.quantity > 0 ? (transItem.estimatedCost / transItem.quantity) * transferQty : 0)),
              remarks: [existing.remarks, `Received +${transferQty} from ${sourceReq.id}`].filter(Boolean).join('; ')
            };
            merged = true;
          }
        }

        if (!merged) {
          // Append as new line item in destination with batch & expiry details carried over
          const unitPrice = transItem.quantity > 0 ? (transItem.estimatedCost / transItem.quantity) : 0;
          const invMatch = findWarehouseMatch(transItem.name, inventory);
          updatedTargetItems.push({
            ...transItem,
            id: `trans-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
            quantity: transferQty,
            estimatedCost: unitPrice > 0 ? unitPrice * transferQty : transItem.estimatedCost,
            batchNumber: transItem.batchNumber || invMatch?.batchNumber || invMatch?.lotNumber || 'LOT-WH-26X',
            lotNumber: transItem.lotNumber || invMatch?.lotNumber || invMatch?.batchNumber || 'LOT-WH-26X',
            expiryDate: transItem.expiryDate || invMatch?.expiryDate || '2026-11-30',
            remarks: transItem.remarks ? `${transItem.remarks} (From ${sourceReq.id})` : `From ${sourceReq.id}`
          });
        }
      });

      // Create updated Requisition objects
      const updatedSourceReq: Requisition = {
        ...sourceReq,
        items: sortItemsByCategoryAndName(updatedSourceItems, inventory)
      };

      const updatedTargetReq: Requisition = {
        ...targetReq,
        items: sortItemsByCategoryAndName(updatedTargetItems, inventory)
      };

      await onTransfer(sourceReq.id, targetReq.id, updatedSourceReq, updatedTargetReq);
      toast.success(`Transferred ${selectedTransferItems.length} item(s) from ${sourceReq.id} to ${targetReq.id}!`);
      onClose();
    } catch (err) {
      console.error("Failed to transfer items:", err);
      toast.error("Failed to transfer items");
    } finally {
      setIsProcessing(false);
    }
  };

  // Rule of hooks: unconditional hook calls, check isOpen before returning JSX
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[125] flex items-center justify-center p-3 sm:p-6 bg-stone-950/55 backdrop-blur-sm animate-in fade-in duration-200">
      <div 
        className="bg-white dark:bg-stone-900 border border-stone-200/80 rounded-2xl shadow-[0_30px_80px_-30px_rgba(28,25,23,0.45)] dark:border-white/[0.08] w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 font-sans"
        role="dialog"
        aria-modal="true"
        aria-labelledby="transfer-modal-title"
      >
        {/* Header */}
        <div className="px-6 py-4.5 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between bg-stone-50/80 dark:bg-stone-950/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-500/10 dark:bg-blue-400/10 border border-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center shadow-xs">
              <ArrowRightLeft size={20} />
            </div>
            <div>
              <h2 id="transfer-modal-title" className="text-base sm:text-lg font-extrabold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                Transfer Items Between Requests
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950/60 text-blue-900 dark:text-blue-300 border border-blue-300 dark:border-blue-800 uppercase tracking-wider">
                  Item Routing
                </span>
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Move specific line items or partial quantities from one requisition into another order.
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

        {/* Scrollable Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-xs">
          
          {/* SOURCE & DESTINATION PICKERS */}
          <div className="grid grid-cols-1 md:grid-cols-11 gap-3 items-center">
            
            {/* Source Requisition */}
            <div className="md:col-span-5 bg-stone-50 dark:bg-stone-950/60 border-2 border-blue-500/30 rounded-2xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-blue-700 dark:text-blue-400 flex items-center gap-1.5">
                  <Package size={12} /> Source Requisition (From)
                </span>
              </div>

              <select
                value={sourceId}
                onChange={(e) => setSourceId(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-blue-500"
              >
                {requisitions.map(r => (
                  <option key={r.id} value={r.id} disabled={r.id === targetId}>
                    {r.id} • {r.department} • {r.requester} ({r.items.length} items)
                  </option>
                ))}
              </select>

              {sourceReq && (
                <div className="text-[11px] text-stone-500 flex justify-between font-medium pt-1">
                  <span>Dept: <strong className="text-stone-800 dark:text-stone-200">{sourceReq.department}</strong></span>
                  <span>{sourceReq.items.length} items total</span>
                </div>
              )}
            </div>

            {/* Swap Button */}
            <div className="md:col-span-1 flex justify-center py-1">
              <button
                type="button"
                onClick={handleSwap}
                className="p-2.5 rounded-2xl bg-stone-100 dark:bg-stone-800 hover:bg-blue-100 dark:hover:bg-blue-950/60 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:text-blue-700 transition-all shadow-xs cursor-pointer active:scale-95"
                title="Swap source and destination"
              >
                <ArrowRightLeft size={16} />
              </button>
            </div>

            {/* Destination Requisition */}
            <div className="md:col-span-5 bg-stone-50 dark:bg-stone-950/60 border-2 border-emerald-500/30 rounded-2xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <CornerUpRight size={12} /> Target Requisition (To)
                </span>
              </div>

              <select
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {requisitions.map(r => (
                  <option key={r.id} value={r.id} disabled={r.id === sourceId}>
                    {r.id} • {r.department} • {r.requester} ({r.items.length} items)
                  </option>
                ))}
              </select>

              {targetReq && (
                <div className="text-[11px] text-stone-500 flex justify-between font-medium pt-1">
                  <span>Dept: <strong className="text-stone-800 dark:text-stone-200">{targetReq.department}</strong></span>
                  <span>{targetReq.items.length} items current</span>
                </div>
              )}
            </div>

          </div>

          {/* TRANSFER OPTIONS */}
          <div className="flex items-center justify-between bg-stone-50 dark:bg-stone-950/50 p-3 rounded-2xl border border-stone-200 dark:border-stone-800">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={mergeIdentical}
                onChange={(e) => setMergeIdentical(e.target.checked)}
                className="rounded border-stone-300 accent-blue-600 cursor-pointer"
              />
              <span className="font-bold text-stone-800 dark:text-stone-200">
                Merge identical items in destination (Sum quantities if same name & unit)
              </span>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleSelectAll(true)}
                className="text-[10px] font-bold text-blue-600 hover:underline cursor-pointer"
              >
                Select All
              </button>
              <span className="text-stone-300">•</span>
              <button
                type="button"
                onClick={() => handleSelectAll(false)}
                className="text-[10px] font-bold text-stone-500 hover:underline cursor-pointer"
              >
                Deselect All
              </button>
            </div>
          </div>

          {/* ITEM SELECTION & QUANTITY TABLE */}
          <div className="space-y-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-stone-700 dark:text-stone-300 flex items-center gap-2">
                  <Layers size={14} /> Select Items to Transfer ({selectedTransferItems.length} selected)
                </h3>
                <span className="text-[10px] font-extrabold uppercase text-amber-800 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 px-2 py-0.5 rounded-md border border-amber-200 dark:border-amber-900 flex items-center gap-1">
                  <ArrowDownAZ size={11} /> Food → Beverages → Non-Food → Office Supplies (A–Z)
                </span>
              </div>
              <span className="text-[11px] text-stone-400">
                You can adjust transfer quantities below (transfer all or part).
              </span>
            </div>

            <div className="border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden bg-white dark:bg-stone-900 shadow-2xs">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-stone-100 dark:bg-stone-950 text-stone-500 font-extrabold uppercase tracking-wider text-[10px] border-b border-stone-200 dark:border-stone-800">
                  <tr>
                    <th className="p-3 w-8 text-center">
                      <span className="sr-only">Select</span>
                    </th>
                    <th className="p-3">Item Name</th>
                    <th className="p-3 w-28 text-center">Current Qty</th>
                    <th className="p-3 w-36 text-center">Qty to Move</th>
                    <th className="p-3 w-20">Unit</th>
                    <th className="p-3 w-28 text-center">Remaining</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                  {(!sourceReq || sourceReq.items.length === 0) ? (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-stone-400 italic">
                        No items found in selected source requisition.
                      </td>
                    </tr>
                  ) : (
                    (sortItemsByCategoryAndName(sourceReq.items, inventory) as RequisitionItem[]).map((it) => {
                      const row = transferRows[it.id] || { item: it, selected: false, transferQty: it.quantity };
                      const isSelected = row.selected;
                      const remaining = Math.max(0, Math.round((it.quantity - row.transferQty) * 1000) / 1000);
                      const itemCat = getItemCategory(it, inventory);
                      const catStyle = getCategoryBadgeStyle(itemCat);

                      return (
                        <tr 
                          key={it.id} 
                          className={`hover:bg-stone-50 dark:hover:bg-stone-800/50 transition-colors ${
                            isSelected ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''
                          }`}
                        >
                          <td className="p-3 text-center">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => handleToggleSelect(it.id)}
                              className="rounded border-stone-300 accent-blue-600 cursor-pointer"
                            />
                          </td>
                          <td className="p-3">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-stone-900 dark:text-stone-100">
                                {it.name}
                              </span>
                              <span className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold uppercase border flex items-center gap-1 ${catStyle.badgeClass}`}>
                                <span className={`w-1 h-1 rounded-full ${catStyle.dotClass}`} />
                                {itemCat}
                              </span>
                            </div>
                            {it.remarks && (
                              <div className="text-[10px] text-stone-400 italic mt-0.5">
                                {it.remarks}
                              </div>
                            )}
                          </td>
                          <td className="p-3 text-center font-mono font-bold text-stone-600 dark:text-stone-400">
                            {formatQuantity(it.quantity)}
                          </td>
                          <td className="p-3 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <input
                                type="text"
                                disabled={!isSelected}
                                value={formatQuantity(row.transferQty)}
                                onChange={(e) => handleQtyChange(it.id, e.target.value)}
                                className="w-20 px-2 py-1 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg text-center font-mono font-bold disabled:opacity-40"
                              />
                              <button
                                type="button"
                                disabled={!isSelected}
                                onClick={() => handleQtyChange(it.id, String(it.quantity))}
                                className="text-[10px] font-bold text-blue-600 hover:underline uppercase disabled:opacity-40"
                                title="Transfer entire quantity"
                              >
                                Max
                              </button>
                            </div>
                          </td>
                          <td className="p-3 text-stone-500 uppercase font-semibold">
                            {it.unit}
                          </td>
                          <td className="p-3 text-center font-mono font-bold">
                            <span className={remaining === 0 ? 'text-stone-400 line-through' : 'text-emerald-600 dark:text-emerald-400'}>
                              {formatQuantity(remaining)}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* VISUAL PREVIEW BANNER */}
          {sourceReq && targetReq && selectedTransferItems.length > 0 && (
            <div className="p-3.5 bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60 rounded-2xl flex items-center justify-between gap-3 text-blue-900 dark:text-blue-200">
              <div className="flex items-center gap-2">
                <Info size={16} className="text-blue-600 dark:text-blue-400 flex-shrink-0" />
                <span>
                  Moving <strong>{selectedTransferItems.length} item(s)</strong> from <strong>{sourceReq.id}</strong> to <strong>{targetReq.id}</strong> ({targetReq.department}).
                </span>
              </div>
              <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-900/50">
                Ready to Transfer
              </span>
            </div>
          )}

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
            id="btn-confirm-transfer-items"
            onClick={handleConfirmTransfer}
            disabled={isProcessing || !sourceReq || !targetReq || sourceReq.id === targetReq.id || selectedTransferItems.length === 0}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-extrabold uppercase tracking-wider flex items-center gap-2 shadow-md transition-all disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
          >
            <MoveRight size={16} />
            <span>
              {isProcessing ? 'Transferring Items...' : `Transfer ${selectedTransferItems.length} Item(s) to ${targetId}`}
            </span>
          </button>
        </div>

      </div>
    </div>
  );
}
