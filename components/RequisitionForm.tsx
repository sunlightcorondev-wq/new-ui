
import React, { useState, useEffect, useRef, useMemo, useImperativeHandle } from 'react';
import { InventoryItem, Requisition, Department, RequisitionItem, RemarkType, PRForType, ItemSource, parseQuantity, formatQuantity, StandardItemCategory } from '../types';
import { Plus, Trash2, Send, Search, X, Layers, Lock, AlertTriangle, ChevronDown, CalendarDays, CheckCircle2, PenTool, Loader2, ArrowDownAZ, FileSpreadsheet, ArrowRight, Sparkles, Camera } from 'lucide-react';
import { uploadFile, getPublicUrl, deleteFile } from '../services/supabaseService';
import { DEPARTMENTS } from '../constants';
import { z } from 'zod';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'framer-motion';
import Fuse from 'fuse.js';
import { 
  getItemCategory, 
  sortItemsByCategoryAndName, 
  getCategoryBadgeStyle,
  normalizeItemName,
  normalizeUnit,
  getClearedMasterItemNames
} from '../src/utils/itemCategory';
import MasterRequestedItemsModal from './MasterRequestedItemsModal';
import SmartItemIntakeModal from './SmartItemIntakeModal';
import { categorizeItemsWithGemini } from '../services/geminiCategoryService';

const requisitionSchema = z.object({
  requester: z.string().min(2, "Requester name must be at least 2 characters"),
  department: z.string().min(1, "Please select a department in settings"),
  remarks: z.enum(['Urgent', 'Stock Replenishment', 'Event Stock', 'New/Replacement Item', 'Payment']),
  prFor: z.enum(['Local', 'Manila']).optional(),
  eventDate: z.string().optional().refine((date) => {
    if (!date) return true;
    return new Date(date) >= new Date(new Date().setHours(0, 0, 0, 0));
  }, "Event date cannot be in the past"),
  eventDetails: z.string().optional(),
  items: z.array(z.any()).min(1, "At least one item is required")
});

interface RequisitionFormProps {
  onSubmit: (requisition: Requisition | Requisition[]) => void;
  onUpdate: (requisition: Requisition) => void;
  inventory: InventoryItem[];
  deptInventory: InventoryItem[];
  defaultDepartment?: Department | null;
  requisitions: Requisition[];
  availableDepartments?: string[];
  warehouseInventoryEnabled?: boolean;
  isAdmin?: boolean;
  isLightestMode?: boolean;
}

const RequisitionForm = React.forwardRef<
  { isDirty: () => boolean; getAttachment: () => string | null; resetForm: () => void },
  RequisitionFormProps
