import { Requisition, RequisitionItem } from '../types';
import { getAccessToken } from '../src/utils/googleAuth'; // We'll verify auth handling or create a helper

export interface GoogleSheetSyncResult {
  updatedRequisitions: Requisition[];
  matchedCount: number;
  message: string;
}

/**
 * Fetches data from the Google Sheet and syncs received/completed status for Manila requisitions.
 * Spreadsheet format expected (PR/PO/RECEIVING MONITORING):
 * Column A: DATE PR RECEIVED
 * Column B: PR REFERENCE (e.g. SGHC KIT-2026-09-0005)
 * Column C: PR FILE LINK
 * Column D: CHARGING DEPARTMENT
 * Column E: ITEMS
 * Column F: UOM
 * Column G: QTY REQUESTED
 * Column H: QTY DELIVERED
 * ...
 * Column N: DATE DELIVERED
 */
export async function syncManilaRequestsFromSheet(
  spreadsheetId: string,
  sheetRange: string = 'PURCHASING!A:N',
  requisitions: Requisition[],
  accessToken: string
): Promise<GoogleSheetSyncResult> {
  try {
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(sheetRange)}`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Failed to fetch Google Sheet: ${res.status} ${errText}`);
    }

    const data = await res.json();
    const rows: string[][] = data.values || [];

    if (rows.length <= 1) {
      return {
        updatedRequisitions: requisitions,
        matchedCount: 0,
        message: 'Google Sheet is empty or header-only.'
      };
    }

    // Assume row 0 is headers. Let's find columns by name or default indices:
    // Column B (index 1): PR REFERENCE
    // Column E (index 4): ITEMS
    // Column H (index 7): QTY DELIVERED
    // Column N (index 13): DATE DELIVERED
    const headers = rows[0].map(h => h.trim().toUpperCase());
    const prRefIdx = headers.findIndex(h => h.includes('PR REFERENCE') || h.includes('PR REF'));
    const itemIdx = headers.findIndex(h => h.includes('ITEM'));
    const qtyDeliveredIdx = headers.findIndex(h => h.includes('QTY DELIVERED'));
    const dateDeliveredIdx = headers.findIndex(h => h.includes('DATE DELIVERED'));

    const idxRef = prRefIdx !== -1 ? prRefIdx : 1; // Default B
    const idxItem = itemIdx !== -1 ? itemIdx : 4; // Default E
    const idxQtyDel = qtyDeliveredIdx !== -1 ? qtyDeliveredIdx : 7; // Default H
    const idxDateDel = dateDeliveredIdx !== -1 ? dateDeliveredIdx : 13; // Default N

    // Map: prRef -> list of delivered items
    // Since a PR can have multiple items across rows, we aggregate delivered items.
    // Each row represents one item in a PR reference.
    const deliveredItemsMap = new Map<string, Array<{ itemName: string; qtyDelivered: number; dateDelivered: string }>>();

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const prRef = (row[idxRef] || '').trim();
      const itemName = (row[idxItem] || '').trim().toUpperCase();
      const qtyDelStr = (row[idxQtyDel] || '').trim();
      const dateDelStr = (row[idxDateDel] || '').trim();

      if (!prRef) continue;

      const qtyDelivered = parseFloat(qtyDelStr) || 0;

      if (!deliveredItemsMap.has(prRef)) {
        deliveredItemsMap.set(prRef, []);
      }
      deliveredItemsMap.get(prRef)!.push({
        itemName,
        qtyDelivered,
        dateDelivered: dateDelStr
      });
    }

    let matchedCount = 0;

    const updatedRequisitions = requisitions.map(req => {
      // Only sync Manila PRs or PRs present in sheet
      if (req.prFor !== 'Manila' && !req.id.includes('MNL')) {
        // Also check if req.id matches any PR REFERENCE in sheet
      }

      const sheetDeliveries = deliveredItemsMap.get(req.id);
      if (!sheetDeliveries || sheetDeliveries.length === 0) {
        return req;
      }

      matchedCount++;

      // Update items receipt status based on sheet deliveries
      const updatedItems = req.items.map(item => {
        const cleanName = item.name.trim().toUpperCase();
        // Find matching delivery row for this item name
        const match = sheetDeliveries.find(d => cleanName.includes(d.itemName) || d.itemName.includes(cleanName));

        if (match && match.qtyDelivered > 0 && match.dateDelivered) {
          return {
            ...item,
            received: true,
            completed: true,
            receivedAt: new Date(match.dateDelivered).toISOString(),
            receivedBy: 'Google Sheet Sync'
          };
        }
        return item;
      });

      return {
        ...req,
        items: updatedItems
      };
    });

    return {
      updatedRequisitions,
      matchedCount,
      message: `Successfully synced with Google Sheet. Matched ${matchedCount} PR reference(s).`
    };
  } catch (error: any) {
    console.error('Error syncing Google Sheet:', error);
    throw error;
  }
}
