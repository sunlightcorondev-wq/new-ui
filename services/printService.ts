import { createClient } from "@libsql/client";
import { DocumentData, InventoryItem } from "../types";
import html2pdf from 'html2pdf.js';

// Turso DB credentials for inventory SOH lookup
const WAREHOUSE_DB_URL = "libsql://coronwarehousedb-sunlightcorondev.aws-ap-northeast-1.turso.io";
const WAREHOUSE_DB_TOKEN = "eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCJ9.eyJhIjoicnciLCJpYXQiOjE3ODM2NDQ0MDUsImlkIjoiMDE5ZjAyMTAtMGQwMS03N2RjLTkwYmItYjllYjU5MDlkMzZhIiwia2lkIjoicDN5bE95S3I2cUxRZ0dIYkpzTnJsZ0JSaWdYSjd3ZS05dmhQZVc2OFFQVSIsInJpZCI6IjYxYjgwMGNiLTJmZmItNGQwNC1hOTQzLTgwZTg5NzNmMWMxNiJ9.cZ20ri2CVO8WzlqrLtA2B3IxDHCLaxFtY8FNWNHhrx_IMdJkPeFQeZWJBm7yApd9kY5mOmceG1YW9ey-EWjtCQ";

const DEPT_INV_DB_URL = "libsql://departmentinventory-sunlightcorondev.aws-ap-northeast-1.turso.io";
const DEPT_INV_DB_TOKEN = "eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCJ9.eyJhIjoicnciLCJpYXQiOjE3ODM2NDI2MzIsImlkIjoiMDE5ZjEyN2ItMGYwMS03NTVmLThlN2EtYTRkNWU3MDNkNzdlIiwia2lkIjoicDN5bE95S3I2cUxRZ0dIYkpzTnJsZ0JSaWdYSjd3ZS05dmhQZVc2OFFQVSIsInJpZCI6IjI5NmUzNzFjLTkzZWItNDc1Zi04OWZkLTVmMzc2ODgwYTc4YiJ9.6PBm-s1tEHcXR3Y6PnxWcjgs3_Kw6Ge1StBEDoOii-RvCdW9VoZwrUbNKQ4lONWZKS4Fu9K1MKxUSHn4dQiqCQ";

let warehouseClient: any = null;
let deptInvClient: any = null;

const getWarehouseClient = () => {
  if (!warehouseClient) {
    try {
      const url = import.meta.env.VITE_STOCK_DB_URL || WAREHOUSE_DB_URL;
      const token = import.meta.env.VITE_STOCK_DB_TOKEN || WAREHOUSE_DB_TOKEN;
      warehouseClient = createClient({
        url: url.startsWith("libsql://") ? url.replace("libsql://", "https://") : url,
        authToken: token
      });
    } catch (e) {
      console.warn("Could not create warehouse client:", e);
    }
  }
  return warehouseClient;
};

const getDeptInvClient = () => {
  if (!deptInvClient) {
    try {
      const url = import.meta.env.VITE_DEPT_INV_DB_URL || DEPT_INV_DB_URL;
      const token = import.meta.env.VITE_DEPT_INV_DB_TOKEN || DEPT_INV_DB_TOKEN;
      deptInvClient = createClient({
        url: url.startsWith("libsql://") ? url.replace("libsql://", "https://") : url,
        authToken: token
      });
    } catch (e) {
      console.warn("Could not create dept inventory client:", e);
    }
  }
  return deptInvClient;
};

/**
 * Fetches real-time SOH for a given department and item
 */
