
import { createClient } from "@libsql/client";
import { InventoryItem, Requisition, Department, ItemSource, WarehouseBatchRecord, DeptStockTransaction, DeptStockMovementType } from "../types";
import { INITIAL_REQUISITIONS, INITIAL_INVENTORY } from "../constants";

// Database Credentials
const getDbUrl = () => {
  let url = import.meta.env.VITE_STOCK_DB_URL;
  if (!url || url === 'undefined' || url === 'null' || url === '') return null;
  
  // Normalize libsql:// to https:// for browser fetch compatibility
  if (url.startsWith("libsql://")) {
    url = url.replace("libsql://", "https://");
  }
  
  // Ensure it has a protocol
  if (!url.includes("://")) {
    url = "https://" + url;
  }
  
  return url;
};

const DB_URL = getDbUrl();
const DB_TOKEN = import.meta.env.VITE_STOCK_DB_TOKEN;

// Fallback mechanism for when the database is unreachable
let isUsingFallback = !DB_URL;
let connectionTested = false;

export const dbClient = DB_URL ? createClient({
  url: DB_URL,
  authToken: DB_TOKEN,
}) : null;

// Local storage keys
const LS_REQUISITIONS = 'sunlight_fallback_requisitions';
const LS_WH_TRANSACTIONS = 'sunlight_fallback_wh_transactions';

const appendFallbackWarehouseTxn = (txn: DeptStockTransaction) => {
  try {
    const raw = localStorage.getItem(LS_WH_TRANSACTIONS);
    const list: DeptStockTransaction[] = raw ? JSON.parse(raw) : [];
    const next = Array.isArray(list) ? [txn, ...list].slice(0, 1000) : [txn];
    localStorage.setItem(LS_WH_TRANSACTIONS, JSON.stringify(next));
  } catch (_) {}
};

export const getDatabaseStatus = () => {
  return {
    isUsingFallback,
    connectionTested,
    isCloudReady: !!DB_URL && !isUsingFallback
  };
};

export const initDatabase = async () => {
  if (connectionTested && isUsingFallback) return;
  
  if (!dbClient) {
    console.warn("No database URL provided. Using local storage fallback.");
    isUsingFallback = true;
    connectionTested = true;
    return;
  }

  try {
    // Test connection with a simple query and a timeout-like behavior
    // We use a short-lived query to see if the endpoint is even alive
    await dbClient.execute("SELECT 1");
    isUsingFallback = false;
    
    // 1. Requisitions Table
    await dbClient.execute(`
      CREATE TABLE IF NOT EXISTS requisitions (
        id TEXT PRIMARY KEY,
        department TEXT,
        requester TEXT,
        date TEXT,
        status TEXT,
        remarks TEXT,
        pr_for TEXT,
        description TEXT,
        items TEXT,
        event_date TEXT,
        rejection_reason TEXT
      )
    `);
    
    // 2. Items Table (Inventory)
    await dbClient.execute(`
      CREATE TABLE IF NOT EXISTS items (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT,
        uom TEXT,
        unitCost REAL,
        parStock REAL
      )
    `);

    // 3. Batches Table (Stock levels)
    await dbClient.execute(`
      CREATE TABLE IF NOT EXISTS batches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        item_id TEXT,
        quantity REAL,
        expiry_date TEXT,
        FOREIGN KEY (item_id) REFERENCES items(id)
      )
    `);

    // 4. App Config Table
    await dbClient.execute(`
      CREATE TABLE IF NOT EXISTS app_config (
        key TEXT PRIMARY KEY,
        value TEXT
      )
    `);

    // 5. Config Table
    await dbClient.execute(`
      CREATE TABLE IF NOT EXISTS config (
        key TEXT PRIMARY KEY,
        value_json TEXT
      )
    `);

    // 6. Requests Table
    await dbClient.execute(`
      CREATE TABLE IF NOT EXISTS requests (
        id TEXT PRIMARY KEY,
        department TEXT,
        requester TEXT,
        date TEXT,
        status TEXT,
        remarks TEXT,
        description TEXT,
        event_date TEXT,
        rejection_reason TEXT
      )
    `);
    
    // Migration: Add event_date column if it doesn't exist
    try {
      await dbClient.execute("ALTER TABLE requisitions ADD COLUMN event_date TEXT");
    } catch (e) {}

    // Migration: Add rejection_reason column if it doesn't exist
    try {
      await dbClient.execute("ALTER TABLE requisitions ADD COLUMN rejection_reason TEXT");
    } catch (e) {}

    // Migration: Add pr_for column if it doesn't exist
    try {
      await dbClient.execute("ALTER TABLE requisitions ADD COLUMN pr_for TEXT");
    } catch (e) {}
    
    // Migration: Add attachment column if it doesn't exist
    try {
      await dbClient.execute("ALTER TABLE requisitions ADD COLUMN attachment TEXT");
    } catch (e) {}

    // Migration: Add sku column to items if it doesn't exist
    try {
      await dbClient.execute("ALTER TABLE items ADD COLUMN sku TEXT");
    } catch (e) {}

    // Ensure transactions table exists for warehouse movements
    await dbClient.execute(`
      CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY,
        timestamp TEXT,
        user TEXT,
        action TEXT,
        qty REAL,
        item_sku TEXT,
        item_name TEXT,
        item_uom TEXT,
        source_zone TEXT,
        dest_zone TEXT,
        department TEXT,
        receiver_name TEXT,
        reference_id TEXT
      )
    `).catch(() => {});

    // Migration: Add expiry and expiry_date columns to batches if they don't exist
    try {
      await dbClient.execute("ALTER TABLE batches ADD COLUMN expiry TEXT");
    } catch (e) {}
    try {
      await dbClient.execute("ALTER TABLE batches ADD COLUMN expiry_date TEXT");
    } catch (e) {}

    // Ensure default admin password exists
    const passCheck = await dbClient.execute({
      sql: "SELECT value FROM app_config WHERE key = ?",
      args: ["admin_password"]
    });
    
    if (passCheck.rows.length === 0) {
      await dbClient.execute({
        sql: "INSERT OR IGNORE INTO app_config (key, value) VALUES (?, ?)",
        args: ["admin_password", "luxe123"]
      });
    }

    // Ensure default background configuration exists
    const bgCheck = await dbClient.execute({
      sql: "SELECT value_json FROM config WHERE key = ?",
      args: ["bg_config"]
    });

    if (bgCheck.rows.length === 0) {
      const defaultConfig = {
        bgUrlDark: '',
        bgUrlLight: 'https://i.ibb.co/FkH6MZVk/486295351-1190977103027465-6274870662942126036-n-1.jpg'
      };
      await dbClient.execute({
        sql: "INSERT OR IGNORE INTO config (key, value_json) VALUES (?, ?)",
        args: ["bg_config", JSON.stringify(defaultConfig)]
      });
    }

    // Seed Requisitions if empty
    const reqCount = await dbClient.execute("SELECT COUNT(*) as count FROM requisitions");
    if (Number(reqCount.rows[0].count) === 0) {
      for (const req of INITIAL_REQUISITIONS) {
        await dbClient.execute({
          sql: "INSERT INTO requisitions (id, department, requester, date, status, remarks, description, items, event_date, rejection_reason) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          args: [req.id, req.department, req.requester, req.date, req.status, req.remarks, req.description || "", JSON.stringify(req.items), req.eventDate || null, req.rejectionReason || null]
        });
      }
    }

    // Seed Inventory if empty
    const itemCount = await dbClient.execute("SELECT COUNT(*) as count FROM items");
    if (Number(itemCount.rows[0].count) === 0) {
      for (const item of INITIAL_INVENTORY) {
        await dbClient.execute({
          sql: "INSERT INTO items (id, name, category, uom, unitCost, parStock) VALUES (?, ?, ?, ?, ?, ?)",
          args: [item.id, item.name, item.category, item.unit, item.pricePerUnit, item.minStock]
        });
        
        // Add initial batch for the item
        await dbClient.execute({
          sql: "INSERT INTO batches (item_id, quantity) VALUES (?, ?)",
          args: [item.id, item.stock]
        });
      }
    }
  } catch (err) {
    // If it's a "Failed to fetch" error, it's a network/CORS issue
    const isNetworkError = err instanceof Error && (err.message.includes('fetch') || err.message.includes('NetworkError'));
    
    if (isNetworkError) {
      console.warn("Database connection failed (Network/CORS). Falling back to local storage.");
    } else {
      console.error("Database initialization error:", err);
    }
    
    isUsingFallback = true;
  } finally {
    connectionTested = true;
  }
};

