import { createClient } from "@libsql/client/web";
import { InventoryItem, ItemSource, Department, DeptStockTransaction, DeptStockMovementType } from "../types";
import { findWarehouseMatch } from "../src/utils/itemCategory";

// Database Credentials & Normalization
const getDeptDbUrl = () => {
  let url = import.meta.env.VITE_DEPT_INV_DB_URL;
  if (!url || url === 'undefined' || url === 'null' || url === '') return null;
  if (url.startsWith("libsql://")) {
    url = url.replace("libsql://", "https://");
  }
  if (!url.includes("://")) {
    url = "https://" + url;
  }
  return url;
};

const DB_URL = getDeptDbUrl();
const DB_TOKEN = import.meta.env.VITE_DEPT_INV_DB_TOKEN;

export const deptInventoryClient = (DB_URL && DB_TOKEN) ? createClient({
  url: DB_URL,
  authToken: DB_TOKEN,
}) : null;

// LocalStorage Keys for persistent designated departmental inventories & logs
const LS_DEPT_INVENTORY = 'sunlight_dept_inventory_v2';
const LS_DEPT_TRANSACTIONS = 'sunlight_dept_transactions_v2';

// 1 Department = 1 Designated Inventory Pre-seeded items
export const INITIAL_DEPARTMENT_INVENTORIES: Record<string, Array<{ name: string; category: string; stock: number; minStock: number; unit: string; pricePerUnit: number }>> = {
  'Housekeeping': [
    { name: 'BATH TOWELS (WHITE)', category: 'Non-Food', stock: 120, minStock: 50, unit: 'PCS', pricePerUnit: 250 },
    { name: 'HAND TOWELS (WHITE)', category: 'Non-Food', stock: 80, minStock: 40, unit: 'PCS', pricePerUnit: 120 },
    { name: 'POOL TOWELS (BLUE STRIPED)', category: 'Non-Food', stock: 65, minStock: 30, unit: 'PCS', pricePerUnit: 380 },
    { name: 'KING FITTED BED SHEETS (300TC)', category: 'Non-Food', stock: 45, minStock: 25, unit: 'SETS', pricePerUnit: 1200 },
    { name: 'SINGLE FITTED BED SHEETS', category: 'Non-Food', stock: 35, minStock: 20, unit: 'SETS', pricePerUnit: 850 },
    { name: 'PILLOWCASES (WHITE STANDARD)', category: 'Non-Food', stock: 160, minStock: 60, unit: 'PCS', pricePerUnit: 180 },
    { name: 'GUEST SHAMPOO (50ML BOTTLES)', category: 'Non-Food', stock: 450, minStock: 150, unit: 'BOTTLES', pricePerUnit: 25 },
    { name: 'GUEST BATH SOAP (30G BARS)', category: 'Non-Food', stock: 520, minStock: 200, unit: 'BARS', pricePerUnit: 18 },
    { name: 'GUEST DENTAL KIT (ECO-FRIENDLY)', category: 'Non-Food', stock: 380, minStock: 120, unit: 'KITS', pricePerUnit: 35 },
    { name: 'ALL-PURPOSE SURFACE DISINFECTANT', category: 'Non-Food', stock: 18, minStock: 8, unit: 'GALLONS', pricePerUnit: 480 },
    { name: 'HEAVY DUTY TRASH BAGS (XXL BLACK)', category: 'Non-Food', stock: 28, minStock: 10, unit: 'ROLLS', pricePerUnit: 220 },
    { name: 'MICROFIBER CLEANING CLOTH (4S PACK)', category: 'Non-Food', stock: 40, minStock: 15, unit: 'PACKS', pricePerUnit: 150 }
  ],
  'F&B Service': [
    { name: 'RED WINE GLASSES (350ML)', category: 'Non-Food', stock: 72, minStock: 36, unit: 'PCS', pricePerUnit: 160 },
    { name: 'WHITE WINE GLASSES (250ML)', category: 'Non-Food', stock: 60, minStock: 24, unit: 'PCS', pricePerUnit: 150 },
    { name: 'HIGHBALL WATER GLASSES', category: 'Non-Food', stock: 120, minStock: 48, unit: 'PCS', pricePerUnit: 95 },
    { name: 'COCKTAIL SHAKERS (STAINLESS STEEL)', category: 'Non-Food', stock: 8, minStock: 4, unit: 'PCS', pricePerUnit: 450 },
    { name: 'TABLE NAPKINS (2-PLY WHITE)', category: 'Non-Food', stock: 50, minStock: 20, unit: 'PACKS', pricePerUnit: 110 },
    { name: 'ECO STRAWS (BIODEGRADABLE)', category: 'Non-Food', stock: 1500, minStock: 500, unit: 'PCS', pricePerUnit: 1.5 },
    { name: 'TABLE COASTERS (CORK BRANDED)', category: 'Non-Food', stock: 220, minStock: 80, unit: 'PCS', pricePerUnit: 15 },
    { name: 'MINI BAR WATER (500ML BOTTLES)', category: 'Beverages', stock: 650, minStock: 200, unit: 'BOTTLES', pricePerUnit: 18 },
    { name: 'CHAMPAGNE (MOËT & CHANDON)', category: 'Beverages', stock: 14, minStock: 6, unit: 'BOTTLES', pricePerUnit: 4200 },
    { name: 'CORONA EXTRA BEER (330ML)', category: 'Beverages', stock: 96, minStock: 48, unit: 'BOTTLES', pricePerUnit: 140 },
    { name: 'SAN MIGUEL LIGHT BEER (330ML)', category: 'Beverages', stock: 120, minStock: 48, unit: 'BOTTLES', pricePerUnit: 85 },
    { name: 'COFFEE SYRUP (VANILLA 750ML)', category: 'Beverages', stock: 6, minStock: 3, unit: 'BOTTLES', pricePerUnit: 650 }
  ],
  'Main Kitchen': [
    { name: 'YELLOW WATERMELON', category: 'Food', stock: 20, minStock: 5, unit: 'PCS', pricePerUnit: 250 },
    { name: 'RED WATERMELON (SEEDLESS)', category: 'Food', stock: 15, minStock: 5, unit: 'PCS', pricePerUnit: 220 },
    { name: 'WHITE ONIONS (JUMBO)', category: 'Food', stock: 40, minStock: 15, unit: 'KGS', pricePerUnit: 120 },
    { name: 'RED ONIONS (LOCAL)', category: 'Food', stock: 35, minStock: 15, unit: 'KGS', pricePerUnit: 130 },
    { name: 'GARLIC (PEELED FRESH)', category: 'Food', stock: 22, minStock: 10, unit: 'KGS', pricePerUnit: 160 },
    { name: 'FRESH TOMATOES', category: 'Food', stock: 25, minStock: 10, unit: 'KGS', pricePerUnit: 95 },
    { name: 'EXTRA VIRGIN OLIVE OIL (5L)', category: 'Food', stock: 8, minStock: 4, unit: 'TINS', pricePerUnit: 2850 },
    { name: 'COOKING OIL (CANOLA 18L)', category: 'Food', stock: 12, minStock: 6, unit: 'PAILS', pricePerUnit: 1800 },
    { name: 'WHOLE DRESSED CHICKEN (1.2KG)', category: 'Food', stock: 45, minStock: 20, unit: 'PCS', pricePerUnit: 240 },
    { name: 'PORK BELLY SLAB (FRESH)', category: 'Food', stock: 32, minStock: 15, unit: 'KGS', pricePerUnit: 380 },
    { name: 'JASMINE RICE (25KG SACK)', category: 'Food', stock: 18, minStock: 8, unit: 'SACKS', pricePerUnit: 1450 },
    { name: 'TABLE SALT (FINE 1KG)', category: 'Food', stock: 40, minStock: 15, unit: 'PACKS', pricePerUnit: 35 },
    { name: 'BLACK PEPPERCORN (WHOLE 1KG)', category: 'Food', stock: 10, minStock: 4, unit: 'PACKS', pricePerUnit: 520 },
    { name: 'SOY SAUCE (4L GALLON)', category: 'Food', stock: 14, minStock: 6, unit: 'GALLONS', pricePerUnit: 280 }
  ],
  'Cafeteria': [
    { name: 'REGULAR RICE (25KG SACK)', category: 'Food', stock: 25, minStock: 10, unit: 'SACKS', pricePerUnit: 1250 },
    { name: 'FRESH EGGS (LARGE 30S TRAY)', category: 'Food', stock: 40, minStock: 15, unit: 'TRAYS', pricePerUnit: 240 },
    { name: 'COOKING OIL (PALM 18L)', category: 'Food', stock: 10, minStock: 5, unit: 'PAILS', pricePerUnit: 1450 },
    { name: 'BROWN SUGAR (1KG)', category: 'Food', stock: 30, minStock: 10, unit: 'PACKS', pricePerUnit: 75 },
    { name: 'INSTANT COFFEE (500G JAR)', category: 'Beverages', stock: 15, minStock: 6, unit: 'JARS', pricePerUnit: 480 },
    { name: 'EVAPORATED MILK (370ML CAN)', category: 'Food', stock: 96, minStock: 48, unit: 'CANS', pricePerUnit: 38 },
    { name: 'CONDENSED MILK (300ML CAN)', category: 'Food', stock: 72, minStock: 36, unit: 'CANS', pricePerUnit: 45 },
    { name: 'CHICKEN HOTDOG (1KG PACK)', category: 'Food', stock: 20, minStock: 8, unit: 'PACKS', pricePerUnit: 195 },
    { name: 'CANNED TUNA IN OIL (155G)', category: 'Food', stock: 120, minStock: 48, unit: 'CANS', pricePerUnit: 38 },
    { name: 'CANNED CORNED BEEF (150G)', category: 'Food', stock: 100, minStock: 40, unit: 'CANS', pricePerUnit: 42 }
  ],
  'Front Office': [
    { name: 'KEYCARD ENVELOPES (BRANDED)', category: 'Office Supplies', stock: 500, minStock: 200, unit: 'PCS', pricePerUnit: 12 },
    { name: 'RFID ROOM KEYCARDS (ENCODED)', category: 'Non-Food', stock: 320, minStock: 150, unit: 'PCS', pricePerUnit: 65 },
    { name: 'THERMAL RECEIPT PAPER (80MM)', category: 'Office Supplies', stock: 42, minStock: 20, unit: 'ROLLS', pricePerUnit: 45 },
    { name: 'SIGNATURE BALLPOINT PENS (BLACK)', category: 'Office Supplies', stock: 150, minStock: 50, unit: 'PCS', pricePerUnit: 15 },
    { name: 'LUGGAGE CLAIM STAGS (WATERPROOF)', category: 'Non-Food', stock: 400, minStock: 150, unit: 'PCS', pricePerUnit: 8 },
    { name: 'VIP WELCOME FOLDERS & CARDS', category: 'Office Supplies', stock: 110, minStock: 40, unit: 'PCS', pricePerUnit: 35 },
    { name: 'GUEST UMBRELLAS (LARGE GOLF)', category: 'Non-Food', stock: 28, minStock: 10, unit: 'PCS', pricePerUnit: 450 },
    { name: 'A4 COPIER PAPER (70GSM)', category: 'Office Supplies', stock: 18, minStock: 8, unit: 'REAMS', pricePerUnit: 220 }
  ],
  'POMEC': [
    { name: 'LED BULB (9W WARM WHITE E27)', category: 'Non-Food', stock: 65, minStock: 25, unit: 'PCS', pricePerUnit: 110 },
    { name: 'LED TUBE LIGHT (T8 18W DAYLIGHT)', category: 'Non-Food', stock: 40, minStock: 15, unit: 'PCS', pricePerUnit: 180 },
    { name: 'AC AIR FILTER (2.5HP SPLIT)', category: 'Non-Food', stock: 16, minStock: 8, unit: 'PCS', pricePerUnit: 350 },
    { name: 'TEFLON PLUMBING TAPE (3/4")', category: 'Non-Food', stock: 55, minStock: 20, unit: 'ROLLS', pricePerUnit: 25 },
    { name: 'PVC PIPE 1/2" BLUE (3 METERS)', category: 'Non-Food', stock: 24, minStock: 10, unit: 'LENGTHS', pricePerUnit: 140 },
    { name: 'WD-40 LUBRICANT SPRAY (400ML)', category: 'Non-Food', stock: 14, minStock: 6, unit: 'CANS', pricePerUnit: 360 },
    { name: 'ACRYLIC LATEX PAINT (WHITE 16L)', category: 'Non-Food', stock: 7, minStock: 3, unit: 'PAILS', pricePerUnit: 2400 },
    { name: 'CIRCUIT BREAKER 20A 1-POLE', category: 'Non-Food', stock: 12, minStock: 5, unit: 'PCS', pricePerUnit: 280 }
  ],
  'Security': [
    { name: 'HEAVY DUTY RECHARGEABLE FLASHLIGHT', category: 'Non-Food', stock: 8, minStock: 4, unit: 'PCS', pricePerUnit: 850 },
    { name: 'D-SIZE ALKALINE BATTERIES (2S)', category: 'Non-Food', stock: 32, minStock: 12, unit: 'PACKS', pricePerUnit: 180 },
    { name: 'SECURITY LOGBOOK (300 PAGES)', category: 'Office Supplies', stock: 12, minStock: 4, unit: 'BOOKS', pricePerUnit: 195 },
    { name: 'HIGH-VISIBILITY SAFETY VESTS', category: 'Non-Food', stock: 18, minStock: 8, unit: 'PCS', pricePerUnit: 160 },
    { name: 'TRAFFIC WARNING CONES (REFLECTIVE)', category: 'Non-Food', stock: 12, minStock: 6, unit: 'PCS', pricePerUnit: 420 },
    { name: 'HEAVY DUTY WHISTLES (METAL)', category: 'Non-Food', stock: 20, minStock: 10, unit: 'PCS', pricePerUnit: 45 }
  ],
  'Laundry': [
    { name: 'INDUSTRIAL LIQUID DETERGENT (20L)', category: 'Non-Food', stock: 9, minStock: 4, unit: 'CARBOYS', pricePerUnit: 2100 },
    { name: 'FABRIC SOFTENER FLORAL (20L)', category: 'Non-Food', stock: 7, minStock: 3, unit: 'CARBOYS', pricePerUnit: 1950 },
    { name: 'OXYGEN BLEACH POWDER (25KG DRUM)', category: 'Non-Food', stock: 4, minStock: 2, unit: 'DRUMS', pricePerUnit: 3800 },
    { name: 'HEAVY DUTY LAUNDRY MESH BAGS', category: 'Non-Food', stock: 35, minStock: 15, unit: 'PCS', pricePerUnit: 120 },
    { name: 'PLASTIC GARMENT COVERS (ROLL OF 500)', category: 'Non-Food', stock: 4, minStock: 2, unit: 'ROLLS', pricePerUnit: 1400 }
  ],
  'Sports & Recreations': [
    { name: 'TENNIS BALLS (3-BALL CANISTER)', category: 'Non-Food', stock: 24, minStock: 10, unit: 'CANS', pricePerUnit: 320 },
    { name: 'SNORKEL MASK & DRY TUBE SET', category: 'Non-Food', stock: 20, minStock: 8, unit: 'SETS', pricePerUnit: 750 },
    { name: 'ADULT LIFE VEST (ORANGE/NAVY)', category: 'Non-Food', stock: 28, minStock: 12, unit: 'PCS', pricePerUnit: 950 },
    { name: 'BEACH VOLLEYBALL (OFFICIAL SIZE)', category: 'Non-Food', stock: 6, minStock: 3, unit: 'PCS', pricePerUnit: 680 },
    { name: 'TABLE TENNIS BALLS (3-STAR 6S)', category: 'Non-Food', stock: 16, minStock: 6, unit: 'PACKS', pricePerUnit: 180 },
    { name: 'KAYAK PADDLES (ALUMINUM TWIN)', category: 'Non-Food', stock: 10, minStock: 4, unit: 'PCS', pricePerUnit: 1200 }
  ],
  'Admin': [
    { name: 'A4 COPY PAPER (80GSM)', category: 'Office Supplies', stock: 30, minStock: 10, unit: 'REAMS', pricePerUnit: 240 },
    { name: 'HEAVY DUTY STAPLER #35', category: 'Office Supplies', stock: 8, minStock: 3, unit: 'PCS', pricePerUnit: 320 },
    { name: 'STAPLE WIRE #35 (5000S)', category: 'Office Supplies', stock: 25, minStock: 10, unit: 'BOXES', pricePerUnit: 55 },
    { name: 'PAPER CLIPS (VINYL COATED 50MM)', category: 'Office Supplies', stock: 35, minStock: 15, unit: 'BOXES', pricePerUnit: 40 },
    { name: 'CORRECTION TAPE (5MM X 12M)', category: 'Office Supplies', stock: 30, minStock: 10, unit: 'PCS', pricePerUnit: 45 },
    { name: 'MANILA FOLDERS LONG (100S)', category: 'Office Supplies', stock: 3, minStock: 1, unit: 'BOXES', pricePerUnit: 650 }
  ],
  'Finance': [
    { name: 'CHECK VOUCHER CARBONLESS PADS', category: 'Office Supplies', stock: 15, minStock: 5, unit: 'PADS', pricePerUnit: 180 },
    { name: 'OFFICIAL RECEIPT BOOKLETS (50S)', category: 'Office Supplies', stock: 20, minStock: 8, unit: 'BOOKLETS', pricePerUnit: 220 },
    { name: 'HEAVY DUTY CALCULATOR (14-DIGIT)', category: 'Office Supplies', stock: 6, minStock: 2, unit: 'PCS', pricePerUnit: 850 },
    { name: 'EXPANDING ACCORDION FILE FOLDER', category: 'Office Supplies', stock: 14, minStock: 5, unit: 'PCS', pricePerUnit: 240 }
  ],
  'Purchasing': [
    { name: 'PURCHASE ORDER TRIPLICATE PADS', category: 'Office Supplies', stock: 20, minStock: 8, unit: 'PADS', pricePerUnit: 250 },
    { name: 'RECEIVING REPORT LOGBOOK', category: 'Office Supplies', stock: 8, minStock: 3, unit: 'BOOKS', pricePerUnit: 210 },
    { name: 'BARCODE PRINTER THERMAL LABELS', category: 'Office Supplies', stock: 15, minStock: 5, unit: 'ROLLS', pricePerUnit: 380 }
  ]
};