export const fetchLiveSOH = async (
  department: string, 
  itemName: string,
  localInventory?: InventoryItem[]
): Promise<number | string> => {
  const deptTrim = (department || '').trim().toLowerCase();
  const cleanItem = (itemName || '').trim().toLowerCase();

  if (!cleanItem) return '';
  if (deptTrim === 'security') return 0;

  const isPurchasing = deptTrim === 'purchasing';

  // 1. Try Turso DB
  try {
    if (isPurchasing) {
      const client = getWarehouseClient();
      if (client) {
        const result = await client.execute({
          sql: `SELECT sum(b.quantity) as total_quantity 
                FROM batches b 
                JOIN items i ON b.item_id = i.id 
                WHERE LOWER(trim(i.name)) = ?`,
          args: [cleanItem]
        });
        if (result.rows.length > 0 && result.rows[0].total_quantity !== null && result.rows[0].total_quantity !== undefined) {
          return Number(result.rows[0].total_quantity || 0);
        }
      }
    } else {
      const client = getDeptInvClient();
      if (client) {
        // Handle department aliases
        let queryDept = deptTrim;
        if (deptTrim === 'main kitchen' || deptTrim === 'kitchen') queryDept = 'kitchen';
        if (deptTrim === 'cafeteria' || deptTrim === 'kitchen-cafeteria') queryDept = 'cafeteria';

        // 1. Check dedicated department_inventory table first
        let result = await client.execute({
          sql: `SELECT quantity FROM department_inventory WHERE (LOWER(trim(department)) = ? OR LOWER(trim(department)) = ?) AND LOWER(trim(name)) = ?`,
          args: [deptTrim, queryDept, cleanItem]
        }).catch(() => null);

        // 2. Fallback to companion inventory table
        if (!result || !result.rows.length || result.rows[0].quantity === null) {
          result = await client.execute({
            sql: `SELECT quantity FROM inventory WHERE (LOWER(trim(department)) = ? OR LOWER(trim(department)) = ?) AND LOWER(trim(name)) = ?`,
            args: [deptTrim, queryDept, cleanItem]
          }).catch(() => null);
        }

        if (result && result.rows.length > 0 && result.rows[0].quantity !== null && result.rows[0].quantity !== undefined) {
          return Number(result.rows[0].quantity || 0);
        }
      }
    }
  } catch (err) {
    // SOH query non-critical fallback
  }

  // 2. Fallback to local inventory list if provided
  if (localInventory && localInventory.length > 0) {
    const match = localInventory.find(inv => 
      inv.name.trim().toLowerCase() === cleanItem
    );
    if (match) {
      return match.stock;
    }
  }

  return '';
};

/**
 * Hydrates an entire DocumentData's items with live SOH
 */
export const hydrateDocumentSOH = async (
  doc: DocumentData,
  inventory?: InventoryItem[]
): Promise<DocumentData> => {
  const updatedItems = await Promise.all(
    doc.items.map(async (item) => {
      // If SOH is already set, keep it
      if (item.soh !== undefined && item.soh !== null && item.soh !== '') {
        return item;
      }
      const soh = await fetchLiveSOH(doc.department, item.description, inventory);
      return {
        ...item,
        soh: soh !== '' ? soh : (item.soh || '')
      };
    })
  );

  return {
    ...doc,
    items: updatedItems
  };
};

/**
 * Local storage tracking of printed documents
 */
const STORAGE_KEY_PROCESSED = 'sunlight_processed_docs';

export const getProcessedDocIds = (): Set<string> => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_PROCESSED);
    return saved ? new Set(JSON.parse(saved)) : new Set();
  } catch (e) {
    return new Set();
  }
};

export const markDocumentAsPrinted = (id: string): void => {
  try {
    const current = getProcessedDocIds();
    current.add(id);
    localStorage.setItem(STORAGE_KEY_PROCESSED, JSON.stringify(Array.from(current)));
  } catch (e) {
    console.error("Failed to mark document as printed in storage", e);
  }
};

/**
 * Direct print execution:
 * Calls window.print() synchronously to preserve the browser user gesture.
 * The @media print stylesheet handles formatting #printable-area at 210mm A4 width
 * and un-fixes all modal containers.
 */
export const executeVoucherPrint = async (): Promise<{ success: boolean }> => {
  try {
    window.print();
    return { success: true };
  } catch (err) {
    console.warn("Direct window.print() failed:", err);
    return { success: false };
  }
};

/**
 * Downloads the voucher directly as a standard, high-definition A4 PDF file using html2pdf.
 * Clones the element into a clean, unscaled container to ensure crisp 1:1 A4 canvas capture.
 */