export const DEFAULT_DEPARTMENT_HEADS: Record<string, string> = {
  'Housekeeping': 'Maria Santos',
  'F&B Service': 'Juan Dela Cruz',
  'Main Kitchen': 'Chef Antonio Ramos',
  'Cafeteria': 'Chef Antonio Ramos',
  'Kitchen': 'Chef Antonio Ramos',
  'Kitchen-Cafeteria': 'Chef Antonio Ramos',
  'Front Office': 'Elena Gomez',
  'Finance': 'Carlos Mendoza',
  'Laundry': 'Ana Reyes',
  'Purchasing': 'Roberto Cruz',
  'Human Resource': 'Sofia Villanueva',
  'Admin': 'Director Ricardo Lim',
  'Sports & Recreations': 'Miguel Torres',
  'Reservation': 'Carmen Aquino',
  'POMEC': 'Engr. David Tan',
  'Security': 'Capt. Eduardo Santos'
};

const normalizeDepartmentList = (depts: string[]): string[] => {
  const mapped = depts.map(d => {
    if (d === 'Kitchen') return 'Main Kitchen';
    if (d === 'Kitchen-Cafeteria') return 'Cafeteria';
    return d;
  });
  const unique = Array.from(new Set(mapped));
  if (!unique.includes('Main Kitchen')) {
    const fnbIdx = unique.indexOf('F&B Service');
    if (fnbIdx !== -1) unique.splice(fnbIdx + 1, 0, 'Main Kitchen');
    else unique.push('Main Kitchen');
  }
  if (!unique.includes('Cafeteria')) {
    const mkIdx = unique.indexOf('Main Kitchen');
    if (mkIdx !== -1) unique.splice(mkIdx + 1, 0, 'Cafeteria');
    else unique.push('Cafeteria');
  }
  return unique;
};

const normalizeDepartmentHeads = (heads: Record<string, string>): Record<string, string> => {
  const result = { ...DEFAULT_DEPARTMENT_HEADS, ...heads };
  if (result['Kitchen'] && !result['Main Kitchen']) {
    result['Main Kitchen'] = result['Kitchen'];
  }
  if (result['Kitchen-Cafeteria'] && !result['Cafeteria']) {
    result['Cafeteria'] = result['Kitchen-Cafeteria'];
  }
  return result;
};

export const getDepartmentConfig = async (): Promise<{ departments: string[]; departmentHeads: Record<string, string> }> => {
  if (!connectionTested) await initDatabase();
  const fallbackDepts = [
    'Housekeeping', 'F&B Service', 'Main Kitchen', 'Cafeteria', 'Front Office', 'Finance',
    'Laundry', 'Purchasing', 'Human Resource', 'Admin', 'Sports & Recreations',
    'Reservation', 'POMEC', 'Security'
  ];
  const fallbackHeads = DEFAULT_DEPARTMENT_HEADS;

  if (isUsingFallback || !dbClient) {
    const localConfig = localStorage.getItem('sunlight_fallback_config_system_config');
    if (localConfig) {
      try {
        const config = JSON.parse(localConfig);
        const rawDepts = (config.departments && Array.isArray(config.departments)) ? config.departments : fallbackDepts;
        const departments = normalizeDepartmentList(rawDepts);
        const rawHeads = (config.departmentHeads && typeof config.departmentHeads === 'object') ? config.departmentHeads : fallbackHeads;
        const departmentHeads = normalizeDepartmentHeads(rawHeads);
        localStorage.setItem('sunlight_fallback_config_system_config', JSON.stringify({ departments, departmentHeads }));
        return { departments, departmentHeads };
      } catch (e) {}
    }
    return { departments: fallbackDepts, departmentHeads: fallbackHeads };
  }
  try {
    const result = await dbClient.execute("SELECT value_json FROM config WHERE key = 'system_config'");
    if (result.rows.length > 0) {
      const config = JSON.parse(String(result.rows[0].value_json));
      const rawDepts = (config.departments && Array.isArray(config.departments)) ? config.departments : fallbackDepts;
      const departments = normalizeDepartmentList(rawDepts);
      const rawHeads = (config.departmentHeads && typeof config.departmentHeads === 'object') ? config.departmentHeads : fallbackHeads;
      const departmentHeads = normalizeDepartmentHeads(rawHeads);
      localStorage.setItem('sunlight_fallback_config_system_config', JSON.stringify({ departments, departmentHeads }));
      return { departments, departmentHeads };
    }
    return { departments: fallbackDepts, departmentHeads: fallbackHeads };
  } catch (error) {
    console.warn("Error fetching department config, falling back:", error);
    isUsingFallback = true;
    const localConfig = localStorage.getItem('sunlight_fallback_config_system_config');
    if (localConfig) {
      try {
        const config = JSON.parse(localConfig);
        const rawDepts = (config.departments && Array.isArray(config.departments)) ? config.departments : fallbackDepts;
        const departments = normalizeDepartmentList(rawDepts);
        const rawHeads = (config.departmentHeads && typeof config.departmentHeads === 'object') ? config.departmentHeads : fallbackHeads;
        const departmentHeads = normalizeDepartmentHeads(rawHeads);
        return { departments, departmentHeads };
      } catch (e) {}
    }
    return { departments: fallbackDepts, departmentHeads: fallbackHeads };
  }
};