// Generate default seed list
export const buildInitialDeptItems = (): InventoryItem[] => {
  const items: InventoryItem[] = [];
  let counter = 1000;
  const expDates = ['2026-10-20', '2026-11-18', '2027-05-30', '2027-06-30', '2027-08-15', '2027-11-30'];
  for (const [dept, list] of Object.entries(INITIAL_DEPARTMENT_INVENTORIES)) {
    const deptCode = dept.replace(/[^A-Z]/gi, '').substring(0, 3).toUpperCase() || 'DPT';
    list.forEach((item, index) => {
      counter++;
      const char = String.fromCharCode(65 + (index % 26));
      const lot = `LOT-${deptCode}-26${String((index % 12) + 9).padStart(2, '0')}${char}`;
      const exp = expDates[index % expDates.length];
      items.push({
        id: `DEPT-${deptCode}-${counter}`,
        name: item.name.toUpperCase(),
        category: item.category,
        stock: item.stock,
        minStock: item.minStock,
        unit: item.unit.toUpperCase(),
        pricePerUnit: item.pricePerUnit,
        source: 'Department' as ItemSource,
        department: dept as Department,
        lastUpdated: new Date().toISOString(),
        lotNumber: lot,
        batchNumber: lot,
        expiryDate: exp,
        openingStock: item.stock
      });
    });
  }
  return items;
};