export const exportVoucherToPdf = async (filename: string, printableElementId: string = 'printable-area'): Promise<boolean> => {
  const element = document.getElementById(printableElementId);
  if (!element) {
    console.error("Voucher element #" + printableElementId + " not found");
    return false;
  }

  // Create an offscreen clone to isolate from zoom transforms, parent flex/grid and overflow styles
  const clone = element.cloneNode(true) as HTMLElement;
  clone.id = 'temp-pdf-export-container';
  clone.style.position = 'fixed';
  clone.style.left = '0';
  clone.style.top = '0';
  clone.style.width = '210mm';
  clone.style.maxWidth = '210mm';
  clone.style.backgroundColor = '#ffffff';
  clone.style.color = '#000000';
  clone.style.zIndex = '999999';
  clone.style.transform = 'none';
  clone.style.margin = '0';
  clone.style.padding = '0';
  document.body.appendChild(clone);

  const opt = {
    margin: 0,
    filename: filename.endsWith('.pdf') ? filename : `${filename}.pdf`,
    image: { type: 'jpeg', quality: 0.98 },
    html2canvas: { 
      scale: 2, 
      useCORS: true, 
      logging: false,
      backgroundColor: '#ffffff',
      scrollY: 0,
      scrollX: 0
    },
    jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
    pagebreak: { mode: ['css', 'legacy'] }
  };

  try {
    const generator = typeof (window as any).html2pdf !== 'undefined'
      ? (window as any).html2pdf
      : html2pdf;

    await generator().set(opt).from(clone).save();
    return true;
  } catch (err) {
    console.error("html2pdf failed:", err);
    return false;
  } finally {
    clone.remove();
  }
};

/**
 * Opens the voucher in a clean pop-up window/tab with instant print trigger.
 */
export const openVoucherInNewTab = (printableElementId: string = 'printable-area'): boolean => {
  const element = document.getElementById(printableElementId);
  if (!element) return false;

  const newWin = window.open('', '_blank');
  if (!newWin) {
    return false;
  }

  let stylesHtml = '';
  document.querySelectorAll('link[rel="stylesheet"], style').forEach((node) => {
    stylesHtml += node.outerHTML;
  });

  newWin.document.write(`
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Sunlight Hotel Official Voucher</title>
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&family=Playfair+Display:ital,wght@0,400..900;1,400..900&family=Great+Vibes&display=swap" rel="stylesheet">
        <script src="https://cdn.tailwindcss.com"></script>
        <script>
          tailwind.config = {
            darkMode: 'class',
            theme: {
              extend: {
                fontFamily: {
                  sans: ['Inter', 'sans-serif'],
                  serif: ['Playfair Display', 'serif'],
                },
                colors: {
                  gold: {
                    500: '#d4af37',
                    'text': '#d4af37',
                    'bg': '#c5a028'
                  },
                  maroon: {
                    950: '#4a0404',
                    'text': '#6b0a0a',
                    'bg': '#4a0404'
                  }
                }
              }
            }
          };
        </script>
        ${stylesHtml}
        <style>
          @page { 
            size: A4 portrait; 
            margin: 0; 
          }
          * {
            box-sizing: border-box;
          }
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            background-color: #ffffff !important;
            color: #000000 !important;
            width: 210mm !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            font-family: Arial, sans-serif;
          }
          #printable-area { 
            width: 210mm !important; 
            max-width: 210mm !important; 
            margin: 0 auto !important; 
            padding: 0 !important;
            background-color: #ffffff !important;
          }
          .page-sheet-container {
            width: 210mm !important;
            max-width: 210mm !important;
            margin: 0 auto !important;
            background-color: #ffffff !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
          .print-bar {
            position: fixed;
            top: 16px;
            right: 16px;
            z-index: 999999;
            display: flex;
            gap: 8px;
            background: rgba(0,0,0,0.85);
            padding: 8px 12px;
            border-radius: 12px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.25);
          }
          @media print {
            .print-bar { display: none !important; }
            body { margin: 0 !important; padding: 0 !important; }
          }
        </style>
      </head>
      <body class="bg-white text-black m-0 p-0">
        <div class="print-bar">
          <button onclick="window.print()" style="padding: 8px 16px; background: #e3a008; color: #000; font-weight: bold; border-radius: 8px; border: none; cursor: pointer;">
            Print Voucher
          </button>
          <button onclick="window.close()" style="padding: 8px 16px; background: #374151; color: #fff; font-weight: bold; border-radius: 8px; border: none; cursor: pointer;">
            Close
          </button>
        </div>
        ${element.outerHTML}
        <script>
          window.onload = function() {
            if (document.fonts && document.fonts.ready) {
              document.fonts.ready.then(function() {
                setTimeout(function() { window.print(); }, 200);
              });
            } else {
              setTimeout(function() { window.print(); }, 400);
            }
          };
        </script>
      </body>
    </html>
  `);
  newWin.document.close();
  return true;
};