export const saveDepartmentConfig = async (departments: string[], departmentHeads: Record<string, string>) => {
  const normalizedDepts = normalizeDepartmentList(departments);
  const normalizedHeads = normalizeDepartmentHeads(departmentHeads);
  const current = await getConfig('system_config') || {};
  const updated = { ...current, departments: normalizedDepts, departmentHeads: normalizedHeads };
  await saveConfig('system_config', updated);
};

export const getDepartmentsFromConfig = async (): Promise<Department[]> => {
  const config = await getDepartmentConfig();
  return config.departments as Department[];
};

export const saveConfig = async (key: string, value: any) => {
  localStorage.setItem(`sunlight_fallback_config_${key}`, JSON.stringify(value));
  if (isUsingFallback || !dbClient) return;
  try {
    await dbClient.execute({
      sql: "INSERT OR REPLACE INTO config (key, value_json) VALUES (?, ?)",
      args: [key, JSON.stringify(value)]
    });
  } catch (error) {
    console.warn("Error saving config, falling back:", error);
    isUsingFallback = true;
  }
};

export const getConfig = async (key: string): Promise<any | null> => {
  if (isUsingFallback || !dbClient) {
    const saved = localStorage.getItem(`sunlight_fallback_config_${key}`);
    return saved ? JSON.parse(saved) : null;
  }
  try {
    const result = await dbClient.execute({
      sql: "SELECT value_json FROM config WHERE key = ?",
      args: [key]
    });
    if (result.rows.length > 0) {
      const val = JSON.parse(String(result.rows[0].value_json));
      localStorage.setItem(`sunlight_fallback_config_${key}`, JSON.stringify(val));
      return val;
    }
    return null;
  } catch (error) {
    console.warn("Error fetching config, falling back:", error);
    isUsingFallback = true;
    const saved = localStorage.getItem(`sunlight_fallback_config_${key}`);
    return saved ? JSON.parse(saved) : null;
  }
};

export const getInventoryCategories = async (): Promise<string[]> => {
  if (!connectionTested) await initDatabase();
  if (isUsingFallback || !dbClient) {
    const inv = await getInventory();
    const categories = Array.from(new Set(inv.map(item => item.category)));
    return categories.sort();
  }
  try {
    const result = await dbClient.execute("SELECT DISTINCT category FROM items WHERE category IS NOT NULL AND category != '' ORDER BY category ASC");
    return result.rows.map(row => String(row.category));
  } catch (error) {
    console.warn("getInventoryCategories failed, falling back:", error);
    isUsingFallback = true;
    const inv = await getInventory();
    const categories = Array.from(new Set(inv.map(item => item.category)));
    return categories.sort();
  }
};

export const getInventory = async (): Promise<InventoryItem[]> => {
  if (!connectionTested) await initDatabase();
  if (isUsingFallback || !dbClient) {
    const saved = localStorage.getItem('sunlight_fallback_inventory');
    return saved ? JSON.parse(saved) : INITIAL_INVENTORY;
  }
  try {
    const result = await dbClient.execute(`
      SELECT 
        i.id, 
        i.sku,
        i.name, 
        i.category, 
        i.uom, 
        i.unitCost, 
        i.parStock, 
        COALESCE(SUM(b.quantity), 0) as total_stock,
        (
          SELECT b2.id FROM batches b2 
          WHERE b2.item_id = i.id 
          ORDER BY COALESCE(NULLIF(b2.expiry, ''), NULLIF(b2.expiry_date, ''), '9999-12-31') ASC, b2.id ASC 
          LIMIT 1
        ) as batch_code,
        (
          SELECT COALESCE(NULLIF(b3.expiry, ''), NULLIF(b3.expiry_date, '')) FROM batches b3 
          WHERE b3.item_id = i.id 
          ORDER BY COALESCE(NULLIF(b3.expiry, ''), NULLIF(b3.expiry_date, ''), '9999-12-31') ASC, b3.id ASC 
          LIMIT 1
        ) as batch_expiry
      FROM items i
      LEFT JOIN batches b ON i.id = b.item_id
      GROUP BY i.id
    `);
    const inv = result.rows.map(row => {
      const stock = Number(row.total_stock || 0);
      const lotNum = row.batch_code ? String(row.batch_code) : undefined;
      const expDate = row.batch_expiry ? String(row.batch_expiry) : undefined;
      return {
        id: String(row.id),
        sku: row.sku ? String(row.sku).trim() : undefined,
        name: String(row.name),
        category: String(row.category || 'General'),
        stock: stock,
        minStock: Number(row.parStock || 0),
        unit: String(row.uom || 'Units'),
        pricePerUnit: Number(row.unitCost || 0),
        source: (stock > 0 ? 'Warehouse' : 'Purchase') as ItemSource,
        lotNumber: lotNum,
        batchNumber: lotNum,
        expiryDate: expDate
      };
    });
    localStorage.setItem('sunlight_fallback_inventory', JSON.stringify(inv));
    return inv;
  } catch (error) {
    console.warn("getInventory failed, falling back:", error);
    isUsingFallback = true;
    const saved = localStorage.getItem('sunlight_fallback_inventory');
    return saved ? JSON.parse(saved) : INITIAL_INVENTORY;
  }
};

export const getWarehouseBatches = async (): Promise<WarehouseBatchRecord[]> => {
  if (!connectionTested) await initDatabase();
  if (isUsingFallback || !dbClient) {
    const inv = await getInventory();
    return inv
      .filter(i => i.expiryDate && i.stock > 0)
      .map(i => ({
        batchId: i.batchNumber || i.lotNumber || `BAT-${i.id}`,
        itemId: i.id,
        itemName: i.name,
        category: i.category,
        uom: i.unit,
        quantity: i.stock,
        expiryDate: i.expiryDate!,
        zone: 'Main Warehouse'
      }));
  }
  try {
    const res = await dbClient.execute(`
      SELECT 
        b.id as batch_id,
        b.item_id,
        i.name as item_name,
        i.category,
        i.uom,
        b.quantity,
        COALESCE(NULLIF(b.expiry, ''), NULLIF(b.expiry_date, '')) as exp_date,
        b.zone
      FROM batches b
      JOIN items i ON b.item_id = i.id
      WHERE b.quantity > 0 
        AND COALESCE(NULLIF(b.expiry, ''), NULLIF(b.expiry_date, '')) IS NOT NULL 
        AND COALESCE(NULLIF(b.expiry, ''), NULLIF(b.expiry_date, '')) != ''
      ORDER BY COALESCE(NULLIF(b.expiry, ''), NULLIF(b.expiry_date, ''), '9999-12-31') ASC
    `);

    return res.rows.map(r => ({
      batchId: String(r.batch_id),
      itemId: String(r.item_id),
      itemName: String(r.item_name || 'UNKNOWN ITEM'),
      category: String(r.category || 'General'),
      uom: String(r.uom || 'PCS'),
      quantity: Number(r.quantity || 0),
      expiryDate: String(r.exp_date),
      zone: String(r.zone || 'Main WH (On-site)')
    }));
  } catch (err) {
    console.warn("Failed to fetch warehouse batches:", err);
    return [];
  }
};

