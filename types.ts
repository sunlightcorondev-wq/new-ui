
export type Department = 
  | 'Housekeeping' 
  | 'F&B Service' 
  | 'Main Kitchen'
  | 'Cafeteria'
  | 'Front Office' 
  | 'Finance' 
  | 'Laundry' 
  | 'Purchasing' 
  | 'Human Resource' 
  | 'Admin' 
  | 'Sports & Recreations' 
  | 'Reservation' 
  | 'POMEC' 
  | 'Security'
  | 'Kitchen'
  | 'Kitchen-Cafeteria'
  | 'Main Warehouse';

export type RequestStatus = 
  | 'Pending' 
  | 'For signing' 
  | 'In Progress' 
  | 'For Pick Up' 
  | 'Completed' 
  | 'Rejected'
  | 'For Justification';

export type RemarkType = 'Urgent' | 'Stock Replenishment' | 'Event Stock' | 'New/Replacement Item' | 'Payment';

export type PRForType = 'Local' | 'Manila' | 'Warehouse';

export type ItemSource = 'Warehouse' | 'Department' | 'Purchase';

export type StandardItemCategory = 'Food' | 'Beverages' | 'Non-Food' | 'Office Supplies';

export interface RequisitionItem {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  estimatedCost: number;
  source: ItemSource;
  availableStock?: number;
  soh?: number;
  pricePerUnit?: number;
  bought?: boolean;
  completed?: boolean;
  received?: boolean;
  receivedAt?: string;
  receivedBy?: string;
  originalQuantity?: number;
  rejected?: boolean;
  adminRemarks?: string;
  remarks?: string;
  category?: StandardItemCategory | string;
  subCategory?: string;
  batchNumber?: string;
  lotNumber?: string;
  expiryDate?: string;
}

export interface Requisition {
  id: string;
  department: Department;
  requester: string;
  date: string;
  items: RequisitionItem[];
  status: RequestStatus;
  remarks: RemarkType;
  prFor?: PRForType;
  description?: string;
  eventDate?: string;
  eventDetails?: string;
  rejectionReason?: string;
  attachment?: string;
}

export interface InventoryItem {
  id: string;
  sku?: string;
  name: string;
  category: string;
  stock: number;
  minStock: number;
  unit: string;
  pricePerUnit: number;
  source?: ItemSource;
  department?: Department;
  lastUpdated?: string;
  batchNumber?: string;
  lotNumber?: string;
  expiryDate?: string;
  openingStock?: number;
}

export type DeptStockMovementType = 'IN' | 'OUT';

export interface DeptStockTransaction {
  id: string;
  date: string;
  timestamp: string;
  department: Department;
  itemId: string;
  itemName: string;
  category?: string;
  type: DeptStockMovementType;
  quantity: number;
  unit: string;
  previousStock: number;
  newStock: number;
  referenceNo?: string;
  reason?: string;
  person?: string;
  recordedBy: string;
  notes?: string;
}

/**
 * Parses user input quantity supporting:
 * - Decimals: "0.25", ".25", "1.5"
 * - Fractions: "1/4", "1/2", "3/4", "1/8", "1/3"
 * - Mixed fractions: "1 1/4", "1-1/2", "2 1/4"
 * - Standard numbers: 1, 2, 10
 */
export function parseQuantity(val: string | number | undefined | null): number {
  if (val === undefined || val === null || val === '') return 0;
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  const str = String(val).trim();
  if (!str) return 0;

  // Fraction support: e.g. "1/4", "1 1/4", "1-1/2"
  if (str.includes('/')) {
    const parts = str.split(/[\s-]+/);
    if (parts.length === 2) {
      const whole = parseFloat(parts[0]);
      const fracParts = parts[1].split('/');
      if (fracParts.length === 2) {
        const num = parseFloat(fracParts[0]);
        const den = parseFloat(fracParts[1]);
        if (!isNaN(whole) && !isNaN(num) && !isNaN(den) && den !== 0) {
          return Math.round((whole + num / den) * 1000) / 1000;
        }
      }
    } else if (parts.length === 1) {
      const fracParts = parts[0].split('/');
      if (fracParts.length === 2) {
        const num = parseFloat(fracParts[0]);
        const den = parseFloat(fracParts[1]);
        if (!isNaN(num) && !isNaN(den) && den !== 0) {
          return Math.round((num / den) * 1000) / 1000;
        }
      }
    }
  }

  const num = parseFloat(str);
  return isNaN(num) ? 0 : Math.round(num * 1000) / 1000;
}

/**
 * Formats quantity for display cleanly
 */
export function formatQuantity(qty: number | undefined | null): string {
  if (qty === undefined || qty === null || isNaN(qty)) return '0';
  const rounded = Math.round(qty * 1000) / 1000;
  return String(rounded);
}

// ----------------------------------------------------
// Official Voucher & Print Engine Types
// ----------------------------------------------------

export interface OrderItem {
  description: string;
  quantity: number;
  uom: string; // Unit of Measure
  unitPrice: number;
  total: number;
  remarks?: string;
  soh?: number | string;
}