// Load items from LocalStorage
const loadLocalDeptInventory = (): InventoryItem[] => {
  try {
    const raw = localStorage.getItem(LS_DEPT_INVENTORY);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (e) {
    console.error("Error reading local dept inventory:", e);
  }
  // When connected to remote DB, do not inject mock seed data
  if (deptInventoryClient) {
    return [];
  }
  const initial = buildInitialDeptItems();
  try {
    localStorage.setItem(LS_DEPT_INVENTORY, JSON.stringify(initial));
  } catch (e) {
    console.error("Error saving initial dept inventory:", e);
  }
  return initial;
};

// Generate sample transactions for November 2026 if empty
export const seedSampleDeptTransactions = (items: InventoryItem[]): DeptStockTransaction[] => {
  const seeded: DeptStockTransaction[] = [];
  const deptItemsMap = new Map<string, InventoryItem[]>();

  items.forEach(i => {
    if (!i.department) return;
    if (!deptItemsMap.has(i.department)) deptItemsMap.set(i.department, []);
    deptItemsMap.get(i.department)!.push(i);
  });

  deptItemsMap.forEach((deptItems, dept) => {
    if (deptItems.length === 0) return;
    const sampleProfiles = [
      { inDay: '2026-11-03', inQty: 4, out1Day: '2026-11-05', out1Qty: 3, out2Day: '2026-11-10', out2Qty: 3, open: 38 },
      { inDay: '2026-11-03', inQty: 14, out1Day: '2026-11-05', out1Qty: 7, out2Day: '2026-11-10', out2Qty: 7, open: 0 },
      { inDay: '2026-11-03', inQty: 6, out1Day: '2026-11-05', out1Qty: 2, out2Day: '2026-11-10', out2Qty: 2, open: 68 },
      { inDay: '2026-11-03', inQty: 56, out1Day: '2026-11-05', out1Qty: 25, out2Day: '2026-11-10', out2Qty: 25, open: 570 }
    ];

    deptItems.slice(0, 4).forEach((item, idx) => {
      const p = sampleProfiles[idx % sampleProfiles.length];
      item.openingStock = p.open;
      // Day 03 In
      seeded.push({
        id: `TXN-IN-SEED-${dept}-${idx}-1`,
        date: p.inDay,
        timestamp: `${p.inDay}T08:30:00.000Z`,
        department: dept as Department,
        itemId: item.id,
        itemName: item.name,
        category: item.category,
        type: 'IN',
        quantity: p.inQty,
        unit: item.unit,
        previousStock: p.open,
        newStock: p.open + p.inQty,
        referenceNo: `WH-2026-11-${String(idx + 1).padStart(3, '0')}`,
        reason: 'Warehouse Withdrawal Delivery',
        person: 'Central Warehouse Dispatch',
        recordedBy: 'Authorized Staff',
        notes: 'Monthly replenishment batch'
      });

      // Day 05 Out
      seeded.push({
        id: `TXN-OUT-SEED-${dept}-${idx}-2`,
        date: p.out1Day,
        timestamp: `${p.out1Day}T11:15:00.000Z`,
        department: dept as Department,
        itemId: item.id,
        itemName: item.name,
        category: item.category,
        type: 'OUT',
        quantity: p.out1Qty,
        unit: item.unit,
        previousStock: p.open + p.inQty,
        newStock: p.open + p.inQty - p.out1Qty,
        referenceNo: `OUT-REQ-${idx + 10}`,
        reason: 'Daily Operational Consumption',
        person: 'Duty Supervisor',
        recordedBy: 'Authorized Staff',
        notes: 'Standard shift release'
      });

      // Day 10 Out
      seeded.push({
        id: `TXN-OUT-SEED-${dept}-${idx}-3`,
        date: p.out2Day,
        timestamp: `${p.out2Day}T16:45:00.000Z`,
        department: dept as Department,
        itemId: item.id,
        itemName: item.name,
        category: item.category,
        type: 'OUT',
        quantity: p.out2Qty,
        unit: item.unit,
        previousStock: p.open + p.inQty - p.out1Qty,
        newStock: p.open + p.inQty - p.out1Qty - p.out2Qty,
        referenceNo: `OUT-REQ-${idx + 20}`,
        reason: 'Daily Operational Consumption',
        person: 'Duty Supervisor',
        recordedBy: 'Authorized Staff',
        notes: 'Standard shift release'
      });
    });
  });

  return seeded;
};

// Save items to LocalStorage
const saveLocalDeptInventory = (items: InventoryItem[]): void => {
  try {
    localStorage.setItem(LS_DEPT_INVENTORY, JSON.stringify(items));
  } catch (e) {
    console.error("Failed to save local dept inventory:", e);
  }
};

// Normalizes department names to standard application enum values
export const normalizeDeptName = (deptStr: string): Department => {
  const d = (deptStr || '').trim();
  const lower = d.toLowerCase();
  if (lower === 'f&b service' || lower === 'f&b' || lower === 'f&b services') return 'F&B Service';
  if (lower === 'housekeeping') return 'Housekeeping';
  if (lower === 'main kitchen' || lower === 'kitchen' || lower.includes('main kitchen')) return 'Main Kitchen';
  if (lower === 'cafeteria' || lower === 'kitchen-cafeteria' || lower.includes('cafeteria')) return 'Cafeteria';
  if (lower === 'front office') return 'Front Office';
  if (lower === 'finance') return 'Finance';
  if (lower === 'laundry') return 'Laundry';
  if (lower === 'purchasing') return 'Purchasing';
  if (lower === 'human resource' || lower === 'hr') return 'Human Resource';
  if (lower === 'admin') return 'Admin';
  if (lower === 'sports & recreations' || lower === 'sports & recreation') return 'Sports & Recreations';
  if (lower === 'reservation' || lower === 'reservations') return 'Reservation';
  if (lower === 'pomec') return 'POMEC';
  if (lower === 'security') return 'Security';
  return (d || 'Housekeeping') as Department;
};

// Auto-initialize remote dedicated department tables if not yet created
let deptDbInitialized = false;
export const initDeptDatabase = async () => {
  if (deptDbInitialized || !deptInventoryClient) return;
  try {
    // 1. Dedicated Department Inventory Table
    await deptInventoryClient.execute(`
      CREATE TABLE IF NOT EXISTS department_inventory (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT,
        quantity REAL DEFAULT 0,
        uom TEXT,
        price REAL DEFAULT 0,
        department TEXT,
        min_stock REAL DEFAULT 0,
        lot_number TEXT,
        batch_number TEXT,
        expiry_date TEXT,
        opening_stock REAL DEFAULT 0,
        last_updated TEXT,
        updated_at INTEGER
      )
    `);

    // 2. Dedicated Department Transactions Ledger Table
    await deptInventoryClient.execute(`
      CREATE TABLE IF NOT EXISTS department_transactions (
        id TEXT PRIMARY KEY,
        date TEXT,
        timestamp TEXT,
        department TEXT,
        item_id TEXT,
        item_name TEXT,
        category TEXT,
        type TEXT,
        quantity REAL,
        unit TEXT,
        previous_stock REAL,
        new_stock REAL,
        reference_no TEXT,
        reason TEXT,
        person TEXT,
        recorded_by TEXT,
        notes TEXT
      )
    `);

    // 3. Graceful schema migrations on existing inventory table if present
    try {
      await deptInventoryClient.execute("ALTER TABLE inventory ADD COLUMN last_updated TEXT");
    } catch (_) {}
    try {
      await deptInventoryClient.execute("ALTER TABLE inventory ADD COLUMN min_stock REAL DEFAULT 0");
    } catch (_) {}

    deptDbInitialized = true;
  } catch (err) {
    console.warn("Turso department database init notice:", err);
  }
};

// Load transactions from remote department_transactions or local storage
export const getDeptStockTransactions = async (department?: Department): Promise<DeptStockTransaction[]> => {
  await initDeptDatabase();

  // 1. Try remote Turso department_transactions
  if (deptInventoryClient) {
    try {
      const q = department
        ? "SELECT * FROM department_transactions WHERE department = ? OR LOWER(department) = LOWER(?) ORDER BY timestamp DESC LIMIT 1000"
        : "SELECT * FROM department_transactions ORDER BY timestamp DESC LIMIT 1000";
      const args = department ? [department, department] : [];
      const res = await deptInventoryClient.execute({ sql: q, args });
      if (res && res.rows !== undefined) {
        const remoteList: DeptStockTransaction[] = res.rows.map(r => ({
          id: String(r.id),
          date: String(r.date),
          timestamp: String(r.timestamp),
          department: normalizeDeptName(String(r.department)),
          itemId: String(r.item_id),
          itemName: String(r.item_name),
          category: String(r.category || 'General'),
          type: (String(r.type).toUpperCase() === 'IN' ? 'IN' : 'OUT') as DeptStockMovementType,
          quantity: Number(r.quantity || 0),
          unit: String(r.unit || 'PCS'),
          previousStock: Number(r.previous_stock || 0),
          newStock: Number(r.new_stock || 0),
          referenceNo: r.reference_no ? String(r.reference_no) : undefined,
          reason: r.reason ? String(r.reason) : undefined,
          person: r.person ? String(r.person) : undefined,
          recordedBy: r.recorded_by ? String(r.recorded_by) : undefined,
          notes: r.notes ? String(r.notes) : undefined
        }));

        localStorage.setItem(LS_DEPT_TRANSACTIONS, JSON.stringify(remoteList));
        return department ? remoteList.filter(t => t.department === department) : remoteList;
      }
    } catch (err) {
      console.warn("Turso department transactions query note:", err);
    }
  }

  // 2. Fallback to LocalStorage ONLY if remote query failed
  try {
    const raw = localStorage.getItem(LS_DEPT_TRANSACTIONS);
    const list: DeptStockTransaction[] = raw ? JSON.parse(raw) : [];
    if (Array.isArray(list)) {
      return department ? list.filter(t => t.department === department) : list;
    }
    return [];
  } catch (e) {
    console.error("Error loading transactions:", e);
    return [];
  }
};

// Save transaction to LocalStorage
const saveTransaction = (transaction: DeptStockTransaction): void => {
  try {
    const raw = localStorage.getItem(LS_DEPT_TRANSACTIONS);
    const list: DeptStockTransaction[] = raw ? JSON.parse(raw) : [];
    list.unshift(transaction); // Most recent first
    localStorage.setItem(LS_DEPT_TRANSACTIONS, JSON.stringify(list));
  } catch (e) {
    console.error("Error saving transaction:", e);
  }
};

// Fetch all departmental inventory (or for a specific designated department)
// Queries dedicated department_inventory table first, with seamless merge from inventory table
export const getDepartmentInventory = async (department?: Department): Promise<InventoryItem[]> => {
  await initDeptDatabase();
  let items: InventoryItem[] = [];

  // Try remote Turso if client configured
  if (deptInventoryClient) {
    try {
      // 1. Query dedicated table department_inventory
      const deptInvQuery = department 
        ? "SELECT * FROM department_inventory WHERE department = ? OR LOWER(department) = LOWER(?)" 
        : "SELECT * FROM department_inventory";
      const deptInvArgs = department ? [department, department] : [];
      const deptResult = await deptInventoryClient.execute({ sql: deptInvQuery, args: deptInvArgs });
      
      const fromDeptTable: InventoryItem[] = (deptResult.rows || []).map(row => ({
        id: String(row.id),
        name: String(row.name).toUpperCase(),
        category: String(row.category || 'General'),
        stock: Number(row.quantity ?? 0),
        minStock: Number(row.min_stock ?? 0),
        unit: String(row.uom || 'UNITS').toUpperCase(),
        pricePerUnit: Number(row.price ?? 0),
        source: 'Department' as ItemSource,
        department: normalizeDeptName(String(row.department || department || 'General')),
        lotNumber: row.lot_number ? String(row.lot_number) : undefined,
        batchNumber: row.batch_number ? String(row.batch_number) : undefined,
        expiryDate: row.expiry_date ? String(row.expiry_date) : undefined,
        openingStock: row.opening_stock !== null && row.opening_stock !== undefined ? Number(row.opening_stock) : undefined,
        lastUpdated: row.last_updated ? String(row.last_updated) : (row.updated_at ? new Date(Number(row.updated_at)).toISOString() : undefined)
      }));

      // 2. Query companion/legacy inventory table if present to merge existing items
      let fromLegacyTable: InventoryItem[] = [];
      try {
        const legacyQuery = department 
          ? "SELECT * FROM inventory WHERE department = ? OR LOWER(department) = LOWER(?)" 
          : "SELECT * FROM inventory";
        const legacyResult = await deptInventoryClient.execute({ sql: legacyQuery, args: deptInvArgs });
        if (legacyResult.rows && legacyResult.rows.length > 0) {
          fromLegacyTable = legacyResult.rows.map(row => ({
            id: String(row.id),
            name: String(row.name).toUpperCase(),
            category: String(row.category || 'General'),
            stock: Number(row.quantity ?? 0),
            minStock: Number(row.min_stock ?? (row.par_stock && !isNaN(Number(row.par_stock)) ? Number(row.par_stock) : 0)),
            unit: String(row.uom || 'UNITS').toUpperCase(),
            pricePerUnit: Number(row.price ?? 0),
            source: 'Department' as ItemSource,
            department: normalizeDeptName(String(row.department || department || 'General')),
            expiryDate: row.expiration_date ? String(row.expiration_date) : undefined,
            lastUpdated: row.last_updated ? String(row.last_updated) : (row.updated_at ? new Date(Number(row.updated_at)).toISOString() : undefined)
          }));
        }
      } catch (_) {}

      // Combine by department + item name
      const map = new Map<string, InventoryItem>();
      for (const item of fromLegacyTable) {
        map.set(`${item.department}_${item.name}`, item);
      }
      for (const item of fromDeptTable) {
        map.set(`${item.department}_${item.name}`, item);
      }

      items = Array.from(map.values());
      saveLocalDeptInventory(items);
      return department ? items.filter(i => i.department === department) : items;
    } catch (error) {
      console.warn("Turso dept inventory query note, using local store:", error);
    }
  }

  // Fallback to local store with designated pre-seeded catalogs ONLY when offline / no DB configured
  items = loadLocalDeptInventory();
  if (department) {
    return items.filter(i => i.department === department);
  }
  return items;
};

// Day-to-Day STOCK IN
export const recordStockIn = async (data: {
  itemId?: string;
  itemName?: string;
  department: Department;
  quantity: number;
  unit?: string;
  category?: string;
  pricePerUnit?: number;
  referenceNo?: string;
  reason?: string;
  receivedFrom?: string;
  performedBy: string;
  notes?: string;
  date?: string;
  lotNumber?: string;
  expiryDate?: string;
}): Promise<{ item: InventoryItem; transaction: DeptStockTransaction }> => {
  await initDeptDatabase();
  const currentItems = loadLocalDeptInventory();
  const todayStr = data.date || new Date().toISOString().split('T')[0];
  const timestamp = new Date().toISOString();
  const nowEpoch = Date.now();

  let targetItem: InventoryItem | undefined;
  
  if (data.itemId) {
    targetItem = currentItems.find(i => i.id === data.itemId && i.department === data.department);
  }
  
  if (!targetItem && data.itemName) {
    const norm = data.itemName.trim().toUpperCase();
    targetItem = currentItems.find(i => i.name.toUpperCase() === norm && i.department === data.department);
  }

  const prevStock = targetItem ? targetItem.stock : 0;
  const newStock = Math.round((prevStock + data.quantity) * 1000) / 1000;

  if (targetItem) {
    targetItem.stock = newStock;
    targetItem.lastUpdated = timestamp;
    if (data.unit) targetItem.unit = data.unit.toUpperCase();
    if (data.category && targetItem.category === 'General') targetItem.category = data.category;
    if (data.pricePerUnit !== undefined && data.pricePerUnit > 0) {
      targetItem.pricePerUnit = data.pricePerUnit;
    }
    if (data.lotNumber) {
      targetItem.lotNumber = data.lotNumber;
      targetItem.batchNumber = data.lotNumber;
    }
    if (data.expiryDate) targetItem.expiryDate = data.expiryDate;
  } else {
    // Create new item for this designated department
    const newId = `DEPT-${data.department.substring(0, 3).toUpperCase()}-${Date.now().toString().slice(-6)}`;
    targetItem = {
      id: newId,
      name: (data.itemName || 'NEW ITEM').toUpperCase(),
      category: data.category || 'General',
      stock: newStock,
      minStock: 5,
      unit: (data.unit || 'PCS').toUpperCase(),
      pricePerUnit: data.pricePerUnit || 0,
      source: 'Department',
      department: data.department,
      lastUpdated: timestamp,
      lotNumber: data.lotNumber,
      batchNumber: data.lotNumber,
      expiryDate: data.expiryDate
    };
    currentItems.push(targetItem);
  }

  saveLocalDeptInventory(currentItems);

  const transaction: DeptStockTransaction = {
    id: `TXN-IN-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
    date: todayStr,
    timestamp: timestamp,
    department: data.department,
    itemId: targetItem.id,
    itemName: targetItem.name,
    category: targetItem.category,
    type: 'IN',
    quantity: data.quantity,
    unit: targetItem.unit,
    previousStock: prevStock,
    newStock: newStock,
    referenceNo: data.referenceNo || '',
    reason: data.reason || 'Restocking / Delivery',
    person: data.receivedFrom || 'Warehouse / Supplier',
    recordedBy: data.performedBy || 'Authorized Staff',
    notes: data.notes || ''
  };

  saveTransaction(transaction);

  // Sync to Turso if available
  if (deptInventoryClient && targetItem) {
    // 1. Sync to dedicated department_inventory table
    try {
      await deptInventoryClient.execute({
        sql: `INSERT OR REPLACE INTO department_inventory (
          id, name, category, quantity, uom, price, department, min_stock, lot_number, batch_number, expiry_date, opening_stock, last_updated, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          targetItem.id,
          targetItem.name,
          targetItem.category,
          targetItem.stock,
          targetItem.unit,
          targetItem.pricePerUnit,
          targetItem.department || data.department,
          targetItem.minStock || 0,
          targetItem.lotNumber || null,
          targetItem.batchNumber || null,
          targetItem.expiryDate || null,
          targetItem.openingStock ?? (prevStock || targetItem.stock),
          timestamp,
          nowEpoch
        ]
      });
    } catch (e) {
      console.warn("Remote department_inventory stock-in note:", e);
    }

    // 2. Safely sync to legacy inventory table as well
    try {
      await deptInventoryClient.execute({
        sql: `INSERT OR REPLACE INTO inventory (id, name, category, quantity, uom, price, department, updated_at, last_updated)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          targetItem.id,
          targetItem.name,
          targetItem.category,
          targetItem.stock,
          targetItem.unit,
          targetItem.pricePerUnit,
          targetItem.department || data.department,
          nowEpoch,
          timestamp
        ]
      });
    } catch (_) {
      try {
        await deptInventoryClient.execute({
          sql: `INSERT OR REPLACE INTO inventory (id, name, category, quantity, uom, price, department, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            targetItem.id,
            targetItem.name,
            targetItem.category,
            targetItem.stock,
            targetItem.unit,
            targetItem.pricePerUnit,
            targetItem.department || data.department,
            nowEpoch
          ]
        });
      } catch (_) {}
    }

    // 3. Record transaction in remote department_transactions
    try {
      await deptInventoryClient.execute({
        sql: `INSERT INTO department_transactions (
          id, date, timestamp, department, item_id, item_name, category, type, quantity, unit, previous_stock, new_stock, reference_no, reason, person, recorded_by, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          transaction.id,
          transaction.date,
          transaction.timestamp,
          transaction.department,
          transaction.itemId,
          transaction.itemName,
          transaction.category,
          transaction.type,
          transaction.quantity,
          transaction.unit,
          transaction.previousStock,
          transaction.newStock,
          transaction.referenceNo,
          transaction.reason,
          transaction.person,
          transaction.recordedBy,
          transaction.notes
        ]
      });
    } catch (_) {}
  }

  return { item: targetItem, transaction };
};

// Day-to-Day STOCK OUT
export const recordStockOut = async (data: {
  itemId: string;
  department: Department;
  quantity: number;
  reason: string;
  releasedTo: string;
  performedBy: string;
  referenceNo?: string;
  notes?: string;
  date?: string;
}): Promise<{ item: InventoryItem; transaction: DeptStockTransaction }> => {
  await initDeptDatabase();
  const currentItems = loadLocalDeptInventory();
  const todayStr = data.date || new Date().toISOString().split('T')[0];
  const timestamp = new Date().toISOString();
  const nowEpoch = Date.now();

  const targetItem = currentItems.find(i => i.id === data.itemId && i.department === data.department);
  if (!targetItem) {
    throw new Error(`Item ${data.itemId} not found in ${data.department} inventory.`);
  }

  const prevStock = targetItem.stock;
  const newStock = Math.max(0, Math.round((prevStock - data.quantity) * 1000) / 1000);

  targetItem.stock = newStock;
  targetItem.lastUpdated = timestamp;
  saveLocalDeptInventory(currentItems);

  const transaction: DeptStockTransaction = {
    id: `TXN-OUT-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
    date: todayStr,
    timestamp: timestamp,
    department: data.department,
    itemId: targetItem.id,
    itemName: targetItem.name,
    category: targetItem.category,
    type: 'OUT',
    quantity: data.quantity,
    unit: targetItem.unit,
    previousStock: prevStock,
    newStock: newStock,
    referenceNo: data.referenceNo || '',
    reason: data.reason || 'Daily Operations / Consumption',
    person: data.releasedTo || 'Department Staff',
    recordedBy: data.performedBy || 'Authorized Staff',
    notes: data.notes || ''
  };

  saveTransaction(transaction);

  // Sync to Turso if available
  if (deptInventoryClient) {
    // 1. Sync to dedicated department_inventory table
    try {
      await deptInventoryClient.execute({
        sql: `UPDATE department_inventory SET quantity = ?, last_updated = ?, updated_at = ? WHERE id = ?`,
        args: [newStock, timestamp, nowEpoch, targetItem.id]
      });
    } catch (e) {
      console.warn("Remote department_inventory stock-out note:", e);
    }

    // 2. Safely sync to legacy inventory table as well
    try {
      await deptInventoryClient.execute({
        sql: `UPDATE inventory SET quantity = ?, updated_at = ?, last_updated = ? WHERE id = ?`,
        args: [newStock, nowEpoch, timestamp, targetItem.id]
      });
    } catch (_) {
      try {
        await deptInventoryClient.execute({
          sql: `UPDATE inventory SET quantity = ?, updated_at = ? WHERE id = ?`,
          args: [newStock, nowEpoch, targetItem.id]
        });
      } catch (_) {}
    }

    // 3. Record transaction in remote department_transactions
    try {
      await deptInventoryClient.execute({
        sql: `INSERT INTO department_transactions (
          id, date, timestamp, department, item_id, item_name, category, type, quantity, unit, previous_stock, new_stock, reference_no, reason, person, recorded_by, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          transaction.id,
          transaction.date,
          transaction.timestamp,
          transaction.department,
          transaction.itemId,
          transaction.itemName,
          transaction.category,
          transaction.type,
          transaction.quantity,
          transaction.unit,
          transaction.previousStock,
          transaction.newStock,
          transaction.referenceNo,
          transaction.reason,
          transaction.person,
          transaction.recordedBy,
          transaction.notes
        ]
      });
    } catch (_) {}
  }

  return { item: targetItem, transaction };
};

// Add a new custom item directly to a designated department's inventory
export const addDepartmentItem = async (newItem: Omit<InventoryItem, 'id'>): Promise<InventoryItem> => {
  await initDeptDatabase();
  const currentItems = loadLocalDeptInventory();
  const deptCode = (newItem.department || 'GEN').substring(0, 3).toUpperCase();
  const id = `DEPT-${deptCode}-${Date.now().toString().slice(-6)}`;
  const timestamp = new Date().toISOString();
  const nowEpoch = Date.now();

  const created: InventoryItem = {
    ...newItem,
    id,
    name: newItem.name.toUpperCase(),
    unit: (newItem.unit || 'PCS').toUpperCase(),
    source: 'Department',
    lastUpdated: timestamp
  };

  currentItems.push(created);
  saveLocalDeptInventory(currentItems);

  if (deptInventoryClient) {
    // 1. Insert into dedicated department_inventory table
    try {
      await deptInventoryClient.execute({
        sql: `INSERT OR REPLACE INTO department_inventory (
          id, name, category, quantity, uom, price, department, min_stock, lot_number, batch_number, expiry_date, opening_stock, last_updated, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          created.id,
          created.name,
          created.category,
          created.stock,
          created.unit,
          created.pricePerUnit,
          created.department || '',
          created.minStock || 0,
          created.lotNumber || null,
          created.batchNumber || null,
          created.expiryDate || null,
          created.openingStock ?? created.stock,
          timestamp,
          nowEpoch
        ]
      });
    } catch (e) {
      console.warn("Could not add item to remote department_inventory:", e);
    }

    // 2. Safely sync to legacy inventory table as well
    try {
      await deptInventoryClient.execute({
        sql: `INSERT OR REPLACE INTO inventory (id, name, category, quantity, uom, price, department, updated_at, last_updated, min_stock)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          created.id,
          created.name,
          created.category,
          created.stock,
          created.unit,
          created.pricePerUnit,
          created.department || '',
          nowEpoch,
          timestamp,
          created.minStock || 0
        ]
      });
    } catch (_) {
      try {
        await deptInventoryClient.execute({
          sql: `INSERT OR REPLACE INTO inventory (id, name, category, quantity, uom, price, department, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            created.id,
            created.name,
            created.category,
            created.stock,
            created.unit,
            created.pricePerUnit,
            created.department || '',
            nowEpoch
          ]
        });
      } catch (_) {}
    }
  }

  return created;
};