const normalizeReqDepartment = (dept: any): Department => {
  if (dept === 'Kitchen') return 'Main Kitchen';
  if (dept === 'Kitchen-Cafeteria') return 'Cafeteria';
  return dept as Department;
};

/**
 * Checks if a date string is older than 4 months from the current date.
 */
export const isOlderThan4Months = (dateStr?: string): boolean => {
  if (!dateStr) return false;
  const reqDate = new Date(dateStr);
  if (isNaN(reqDate.getTime())) return false;

  const now = new Date();
  const fourMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 4, now.getDate());
  return reqDate.getTime() < fourMonthsAgo.getTime();
};

/**
 * Automatically purges requisitions that are older than 4 months from both DB and localStorage.
 */
export const autoDeleteOldRequisitions = async (): Promise<void> => {
  const now = new Date();
  const fourMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 4, now.getDate());
  const cutoffTime = fourMonthsAgo.getTime();

  // 1. Database purge
  if (!isUsingFallback && dbClient) {
    try {
      const result = await dbClient.execute("SELECT id, date FROM requisitions");
      const expiredIds: string[] = [];
      for (const row of result.rows) {
        if (row.date) {
          const t = new Date(String(row.date)).getTime();
          if (!isNaN(t) && t < cutoffTime) {
            expiredIds.push(String(row.id));
          }
        }
      }
      for (const id of expiredIds) {
        await dbClient.execute({
          sql: "DELETE FROM requisitions WHERE id = ?",
          args: [id]
        });
      }
      if (expiredIds.length > 0) {
        console.log(`[AutoDelete] Successfully purged ${expiredIds.length} requisitions older than 4 months from database.`);
      }
    } catch (e) {
      console.warn("autoDeleteOldRequisitions DB cleanup error:", e);
    }
  }

  // 2. LocalStorage purge
  try {
    const saved = localStorage.getItem(LS_REQUISITIONS);
    if (saved) {
      const parsed: Requisition[] = JSON.parse(saved);
      const activeOnly = parsed.filter(r => !isOlderThan4Months(r.date));
      localStorage.setItem(LS_REQUISITIONS, JSON.stringify(activeOnly));
    }
  } catch (e) {
    console.warn("autoDeleteOldRequisitions LocalStorage cleanup error:", e);
  }
};

export const getRequisitions = async (): Promise<Requisition[]> => {
  if (!connectionTested) await initDatabase();

  // Execute auto-delete routine for requests older than 4 months
  await autoDeleteOldRequisitions();

  if (isUsingFallback || !dbClient) {
    const saved = localStorage.getItem(LS_REQUISQUISITIONS_OR_SIMILAR());
    if (saved) {
      try {
        const parsed: Requisition[] = JSON.parse(saved);
        return parsed
          .filter(r => !isOlderThan4Months(r.date))
          .map(r => ({
            ...r,
            department: normalizeReqDepartment(r.department)
          }));
      } catch (e) {
        return INITIAL_REQUISITIONS.filter(r => !isOlderThan4Months(r.date));
      }
    }
    return INITIAL_REQUISITIONS.filter(r => !isOlderThan4Months(r.date));
  }
  try {
    const result = await dbClient.execute("SELECT * FROM requisitions ORDER BY date DESC");
    const reqs = result.rows
      .map(row => {
        const itemsJsonString = String(row.items)
          .replace(/"bought":\s*"yes"/g, '"bought": true')
          .replace(/"bought":\s*"no"/g, '"bought": false');

        const normalizedDept = normalizeReqDepartment(row.department);

        try {
          return {
            id: String(row.id),
            department: normalizedDept,
            requester: String(row.requester),
            date: String(row.date),
            status: row.status as any,
            remarks: row.remarks as any,
            prFor: row.pr_for as any,
            description: String(row.description),
            items: JSON.parse(itemsJsonString),
            eventDate: row.event_date ? String(row.event_date) : undefined,
            rejectionReason: row.rejection_reason ? String(row.rejection_reason) : undefined,
            attachment: row.attachment ? String(row.attachment) : undefined
          };
        } catch (parseError) {
          return {
            id: String(row.id),
            department: normalizedDept,
            requester: String(row.requester),
            date: String(row.date),
            status: row.status as any,
            remarks: row.remarks as any,
            prFor: row.pr_for as any,
            description: String(row.description),
            items: [],
            eventDate: row.event_date ? String(row.event_date) : undefined,
            rejectionReason: row.rejection_reason ? String(row.rejection_reason) : undefined,
            attachment: row.attachment ? String(row.attachment) : undefined
          };
        }
      })
      .filter(r => !isOlderThan4Months(r.date));

    localStorage.setItem(LS_REQUISITIONS, JSON.stringify(reqs));
    return reqs;
  } catch (error) {
    console.warn("getRequisitions failed, falling back:", error);
    isUsingFallback = true;
    const saved = localStorage.getItem(LS_REQUISITIONS);
    if (saved) {
      try {
        const parsed: Requisition[] = JSON.parse(saved);
        return parsed
          .filter(r => !isOlderThan4Months(r.date))
          .map(r => ({
            ...r,
            department: normalizeReqDepartment(r.department)
          }));
      } catch (e) {
        return INITIAL_REQUISITIONS.filter(r => !isOlderThan4Months(r.date));
      }
    }
    return INITIAL_REQUISITIONS.filter(r => !isOlderThan4Months(r.date));
  }
};

// Helper to keep LS_REQUISITIONS accessible
const LS_REQUISQUISITIONS_OR_SIMILAR = () => LS_REQUISITIONS;

