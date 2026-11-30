
import { InventoryItem, Requisition } from './types';

export const INITIAL_INVENTORY: InventoryItem[] = [
  { id: '1', name: 'Premium Bed Linens (King)', category: 'Housekeeping', stock: 45, minStock: 50, unit: 'Sets', pricePerUnit: 85 },
  { id: '2', name: 'Mini Bar Water (500ml)', category: 'F&B Service', stock: 1200, minStock: 500, unit: 'Bottles', pricePerUnit: 0.5 },
  { id: '3', name: 'Bath Towels (White)', category: 'Housekeeping', stock: 85, minStock: 100, unit: 'Pieces', pricePerUnit: 12 },
  { id: '4', name: 'Concierge Envelopes', category: 'Front Office', stock: 200, minStock: 100, unit: 'Box', pricePerUnit: 15 },
  { id: '5', name: 'Champagne (Moët & Chandon)', category: 'F&B Service', stock: 12, minStock: 24, unit: 'Bottles', pricePerUnit: 65 },
  { id: '6', name: 'Industrial Cleaner', category: 'POMEC', stock: 8, minStock: 15, unit: 'Units', pricePerUnit: 35 },
];

export const INITIAL_REQUISITIONS: Requisition[] = [
  {
    id: 'REQ-101',
    department: 'Housekeeping',
    requester: 'Maria Garcia',
    date: '2024-05-15',
    status: 'In Progress',
    remarks: 'Urgent',
    prFor: 'Local',
    items: [
      { id: 'itm-1', name: 'Bath Towels', quantity: 50, unit: 'Pieces', estimatedCost: 600, source: 'Warehouse' }
    ],
    description: 'Urgent replacement for East Wing rooms.'
  },
  {
    id: 'REQ-102',
    department: 'F&B Service',
    requester: 'James Wilson',
    date: '2024-05-14',
    status: 'For signing',
    remarks: 'Stock Replenishment',
    prFor: 'Local',
    items: [
      { id: 'itm-2', name: 'Wine Glasses', quantity: 24, unit: 'Pieces', estimatedCost: 120, source: 'Warehouse' }
    ]
  },
  {
    id: 'REQ-103',
    department: 'Sports & Recreations',
    requester: 'Alex Chen',
    date: '2024-05-16',
    status: 'Pending',
    remarks: 'Event Stock',
    prFor: 'Local',
    eventDate: '2024-06-01',
    items: [
      { id: 'itm-3', name: 'Tennis Balls', quantity: 10, unit: 'Canisters', estimatedCost: 150, source: 'Purchase' }
    ],
    description: 'Supplies for Summer Tournament'
  }
];

export const DEPARTMENTS = [
  'Housekeeping', 
  'F&B Service', 
  'Main Kitchen', 
  'Cafeteria',
  'Front Office', 
  'Finance', 
  'Laundry', 
  'Purchasing', 
  'Human Resource', 
  'Admin', 
  'Sports & Recreations', 
  'Reservation', 
  'POMEC', 
  'Security'
] as const;

export const DEPARTMENT_CODES: Record<string, string> = {
  'CAFETERIA': 'CAF',
  'KITCHEN-CAFETERIA': 'CAF',
  'MAIN KITCHEN': 'MK',
  'KITCHEN': 'MK',
  'HOUSEKEEPING': 'HOU',
  'F&B SERVICE': 'FNB',
  'FRONT OFFICE': 'FRO',
  'FINANCE': 'FIN',
  'LAUNDRY': 'LAU',
  'PURCHASING': 'PUR',
  'HUMAN RESOURCE': 'HRM',
  'ADMIN': 'ADM',
  'SPORTS & RECREATIONS': 'SNR',
  'SPORTS & RECREATION': 'SNR',
  'RESERVATION': 'RES',
  'POMEC': 'POM',
  'SECURITY': 'SEC',
  'FRONT OFFICE-AIRPORT LOUNGE': 'FAL',
  'FRONT OFFICE-KANATEN': 'FOK',
  'INFORMATION TECHNOLOGY': 'IT'
};

export const getDepartmentCode = (dept: string): string => {
  if (!dept) return 'GEN';
  const clean = dept.trim();
  const upper = clean.toUpperCase();

  // Cafeteria & Kitchen-Cafeteria MUST ALWAYS return 'CAF'
  if (upper === 'CAFETERIA' || upper === 'KITCHEN-CAFETERIA' || upper === 'CAF' || upper.includes('CAFETERIA')) {
    return 'CAF';
  }

  // Main Kitchen & Kitchen MUST ALWAYS return 'MK' (never 'MAI')
  if (upper === 'MAIN KITCHEN' || upper === 'KITCHEN' || upper === 'MK' || (upper.includes('KITCHEN') && !upper.includes('CAFETERIA')) || (upper.startsWith('MAIN') && upper.includes('KITCHEN'))) {
    return 'MK';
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

  return DEPARTMENT_CODES[upper] || upper.substring(0, 3);
};