// Update an existing item in a designated department's inventory
export const updateDepartmentItem = async (id: string, updates: Partial<InventoryItem>): Promise<InventoryItem> => {
  await initDeptDatabase();
  const currentItems = loadLocalDeptInventory();
  const index = currentItems.findIndex(i => i.id === id);
  if (index === -1) {
    throw new Error(`Item ${id} not found.`);
  }

  const timestamp = new Date().toISOString();
  const nowEpoch = Date.now();

  const updated: InventoryItem = {
    ...currentItems[index],
    ...updates,
    name: updates.name ? updates.name.toUpperCase() : currentItems[index].name,
    unit: updates.unit ? updates.unit.toUpperCase() : currentItems[index].unit,
    lastUpdated: timestamp
  };

  currentItems[index] = updated;
  saveLocalDeptInventory(currentItems);

  if (deptInventoryClient) {
    // 1. Update dedicated department_inventory table
    try {
      await deptInventoryClient.execute({
        sql: `UPDATE department_inventory SET name = ?, category = ?, quantity = ?, uom = ?, price = ?, min_stock = ?, lot_number = ?, batch_number = ?, expiry_date = ?, opening_stock = ?, last_updated = ?, updated_at = ? WHERE id = ?`,
        args: [
          updated.name,
          updated.category,
          updated.stock,
          updated.unit,
          updated.pricePerUnit,
          updated.minStock || 0,
          updated.lotNumber || null,
          updated.batchNumber || null,
          updated.expiryDate || null,
          updated.openingStock ?? updated.stock,
          updated.lastUpdated,
          nowEpoch,
          updated.id
        ]
      });
    } catch (e) {
      console.warn("Could not update item on remote department_inventory:", e);
    }

    // 2. Safely sync to legacy inventory table as well
    try {
      await deptInventoryClient.execute({
        sql: `UPDATE inventory SET name = ?, category = ?, quantity = ?, uom = ?, price = ?, min_stock = ?, updated_at = ?, last_updated = ? WHERE id = ?`,
        args: [
          updated.name,
          updated.category,
          updated.stock,
          updated.unit,
          updated.pricePerUnit,
          updated.minStock || 0,
          nowEpoch,
          updated.lastUpdated,
          updated.id
        ]
      });
    } catch (_) {
      try {
        await deptInventoryClient.execute({
          sql: `UPDATE inventory SET name = ?, category = ?, quantity = ?, uom = ?, price = ?, updated_at = ? WHERE id = ?`,
          args: [
            updated.name,
            updated.category,
            updated.stock,
            updated.unit,
            updated.pricePerUnit,
            nowEpoch,
            updated.id
          ]
        });
      } catch (_) {}
    }
  }

  return updated;
};