>(({ onSubmit, onUpdate, inventory, deptInventory, defaultDepartment = null, requisitions = [], availableDepartments = DEPARTMENTS, warehouseInventoryEnabled = true, isAdmin = false, isLightestMode = false }, ref) => {
  const [department, setDepartment] = useState<Department | "">(defaultDepartment || "");
  const [requester, setRequester] = useState('');
  const [remarks, setRemarks] = useState<RemarkType>('Stock Replenishment');
  const [prFor, setPrFor] = useState<PRForType>('Local');
  const [description, setDescription] = useState('');
  const [items, setItems] = useState<RequisitionItem[]>([]);
  const [eventDate, setEventDate] = useState('');
  const [eventDetails, setEventDetails] = useState('');
  const [attachment, setAttachment] = useState<string | null>(null);
  const [newItemName, setNewItemName] = useState('');
  const [newItemQty, setNewItemQty] = useState<number | string>('');
  const [newItemSoh, setNewItemSoh] = useState<number | string>('');
  const [newItemUnit, setNewItemUnit] = useState('UNITS');
  const [newItemRemarks, setNewItemRemarks] = useState('');
  
  const resetForm = () => {
    setRequester('');
    setRemarks('Stock Replenishment');
    setPrFor('Local');
    setDescription('');
    setItems([]);
    setEventDate('');
    setEventDetails('');
    setAttachment(null);
    setNewItemName('');
    setNewItemUnit('UNITS');
    setNewItemQty('');
    setNewItemSoh('');
    setNewItemRemarks('');
  };

  useImperativeHandle(ref, () => ({
    isDirty: () => {
      return (
        requester !== '' || 
        description !== '' || 
        items.length > 0 || 
        attachment !== null ||
        remarks !== 'Stock Replenishment' ||
        prFor !== 'Local' ||
        eventDate !== '' ||
        eventDetails !== '' ||
        newItemName !== '' ||
        newItemQty !== '' ||
        newItemUnit !== 'UNITS' ||
        newItemRemarks !== ''
      );
    },
    getAttachment: () => attachment,
    resetForm
  }), [requester, description, items, attachment, remarks, prFor, eventDate, eventDetails, newItemName, newItemQty, newItemUnit, newItemRemarks]);
  
  const [searchQuery, setSearchQuery] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isMasterListOpen, setIsMasterListOpen] = useState(false);
  const [isSmartIntakeOpen, setIsSmartIntakeOpen] = useState(false);
  
  const searchInputRef = useRef<HTMLInputElement>(null);
  const qtyInputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const formEndRef = useRef<HTMLDivElement>(null);

  const [masterListVersion, setMasterListVersion] = useState(0);

  useEffect(() => {
    const handleMasterListUpdated = () => setMasterListVersion(v => v + 1);
    window.addEventListener('sunlight_masterlist_updated', handleMasterListUpdated);
    return () => window.removeEventListener('sunlight_masterlist_updated', handleMasterListUpdated);
  }, []);

  // Count of all unique requested items across historical requisitions (excluding cleared masterlist items)
  const uniqueRequestedItemsCount = useMemo(() => {
    const cleared = getClearedMasterItemNames();
    const set = new Set<string>();
    requisitions.forEach(r => {
      r.items?.forEach(it => {
        if (it.name && !it.rejected) {
          const norm = normalizeItemName(it.name);
          if (norm && !cleared.has(norm)) set.add(norm);
        }
      });
    });
    return set.size;
  }, [requisitions, masterListVersion]);

  const today = useMemo(() => new Date().toISOString().split('T')[0], []);
  
  const filteredDeptInventory = useMemo(() => {
    const activeDept = (defaultDepartment === 'Purchasing' || defaultDepartment === 'Admin') ? department : defaultDepartment;
    if (!activeDept) return deptInventory;
    return deptInventory.filter(item => !item.department || item.department === activeDept);
  }, [deptInventory, defaultDepartment, department]);
  
  type TaggedInventoryItem = InventoryItem & {
    catalogLocation?: 'Department' | 'Main Warehouse';
  };

  const allInventory = useMemo<TaggedInventoryItem[]>(() => {
    const warehouseTagged = inventory.map(item => ({
      ...item,
      catalogLocation: 'Main Warehouse' as const
    }));
    const deptTagged = filteredDeptInventory.map(item => ({
      ...item,
      catalogLocation: 'Department' as const
    }));
    return [...warehouseTagged, ...deptTagged];
  }, [inventory, filteredDeptInventory]);

  const fuse = useMemo(() => new Fuse(allInventory, {
    keys: ['name', 'category'],
    threshold: 0.3,
  }), [allInventory]);

  useEffect(() => {
    setDepartment(defaultDepartment || "");
  }, [defaultDepartment]);

  // ALL MANILA REQUESTS AND ITEMS WITH 0 WAREHOUSE STOCK ARE LABELED AS PURCHASE
  useEffect(() => {
    setItems(prev => {
      let changed = false;
      const updated = prev.map(item => {
        if (prFor === 'Manila') {
          if (item.source !== 'Purchase') {
            changed = true;
            return { ...item, source: 'Purchase' as const };
          }
          return item;
        }
        // If main warehouse database inventory stock is 0, item must be Purchase
        const inv = allInventory.find(i => normalizeItemName(i.name) === normalizeItemName(item.name));
        const dbStock = inv ? (inv.stock !== undefined ? inv.stock : ((inv as any).quantity || 0)) : 0;
        const effectiveStock = item.soh !== undefined ? Number(item.soh) : (item.availableStock !== undefined ? Number(item.availableStock) : dbStock);
        const hasStock = dbStock > 0 || effectiveStock > 0 || inv?.source === 'Warehouse' || item.source === 'Warehouse';

        if (!hasStock && item.source === 'Warehouse') {
          changed = true;
          return { ...item, source: 'Purchase' as const };
        }
        if (hasStock && item.source !== 'Warehouse') {
          changed = true;
          return { ...item, source: 'Warehouse' as const };
        }
        return item;
      });
      return changed ? updated : prev;
    });
  }, [prFor, allInventory]);

  // Automatically place cursor to the new items input bar on form mount for seamless entry
  useEffect(() => {
    const timer = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 200);
    return () => clearTimeout(timer);
  }, []);

  const selectedInventoryItem = inventory.find(i => normalizeItemName(i.name) === normalizeItemName(newItemName));
  const availableStock = (warehouseInventoryEnabled && selectedInventoryItem && selectedInventoryItem.stock > 0) ? selectedInventoryItem.stock : Infinity;
  const currentQty = parseQuantity(newItemQty);
  const isOverStock = prFor !== 'Manila' && warehouseInventoryEnabled && selectedInventoryItem && selectedInventoryItem.stock > 0 && newItemName && currentQty > availableStock;

  const handleFocus = (e: React.FocusEvent<HTMLInputElement | HTMLSelectElement>) => {
    setTimeout(() => {
      e.target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 300);
  };

  const addItem = () => {
    const qty = parseQuantity(newItemQty);
    if (!newItemName || !qty || qty <= 0) {
      if (qty <= 0 && newItemQty !== '') {
        toast.error("Please enter a valid quantity (e.g. 1, 0.25, or 1/4)");
      }
      return;
    }
    
    const upperName = normalizeItemName(newItemName);
    const upperUnit = normalizeUnit(newItemUnit);
    const inventoryItem = allInventory.find(i => normalizeItemName(i.name) === upperName);
    const unitPrice = inventoryItem ? inventoryItem.pricePerUnit : 0;
    const estimatedCost = unitPrice * qty;
    const sohVal = typeof newItemSoh === 'number' ? newItemSoh : (newItemSoh !== '' ? parseInt(String(newItemSoh)) : undefined);

    // CRITICAL: Check allInventory (warehouse + dept inventory) stock to determine routing (Warehouse Withdrawal vs Purchase)
    const dbStock = inventoryItem ? (inventoryItem.stock !== undefined ? inventoryItem.stock : ((inventoryItem as any).quantity || 0)) : 0;
    const effectiveSoh = sohVal !== undefined ? Number(sohVal) : (inventoryItem?.stock ?? 0);
    const hasWarehouseStock = dbStock > 0 || effectiveSoh > 0 || inventoryItem?.source === 'Warehouse';
    const source: ItemSource = (prFor === 'Manila' || !hasWarehouseStock) ? 'Purchase' : 'Warehouse';

    const detectedCategory = getItemCategory({ name: upperName }, allInventory, department);

    // Merge duplicates if item with same normalized name already exists in the request
    const existingIndex = items.findIndex(i => normalizeItemName(i.name) === upperName);

    if (existingIndex >= 0) {
      const updatedItems = [...items];
      updatedItems[existingIndex].quantity = Math.round((updatedItems[existingIndex].quantity + qty) * 1000) / 1000;
      
      // Update SOH if a new manual value was provided during merge
      if (sohVal !== undefined) {
        updatedItems[existingIndex].soh = sohVal;
      }
      
      // Re-evaluate source based on DB stock or updated manual SOH
      const mergedStock = updatedItems[existingIndex].soh !== undefined 
        ? Number(updatedItems[existingIndex].soh) 
        : dbStock;
        
      if (prFor === 'Manila' || (dbStock <= 0 && mergedStock <= 0 && inventoryItem?.source !== 'Warehouse')) {
        updatedItems[existingIndex].source = 'Purchase';
      } else {
        updatedItems[existingIndex].source = 'Warehouse';
      }
      // Add the cost of the new quantity to the existing cost
      updatedItems[existingIndex].estimatedCost = (updatedItems[existingIndex].estimatedCost || 0) + estimatedCost;
      updatedItems[existingIndex].category = detectedCategory;
      if (newItemRemarks.trim()) {
        updatedItems[existingIndex].remarks = [updatedItems[existingIndex].remarks, newItemRemarks.trim().toUpperCase()].filter(Boolean).join('; ');
      }
      setItems(sortItemsByCategoryAndName(updatedItems, allInventory, department));
      toast.info(`Updated "${upperName}" quantity to ${updatedItems[existingIndex].quantity} ${updatedItems[existingIndex].unit}`);
    } else {
      const item: RequisitionItem = {
        id: Math.random().toString(36).substr(2, 9),
        name: upperName,
        quantity: qty,
        unit: upperUnit,
        estimatedCost: estimatedCost,
        source: source,
        availableStock: inventoryItem?.stock,
        // Use manually inputted SOH for printing/display as requested
        soh: sohVal,
        remarks: newItemRemarks.trim() ? newItemRemarks.trim().toUpperCase() : undefined,
        category: detectedCategory
      };
      setItems(sortItemsByCategoryAndName([...items, item], allInventory, department));
    }
    
    // Async Google Gemini AI categorization to automatically refine item category and subCategory when creating request
    categorizeItemsWithGemini([{ name: upperName, unit: upperUnit }]).then(results => {
      if (results && results.length > 0) {
        const res = results[0];
        setItems(prevItems => {
          const updated = prevItems.map(it => {
            if (normalizeItemName(it.name) === upperName) {
              return {
                ...it,
                category: it.category || res.category,
                subCategory: res.subCategory
              };
            }
            return it;
          });
          return sortItemsByCategoryAndName(updated, allInventory, department);
        });
      }
    }).catch(err => {
      console.warn("Gemini AI item categorization fallback:", err);
    });

    setNewItemName('');
    setNewItemUnit('UNITS');
    setNewItemQty('');
    setNewItemSoh('');
    setNewItemRemarks('');
    setSearchQuery('');

    // Automatically place the cursor back to the new items input bar for ease of adding
    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 40);
  };

  const removeItem = (id: string) => {
    setItems(items.filter(i => i.id !== id));
  };

  const selectInventoryItem = (item: InventoryItem | { name: string; unit: string; stock?: number }) => {
    setNewItemName(normalizeItemName(item.name));
    setNewItemUnit(normalizeUnit(item.unit));
    setNewItemSoh('stock' in item && typeof item.stock === 'number' ? item.stock : '');
    setSearchQuery('');
    setNewItemQty('');

    // Once item is chosen, focus QTY input so user can quickly type the number
    setTimeout(() => {
      qtyInputRef.current?.focus();
    }, 50);
  };

  const handleSelectFromMasterList = (selected: {
    name: string;
    unit: string;
    quantity?: number;
    soh?: number;
    source?: ItemSource;
    pricePerUnit?: number;
    remarks?: string;
  }) => {
    selectInventoryItem({
      name: selected.name,
      unit: selected.unit,
      stock: selected.soh
    });
    if (selected.quantity) {
      setNewItemQty(selected.quantity);
    }
    if (selected.remarks) {
      setNewItemRemarks(selected.remarks);
    }
  };

  const handleAddMultipleFromMasterList = (newItems: RequisitionItem[]) => {
    const merged = [...items];
    newItems.forEach(newItem => {
      const normName = normalizeItemName(newItem.name);
      const existingIndex = merged.findIndex(i => normalizeItemName(i.name) === normName);
      const invMatch = allInventory.find(i => normalizeItemName(i.name) === normName);
      const dbStock = invMatch ? (invMatch.stock !== undefined ? invMatch.stock : ((invMatch as any).quantity || 0)) : 0;
      const effectiveStock = newItem.soh !== undefined ? Number(newItem.soh) : (newItem.availableStock !== undefined ? Number(newItem.availableStock) : dbStock);
      const hasStock = dbStock > 0 || effectiveStock > 0 || invMatch?.source === 'Warehouse' || newItem.source === 'Warehouse';
      const finalSource: ItemSource = (prFor === 'Manila' || !hasStock) 
        ? 'Purchase' 
        : 'Warehouse';

      if (existingIndex >= 0) {
        merged[existingIndex].quantity = Math.round((merged[existingIndex].quantity + newItem.quantity) * 1000) / 1000;
        merged[existingIndex].estimatedCost = (merged[existingIndex].estimatedCost || 0) + (newItem.estimatedCost || 0);
        merged[existingIndex].category = getItemCategory(merged[existingIndex], allInventory, department);
        if (prFor === 'Manila' || (!hasStock && merged[existingIndex].soh !== undefined && Number(merged[existingIndex].soh) <= 0)) {
          merged[existingIndex].source = 'Purchase';
        } else if (hasStock) {
          merged[existingIndex].source = 'Warehouse';
        }
      } else {
        merged.push({
          ...newItem,
          name: normName,
          unit: normalizeUnit(newItem.unit),
          soh: newItem.soh !== undefined ? newItem.soh : (invMatch?.stock ?? 0),
          source: finalSource,
          category: getItemCategory(newItem, allInventory, department)
        });
      }
    });
    setItems(sortItemsByCategoryAndName(merged, allInventory, department));

    // Async Google Gemini AI categorization for items added from Master List
    if (newItems.length > 0) {
      categorizeItemsWithGemini(newItems.map(i => ({ name: i.name, unit: i.unit }))).then(results => {
        if (results && results.length > 0) {
          setItems(prevItems => {
            const updated = prevItems.map(it => {
              const match = results.find(r => normalizeItemName(r.name) === normalizeItemName(it.name));
              if (match) {
                return {
                  ...it,
                  category: it.category || match.category,
                  subCategory: match.subCategory
                };
              }
              return it;
            });
            return sortItemsByCategoryAndName(updated, allInventory, department);
          });
        }
      }).catch(err => {
        console.warn("Batch Gemini AI categorization fallback:", err);
      });
    }

    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 50);
  };

  const handleInsertSmartIntakeItems = (
    extractedItems: Array<{ name: string; quantity: number; unit: string; notes?: string; category?: string; subCategory?: string }>,
    suggestedTitle?: string
  ) => {
    const merged = [...items];

    extractedItems.forEach(item => {
      const normName = normalizeItemName(item.name);
      if (!normName) return;

      const invMatch = allInventory.find(i => normalizeItemName(i.name) === normName);
      const dbStock = invMatch ? (invMatch.stock !== undefined ? invMatch.stock : ((invMatch as any).quantity || 0)) : 0;
      const hasStock = dbStock > 0 || invMatch?.source === 'Warehouse';

      // All Manila request items and items with 0 warehouse stock are strictly Purchase
      const itemSource: ItemSource = (prFor === 'Manila' || !hasStock) 
        ? 'Purchase' 
        : 'Warehouse';

      const formattedItem: RequisitionItem = {
        id: `item-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        name: normName,
        quantity: item.quantity,
        unit: normalizeUnit(item.unit),
        soh: invMatch ? invMatch.stock : 0,
        source: itemSource,
        pricePerUnit: invMatch ? invMatch.pricePerUnit : undefined,
        estimatedCost: invMatch?.pricePerUnit ? Math.round(item.quantity * invMatch.pricePerUnit * 100) / 100 : 0,
        category: item.category || getItemCategory({ name: normName }, allInventory, department),
        subCategory: item.subCategory,
        remarks: item.notes || ''
      };

      const existingIndex = merged.findIndex(i => normalizeItemName(i.name) === normName);
      if (existingIndex >= 0) {
        // Replace with the exact parsed item rather than accumulating/doubling the quantity
        merged[existingIndex] = formattedItem;
      } else {
        merged.push(formattedItem);
      }
    });

    setItems(sortItemsByCategoryAndName(merged, allInventory, department));

    // Auto-fill description if not yet filled
    if (!description.trim()) {
      if (suggestedTitle && suggestedTitle.trim()) {
        setDescription(suggestedTitle.trim().toUpperCase());
      } else if (extractedItems.length > 0) {
        const topNames = extractedItems.slice(0, 2).map(i => i.name).join(', ');
        const extra = extractedItems.length > 2 ? ` + ${extractedItems.length - 2} MORE` : '';
        setDescription(`${topNames}${extra}`.toUpperCase());
      }
    }

    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 50);
  };

  const getDepartmentCode = (dept: string): string => {
    if (!dept) return 'GEN';
    const clean = dept.trim();
    const upper = clean.toUpperCase();

    // Main Kitchen & Kitchen MUST ALWAYS return 'MK' (never 'MAI')
    if (upper === 'MAIN KITCHEN' || upper === 'KITCHEN' || upper === 'MK' || (upper.includes('KITCHEN') && !upper.includes('CAFETERIA')) || (upper.startsWith('MAIN') && upper.includes('KITCHEN'))) {
      return 'MK';
    }

    // Cafeteria & Kitchen-Cafeteria MUST ALWAYS return 'CAF'
    if (upper === 'CAFETERIA' || upper === 'KITCHEN-CAFETERIA' || upper === 'CAF' || upper.includes('CAFETERIA')) {
      return 'CAF';
    }

    if (upper.includes('AIRPORT LOUNGE') || upper === 'FAL') return 'FAL';
    if (upper.includes('KANATEN') || upper === 'FOK') return 'FOK';
    if (upper.includes('FRONT OFFICE') || upper === 'FRO') return 'FRO';
    if (upper.includes('HOUSEKEEPING') || upper === 'HOU') return 'HOU';
    if (upper.includes('F&B') || upper.includes('FNB') || upper.includes('FOOD & BEVERAGE')) return 'FNB';
    if (upper.includes('FINANCE') || upper === 'FIN') return 'FIN';
    if (upper.includes('LAUNDRY') || upper === 'LAU') return 'LAU';
    if (upper.includes('PURCHASING') || upper === 'PUR') return 'PUR';
    if (upper.includes('HUMAN RESOURCE') || upper === 'HRM' || upper === 'HR') return 'HRM';
    if (upper.includes('ADMIN')) return 'ADM';
    if (upper.includes('SPORT') || upper === 'SNR') return 'SNR';
    if (upper.includes('RESERVATION') || upper === 'RES') return 'RES';
    if (upper.includes('POMEC') || upper === 'POM') return 'POM';
    if (upper.includes('SECURITY') || upper === 'SEC') return 'SEC';
    if (upper.includes('INFORMATION TECH') || upper === 'IT') return 'IT';

    const codes: Record<string, string> = {
      'ADMIN': 'ADM',
      'CAFETERIA': 'CAF',
      'KITCHEN-CAFETERIA': 'CAF',
      'FINANCE': 'FIN',
      'F&B SERVICE': 'FNB',
      'FRONT OFFICE': 'FRO',
      'FRONT OFFICE-AIRPORT LOUNGE': 'FAL',
      'FRONT OFFICE-KANATEN': 'FOK',
      'HOUSEKEEPING': 'HOU',
      'HUMAN RESOURCE': 'HRM',
      'LAUNDRY': 'LAU',
      'MAIN KITCHEN': 'MK',
      'KITCHEN': 'MK',
      'POMEC': 'POM',
      'PURCHASING': 'PUR',
      'RESERVATION': 'RES',
      'SECURITY': 'SEC',
      'SPORTS & RECREATIONS': 'SNR',
      'SPORTS & RECREATION': 'SNR',
      'INFORMATION TECHNOLOGY': 'IT'
    };

    return codes[upper] || upper.substring(0, 3);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      console.log('File selected:', file.name, file.size, file.type);
      setIsUploading(true);
      setUploadProgress(0);
      try {
        const path = `requisitions/${Date.now()}_${file.name}`;
        console.log('Uploading to path:', path);
        await uploadFile(file, 'sunlightrequisition', path, (progress) => {
          setUploadProgress(progress);
        });
        console.log('Upload successful');
        const url = getPublicUrl('sunlightrequisition', path);
        setAttachment(url);
        toast.success('File uploaded successfully');
      } catch (error) {
        console.error('File upload error:', error);
        toast.error('File upload failed. Check console for details.');
      } finally {
        setIsUploading(false);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Auto-fill fallback description if empty so requisition details are clear
    if (!description.trim()) {
      const topNames = items.slice(0, 2).map(i => i.name).join(', ');
      const extra = items.length > 2 ? ` + ${items.length - 2} MORE` : '';
      const fallbackDesc = topNames ? `${topNames}${extra}`.toUpperCase() : 'REQUISITION ITEMS';
      setDescription(fallbackDesc);
    }

    const validation = requisitionSchema.safeParse({
      requester,
      department,
      remarks,
      prFor,
      eventDate: remarks === 'Event Stock' ? eventDate : undefined,
      eventDetails: remarks === 'Event Stock' ? eventDetails : undefined,
      items
    });

    if (!validation.success) {
      const errorMsg = validation.error.issues[0].message;
      toast.error(errorMsg);
      return;
    }

    setShowConfirm(true);
  };

  const confirmSubmit = async () => {
    setIsSubmitting(true);
    setShowConfirm(false);
    
    try {
      const now = new Date();
      const year = now.getFullYear();
      const month = String(now.getMonth() + 1).padStart(2, '0');
      const deptCode = getDepartmentCode(department);
      
      // Separate items into Warehouse items and Purchase items
      // ALL MANILA REQUEST ITEMS ARE TO BE LABELED AS PURCHASE (never Warehouse, never split into WH)
      // ALSO: Items with 0 warehouse stock or 0 SOH are strictly Purchase
      const isManila = prFor === 'Manila';

      const sanitizedItems = items.map(i => {
        if (isManila) return { ...i, source: 'Purchase' as const };
        const inv = allInventory.find(invItem => normalizeItemName(invItem.name) === normalizeItemName(i.name));
        const dbStock = inv ? (inv.stock !== undefined ? inv.stock : ((inv as any).quantity || 0)) : 0;
        const effectiveSoh = i.soh !== undefined ? Number(i.soh) : (i.availableStock !== undefined ? Number(i.availableStock) : dbStock);
        const hasStock = dbStock > 0 || effectiveSoh > 0 || inv?.source === 'Warehouse' || i.source === 'Warehouse';
        if (!hasStock) {
          return { ...i, source: 'Purchase' as const };
        }
        return { ...i, source: 'Warehouse' as const };
      });

      const warehouseItems = isManila ? [] : sanitizedItems.filter(i => i.source === 'Warehouse');
      const purchaseItems = isManila 
        ? sanitizedItems.map(i => ({ ...i, source: 'Purchase' as const })) 
        : sanitizedItems.filter(i => i.source !== 'Warehouse');

      // Find the maximum sequence number for this department in this month
      const deptRequisitions = requisitions.filter(r => {
        const matchesDept = r.department === department || getDepartmentCode(r.department) === deptCode;
        const matchesId = r.id.startsWith(`SGHC ${deptCode}-`) || 
          (deptCode === 'MK' && r.id.startsWith('SGHC MAI-')) ||
          (deptCode === 'CAF' && (r.id.startsWith('SGHC CAF-') || r.id.startsWith('SGHC KC-') || r.id.startsWith('SGHC KIT-CAF-')));
        if (!matchesDept && !matchesId) return false;
        const rDate = new Date(r.date);
        return (rDate.getFullYear() === year && rDate.getMonth() === now.getMonth()) || r.id.includes(`-${month}-`);
      });

      let maxSequence = 0;
      deptRequisitions.forEach(r => {
        // ID format: SGHC DEPT-YYYY-MM-XXXX or SGHC DEPT-WH-MM-XXXX
        const parts = r.id.split('-');
        if (parts.length >= 4) {
          const seqPart = parts[3];
          const seqMatch = seqPart.match(/^(\d+)/);
          if (seqMatch) {
            const seq = parseInt(seqMatch[1], 10);
            if (!isNaN(seq) && seq > maxSequence) {
              maxSequence = seq;
            }
          }
        }
      });

      // Both warehouse and purchase requests use the exact SAME sequence serial number
      const sequence = String(maxSequence + 1).padStart(4, '0');
      const createdRequisitions: Requisition[] = [];

      // 1. Warehouse items: replace the year with 'WH' (e.g. SGHC MK-WH-11-0005)
      // Prints as "Warehouse Withdrawal Form"
      if (warehouseItems.length > 0) {
        const warehouseId = `SGHC ${deptCode}-WH-${month}-${sequence}`;
        const sortedWarehouseItems = sortItemsByCategoryAndName(warehouseItems, allInventory, department);
        createdRequisitions.push({
          id: warehouseId,
          department: department as Department,
          requester: requester.toUpperCase(),
          date: now.toISOString(),
          items: sortedWarehouseItems,
          status: 'Pending',
          remarks,
          prFor: 'Local',
          description: description.trim() ? `${description.trim()} (WAREHOUSE WITHDRAWAL)` : 'WAREHOUSE WITHDRAWAL',
          eventDate: remarks === 'Event Stock' ? eventDate : undefined,
          eventDetails: remarks === 'Event Stock' ? eventDetails : undefined,
          attachment: attachment || undefined
        });
      }

      // 2. Purchase items: standard requisition with year (e.g. SGHC MK-2026-11-0005)
      if (purchaseItems.length > 0) {
        const purchaseId = `SGHC ${deptCode}-${year}-${month}-${sequence}`;
        const sortedPurchaseItems = sortItemsByCategoryAndName(purchaseItems, allInventory, department);
        createdRequisitions.push({
          id: purchaseId,
          department: department as Department,
          requester: requester.toUpperCase(),
          date: now.toISOString(),
          items: sortedPurchaseItems,
          status: 'Pending',
          remarks,
          prFor,
          description: description.trim() || 'REQUISITION ITEMS',
          eventDate: remarks === 'Event Stock' ? eventDate : undefined,
          eventDetails: remarks === 'Event Stock' ? eventDetails : undefined,
          attachment: attachment || undefined
        });
      }

      // Fallback if somehow neither list matched
      if (createdRequisitions.length === 0 && items.length > 0) {
        const fallbackId = `SGHC ${deptCode}-${year}-${month}-${sequence}`;
        createdRequisitions.push({
          id: fallbackId,
          department: department as Department,
          requester: requester.toUpperCase(),
          date: now.toISOString(),
          items: sortItemsByCategoryAndName(items, allInventory, department),
          status: 'Pending',
          remarks,
          prFor,
          description: description.trim() || 'REQUISITION ITEMS',
          eventDate: remarks === 'Event Stock' ? eventDate : undefined,
          eventDetails: remarks === 'Event Stock' ? eventDetails : undefined,
          attachment: attachment || undefined
        });
      }

      if (createdRequisitions.length === 1) {
        onSubmit(createdRequisitions[0]);
      } else if (createdRequisitions.length > 1) {
        onSubmit(createdRequisitions);
      }
      resetForm();
    } catch (error) {
      console.error("Failed to submit requisition:", error);
      toast.error("Failed to submit requisition");
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredInventory = useMemo(() => {
    if (!searchQuery.trim()) {
      return prFor === 'Manila'
        ? allInventory
        : allInventory.filter(i => (i.catalogLocation === 'Main Warehouse' && !warehouseInventoryEnabled) ? true : i.stock > 0);
    }

    const qLower = searchQuery.toLowerCase().trim();
    const fuseResults = fuse.search(searchQuery);

    // Track best (lowest) Fuse score per normalized item name so Department & Main Warehouse rows stay grouped together
    const bestScoreByNorm = new Map<string, number>();
    const matchedItems: TaggedInventoryItem[] = [];

    fuseResults.forEach((res, idx) => {
      const norm = normalizeItemName(res.item.name);
      const score = res.score ?? idx * 0.001;
      if (norm && (!bestScoreByNorm.has(norm) || score < bestScoreByNorm.get(norm)!)) {
        bestScoreByNorm.set(norm, score);
      }
      matchedItems.push(res.item);
    });

    // Ensure substring matches across both Department and Main Warehouse are always included
    allInventory.forEach(item => {
      const norm = normalizeItemName(item.name);
      if (norm && item.name.toLowerCase().includes(qLower)) {
        if (!bestScoreByNorm.has(norm)) {
          bestScoreByNorm.set(norm, 0.25);
        }
        matchedItems.push(item);
      }
    });

    const sortedResults = matchedItems.sort((a, b) => {
      const normA = normalizeItemName(a.name);
      const normB = normalizeItemName(b.name);
      if (normA !== normB) {
        const aSub = normA.toLowerCase().includes(qLower) ? 0 : 1;
        const bSub = normB.toLowerCase().includes(qLower) ? 0 : 1;
        if (aSub !== bSub) return aSub - bSub;

        const scoreA = bestScoreByNorm.get(normA) ?? 1;
        const scoreB = bestScoreByNorm.get(normB) ?? 1;
        if (scoreA !== scoreB) return scoreA - scoreB;

        return normA.localeCompare(normB);
      }
      // Same item name: show Department first, then Main Warehouse right below it
      const locA = a.catalogLocation === 'Department' ? 0 : 1;
      const locB = b.catalogLocation === 'Department' ? 0 : 1;
      return locA - locB;
    });

    // Deduplicate by normalized item name + catalogLocation so BOTH Department and Main Warehouse appear
    const seen = new Set<string>();
    return sortedResults.filter(item => {
      const norm = normalizeItemName(item.name);
      const loc = item.catalogLocation || (item.source === 'Department' ? 'Department' : 'Main Warehouse');
      const key = `${norm}::${loc}`;
      if (!norm || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [searchQuery, fuse, allInventory, prFor, warehouseInventoryEnabled]);

  const suggestedRequesters = useMemo(() => {
    if (!department) return [];
    const deptRequesters = requisitions
      .filter(r => r.department === department)
      .map(r => r.requester);
    return Array.from(new Set(deptRequesters));
  }, [department, requisitions]);

  const hasExactMatch = allInventory.some(i => normalizeItemName(i.name) === normalizeItemName(searchQuery));
  const hasCloseMatch = searchQuery.trim().length > 0 && filteredInventory.length > 0 && !hasExactMatch;
  const shouldShowResults = searchQuery.trim().length > 0;

  // Matching items from previous requisitions that may not be in warehouse inventory
  // Strictly grouped by normalized item name with auto-categorization and zero duplicate entries
  const matchedHistoricalItems = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase().trim();
    const map = new Map<string, { 
      name: string; 
      unit: string; 
      count: number; 
      category: StandardItemCategory; 
      soh?: number;
      unitsCount: Record<string, number>;
    }>();

    // Set of inventory item names to prevent duplicate suggestions
    const inventoryNames = new Set(allInventory.map(i => normalizeItemName(i.name)));
    const cleared = getClearedMasterItemNames();

    requisitions.forEach(req => {
      req.items?.forEach(it => {
        if (!it.name || it.rejected) return;
        const cleanName = normalizeItemName(it.name);
        if (!cleanName || inventoryNames.has(cleanName) || cleared.has(cleanName)) return;

        const nameLower = cleanName.toLowerCase();
        // Check substring or token match
        if (nameLower.includes(q) || (q.length >= 3 && q.split(/\s+/).every(word => nameLower.includes(word)))) {
          const normUnit = normalizeUnit(it.unit);
          const existing = map.get(cleanName);
          
          if (existing) {
            existing.count += 1;
            existing.unitsCount[normUnit] = (existing.unitsCount[normUnit] || 0) + 1;
            // Update preferred unit to the most frequently used one
            let topUnit = existing.unit;
            let maxCount = 0;
            for (const [u, cnt] of Object.entries(existing.unitsCount)) {
              if (cnt > maxCount) {
                maxCount = cnt;
                topUnit = u;
              }
            }
            existing.unit = topUnit;
            if (it.soh !== undefined && existing.soh === undefined) {
              existing.soh = it.soh;
            }
          } else {
            // High-precision auto-categorization using item name, inventory, and department context
            const cat = getItemCategory({ name: cleanName, category: it.category }, allInventory, req.department);
            map.set(cleanName, {
              name: cleanName,
              unit: normUnit,
              count: 1,
              category: cat,
              soh: it.soh,
              unitsCount: { [normUnit]: 1 }
            });
          }
        }
      });
    });

    // Sort: exact matches first, then prefix matches, then highest request count, then alphabetical
    const sorted = Array.from(map.values()).sort((a, b) => {
      const aLower = a.name.toLowerCase();
      const bLower = b.name.toLowerCase();

      const aExact = aLower === q;
      const bExact = bLower === q;
      if (aExact && !bExact) return -1;
      if (!aExact && bExact) return 1;

      const aStarts = aLower.startsWith(q);
      const bStarts = bLower.startsWith(q);
      if (aStarts && !bStarts) return -1;
      if (!aStarts && bStarts) return 1;

      if (b.count !== a.count) return b.count - a.count;
      return a.name.localeCompare(b.name);
    });

    return sorted.slice(0, 6);
  }, [searchQuery, requisitions, allInventory, masterListVersion]);

  return (
    <div className="max-w-[95rem] w-full mx-auto space-y-4 pb-48 animate-in slide-in-from-bottom-4 duration-700">
      <div className="flex flex-col px-1">
        <h2 className="text-2xl font-bold text-stone-900 dark:text-stone-100 tracking-tight">Create Request</h2>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white/70 dark:bg-stone-900/70 backdrop-blur-sm glass-effect rounded-[24px] border border-stone-200/50 dark:border-stone-800/50 shadow-sm overflow-hidden transition-colors">
          {/* Top Section: Core Info */}
          <div className="p-4 md:p-6 space-y-4">
            <div className="space-y-3">
              <div>
                <label className="block text-[8px] font-black text-stone-400 uppercase mb-1 ml-1 tracking-[0.1em]">Staff ID / Name</label>
                <input 
                  required
                  type="text" 
                  value={requester} 
                  onChange={e => setRequester(e.target.value.toUpperCase())}
                  onFocus={handleFocus}
                  list="requester-suggestions"
                  className="w-full bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 px-4 py-2.5 rounded-xl focus:ring-2 focus:ring-maroon-bg/20 dark:focus:ring-gold-bg/20 focus:border-maroon-bg/30 dark:focus:border-gold-bg/30 focus:bg-white dark:focus:bg-stone-900 outline-none text-xs font-bold text-stone-900 dark:text-stone-100 transition-all placeholder:text-stone-400 uppercase"
                  placeholder="ENTER STAFF IDENTIFIER"
                />
                <datalist id="requester-suggestions">
                  {suggestedRequesters.map(name => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1 ml-1 flex-wrap gap-1">
                    <label className="block text-[8px] font-black text-stone-400 uppercase tracking-[0.1em]">Department</label>
                    {department && (
                      <span className="text-[8px] font-mono font-black px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-300/40 dark:border-amber-700/40">
                        PR: SGHC {getDepartmentCode(department)}-
                      </span>
                    )}
                  </div>
                  {(defaultDepartment === 'Purchasing' || defaultDepartment === 'Admin') ? (
                    <select 
                      value={department} 
                      onChange={e => setDepartment(e.target.value as Department)}
                      onFocus={handleFocus}
                      className="w-full bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 px-4 py-2.5 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-maroon-bg/20 dark:focus:ring-gold-bg/20 focus:border-maroon-bg/30 dark:focus:border-gold-bg/30 focus:bg-white dark:focus:bg-stone-900 outline-none appearance-none transition-all"
                    >
                      {availableDepartments.map(dept => (
                        <option key={dept} value={dept}>{dept}</option>
                      ))}
                    </select>
                  ) : (
                    <div className="w-full bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 px-4 py-2.5 rounded-xl text-xs font-bold flex justify-between items-center cursor-not-allowed">
                      <span className={department ? "text-stone-500 dark:text-stone-400" : "text-stone-400 dark:text-stone-500 italic"}>
                        {department || "Set in Settings"}
                      </span>
                      <Lock size={12} className="text-stone-300 dark:text-stone-600" />
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-[8px] font-black text-stone-400 uppercase mb-1 ml-1 tracking-[0.1em]">Priority</label>
                  <select 
                    value={remarks} 
                    onChange={e => setRemarks(e.target.value as RemarkType)}
                    onFocus={handleFocus}
                    className="w-full bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 px-4 py-2.5 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-maroon-bg/20 dark:focus:ring-gold-bg/20 focus:border-maroon-bg/30 dark:focus:border-gold-bg/30 focus:bg-white dark:focus:bg-stone-900 outline-none appearance-none transition-all"
                  >
                    <option value="Urgent">Urgent</option>
                    <option value="Stock Replenishment">Stock Replenishment</option>
                    <option value="Event Stock">Event Stock</option>
                    <option value="New/Replacement Item">New/Replacement Item</option>
                    <option value="Payment">Payment</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[8px] font-black text-stone-400 uppercase mb-1 ml-1 tracking-[0.1em]">PR For</label>
                  <select 
                    value={prFor} 
                    onChange={e => setPrFor(e.target.value as PRForType)}
                    onFocus={handleFocus}
                    className="w-full bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 px-4 py-2.5 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-maroon-bg/20 dark:focus:ring-gold-bg/20 focus:border-maroon-bg/30 dark:focus:border-gold-bg/30 focus:bg-white dark:focus:bg-stone-900 outline-none appearance-none transition-all"
                  >
                    <option value="Local">Local</option>
                    <option value="Manila">Manila</option>
                  </select>
                </div>
              </div>

              {prFor === 'Manila' && (
                <div className="mt-3">
                  <label className="block text-[8px] font-black text-stone-600 dark:text-stone-400 uppercase mb-1 ml-1 tracking-[0.1em] flex items-center gap-1">
                    Attachment (PDF/Image)
                    {isUploading && (
                      <div className="flex items-center gap-2">
                        <Loader2 size={10} className="animate-spin text-maroon-bg dark:text-gold-bg" />
                        <span className="text-[10px] font-black text-stone-500">{uploadProgress}%</span>
                      </div>
                    )}
                  </label>
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    onChange={handleFileChange}
                    disabled={isUploading}
                    className="w-full bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 px-4 py-2.5 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-maroon-bg/20 dark:focus:ring-gold-bg/20 focus:border-maroon-bg/30 dark:focus:border-gold-bg/30 focus:bg-white dark:focus:bg-stone-900 outline-none transition-all disabled:opacity-50"
                  />
                  {attachment && (
                    <div className="flex items-center justify-between mt-2 bg-emerald-50/50 dark:bg-emerald-950/10 px-3 py-1.5 rounded-lg border border-emerald-100/30">
                      <p className="text-[8px] text-emerald-600 font-bold uppercase">File Attached</p>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await deleteFile('sunlightrequisition', attachment);
                            setAttachment(null);
                            toast.success('Attachment removed successfully');
                          } catch (err) {
                            console.error('Failed to delete file:', err);
                            toast.error('Failed to remove attachment');
                          }
                        }}
                        className="text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 transition-colors p-1"
                        title="Remove Attachment"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {remarks === 'Event Stock' ? (
                <motion.div 
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden space-y-3"
                >
                  <div>
                    <label className="block text-[8px] font-black text-stone-600 dark:text-stone-400 uppercase mb-1 ml-1 tracking-[0.1em] flex items-center gap-1">
                      <CalendarDays size={10} /> Event Date
                    </label>
                    <input 
                      required
                      type="date"
                      min={today}
                      value={eventDate}
                      onChange={e => setEventDate(e.target.value)}
                      onFocus={handleFocus}
                      className="w-full bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 px-4 py-2.5 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-maroon-bg/20 dark:focus:ring-gold-bg/20 focus:border-maroon-bg/30 dark:focus:border-gold-bg/30 outline-none transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-[8px] font-black text-stone-600 dark:text-stone-400 uppercase mb-1 ml-1 tracking-[0.1em] flex items-center gap-1">
                      <PenTool size={10} /> Event Details
                    </label>
                    <input 
                      required
                      type="text"
                      value={eventDetails}
                      onChange={e => setEventDetails(e.target.value.toUpperCase())}
                      onFocus={handleFocus}
                      className="w-full bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 px-4 py-2.5 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-maroon-bg/20 dark:focus:ring-gold-bg/20 focus:border-maroon-bg/30 dark:focus:border-gold-bg/30 focus:bg-white dark:focus:bg-stone-900 outline-none transition-all placeholder:text-stone-400 uppercase"
                      placeholder="ENTER EVENT DETAILS"
                    />
                  </div>
                </motion.div>
              ) : (
                <motion.div 
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <label className="block text-[8px] font-black text-stone-600 dark:text-stone-400 uppercase mb-1 ml-1 tracking-[0.1em] flex items-center gap-1">
                    <PenTool size={10} /> Request Details
                  </label>
                  <input 
                    type="text"
                    value={description}
                    onChange={e => setDescription(e.target.value.toUpperCase())}
                    onFocus={handleFocus}
                    className="w-full bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 px-4 py-2.5 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 focus:ring-2 focus:ring-maroon-bg/20 dark:focus:ring-gold-bg/20 focus:border-maroon-bg/30 dark:focus:border-gold-bg/30 focus:bg-white dark:focus:bg-stone-900 outline-none transition-all placeholder:text-stone-400 uppercase"
                    placeholder="ENTER SPECIFIC DETAILS OR REASON"
                  />
                </motion.div>
              )}
            </div>
          </div>
          
          {/* Divider */}
          <div className="h-px w-full bg-stone-100 dark:bg-stone-800"></div>
        </div>

        {/* Bottom Section: Resource Selection */}
          <div className="p-4 md:p-6 bg-stone-50/50 dark:bg-stone-900/50 space-y-4 border-t border-b border-stone-100 dark:border-stone-800">
            <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <div className="w-1 h-3 gold-bg rounded-full"></div>
                <h3 className="text-[9px] font-black text-stone-400 uppercase tracking-[0.2em]">Resource Selection</h3>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {/* AI Smart Import (OCR & Text) */}
                <button
                  type="button"
                  id="btn-ai-smart-import"
                  onClick={() => setIsSmartIntakeOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[9px] font-black uppercase tracking-wider bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-300/70 dark:border-emerald-700/70 transition-all cursor-pointer shadow-2xs group active:scale-95"
                  title="Scan handwritten slip with camera or paste unformatted text notes with Gemini AI"
                >
                  <Sparkles size={13} className="text-emerald-600 dark:text-emerald-400 group-hover:scale-110 transition-transform" />
                  <span>AI Smart Import (OCR / Text)</span>
                </button>

                {/* Master List Spreadsheet Option on Item Request Bar */}
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setIsMasterListOpen(true)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[9px] font-black uppercase tracking-wider bg-amber-500/10 hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-300/70 dark:border-amber-700/70 transition-all cursor-pointer shadow-2xs group active:scale-95"
                    title="Open master spreadsheet of all items previously requested across departments"
                  >
                    <FileSpreadsheet size={13} className="text-amber-600 dark:text-amber-400 group-hover:scale-110 transition-transform" />
                    <span>Master List Spreadsheet</span>
                    <span className="px-1.5 py-0.2 rounded-full bg-amber-200/80 dark:bg-amber-900/80 text-[8px] font-mono font-black text-amber-900 dark:text-amber-200">
                      {uniqueRequestedItemsCount} items
                    </span>
                  </button>
                )}
              </div>
            </div>

            <div className="bg-white dark:bg-stone-900 p-4 rounded-2xl border border-stone-100 dark:border-stone-800 shadow-sm space-y-4">
              <div className="relative">
                <div className="flex items-center justify-between mb-1.5 ml-1">
                  <label className="block text-[8px] font-black text-stone-400 uppercase tracking-widest">Catalog Search</label>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setIsMasterListOpen(true)}
                      className="text-[8px] font-black uppercase text-amber-700 dark:text-amber-400 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <FileSpreadsheet size={10} /> View Master List ({uniqueRequestedItemsCount})
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input 
                    ref={searchInputRef}
                    type="text" 
                    value={searchQuery || newItemName}
                    onFocus={handleFocus}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (filteredInventory.length > 0 && searchQuery.trim()) {
                          selectInventoryItem(filteredInventory[0]);
                        } else if (matchedHistoricalItems.length > 0 && searchQuery.trim()) {
                          selectInventoryItem({ name: matchedHistoricalItems[0].name, unit: matchedHistoricalItems[0].unit, stock: matchedHistoricalItems[0].soh });
                        } else if (newItemName.trim() || searchQuery.trim()) {
                          const name = (newItemName || searchQuery).trim().toUpperCase();
                          selectInventoryItem({ name, unit: newItemUnit || 'UNITS' });
                        }
                      }
                    }}
                    onChange={e => {
                      const val = e.target.value.toUpperCase();
                      setSearchQuery(val);
                      setNewItemName(val);
                    }}
                    className={`w-full bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 pl-4 ${isAdmin ? 'pr-24' : 'pr-9'} py-3 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-maroon-bg/20 dark:focus:ring-gold-bg/20 focus:bg-white dark:focus:bg-stone-900 transition-all shadow-sm placeholder:text-stone-400 uppercase`}
                    placeholder="SEARCH FOR ITEMS..."
                  />
                  <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                    {(searchQuery || newItemName) && (
                      <button 
                        type="button" 
                        onClick={() => { setSearchQuery(''); setNewItemName(''); }} 
                        className="text-stone-300 hover:text-red-500 p-1"
                        aria-label="Clear search"
                      >
                        <X size={14} />
                      </button>
                    )}
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setIsMasterListOpen(true)}
                        className="px-2 py-1 rounded-lg text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-200/60 dark:border-amber-800/60 text-[9px] font-black uppercase tracking-wider transition-colors flex items-center gap-1 cursor-pointer shadow-2xs active:scale-95"
                        title="Open Master Requested Items Spreadsheet"
                      >
                        <FileSpreadsheet size={13} className="text-amber-600 dark:text-amber-400" />
                        <span className="hidden sm:inline">Master List</span>
                      </button>
                    )}
                  </div>
                </div>

                {shouldShowResults && (
                  <div ref={resultsRef} className="absolute left-0 right-0 top-full mt-1 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl shadow-2xl z-50 flex flex-col max-h-[260px] overflow-hidden animate-in fade-in slide-in-from-top-1">
                    <div className="overflow-y-auto custom-scrollbar divide-y divide-stone-100 dark:divide-stone-800/60">
                      {/* Master List Spreadsheet Quick Launch Option in Dropdown */}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsMasterListOpen(true);
                            setSearchQuery('');
                          }}
                          className="w-full flex items-center justify-between p-2.5 bg-amber-50/80 hover:bg-amber-100/80 dark:bg-amber-950/40 dark:hover:bg-amber-900/40 transition-colors text-left group cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5">
                            <div className="w-6 h-6 flex items-center justify-center rounded-lg bg-amber-500/20 text-amber-700 dark:text-amber-400 group-hover:scale-105 transition-transform">
                              <FileSpreadsheet size={14} />
                            </div>
                            <div>
                              <div className="flex items-center gap-1.5">
                                <p className="text-[9px] font-black uppercase text-amber-900 dark:text-amber-200 tracking-wider">
                                  Master List Spreadsheet
                                </p>
                                <span className="text-[8px] font-black uppercase px-1.5 py-0.2 rounded bg-amber-200/80 dark:bg-amber-900/80 text-amber-900 dark:text-amber-200">
                                  {uniqueRequestedItemsCount} items
                                </span>
                              </div>
                              <p className="text-[9px] text-amber-700/80 dark:text-amber-400">
                                Browse, filter, and multi-select from all items previously requested
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 text-[9px] font-black uppercase text-amber-700 dark:text-amber-300 group-hover:translate-x-0.5 transition-transform">
                            <span>Open Grid</span>
                            <ArrowRight size={11} />
                          </div>
                        </button>
                      )}

                      {!hasExactMatch && (
                        <button type="button" onClick={() => selectInventoryItem({ name: searchQuery, unit: 'UNITS' })} className="w-full flex items-center gap-3 p-3 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors group text-left">
                          <div className="w-7 h-7 flex items-center justify-center rounded-lg bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 transition-colors group-hover:bg-maroon-bg group-hover:text-gold-text"><Plus size={14} strokeWidth={3} /></div>
                          <div className="flex-1">
                            <p className="text-[7px] font-black text-red-700 dark:text-red-400 uppercase tracking-widest">Custom Entry</p>
                            <p className="text-xs font-bold maroon-text dark:text-gold-text italic leading-none">"{searchQuery}"</p>
                          </div>
                        </button>
                      )}
                      {hasCloseMatch && (
                        <div className="p-2.5 bg-amber-50/50 dark:bg-amber-900/10">
                          <p className="text-[9px] font-black text-amber-700 dark:text-amber-400 uppercase tracking-widest">Did you mean?</p>
                        </div>
                      )}
                      {filteredInventory.slice(0, 30).map((item, idx) => {
                        const isDeptItem = item.catalogLocation === 'Department' || item.source === 'Department';
                        const badgeLabel = isDeptItem ? 'Department' : 'Main Warehouse';
                        return (
                          <button key={`${badgeLabel}-${item.id}-${idx}`} type="button" onClick={() => selectInventoryItem(item)} className="w-full flex items-center gap-3 p-3 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors group text-left">
                            <div className="w-7 h-7 flex items-center justify-center rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-400 dark:text-stone-500 transition-colors group-hover:bg-maroon-bg group-hover:text-gold-text"><Layers size={14} /></div>
                            <div className="flex-1">
                              <div className="flex items-center gap-2">
                                <p className="text-xs font-bold text-stone-800 dark:text-stone-200 leading-tight">{item.name}</p>
                                <span className={`text-[8px] px-1.5 py-0.5 rounded font-black uppercase ${isDeptItem ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300' : 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'}`}>
                                  {badgeLabel}
                                </span>
                              </div>
                              {(warehouseInventoryEnabled || isDeptItem) && (
                                <p className={`text-[8px] font-bold mt-0.5 uppercase tracking-widest ${item.stock <= 0 ? 'text-red-500 dark:text-red-400' : 'text-stone-400 dark:text-stone-500'}`}>
                                  {item.stock} {item.unit} available{item.stock <= 0 ? ' (Out of stock)' : ''}
                                </p>
                              )}
                            </div>
                          </button>
                        );
                      })}

                      {/* Matching items previously requested in past requisitions */}
                      {matchedHistoricalItems.length > 0 && (
                        <div className="bg-stone-50/70 dark:bg-stone-950/60 p-2">
                          <div className="px-2 py-1 text-[8px] font-black uppercase tracking-wider text-stone-400 dark:text-stone-500 flex items-center justify-between">
                            <span>Previously Requested in Past PRs</span>
                            <span className="text-amber-600 dark:text-amber-400">{matchedHistoricalItems.length} found</span>
                          </div>
                          {matchedHistoricalItems.map(hist => {
                            const badge = getCategoryBadgeStyle(hist.category);
                            return (
                              <button
                                key={`hist-${hist.name}`}
                                type="button"
                                onClick={() => selectInventoryItem({ name: hist.name, unit: hist.unit, stock: hist.soh })}
                                className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-white dark:hover:bg-stone-800 transition-colors text-left group cursor-pointer"
                              >
                                <div className="flex items-center gap-2">
                                  <div className="w-5 h-5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-400 flex items-center justify-center text-[10px] font-black">
                                    ★
                                  </div>
                                  <div>
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-xs font-bold text-stone-900 dark:text-stone-100">{hist.name}</span>
                                      <span className={`text-[7px] px-1 py-0.2 rounded font-black uppercase ${badge.badgeClass}`}>
                                        {hist.category}
                                      </span>
                                    </div>
                                    <span className="text-[8px] text-stone-400 uppercase font-semibold">
                                      {hist.unit} • Requested {hist.count}x before
                                    </span>
                                  </div>
                                </div>
                                <span className="text-[8px] font-black uppercase text-amber-700 dark:text-amber-400 group-hover:underline">
                                  Select
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
              
              <div className="grid grid-cols-[1fr_1fr_2fr_auto] gap-3 items-end">
                <div>
                  <div className="flex items-center justify-between mb-1.5 ml-1">
                    <label className="block text-[9px] font-black text-stone-400 uppercase tracking-widest">QTY</label>
                    {typeof newItemQty === 'string' && newItemQty.includes('/') && parseQuantity(newItemQty) > 0 && (
                      <span className="text-[8px] font-mono font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-1 rounded">
                        ={parseQuantity(newItemQty)}
                      </span>
                    )}
                  </div>
                  <input 
                    ref={qtyInputRef}
                    type="text" 
                    inputMode="decimal"
                    onFocus={handleFocus}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addItem();
                      }
                    }}
                    className={`w-full bg-stone-50 dark:bg-stone-950 border ${isOverStock ? 'border-red-500 dark:border-red-500/50' : 'border-stone-200 dark:border-stone-800'} px-3 py-3 rounded-xl text-center text-sm font-black text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-maroon-bg/20 dark:focus:ring-gold-bg/20 transition-all shadow-sm placeholder:text-stone-400`} 
                    value={newItemQty}
                    onChange={e => setNewItemQty(e.target.value)}
                    placeholder="1, 0.25, 1/4"
                  />
                </div>
                <div>
                  <label className="block text-[9px] font-black text-stone-400 uppercase mb-1.5 ml-1 tracking-widest">SOH</label>
                  <input 
                    type="number" min="0" 
                    onFocus={handleFocus}
                    className="w-full bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 px-3 py-3 rounded-xl text-center text-sm font-black text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-maroon-bg/20 dark:focus:ring-gold-bg/20 transition-all shadow-sm placeholder:text-stone-400"
                    value={newItemSoh}
                    onChange={e => setNewItemSoh(e.target.value === '' ? '' : (parseInt(e.target.value) || 0))}
                    placeholder="SOH"
                  />
                </div>
                <div>
                  <label className="block text-[9px] font-black text-stone-400 uppercase mb-1.5 ml-1 tracking-widest">UNIT</label>
                  <input 
                    type="text" placeholder="UNITS"
                    onFocus={handleFocus}
                    className="w-full bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 px-4 py-3 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-maroon-bg/20 dark:focus:ring-gold-bg/20 transition-all uppercase shadow-sm"
                    value={newItemUnit}
                    onChange={e => setNewItemUnit(e.target.value.toUpperCase())}
                  />
                </div>
                <button 
                  type="button" onClick={addItem} disabled={!newItemName || !newItemQty || (typeof newItemQty === 'number' && newItemQty <= 0)}
                  className="w-[46px] h-[46px] gold-bg border border-gold-text hover:bg-gold-text maroon-text rounded-xl active:scale-95 disabled:opacity-50 disabled:bg-stone-100 dark:disabled:bg-stone-800 disabled:border-stone-200 dark:disabled:border-stone-700 disabled:text-stone-300 dark:disabled:text-stone-600 transition-all flex items-center justify-center shadow-lg group"
                  aria-label="Add item to list"
                >
                  <Plus size={24} strokeWidth={4} className="transition-transform group-hover:rotate-90" />
                </button>
              </div>

              <div>
                <label className="block text-[8px] font-black text-stone-400 uppercase mb-1.5 ml-1 tracking-widest">Item Remarks (Optional)</label>
                <input 
                  type="text" 
                  placeholder="ENTER SPECIFIC ITEM REMARKS (OPTIONAL)"
                  onFocus={handleFocus}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addItem();
                    }
                  }}
                  className="w-full bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 px-4 py-2.5 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-maroon-bg/20 dark:focus:ring-gold-bg/20 transition-all uppercase shadow-sm"
                  value={newItemRemarks}
                  onChange={e => setNewItemRemarks(e.target.value.toUpperCase())}
                />
              </div>

              {isOverStock && (
                <div className="flex items-center gap-1.5 px-3 py-2 bg-red-50 dark:bg-red-900/30 border border-red-100 dark:border-red-900/50 rounded-xl animate-in fade-in slide-in-from-top-1">
                  <AlertTriangle size={12} className="text-red-600 dark:text-red-400" />
                  <p className="text-[9px] font-bold text-red-600 dark:text-red-400 uppercase tracking-tight">Warning: Exceeds available stock ({availableStock})</p>
                </div>
              )}

              <div className="pt-2 border-t border-stone-50 dark:border-stone-800">
                {items.length > 0 && (
                  <div className="flex items-center justify-between mb-2.5 px-1 flex-wrap gap-2">
                    <div className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-400">
                      <ArrowDownAZ size={13} className="text-amber-600 dark:text-amber-400" />
                      <span>Requested Items ({items.length})</span>
                      <span className="text-stone-300 dark:text-stone-700">|</span>
                      <span className="text-[8px] font-bold text-stone-500 dark:text-stone-400">Food • Beverages • Non-Food • Office Supplies (A–Z)</span>
                    </div>
                  </div>
                )}
                <AnimatePresence mode="popLayout">
                  {items.length > 0 ? (
                    <div className="space-y-2">
                      {items.map((item, index) => {
                        const itemCat = getItemCategory(item, allInventory, department);
                        const catStyle = getCategoryBadgeStyle(itemCat);

                        return (
                        <motion.div 
                          key={item.id}
                          initial={{ opacity: 0, x: -10 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, scale: 0.95 }}
                          transition={{ delay: Math.min(index * 0.05, 0.3) }}
                          className="flex flex-col p-3 bg-stone-50 dark:bg-stone-800/50 rounded-xl border border-stone-100 dark:border-stone-800 group hover:border-stone-200 dark:hover:border-stone-700 transition-colors"
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-4">
                              <div className="w-8 h-8 rounded-lg bg-[#eab308] text-[#450a0a] font-black flex items-center justify-center text-xs shadow-sm flex-shrink-0">
                                {item.quantity}
                              </div>
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs font-black text-stone-800 dark:text-stone-200 uppercase">{item.name}</span>
                                  
                                  {/* Standard Category Badge - Interactive Clickable Toggle */}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const cycleOrder: StandardItemCategory[] = ['Food', 'Non-Food', 'Beverages', 'Office Supplies'];
                                      const currentIndex = cycleOrder.indexOf(itemCat);
                                      const nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % cycleOrder.length;
                                      const nextCategory = cycleOrder[nextIndex];
                                      setItems(items.map(it => it.id === item.id ? { ...it, category: nextCategory } : it));
                                      toast.success(`"${item.name}" category changed to ${nextCategory}`);
                                    }}
                                    className={`px-1.5 py-0.5 rounded-[4px] text-[8px] font-black uppercase tracking-wider border flex items-center gap-1 cursor-pointer hover:opacity-85 hover:scale-105 active:scale-95 transition-all shadow-2xs select-none ${catStyle.badgeClass}`}
                                    title="Click to toggle category (Food → Non-Food → Beverages → Office Supplies)"
                                  >
                                    <span className={`w-1 h-1 rounded-full ${catStyle.dotClass}`} />
                                    {itemCat}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (prFor === 'Manila') {
                                        toast.info("All Manila requests are strictly Purchase");
                                        return;
                                      }
                                      const inv = allInventory.find(invItem => normalizeItemName(invItem.name) === normalizeItemName(item.name));
                                      const dbStock = inv ? (inv.stock !== undefined ? inv.stock : ((inv as any).quantity || 0)) : 0;
                                      const hasStock = dbStock > 0 || (item.soh !== undefined && item.soh > 0) || inv?.source === 'Warehouse';
                                      if (item.source !== 'Warehouse' && !hasStock) {
                                        toast.error(`Cannot assign to Warehouse: "${item.name}" has 0 stock in warehouse database. Sourced as Purchase.`);
                                        return;
                                      }
                                      const nextSource: ItemSource = item.source === 'Warehouse' ? 'Purchase' : 'Warehouse';
                                      setItems(items.map(it => it.id === item.id ? { ...it, source: nextSource } : it));
                                    }}
                                    className={`px-1.5 py-0.5 rounded-[4px] text-[8px] font-black uppercase tracking-wider border cursor-pointer hover:opacity-85 transition-all ${
                                      (prFor === 'Manila' || item.source === 'Purchase') 
                                        ? 'bg-[#fef3c7] dark:bg-amber-900/30 text-[#92400e] dark:text-amber-400 border-[#fde68a] dark:border-amber-900/50' 
                                        : 'bg-blue-50 dark:bg-blue-900/30 text-blue-800 dark:text-blue-400 border-blue-100 dark:border-blue-900/50'
                                    }`}
                                    title={prFor === 'Manila' ? 'Manila requests are Purchase only' : 'Click to toggle between Warehouse and Purchase'}
                                  >
                                    {prFor === 'Manila' ? 'Purchase' : item.source}
                                  </button>
                                </div>
                                <div className="flex items-center gap-2 mt-0.5">
                                  <span className="text-[9px] text-stone-400 dark:text-stone-500 font-black uppercase tracking-[0.2em]">{item.unit}</span>
                                  {item.soh !== undefined && (
                                    <span className="text-[9px] text-stone-500 dark:text-stone-400 font-bold uppercase tracking-wider bg-stone-200/50 dark:bg-stone-900 px-1.5 py-0.5 rounded">
                                      SOH: {item.soh}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <button 
                              type="button" 
                              onClick={() => removeItem(item.id)} 
                              className="text-stone-300 dark:text-stone-600 hover:text-red-500 dark:hover:text-red-400 transition-colors p-2 hover:bg-white dark:hover:bg-stone-800 rounded-lg"
                              aria-label={`Remove ${item.name}`}
                            >
                                <Trash2 size={16} />
                            </button>
                          </div>
                          {item.remarks && (
                            <div className="mt-2 text-[10px] text-stone-500 dark:text-stone-400 font-bold uppercase bg-white dark:bg-stone-900 px-2.5 py-1 rounded-lg border border-stone-200/50 dark:border-stone-800">
                              <span className="text-[8px] text-stone-400 mr-1.5">Remarks:</span> {item.remarks}
                            </div>
                          )}
                        </motion.div>
                        );
                      })}
                    </div>
                  ) : (
                    <motion.div 
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="text-center py-4 opacity-30 border-2 border-dashed border-stone-200 dark:border-stone-700 rounded-xl"
                    >
                        <p className="text-[9px] font-black uppercase tracking-[0.3em] text-stone-400 dark:text-stone-500">List Empty</p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>

        {items.length > 0 && (
          <button 
            type="submit"
            disabled={!department || isSubmitting}
            className="lg:col-span-2 w-full py-4 maroon-accent-bg gold-text rounded-2xl font-black text-[11px] uppercase tracking-[0.2em] shadow-xl hover:shadow-2xl hover:translate-y-[-1px] active:translate-y-[1px] active:scale-[0.99] transition-all flex items-center justify-center gap-3 border border-white/5 disabled:opacity-50 disabled:cursor-not-allowed mt-4"
          >
            {isSubmitting ? (
              <div className="w-4 h-4 border-2 border-gold-text border-t-transparent rounded-full animate-spin" />
            ) : (
              <Send size={16} strokeWidth={3} className="rotate-[-10deg]" />
            )}
            {isSubmitting ? 'Processing...' : 'Initialize Requisition'}
          </button>
        )}
      </form>

      {/* Confirmation Modal */}
      {showConfirm && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/40 backdrop-blur-md animate-in fade-in duration-300">
          <div className="bg-white/80 dark:bg-stone-900/80 backdrop-blur-md w-full max-w-sm rounded-[32px] overflow-hidden shadow-2xl border border-stone-100/50 dark:border-stone-800/50 animate-in zoom-in-95 duration-300">
            <div className="p-8 text-center">
              <div className="w-16 h-16 bg-stone-50 dark:bg-stone-800 text-stone-600 dark:text-stone-400 rounded-full flex items-center justify-center mx-auto mb-6">
                <AlertTriangle size={32} />
              </div>
              <h3 className="text-xl font-black text-stone-900 dark:text-stone-100 uppercase tracking-tight mb-2">Confirm Requisition</h3>
              <p className="text-stone-500 dark:text-stone-400 text-xs font-medium leading-relaxed">
                {(() => {
                  const isManila = prFor === 'Manila';
                  const wItems = isManila ? [] : items.filter(i => {
                    const inv = allInventory.find(invItem => normalizeItemName(invItem.name) === normalizeItemName(i.name));
                    const dbStock = inv ? (inv.stock !== undefined ? inv.stock : ((inv as any).quantity || 0)) : 0;
                    const effectiveStock = (i.soh !== undefined && i.soh !== null) ? Number(i.soh) : (i.availableStock !== undefined ? Number(i.availableStock) : dbStock);
                    return i.source === 'Warehouse' || effectiveStock > 0 || inv?.source === 'Warehouse';
                  });
                  const wCount = wItems.length;
                  const pCount = items.length - wCount;
                  if (wCount > 0 && pCount > 0) {
                    return (
                      <>
                        You are submitting <span className="font-black text-stone-800 dark:text-stone-200">{items.length} items</span> for <span className="font-black text-stone-800 dark:text-stone-200">{department}</span>. They will be separated with the same serial: <br/>
                        • Warehouse Withdrawal: <span className="font-mono font-bold text-blue-600 dark:text-blue-400">SGHC {getDepartmentCode(department)}-WH-MM-XXXX</span> ({wCount} items)<br/>
                        • Purchase Requisition: <span className="font-mono font-bold text-amber-700 dark:text-amber-300">SGHC {getDepartmentCode(department)}-YYYY-MM-XXXX</span> ({pCount} items)
                      </>
                    );
                  }
                  if (wCount > 0) {
                    return (
                      <>
                        You are submitting <span className="font-black text-stone-800 dark:text-stone-200">{wCount} items</span> for <span className="font-black text-stone-800 dark:text-stone-200">{department}</span> as a Warehouse Withdrawal Form (<span className="font-mono font-bold text-blue-600 dark:text-blue-400">SGHC {getDepartmentCode(department)}-WH-MM-XXXX</span>).
                      </>
                    );
                  }
                  return (
                    <>
                      You are submitting <span className="font-black text-stone-800 dark:text-stone-200">{items.length} items</span> for <span className="font-black text-stone-800 dark:text-stone-200">{department}</span> (PR Format: <span className="font-mono font-black text-amber-700 dark:text-amber-300">SGHC {getDepartmentCode(department)}-YYYY-MM-XXXX</span>).
                    </>
                  );
                })()}
              </p>
            </div>
            <div className="flex border-t border-stone-100 dark:border-stone-800">
              <button 
                onClick={() => setShowConfirm(false)}
                className="flex-1 py-5 text-stone-400 dark:text-stone-500 text-[10px] font-black uppercase tracking-widest hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
              >
                Cancel
              </button>
              <button 
                onClick={confirmSubmit}
                className="flex-1 py-5 maroon-accent-bg gold-text text-[10px] font-black uppercase tracking-widest hover:bg-black transition-colors flex items-center justify-center gap-2"
              >
                <CheckCircle2 size={14} />
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Master Requested Items Spreadsheet Modal */}
      {isAdmin && (
        <MasterRequestedItemsModal
          isOpen={isMasterListOpen}
          onClose={() => setIsMasterListOpen(false)}
          requisitions={requisitions}
          inventory={allInventory}
          onSelectItem={handleSelectFromMasterList}
          onAddMultipleItems={handleAddMultipleFromMasterList}
          isLightestMode={isLightestMode}
        />
      )}

      {/* Smart Item Intake Modal (OCR & Raw Text Parsing) */}
      <SmartItemIntakeModal
        isOpen={isSmartIntakeOpen}
        onClose={() => setIsSmartIntakeOpen(false)}
        onInsertItems={handleInsertSmartIntakeItems}
        inventory={allInventory}
      />

      <div ref={formEndRef} />
    </div>
  );
});

export default RequisitionForm;