export interface DocumentData {
  id: string; // Serial Code e.g. SGHC MK-2026-001 or SGHC MK-WH-11-0001
  type: 'Requisition Form' | 'Warehouse Withdrawal Form';
  department: string;
  purpose: string;
  date: string;
  deliverOn: string;
  status: 'Approved' | 'Pending' | 'Processing' | 'For signing' | 'Completed' | string;
  items: OrderItem[];
  totalAmount: number;
  pr_for: string; // 'Local' | 'Manila' | 'Warehouse'
  preparedBy: string; // Requester
  requester?: string;
  notedBy: string; // Department Head
  approvedBy: string; // Resident Manager: ANGELO LIZARES
  receivedBy: string; // Purchasing Supervisor: JULIUS CORNELIA
  checkedBy: string; // Finance Supervisor: HANNAH JOANNA ROMERO
}

export interface SecondaryPrintSettings {
  priceDisplay?: 'blank' | 'hidden' | 'show';
  showActualDel?: boolean;
  autoZeroSOH?: boolean;
  isDraft?: boolean;
}

export interface PrintSettings {
  copies: number;
  paperSize: 'A4' | 'Letter' | 'Legal';
  orientation: 'portrait' | 'landscape';
  showDraft?: boolean;
  secondaryDocId?: string | null;
  priceDisplay?: 'blank' | 'hidden' | 'show';
  showActualDel?: boolean;
  autoZeroSOH?: boolean;
  secondarySettings?: SecondaryPrintSettings;
}

/**
 * Converts any standard Requisition into calibrated DocumentData for the print voucher engine.
 */
export function convertRequisitionToDocumentData(
  req: Requisition,
  departmentHeads?: Record<string, string>
): DocumentData {
  const dept = req.department || '';
  const notedHead = departmentHeads?.[dept] || '';
  const isSecurity = dept.toLowerCase() === 'security';
  const isPurchasing = dept.toLowerCase() === 'purchasing';
  const isManila = (req.prFor || '').toLowerCase() === 'manila' || req.id.includes('MNL');
  const isWarehouse = !isManila && (req.id.includes('-WH-') || (req.prFor as string) === 'Warehouse');

  const items: OrderItem[] = (req.items || []).map(item => {
    const qty = Number(item.quantity || 0);
    const unitPrice = Number(item.estimatedCost || 0);
    const desc = item.name || '';
    const rawUom = (item.unit || '').toUpperCase();
    const uom = (desc.toLowerCase().includes('emborg fresh milk') && rawUom === 'CASE') ? 'PCS' : rawUom;
    let sohVal: number | string = '';
    if (item.soh !== undefined && item.soh !== null && item.soh !== ('' as any)) {
      sohVal = item.soh;
    } else if (item.availableStock !== undefined && item.availableStock !== null) {
      sohVal = item.availableStock;
    } else if (isSecurity) {
      sohVal = 0;
    }

    // Items with SOH 0 or no warehouse stock are strictly Purchase already
    const isZeroSOH = sohVal !== '' && Number(sohVal) <= 0;
    const isOutOfStock = item.availableStock !== undefined && Number(item.availableStock) <= 0;
    const sourceStr = isManila || isZeroSOH || isOutOfStock 
      ? 'Purchase' 
      : (item.source ? item.source : (isWarehouse ? 'Warehouse' : 'Purchase'));
    const remarksStr = [sourceStr, item.remarks].filter(Boolean).join(' ');

    return {
      description: desc,
      quantity: qty,
      uom: uom || 'PCS',
      unitPrice: unitPrice,
      total: qty * unitPrice,
      remarks: remarksStr,
      soh: sohVal
    };
  });

  const totalAmount = items.reduce((acc, curr) => acc + curr.total, 0);

  return {
    id: req.id,
    type: isWarehouse ? 'Warehouse Withdrawal Form' : 'Requisition Form',
    department: dept,
    purpose: req.description || req.remarks || '',
    date: req.date || new Date().toISOString().split('T')[0],
    deliverOn: req.eventDate || '',
    status: req.status || 'Pending',
    items,
    totalAmount,
    pr_for: isWarehouse ? 'Warehouse' : (req.prFor || (req.id.includes('MNL') ? 'Manila' : 'Local')),
    preparedBy: req.requester || '',
    requester: req.requester || '',
    notedBy: notedHead,
    receivedBy: isWarehouse ? '' : 'JULIUS CORNELIA',
    checkedBy: 'HANNAH JOANNA ROMERO',
    approvedBy: 'ANGELO LIZARES'
  };
}

export interface WarehouseBatchRecord {
  batchId: string;
  itemId: string;
  itemName: string;
  category: string;
  uom: string;
  quantity: number;
  expiryDate: string;
  zone: string;
}

export interface FefoBatchWarning {
  id: string;
  itemId: string;
  itemName: string;
  category: string;
  quantity: number;
  unit: string;
  expiryDate: string;
  location: string;
  daysUntilExpiry: number;
  urgency: 'expired' | 'critical' | 'warning' | 'normal';
  source: 'Warehouse' | 'Department';
}