// Delete an item from a designated department's inventory
export const deleteDepartmentItem = async (id: string, department: Department): Promise<void> => {
  await initDeptDatabase();
  const currentItems = await getDepartmentInventory();
  const filtered = currentItems.filter(i => !(i.id === id && (i.department === department || normalizeDeptName(i.department) === normalizeDeptName(department))));
  saveLocalDeptInventory(filtered);

  if (deptInventoryClient) {
    // 1. Delete from dedicated department_inventory table
    try {
      await deptInventoryClient.execute({
        sql: "DELETE FROM department_inventory WHERE id = ? AND (department = ? OR LOWER(department) = LOWER(?))",
        args: [id, department, department]
      });
    } catch (e) {
      console.warn("Could not delete from remote department_inventory:", e);
    }

    // 2. Delete from legacy inventory table as well
    try {
      await deptInventoryClient.execute({
        sql: "DELETE FROM inventory WHERE id = ? AND (department = ? OR LOWER(department) = LOWER(?))",
        args: [id, department, department]
      });
    } catch (_) {}
  }
};

// Reset a department (or all departments) to default designated stock
export const resetDepartmentInventoryToDefaults = async (department?: Department): Promise<InventoryItem[]> => {
  let allDefaults = buildInitialDeptItems();
  if (department) {
    const current = loadLocalDeptInventory();
    const otherDepts = current.filter(i => i.department !== department);
    const defaultsForThisDept = allDefaults.filter(i => i.department === department);
    const merged = [...otherDepts, ...defaultsForThisDept];
    saveLocalDeptInventory(merged);
    return merged;
  }
  saveLocalDeptInventory(allDefaults);
  return allDefaults;
};
import { recordStockOutDb, getInventory } from './database';