export const saveRequisitionDb = async (req: Requisition) => {
  const normalizedReq = { ...req, department: normalizeReqDepartment(req.department) };
  const requisitions = await getRequisitions();
  const updated = [normalizedReq, ...requisitions.filter(r => r.id !== normalizedReq.id)];
  localStorage.setItem(LS_REQUISITIONS, JSON.stringify(updated));

  if (isUsingFallback || !dbClient) {
    return;
  }
  try {
    await dbClient.execute({
      sql: "INSERT OR REPLACE INTO requisitions (id, department, requester, date, status, remarks, pr_for, description, items, event_date, rejection_reason, attachment) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      args: [normalizedReq.id, normalizedReq.department, normalizedReq.requester, normalizedReq.date, normalizedReq.status, normalizedReq.remarks, normalizedReq.prFor || null, normalizedReq.description || "", JSON.stringify(normalizedReq.items), normalizedReq.eventDate || null, normalizedReq.rejectionReason || null, normalizedReq.attachment || null]
    });
  } catch (err) {
    console.warn("saveRequisitionDb failed, marked fallback:", err);
    isUsingFallback = true;
  }
};

export const updateRequisitionDb = async (req: Requisition) => {
  const normalizedReq = { ...req, department: normalizeReqDepartment(req.department) };
  const requisitions = await getRequisitions();
  const updated = requisitions.map(r => r.id === normalizedReq.id ? normalizedReq : r);
  localStorage.setItem(LS_REQUISITIONS, JSON.stringify(updated));

  if (isUsingFallback || !dbClient) {
    return;
  }
  try {
    await dbClient.execute({
      sql: "UPDATE requisitions SET department = ?, requester = ?, date = ?, status = ?, remarks = ?, pr_for = ?, description = ?, items = ?, event_date = ?, rejection_reason = ?, attachment = ? WHERE id = ?",
      args: [normalizedReq.department, normalizedReq.requester, normalizedReq.date, normalizedReq.status, normalizedReq.remarks, normalizedReq.prFor || null, normalizedReq.description || "", JSON.stringify(normalizedReq.items), normalizedReq.eventDate || null, normalizedReq.rejectionReason || null, normalizedReq.attachment || null, normalizedReq.id]
    });
  } catch (err) {
    console.warn("updateRequisitionDb failed, marked fallback:", err);
    isUsingFallback = true;
  }
};

export const updateStatusDb = async (id: string, status: string, reason?: string | null) => {
  const requisitions = await getRequisitions();
  const updated = requisitions.map(r => r.id === id ? { ...r, status: status as any, rejectionReason: reason || undefined } : r);
  localStorage.setItem(LS_REQUISITIONS, JSON.stringify(updated));

  if (isUsingFallback || !dbClient) {
    return;
  }
  try {
    if (reason !== undefined) {
      await dbClient.execute({
        sql: "UPDATE requisitions SET status = ?, rejection_reason = ? WHERE id = ?",
        args: [status, reason, id]
      });
    } else {
      await dbClient.execute({
        sql: "UPDATE requisitions SET status = ? WHERE id = ?",
        args: [status, id]
      });
    }
  } catch (err) {
    console.warn("updateStatusDb failed, marked fallback:", err);
    isUsingFallback = true;
  }
};

export const deleteRequisitionDb = async (id: string) => {
  const requisitions = await getRequisitions();
  const updated = requisitions.filter(r => r.id !== id);
  localStorage.setItem(LS_REQUISITIONS, JSON.stringify(updated));

  if (isUsingFallback || !dbClient) {
    return;
  }
  try {
    await dbClient.execute({
      sql: "DELETE FROM requisitions WHERE id = ?",
      args: [id]
    });
  } catch (err) {
    console.warn("deleteRequisitionDb failed, marked fallback:", err);
    isUsingFallback = true;
  }
};

export const verifyAdminPassword = async (password: string): Promise<boolean> => {
  if (isUsingFallback || !dbClient) {
    return password === (import.meta.env.VITE_ADMIN_PASSWORD || 'luxe123');
  }
  try {
    const result = await dbClient.execute({
      sql: "SELECT value FROM app_config WHERE key = ?",
      args: ["admin_password"]
    });
    
    if (result.rows.length > 0) {
      const dbPass = String(result.rows[0].value);
      localStorage.setItem('sunlight_fallback_admin_password', dbPass);
      return dbPass === password;
    }
    return password === (import.meta.env.VITE_ADMIN_PASSWORD || 'luxe123'); // Fallback
  } catch (error) {
    console.warn("Error verifying password, falling back:", error);
    isUsingFallback = true;
    const cachedPass = localStorage.getItem('sunlight_fallback_admin_password');
    if (cachedPass) {
      return cachedPass === password;
    }
    return password === (import.meta.env.VITE_ADMIN_PASSWORD || 'luxe123');
  }
};

const getDeptPasswordKeys = (dept: Department): string[] => {
  const keys = [`dept_pass_${dept}`];
  if (dept === 'Sports & Recreations') {
    keys.push('dept_pass_Sports & Recreation');
  } else if (dept === 'Main Kitchen' || dept === 'Kitchen') {
    keys.push('dept_pass_Main Kitchen', 'dept_pass_Kitchen');
  } else if (dept === 'Cafeteria' || dept === 'Kitchen-Cafeteria') {
    keys.push('dept_pass_Cafeteria', 'dept_pass_Kitchen-Cafeteria');
  }
  return Array.from(new Set(keys));
};

export const verifyDepartmentPassword = async (dept: Department, password: string): Promise<boolean> => {
  const keys = getDeptPasswordKeys(dept);

  // Check local cache first
  for (const k of keys) {
    const cached = localStorage.getItem(`sunlight_fallback_${k}`);
    if (cached && cached === password) {
      return true;
    }
  }

  if (isUsingFallback || !dbClient) {
    return false;
  }

  try {
    for (const key of keys) {
      const result = await dbClient.execute({
        sql: "SELECT value FROM app_config WHERE key = ?",
        args: [key]
      });
      if (result.rows.length > 0) {
        const dbPass = String(result.rows[0].value);
        localStorage.setItem(`sunlight_fallback_dept_pass_${dept}`, dbPass);
        if (dbPass === password) {
          return true;
        }
      }
    }
    return false;
  } catch (error) {
    console.warn("Error verifying department password, falling back:", error);
    isUsingFallback = true;
    for (const k of keys) {
      const cached = localStorage.getItem(`sunlight_fallback_${k}`);
      if (cached && cached === password) {
        return true;
      }
    }
    return false;
  }
};

export const isDepartmentPasswordSet = async (dept: Department): Promise<boolean> => {
  const keys = getDeptPasswordKeys(dept);
  for (const k of keys) {
    if (localStorage.getItem(`sunlight_fallback_${k}`)) {
      return true;
    }
  }

  if (isUsingFallback || !dbClient) {
    return false;
  }
  try {
    for (const key of keys) {
      const result = await dbClient.execute({
        sql: "SELECT value FROM app_config WHERE key = ?",
        args: [key]
      });
      if (result.rows.length > 0 && !!result.rows[0].value) {
        return true;
      }
    }
    return false;
  } catch (error) {
    for (const k of keys) {
      if (localStorage.getItem(`sunlight_fallback_${k}`)) {
        return true;
      }
    }
    return false;
  }
};