// Transfer from Warehouse to Department
export const transferWarehouseToDept = async (data: {
  warehouseItemId: string;
  department: Department;
  quantity: number;
  performedBy: string;
  receiverName?: string;
  destZone?: string;
  notes?: string;
  referenceNo?: string;
}): Promise<void> => {
  if (!data.warehouseItemId || isNaN(data.quantity) || !isFinite(data.quantity) || data.quantity <= 0) {
    console.warn(`[TRANSFER] Invalid transfer data:`, data);
    return;
  }

  // 1. Get warehouse item to get its details
  const warehouseInv = await getInventory();
  const whItem = warehouseInv.find(i => i.id === data.warehouseItemId) || findWarehouseMatch(data.warehouseItemId, warehouseInv);
  if (!whItem) throw new Error(`Warehouse item "${data.warehouseItemId}" not found`);
  if (whItem.stock < data.quantity) throw new Error(`Insufficient warehouse stock for ${whItem.name}. Available: ${whItem.stock}`);

  const prevStock = whItem.stock;
  const newStock = Math.max(0, prevStock - data.quantity);
  const todayStr = new Date().toISOString().split('T')[0];
  const timestamp = new Date().toISOString();
  const refNo = data.referenceNo || `TRANS-WH-${Date.now().toString().slice(-4)}`;

  // 2. Reduce Warehouse Stock in coronwarehousedb (records an ISSUE transaction in coronwarehousedb)
  const stockOutRes = await recordStockOutDb(data.warehouseItemId, data.quantity, {
    department: data.department,
    receiverName: data.receiverName || data.performedBy,
    referenceId: refNo,
    destZone: data.destZone,
    user: 'HOTEL STAFF',
    action: 'ISSUE'
  });

  const effectiveLotNumber = stockOutRes?.batchId || whItem.lotNumber || whItem.batchNumber;
  const effectiveExpiryDate = stockOutRes?.expiryDate || whItem.expiryDate;

  // Record OUT transaction for Main Warehouse in department_transactions
  const whTxn: DeptStockTransaction = {
    id: `TXN-WH-OUT-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
    date: todayStr,
    timestamp: timestamp,
    department: 'Main Warehouse',
    itemId: whItem.id,
    itemName: whItem.name,
    category: whItem.category,
    type: 'OUT',
    quantity: data.quantity,
    unit: whItem.unit,
    previousStock: prevStock,
    newStock: newStock,
    referenceNo: refNo,
    reason: `Transfer to ${data.department}`,
    person: data.department,
    recordedBy: data.performedBy,
    notes: data.notes || `Stock transfer from Main Warehouse to ${data.department}`
  };
  saveTransaction(whTxn);

  if (deptInventoryClient) {
    try {
      await deptInventoryClient.execute({
        sql: `INSERT INTO department_transactions (
          id, date, timestamp, department, item_id, item_name, category, type, quantity, unit, previous_stock, new_stock, reference_no, reason, person, recorded_by, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          whTxn.id,
          whTxn.date,
          whTxn.timestamp,
          whTxn.department,
          whTxn.itemId,
          whTxn.itemName,
          whTxn.category,
          whTxn.type,
          whTxn.quantity,
          whTxn.unit,
          whTxn.previousStock,
          whTxn.newStock,
          whTxn.referenceNo,
          whTxn.reason,
          whTxn.person,
          whTxn.recordedBy,
          whTxn.notes
        ]
      });
    } catch (_) {}
  }

  // 3. Increase Department Stock with full batch code, expiry date, and unit price carried over
  await recordStockIn({
    itemId: whItem.id,
    itemName: whItem.name,
    department: data.department,
    quantity: data.quantity,
    unit: whItem.unit,
    category: whItem.category,
    pricePerUnit: whItem.pricePerUnit,
    lotNumber: effectiveLotNumber,
    expiryDate: effectiveExpiryDate,
    referenceNo: refNo,
    reason: 'Main Warehouse Transfer',
    receivedFrom: 'Main Warehouse',
    performedBy: data.performedBy,
    notes: data.notes || `Stock transfer from Main Warehouse to ${data.department}`
  });
};