export const getDepartmentPassword = async (dept: Department): Promise<string> => {
  const keys = getDeptPasswordKeys(dept);
  for (const k of keys) {
    const val = localStorage.getItem(`sunlight_fallback_${k}`);
    if (val) return val;
  }

  if (isUsingFallback || !dbClient) {
    return '';
  }
  try {
    for (const key of keys) {
      const result = await dbClient.execute({
        sql: "SELECT value FROM app_config WHERE key = ?",
        args: [key]
      });
      if (result.rows.length > 0) {
        const dbPass = String(result.rows[0].value);
        localStorage.setItem(`sunlight_fallback_dept_pass_${dept}`, dbPass);
        return dbPass;
      }
    }
    return '';
  } catch (error) {
    return '';
  }
};

export const updateDepartmentPassword = async (dept: Department, newPassword: string): Promise<boolean> => {
  const keys = getDeptPasswordKeys(dept);
  for (const k of keys) {
    localStorage.setItem(`sunlight_fallback_${k}`, newPassword);
  }

  if (isUsingFallback || !dbClient) {
    return true;
  }
  try {
    for (const key of keys) {
      await dbClient.execute({
        sql: "INSERT OR REPLACE INTO app_config (key, value) VALUES (?, ?)",
        args: [key, newPassword]
      });
    }
    return true;
  } catch (error) {
    console.warn("Error updating department password, falling back:", error);
    isUsingFallback = true;
    return true;
  }
};

export interface StockInDetails {
  department?: string;
  receiverName?: string;
  referenceId?: string;
  user?: string;
  date?: string;
}

export const recordStockInDb = async (
  itemId: string,
  quantity: number,
  expiryDate?: string,
  details?: StockInDetails
) => {
  if (!itemId || isNaN(quantity) || !isFinite(quantity) || quantity <= 0) {
    console.warn(`[STOCK IN] Invalid parameters: itemId=${itemId}, quantity=${quantity}`);
    return;
  }

  const dateStr = details?.date || new Date().toISOString().split('T')[0];
  const timestamp = details?.date ? `${details.date}T08:00:00.000Z` : new Date().toISOString();

  if (isUsingFallback || !dbClient) {
    // Basic local fallback: find item and update stock
    const inv = await getInventory();
    const target = inv.find(i => i.id === itemId);
    const prevStock = target ? target.stock : 0;
    const updated = inv.map(i => i.id === itemId ? { ...i, stock: i.stock + quantity } : i);
    localStorage.setItem('sunlight_fallback_inventory', JSON.stringify(updated));
    if (target) {
      appendFallbackWarehouseTxn({
        id: `TX-IN-FB-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        date: dateStr,
        timestamp,
        department: 'Main Warehouse',
        itemId: target.id,
        itemName: target.name,
        category: target.category,
        type: 'IN',
        quantity,
        unit: target.unit,
        previousStock: prevStock,
        newStock: prevStock + quantity,
        referenceNo: details?.referenceId,
        person: details?.receiverName || 'Main Warehouse',
        recordedBy: details?.user || 'HOTEL STAFF'
      });
    }
    return;
  }

  try {
    await dbClient.execute({
      sql: "INSERT INTO batches (item_id, quantity, expiry, expiry_date) VALUES (?, ?, ?, ?)",
      args: [itemId, quantity, expiryDate || null, expiryDate || null]
    }).catch(() => {
      return dbClient.execute({
        sql: "INSERT INTO batches (item_id, quantity, expiry_date) VALUES (?, ?, ?)",
        args: [itemId, quantity, expiryDate || null]
      });
    });

    // Also record transaction in coronwarehousedb transactions table
    try {
      const itemRes = await dbClient.execute({
        sql: "SELECT name, uom FROM items WHERE id = ?",
        args: [itemId]
      });
      const itemName = itemRes.rows.length > 0 ? String(itemRes.rows[0].name || "UNKNOWN ITEM") : "UNKNOWN ITEM";
      const itemUom = itemRes.rows.length > 0 ? String(itemRes.rows[0].uom || "PCS") : "PCS";
      const txId = details?.referenceId
        ? `TX-IN-${details.referenceId}-${itemId.replace(/\s+/g, '')}-${Date.now().toString().slice(-4)}`
        : `TX-IN-SGHC-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`;

      await dbClient.execute({
        sql: `INSERT INTO transactions (id, timestamp, user, action, qty, item_sku, item_name, item_uom, dest_zone, department, receiver_name, reference_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          txId,
          timestamp,
          details?.user || 'HOTEL STAFF',
          'RECEIVE',
          quantity,
          itemId,
          itemName,
          itemUom,
          'Main WH (On-site)',
          details?.department || 'Main Warehouse',
          details?.receiverName || 'Main Warehouse',
          details?.referenceId || null
        ]
      });
    } catch (txErr) {
      console.warn("Failed to record stock-in transaction in coronwarehousedb:", txErr);
    }
  } catch (error) {
    console.error("Failed to record stock in main DB:", error);
    throw error;
  }
};

export interface StockOutDetails {
  department?: string;
  receiverName?: string;
  referenceId?: string;
  destZone?: string;
  user?: string;
  action?: string;
  date?: string;
}

export interface StockOutResult {
  batchId?: string;
  expiryDate?: string;
  zone?: string;
}

export const recordStockOutDb = async (itemId: string, quantity: number, details?: StockOutDetails): Promise<StockOutResult> => {
  if (!itemId || isNaN(quantity) || !isFinite(quantity) || quantity <= 0) {
    console.warn(`[STOCK OUT] Invalid parameters: itemId=${itemId}, quantity=${quantity}`);
    return {};
  }

  const dateStr = details?.date || new Date().toISOString().split('T')[0];
  const timestamp = details?.date ? `${details.date}T12:00:00.000Z` : new Date().toISOString();

  if (isUsingFallback || !dbClient) {
    const inv = await getInventory();
    const target = inv.find(i => i.id === itemId);
    const prevStock = target ? target.stock : 0;
    const updated = inv.map(i => i.id === itemId ? { ...i, stock: Math.max(0, i.stock - quantity) } : i);
    localStorage.setItem('sunlight_fallback_inventory', JSON.stringify(updated));
    if (target) {
      appendFallbackWarehouseTxn({
        id: `TX-OUT-FB-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        date: dateStr,
        timestamp,
        department: 'Main Warehouse',
        itemId: target.id,
        itemName: target.name,
        category: target.category,
        type: 'OUT',
        quantity,
        unit: target.unit,
        previousStock: prevStock,
        newStock: Math.max(0, prevStock - quantity),
        referenceNo: details?.referenceId,
        person: details?.receiverName || details?.department || 'Department Staff',
        recordedBy: details?.user || 'HOTEL STAFF'
      });
    }
    return {};
  }

  try {
    // Get all batches for this item, sorted by expiry (FEFO using COALESCE(expiry, expiry_date))
    const batchesRes = await dbClient.execute({
      sql: "SELECT id, quantity, zone, COALESCE(NULLIF(expiry, ''), NULLIF(expiry_date, '')) as exp_date FROM batches WHERE item_id = ? AND quantity > 0 ORDER BY COALESCE(NULLIF(expiry, ''), NULLIF(expiry_date, ''), '9999-12-31') ASC, id ASC",
      args: [itemId]
    });

    let primaryBatchId: string | undefined;
    let primaryExpiryDate: string | undefined;
    let primaryZone = "Main WH (On-site)";

    if (batchesRes.rows.length > 0) {
      const row0 = batchesRes.rows[0];
      if (row0.id) primaryBatchId = String(row0.id);
      if (row0.exp_date) primaryExpiryDate = String(row0.exp_date);
      if (row0.zone) primaryZone = String(row0.zone);
    }

    let remainingToReduce = quantity;
    for (const batch of batchesRes.rows) {
      if (remainingToReduce <= 0) break;
      
      const batchId = batch.id;
      const batchQty = Number(batch.quantity);

      if (batchId === null || batchId === undefined || isNaN(batchQty)) {
        console.warn(`[STOCK OUT] Skipping batch with invalid data: id=${batch.id}, qty=${batch.quantity}`);
        continue;
      }
      
      const reduction = Math.min(batchQty, remainingToReduce);
      
      if (reduction > 0 && isFinite(reduction)) {
        await dbClient.execute({
          sql: "UPDATE batches SET quantity = quantity - ? WHERE id = ?",
          args: [reduction, batchId]
        });
        remainingToReduce -= reduction;
      }
    }

    // Record transaction in coronwarehousedb transactions table
    try {
      const itemRes = await dbClient.execute({
        sql: "SELECT sku, name, uom FROM items WHERE id = ?",
        args: [itemId]
      });
      let itemSku = itemId;
      let itemName = "UNKNOWN ITEM";
      let itemUom = "PCS";
      if (itemRes.rows.length > 0) {
        itemSku = String(itemRes.rows[0].sku || itemId);
        itemName = String(itemRes.rows[0].name || "UNKNOWN ITEM");
        itemUom = String(itemRes.rows[0].uom || "PCS");
      }

      const txId = details?.referenceId 
        ? (details.referenceId.startsWith('TX-') ? details.referenceId : `TX-${details.referenceId}-${itemSku.replace(/\s+/g, '')}`)
        : `TX-SGHC-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`;

      await dbClient.execute({
        sql: `INSERT INTO transactions (id, timestamp, user, action, qty, item_sku, item_name, item_uom, dest_zone, department, receiver_name, reference_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          txId,
          timestamp,
          details?.user || 'HOTEL STAFF',
          details?.action || 'ISSUE',
          quantity,
          itemSku,
          itemName,
          itemUom,
          details?.destZone || primaryZone,
          details?.department || null,
          details?.receiverName || null,
          details?.referenceId || null
        ]
      });
    } catch (txErr) {
      console.warn("Failed to record transaction in coronwarehousedb:", txErr);
    }

    return {
      batchId: primaryBatchId,
      expiryDate: primaryExpiryDate,
      zone: primaryZone
    };
  } catch (error) {
    console.error("Failed to record stock out in main DB:", error);
    throw error;
  }
};

export const addWarehouseItem = async (item: Omit<InventoryItem, 'id'>) => {
  if (isUsingFallback || !dbClient) {
    const inv = await getInventory();
    const newItem = { ...item, id: `WH-${Date.now()}` };
    localStorage.setItem('sunlight_fallback_inventory', JSON.stringify([...inv, newItem]));
    return newItem;
  }

  const id = `WH-${Date.now().toString().slice(-6)}`;
  try {
    await dbClient.execute({
      sql: "INSERT INTO items (id, name, category, uom, unitCost, parStock) VALUES (?, ?, ?, ?, ?, ?)",
      args: [id, item.name, item.category, item.unit, item.pricePerUnit, item.minStock]
    });

    if (item.stock > 0) {
      await dbClient.execute({
        sql: "INSERT INTO batches (item_id, quantity, expiry, expiry_date) VALUES (?, ?, ?, ?)",
        args: [id, item.stock, item.expiryDate || null, item.expiryDate || null]
      }).catch(() => {
        return dbClient.execute({
          sql: "INSERT INTO batches (item_id, quantity, expiry_date) VALUES (?, ?, ?)",
          args: [id, item.stock, item.expiryDate || null]
        });
      });
    }

    return { ...item, id };
  } catch (error) {
    console.error("Failed to add warehouse item:", error);
    throw error;
  }
};

export const updateWarehouseItem = async (id: string, updates: Partial<InventoryItem>) => {
  if (isUsingFallback || !dbClient) {
    const inv = await getInventory();
    const updated = inv.map(i => i.id === id ? { ...i, ...updates } : i);
    localStorage.setItem('sunlight_fallback_inventory', JSON.stringify(updated));
    return;
  }

  try {
    const sets: string[] = [];
    const args: any[] = [];

    if (updates.name) { sets.push("name = ?"); args.push(updates.name); }
    if (updates.category) { sets.push("category = ?"); args.push(updates.category); }
    if (updates.unit) { sets.push("uom = ?"); args.push(updates.unit); }
    if (updates.pricePerUnit !== undefined) { sets.push("unitCost = ?"); args.push(updates.pricePerUnit); }
    if (updates.minStock !== undefined) { sets.push("parStock = ?"); args.push(updates.minStock); }

    if (sets.length > 0) {
      args.push(id);
      await dbClient.execute({
        sql: `UPDATE items SET ${sets.join(", ")} WHERE id = ?`,
        args
      });
    }

    // Sync batch code (batches.id) and expiration date (batches.expiry / expiry_date)
    const batchCode = updates.lotNumber || updates.batchNumber;
    const expiryDate = updates.expiryDate;

    if (batchCode !== undefined || expiryDate !== undefined) {
      const batchRes = await dbClient.execute({
        sql: "SELECT id FROM batches WHERE item_id = ? ORDER BY id ASC LIMIT 1",
        args: [id]
      });

      if (batchRes.rows.length > 0) {
        const existingBatchId = batchRes.rows[0].id;
        if (batchCode && String(existingBatchId) !== batchCode) {
          try {
            await dbClient.execute({
              sql: "UPDATE batches SET id = ?, expiry = ?, expiry_date = ? WHERE id = ?",
              args: [batchCode, expiryDate || null, expiryDate || null, existingBatchId]
            });
          } catch (_) {
            await dbClient.execute({
              sql: "UPDATE batches SET expiry = ?, expiry_date = ? WHERE item_id = ?",
              args: [expiryDate || null, expiryDate || null, id]
            });
          }
        } else {
          await dbClient.execute({
            sql: "UPDATE batches SET expiry = ?, expiry_date = ? WHERE item_id = ?",
            args: [expiryDate || null, expiryDate || null, id]
          });
        }
      } else if (batchCode || expiryDate) {
        const newBatchId = batchCode || `BAT-${id.replace('item-', '')}`;
        const stockQty = updates.stock !== undefined ? updates.stock : 0;
        try {
          await dbClient.execute({
            sql: "INSERT INTO batches (id, item_id, quantity, expiry, expiry_date) VALUES (?, ?, ?, ?, ?)",
            args: [newBatchId, id, stockQty, expiryDate || null, expiryDate || null]
          });
        } catch (_) {
          await dbClient.execute({
            sql: "INSERT INTO batches (item_id, quantity, expiry, expiry_date) VALUES (?, ?, ?, ?)",
            args: [id, stockQty, expiryDate || null, expiryDate || null]
          });
        }
      }
    }
  } catch (error) {
    console.error("Failed to update warehouse item:", error);
    throw error;
  }
};

export const deleteWarehouseItem = async (id: string) => {
  // Always update local fallback inventory
  const localInv = localStorage.getItem('sunlight_fallback_inventory');
  if (localInv) {
    try {
      const parsed = JSON.parse(localInv);
      const updated = parsed.filter((i: any) => i.id !== id && i.sku !== id);
      localStorage.setItem('sunlight_fallback_inventory', JSON.stringify(updated));
    } catch (_) {}
  }

  if (isUsingFallback || !dbClient) {
    return;
  }

  try {
    try {
      await dbClient.execute({
        sql: "DELETE FROM pending_issue_items WHERE item_id = ? OR item_id IN (SELECT id FROM items WHERE sku = ? OR name = ?)",
        args: [id, id, id]
      });
    } catch (_) {}

    try {
      await dbClient.execute({
        sql: "DELETE FROM item_batches WHERE item_id = ? OR item_id IN (SELECT id FROM items WHERE sku = ? OR name = ?)",
        args: [id, id, id]
      });
    } catch (_) {}

    try {
      await dbClient.execute({
        sql: "DELETE FROM inventory_items WHERE id = ? OR name = ? OR id IN (SELECT id FROM items WHERE sku = ?)",
        args: [id, id, id]
      });
    } catch (_) {}

    await dbClient.execute({
      sql: "DELETE FROM batches WHERE item_id = ? OR item_id IN (SELECT id FROM items WHERE sku = ?)",
      args: [id, id]
    });

    await dbClient.execute({
      sql: "DELETE FROM items WHERE id = ? OR sku = ?",
      args: [id, id]
    });
  } catch (error) {
    console.error("Failed to delete warehouse item:", error);
    throw error;
  }
};

export const getWarehouseTransactions = async (): Promise<DeptStockTransaction[]> => {
  if (!connectionTested) await initDatabase();

  if (isUsingFallback || !dbClient) {
    try {
      const raw = localStorage.getItem(LS_WH_TRANSACTIONS);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  try {
    const res = await dbClient.execute("SELECT * FROM transactions ORDER BY timestamp DESC");
    const mapped: DeptStockTransaction[] = [];

    for (const r of res.rows || []) {
      const act = String(r.action || r.type || '').trim().toUpperCase();
      // Skip internal warehouse zone transfers (e.g. Banga WH -> Main WH) since total SOH is unchanged
      if (act === 'TRANSFER' || act === 'ZONE_TRANSFER') continue;

      const rawQty = Number(r.qty ?? r.quantity ?? 0);
      if (!rawQty || isNaN(rawQty)) continue;

      const isExplicitIn =
        act === 'IN' ||
        act === 'RECEIVE' ||
        act === 'RECEIVED' ||
        act === 'STOCK_IN' ||
        act === 'STOCK IN' ||
        act === 'STOCK-IN' ||
        act === 'RESTOCK' ||
        act === 'ADD' ||
        act === 'INBOUND' ||
        act === 'RETURN' ||
        act === 'REPLENISH' ||
        act === 'OPENING';

      const type: DeptStockMovementType = isExplicitIn && rawQty > 0 ? 'IN' : 'OUT';
      const quantity = Math.abs(rawQty);

      const tsRaw = r.timestamp ?? r.date ?? r.created_at ?? '';
      const ts = String(tsRaw).trim();
      let dateStr = '';
      if (/^\d{4}-\d{2}-\d{2}/.test(ts)) {
        dateStr = ts.slice(0, 10);
      } else if (/^\d+$/.test(ts)) {
        const num = Number(ts);
        const ms = ts.length <= 10 ? num * 1000 : num;
        const parsed = new Date(ms);
        if (!isNaN(parsed.getTime())) {
          dateStr = parsed.toISOString().split('T')[0];
        }
      } else if (ts) {
        const parsed = new Date(ts);
        if (!isNaN(parsed.getTime())) {
          dateStr = parsed.toISOString().split('T')[0];
        }
      }
      if (!dateStr) continue;

      mapped.push({
        id: String(r.id || `WH-TX-${mapped.length}-${Math.random().toString(36).slice(2, 6)}`),
        date: dateStr,
        timestamp: ts || `${dateStr}T00:00:00.000Z`,
        department: 'Main Warehouse' as Department,
        itemId: String(r.item_sku || r.item_id || '').trim(),
        itemName: String(r.item_name || '').replace(/\s+/g, ' ').trim(),
        category: 'General',
        type,
        quantity,
        unit: String(r.item_uom || r.uom || 'PCS').trim(),
        previousStock: 0,
        newStock: 0,
        referenceNo: r.reference_id ? String(r.reference_id) : (r.pr_number ? String(r.pr_number) : undefined),
        reason: r.dest_zone ? `Zone: ${String(r.dest_zone)}` : undefined,
        person: r.receiver_name ? String(r.receiver_name) : (r.department ? String(r.department) : undefined),
        recordedBy: String(r.user || 'Warehouse Staff'),
        notes: undefined
      });
    }

    return mapped;
  } catch (error) {
    console.warn("Could not load warehouse transactions table:", error);
    try {
      const raw = localStorage.getItem(LS_WH_TRANSACTIONS);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
};





