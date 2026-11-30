import React from 'react';
import { DocumentData, OrderItem, PrintSettings } from '../types';

export interface PrintableDocumentProps {
  data: DocumentData;
  secondaryData?: DocumentData;
  settings?: PrintSettings;
}

const formatDate = (dateString: string): string => {
  if (!dateString) return "";
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return dateString;
  
  return date.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  });
};

// Calibrated limits for A4 paper:
// - Up to 10 items fits comfortably on Half A4 (144mm height)
// - A single full A4 page (with signatories) holds up to 32 items
// - Non-last pages (no signatories) hold up to 44 rows
// - Last page (with signatories) holds up to 32 rows
export const ITEM_LIMIT_HALF_PAGE = 10;
export const MAX_ITEMS_LAST_PAGE = 32;
export const MAX_ITEMS_INTERMEDIATE_PAGE = 44;
export const ITEM_LIMIT_ONE_PAGE = MAX_ITEMS_LAST_PAGE;

export const splitItemsIntoPages = (items: OrderItem[]): OrderItem[][] => {
  if (items.length <= ITEM_LIMIT_HALF_PAGE) {
    return [items];
  }

  // Single full page (which is also the last page, so it has signatories)
  if (items.length <= MAX_ITEMS_LAST_PAGE) {
    return [items];
  }

  // Multi-page distribution:
  // Can it fit in 2 pages? (Page 1 up to 44 items + Page 2 up to 32 items = 76 items capacity)
  if (items.length <= (MAX_ITEMS_INTERMEDIATE_PAGE + MAX_ITEMS_LAST_PAGE)) {
    // 2 pages: Page 2 cannot exceed MAX_ITEMS_LAST_PAGE (32)
    const targetPage2 = Math.min(MAX_ITEMS_LAST_PAGE, Math.floor(items.length / 2));
    const page1Count = items.length - targetPage2;
    return [
      items.slice(0, page1Count),
      items.slice(page1Count)
    ];
  }

  // 3 or more pages:
  let totalPages = 2;
  while ((totalPages - 1) * MAX_ITEMS_INTERMEDIATE_PAGE + MAX_ITEMS_LAST_PAGE < items.length) {
    totalPages++;
  }

  const pages: OrderItem[][] = [];
  let remaining = [...items];

  for (let p = 0; p < totalPages; p++) {
    const isLast = (p === totalPages - 1);
    const maxForThisPage = isLast ? MAX_ITEMS_LAST_PAGE : MAX_ITEMS_INTERMEDIATE_PAGE;
    const pagesLeft = totalPages - p;
    const avgRemaining = Math.ceil(remaining.length / pagesLeft);
    const count = Math.min(maxForThisPage, avgRemaining);
    
    pages.push(remaining.slice(0, count));
    remaining = remaining.slice(count);
  }

  if (remaining.length > 0) {
    pages[pages.length - 1].push(...remaining);
  }

  return pages;
};

interface ReceiptProps {
  data: DocumentData;
  pageNumber: number;
  totalPages: number;
  pageItems: OrderItem[];
  allItems: OrderItem[];
  isDraft?: boolean;
  settings?: PrintSettings;
}

const Receipt: React.FC<ReceiptProps> = ({ 
  data, 
  pageNumber, 
  totalPages, 
  pageItems, 
  allItems, 
  isDraft = false,
  settings
}) => {
  const isHalfPage = allItems.length <= ITEM_LIMIT_HALF_PAGE && totalPages === 1;
  const isManila = (data.pr_for || '').toLowerCase() === 'manila';
  const isPurchasingDept = (data.department || '').toLowerCase().includes('purchasing');
  const isManilaPurchasing = isManila && isPurchasingDept;
  const isWarehouseDoc = data.id.includes('-WH-') || 
    (data.pr_for || '').toLowerCase() === 'warehouse' || 
    (data.type as string) === 'Warehouse Withdrawal Form';
  const isLastPage = pageNumber === totalPages;

  // Price visibility: default is 'hidden' (prices & price columns removed from request form)
  // 'blank' keeps empty price columns for manual entry
  // 'show' displays calculated prices
  const priceDisplay = settings?.priceDisplay || 'hidden';
  const showPrices = priceDisplay === 'show';
  const hidePriceColumns = priceDisplay === 'hidden';
  // Automatically show the Actual Delivery column if it is from warehouse
  const showActualDel = isWarehouseDoc ? true : (settings?.showActualDel ?? false);

  // Mode of payment only applies to local/non-Manila forms; Manila forms never render Mode of Payment
  const showModeOfPayment = !isManila;

  // Auto-fit font styling for remarks
  const getRemarksClass = (text: string) => {
    if (!text) return 'text-[8.5px]';
    const len = text.length;
    if (len > 50) return 'text-[6px] leading-[1.05]';
    if (len > 30) return 'text-[7px] leading-[1.1]';
    if (len > 16) return 'text-[7.5px] leading-[1.15]';
    return 'text-[8.5px] leading-tight';
  };

  // Dynamic column width distribution based on active columns:
  let particularsWidth = 'w-[50%]';
  let sohWidth = 'w-[8%]';
  let qtyWidth = 'w-[10%]';
  let uomWidth = 'w-[8%]';
  let actualDelWidth = 'w-[8%]';
  let unitCostWidth = 'w-[10%]';
  let totalWidth = 'w-[10%]';
  let paymentWidth = 'w-[14%]';
  let remarksWidth = 'w-[24%]';

  if (hidePriceColumns) {
    if (showModeOfPayment) {
      if (showActualDel) {
        particularsWidth = 'w-[36%]';
        sohWidth = 'w-[6%]';
        qtyWidth = 'w-[8%]';
        uomWidth = 'w-[6%]';
        actualDelWidth = 'w-[8%]';
        paymentWidth = 'w-[14%]';
        remarksWidth = 'w-[22%]';
      } else {
        particularsWidth = 'w-[42%]';
        sohWidth = 'w-[7%]';
        qtyWidth = 'w-[9%]';
        uomWidth = 'w-[7%]';
        paymentWidth = 'w-[14%]';
        remarksWidth = 'w-[21%]';
      }
    } else {
      // Manila (no payment column)
      if (showActualDel) {
        particularsWidth = 'w-[44%]';
        sohWidth = 'w-[7%]';
        qtyWidth = 'w-[9%]';
        uomWidth = 'w-[7%]';
        actualDelWidth = 'w-[8%]';
        remarksWidth = 'w-[25%]';
      } else {
        particularsWidth = 'w-[50%]';
        sohWidth = 'w-[8%]';
        qtyWidth = 'w-[10%]';
        uomWidth = 'w-[8%]';
        remarksWidth = 'w-[24%]';
      }
    }
  } else {
    // Prices enabled
    if (showModeOfPayment) {
      if (showActualDel) {
        particularsWidth = 'w-[26%]';
        sohWidth = 'w-[5%]';
        qtyWidth = 'w-[7%]';
        uomWidth = 'w-[5%]';
        actualDelWidth = 'w-[8%]';
        unitCostWidth = 'w-[10%]';
        totalWidth = 'w-[10%]';
        paymentWidth = 'w-[12%]';
        remarksWidth = 'w-[17%]';
      } else {
        particularsWidth = 'w-[32%]';
        sohWidth = 'w-[5%]';
        qtyWidth = 'w-[7%]';
        uomWidth = 'w-[5%]';
        unitCostWidth = 'w-[10%]';
        totalWidth = 'w-[10%]';
        paymentWidth = 'w-[13%]';
        remarksWidth = 'w-[18%]';
      }
    } else {
      // Manila with prices
      if (showActualDel) {
        particularsWidth = 'w-[30%]';
        sohWidth = 'w-[6%]';
        qtyWidth = 'w-[8%]';
        uomWidth = 'w-[6%]';
        actualDelWidth = 'w-[8%]';
        unitCostWidth = 'w-[10%]';
        totalWidth = 'w-[10%]';
        remarksWidth = 'w-[22%]';
      } else {
        particularsWidth = 'w-[36%]';
        sohWidth = 'w-[6%]';
        qtyWidth = 'w-[8%]';
        uomWidth = 'w-[6%]';
        unitCostWidth = 'w-[10%]';
        totalWidth = 'w-[10%]';
        remarksWidth = 'w-[24%]';
      }
    }
  }

  // Exact percentage widths to ensure 100% identical rendering across screen preview, print tab, and PDF
  const colWidthPct = {
    particulars: hidePriceColumns 
      ? (showModeOfPayment ? (showActualDel ? '36%' : '42%') : (showActualDel ? '44%' : '50%'))
      : (showModeOfPayment ? (showActualDel ? '26%' : '32%') : (showActualDel ? '30%' : '36%')),
    soh: hidePriceColumns ? (showModeOfPayment ? '6%' : '7%') : '5%',
    qty: hidePriceColumns ? (showModeOfPayment ? '8%' : '9%') : '7%',
    uom: hidePriceColumns ? (showModeOfPayment ? '6%' : '7%') : '5%',
    actualDel: '8%',
    unitCost: '10%',
    total: '10%',
    payment: '14%',
    remarks: hidePriceColumns 
      ? (showModeOfPayment ? (showActualDel ? '22%' : '21%') : (showActualDel ? '25%' : '24%'))
      : (showModeOfPayment ? (showActualDel ? '17%' : '18%') : (showActualDel ? '22%' : '24%'))
  };

  const prePriceColCount = 4 + (showActualDel ? 1 : 0);
  const postPriceColCount = (showModeOfPayment ? 1 : 0) + 1;
  const totalColCount = hidePriceColumns 
    ? (prePriceColCount + (showModeOfPayment ? 1 : 0) + 1)
    : (prePriceColCount + 2 + postPriceColCount);

  // Dimensions: 210mm x 296.5mm ensures 100% full A4 coverage with zero trailing overflow
  const dim = {
    width: '210mm',
    height: isHalfPage ? '144mm' : '296.5mm' // Full A4 vs Half A4
  };

  // Determine rows to render:
  // - Half page: 10 rows
  // - Non-last page (no signatories): 44 rows (fills the whole page down to the bottom)
  // - Last page (has signatories): 32 rows (fills down to signatories)
  const minRows = isHalfPage 
    ? ITEM_LIMIT_HALF_PAGE 
    : isLastPage 
      ? MAX_ITEMS_LAST_PAGE 
      : MAX_ITEMS_INTERMEDIATE_PAGE;

  const emptyRows = Math.max(0, minRows - pageItems.length);
  const rowHeightClass = isHalfPage ? "h-[18px]" : "h-[20px]";

  // Subtotal for current page (only shown when showPrices is true)
  const pageSubtotal = pageItems.reduce((sum, item) => sum + (item.unitPrice || 0), 0);
  // Overall grand total across all items (only shown when showPrices is true)
  const overallGrandTotal = allItems.reduce((sum, item) => sum + (item.unitPrice || 0), 0);

  return (
    <div 
      className={`relative box-border overflow-hidden bg-white text-black voucher-sheet ${isDraft ? 'opacity-60 grayscale' : ''}`}
      style={{
        width: dim.width,
        height: dim.height,
        maxHeight: dim.height,
        backgroundColor: '#ffffff',
        color: '#000000',
        fontFamily: 'Arial, sans-serif',
        paddingTop: isHalfPage ? '1mm' : '3mm',
        paddingRight: '3.5mm',
        paddingBottom: isHalfPage ? '1mm' : '3mm',
        paddingLeft: '3.5mm',
        // Add a cut line at the bottom if it's the first copy AND it's a half-page form
        borderBottom: (!isDraft && isHalfPage) ? '1px dashed #9ca3af' : 'none' 
      }}
    >
      {/* Draft Watermark/Label */}
      {isDraft && (
        <div className="absolute bottom-32 left-1/2 -translate-x-1/2 z-0 pointer-events-none select-none flex flex-col items-center justify-center -rotate-12 w-full text-center">
          <div className="text-8xl font-black text-gray-100 uppercase tracking-widest leading-none">
            DRAFT
          </div>
          <div className="text-base font-bold text-black mt-4 uppercase tracking-wider opacity-80 border-2 border-black px-4 py-2 bg-white/50">
            Please make comments, revisions, and remarks here
          </div>
        </div>
      )}

      {/* Content Container (relative z-10 to sit above watermark) */}
      <div className="relative z-10 h-full flex flex-col">
        {/* Top Header Section */}
        <div className="mb-1 shrink-0">
          
          {/* Top Section: Logo - ID & Page - Title */}
          <div className="flex justify-between items-center mb-1 relative">
             
             {/* Left: Logo */}
             <div className="w-[30%] pl-1 shrink-0">
                <div className="inline-block text-center">
                  <h1 className="text-4xl leading-[0.7]" style={{ color: '#d4af37', fontFamily: 'Vivaldi, "Brush Script MT", "Great Vibes", cursive', textShadow: '0.5px 0.5px 0px rgba(0,0,0,0.1)' }}>
                    Sunlight
                  </h1>
                  <div className="text-[6px] tracking-[0.2em] font-bold text-black uppercase mt-1 w-full text-center" style={{ fontFamily: 'Arial, sans-serif' }}>
                    HOTEL, CORON
                  </div>
                </div>
             </div>

             {/* Center: ID Box */}
             <div className="w-[32%] flex flex-col items-center justify-center shrink-0">
                <div className="bg-yellow-300 border-[2px] border-black px-2 py-1 text-center min-w-[120px] shadow-sm whitespace-nowrap">
                    <span className="font-bold text-base tracking-wider text-black">{data.id}</span>
                </div>
             </div>

             {/* Right: Title */}
             <div className="w-[38%] text-right pr-1 shrink-0">
                <h2 className="text-[13px] sm:text-sm font-bold text-black leading-tight uppercase font-serif tracking-wider">
                  {isWarehouseDoc ? (
                    <>
                      <span className="whitespace-nowrap">WAREHOUSE WITHDRAWAL</span>
                      <br/>
                      <span>FORM</span>
                    </>
                  ) : (
                    <>
                      <span className="whitespace-nowrap">{data.pr_for} REQUISITION</span>
                      <br/>
                      <span>FORM</span>
                    </>
                  )}
                </h2>
                {totalPages > 1 && (
                  <div className="text-[8px] font-bold text-[#800000] tracking-wider mt-0.5">
                    PAGE {pageNumber} OF {totalPages}
                  </div>
                )}
             </div>

          </div>

          {/* Info Fields Row */}
          <div className="flex justify-between items-end gap-6 text-[10px]">
              {/* Left Column Fields */}
              <div className="w-1/2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-1">
                  <span className="font-bold whitespace-nowrap pt-0.5 text-black">DEPARTMENT</span>
                  <div className="border-b border-black font-bold uppercase px-1 truncate text-black">{data.department}</div>
                  
                  <span className="font-bold whitespace-nowrap pt-0.5 text-black">PURPOSE</span>
                  <div className="border-b border-black px-1 truncate text-black">{data.purpose}</div>
              </div>

              {/* Right Column Fields */}
              <div className="w-1/2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-1">
                  <span className="font-bold whitespace-nowrap text-right w-full pt-0.5 text-black">DATE</span>
                  <div className="border-b border-black px-1 text-center text-black">{formatDate(data.date)}</div>
                  
                  <span className="font-bold whitespace-nowrap text-right w-full pt-0.5 text-black">DELIVER ON</span>
                  <div className="border-b border-black px-1 text-center text-black">{formatDate(data.deliverOn)}</div>
              </div>
          </div>
        </div>

        {/* Table Area - flex-1 expands to utilize all vertical space down to the footer/signatories */}
        <div className="border-[1.5px] border-black my-1 flex-1 flex flex-col justify-between overflow-hidden">
           <table className="w-full table-fixed text-[9px] border-collapse h-full">
              <thead>
                 <tr className={`text-center font-bold text-black ${isHalfPage ? 'h-[18px]' : 'h-[21px]'}`}>
                    <th style={{ width: colWidthPct.particulars }} className={`border-r border-black border-b px-1 py-0.5 ${particularsWidth}`}>PARTICULARS</th>
                    <th style={{ width: colWidthPct.soh }} className={`border-r border-black border-b px-0.5 py-0.5 text-center ${sohWidth}`}>SOH</th>
                    <th style={{ width: colWidthPct.qty }} className={`border-r border-black border-b px-0.5 py-0.5 text-center leading-tight ${qtyWidth}`}>QTY<br/>REQUEST</th>
                    <th style={{ width: colWidthPct.uom }} className={`border-r border-black border-b px-0.5 py-0.5 text-center ${uomWidth}`}>UOM</th>
                    {showActualDel && (
                      <th style={{ width: colWidthPct.actualDel }} className={`border-r border-black border-b px-0.5 py-0.5 text-center leading-tight ${actualDelWidth}`}>ACTUAL<br/>DEL.</th>
                    )}
                    {!hidePriceColumns && (
                      <>
                        <th style={{ width: colWidthPct.unitCost }} className={`border-r border-black border-b px-0.5 py-0.5 text-center ${unitCostWidth}`}>UNIT COST</th>
                        <th style={{ width: colWidthPct.total }} className={`border-r border-black border-b px-0.5 py-0.5 text-center ${totalWidth}`}>TOTAL</th>
                      </>
                    )}
                    {showModeOfPayment && (
                      <th style={{ width: colWidthPct.payment }} className={`border-r border-black border-b px-0.5 py-0.5 text-center leading-tight ${paymentWidth}`}>MODE OF PAYMENT</th>
                    )}
                    <th style={{ width: colWidthPct.remarks }} className={`border-b border-black px-1 py-0.5 text-center ${remarksWidth}`}>REMARKS</th>
                 </tr>
              </thead>
              <tbody className="text-black">
                 {pageItems.map((item, idx) => {
                   const remarks = (item.remarks || "").toLowerCase();
                   const isPurchase = remarks.includes('purchase');
                   const isWarehouse = remarks.includes('warehouse');
                   
                   // Remove 'Purchase' and 'Warehouse' from displayed remarks
                   const displayRemarks = (item.remarks || "")
                      .replace(/\[?purchase\]?/gi, '')
                      .replace(/\[?warehouse\]?/gi, '')
                      .trim();

                   return (
                   <tr key={idx} className={rowHeightClass}>
                      <td className="border-r border-black border-b border-gray-400 px-1 font-bold uppercase truncate" title={item.description}>{item.description}</td>
                      <td className="border-r border-black border-b border-gray-400 px-1 text-center font-bold">
                        {(() => {
                          const val = item.soh;
                          if (val !== undefined && val !== null && val !== '') {
                            return String(val);
                          }
                          return settings?.autoZeroSOH ? '0' : '';
                        })()}
                      </td>
                      <td className="border-r border-black border-b border-gray-400 px-1 text-center font-bold">{item.quantity}</td>
                      <td className="border-r border-black border-b border-gray-400 px-1 text-center">{item.uom}</td>
                      {showActualDel && (
                        <td className="border-r border-black border-b border-gray-400 px-1"></td>
                      )}
                      {!hidePriceColumns && (
                        <>
                          <td className="border-r border-black border-b border-gray-400 px-1 text-right">
                              {showPrices && item.quantity > 0 ? (item.unitPrice).toFixed(2) : ''}
                          </td>
                          <td className="border-r border-black border-b border-gray-400 px-1 text-right font-bold">
                              {showPrices ? (item.total || item.quantity * item.unitPrice).toFixed(2) : ''}
                          </td>
                        </>
                      )}
                      {showModeOfPayment && (
                        <td className="border-r border-black border-b border-gray-400 px-1">
                           <div className="flex flex-row items-center gap-2 text-[7px] leading-none pl-1">
                              {isWarehouse || isWarehouseDoc ? (
                                <div className="flex items-center gap-1 font-bold text-black">
                                    <div className="w-1.5 h-1.5 border border-black bg-black"></div> 
                                    WHRSE
                                </div>
                              ) : (
                                <>
                                    <div className="flex items-center gap-1"><div className="w-1.5 h-1.5 border border-black"></div> CASH</div>
                                    <div className="flex items-center gap-1"><div className="w-1.5 h-1.5 border border-black"></div> CREDIT</div>
                                    {!isPurchase && (
                                        <div className="flex items-center gap-1">
                                            <div className="w-1.5 h-1.5 border border-black"></div> 
                                            WHRSE
                                        </div>
                                    )}
                                </>
                              )}
                           </div>
                        </td>
                      )}
                      <td className="border-b border-gray-400 px-1.5 align-middle overflow-hidden" title={displayRemarks}>
                         {displayRemarks ? (
                           <div className={`break-words whitespace-normal text-left font-medium text-black ${getRemarksClass(displayRemarks)}`}>
                             {displayRemarks}
                           </div>
                         ) : null}
                      </td>
                   </tr>
                 )})}

                 {/* Empty rows to maintain uniform physical grid and utilize empty space */}
                 {Array.from({ length: emptyRows }).map((_, idx) => (
                   <tr key={`empty-${idx}`} className={rowHeightClass}>
                      <td className="border-r border-black border-b border-gray-400"></td>
                      <td className="border-r border-black border-b border-gray-400"></td>
                      <td className="border-r border-black border-b border-gray-400"></td>
                      <td className="border-r border-black border-b border-gray-400"></td>
                      {showActualDel && (
                        <td className="border-r border-black border-b border-gray-400"></td>
                      )}
                      {!hidePriceColumns && (
                        <>
                          <td className="border-r border-black border-b border-gray-400"></td>
                          <td className="border-r border-black border-b border-gray-400"></td>
                        </>
                      )}
                      {showModeOfPayment && (
                        <td className="border-r border-black border-b border-gray-400"></td>
                      )}
                      <td className="border-b border-gray-400"></td>
                   </tr>
                 ))}
                 
                 {/* Table Bottom Row: Grand Total on last page, or Subtotal & Continuation Notice on earlier pages */}
                 {hidePriceColumns ? (
                   isLastPage ? (
                     <tr className={`${isHalfPage ? 'h-[18px]' : 'h-[21px]'} font-bold text-[10px]`}>
                         <td className="border-t border-black text-center text-[8.5px] font-bold text-gray-700 bg-gray-100 py-0.5 uppercase tracking-wider" colSpan={totalColCount}>
                            <div className="flex items-center justify-between px-2 w-full text-[8px] font-bold">
                              <span>TOTAL ITEMS REQUESTED: {allItems.length} {totalPages > 1 ? `• PAGE ${pageNumber} OF ${totalPages}` : ''}</span>
                              {isWarehouseDoc && (
                                <span className="font-black text-[7.5px] text-black tracking-normal">
                                  SIGN ON THE REMARKS COLUMN IF THE ITEM HAS BEEN DELIVERED.
                                </span>
                              )}
                            </div>
                         </td>
                     </tr>
                   ) : (
                     <tr className={`${isHalfPage ? 'h-[18px]' : 'h-[21px]'} font-bold text-[10px]`}>
                         <td className="border-t border-black text-center text-[8px] font-bold tracking-wider text-[#800000] bg-gray-50 uppercase py-0.5" colSpan={Math.max(1, totalColCount - 2)}>
                            *** CONTINUED ON PAGE {pageNumber + 1} ***
                         </td>
                         <td className="border-t border-black text-center text-[8px] font-bold text-[#800000]" colSpan={2}>
                            SEE PAGE {pageNumber + 1} &gt;&gt;
                         </td>
                     </tr>
                   )
                 ) : (
                   isLastPage ? (
                     <tr className={`${isHalfPage ? 'h-[18px]' : 'h-[21px]'} font-bold text-[10px]`}>
                         <td className="border-r border-black border-t border-black px-2 text-[7.5px] font-bold" colSpan={prePriceColCount}>
                            <div className="flex items-center justify-between w-full">
                              <span>TOTAL ITEMS: {allItems.length}</span>
                              {isWarehouseDoc && (
                                <span className="font-black text-black">SIGN ON THE REMARKS COLUMN IF THE ITEM HAS BEEN DELIVERED.</span>
                              )}
                            </div>
                         </td>
                         <td className="border-r border-black border-t border-black text-right px-1 bg-gray-200 text-black whitespace-nowrap">GRAND TOTAL</td>
                         <td className="border-r border-black border-t border-black text-right px-1 text-black font-bold">
                            {showPrices && overallGrandTotal > 0 ? overallGrandTotal.toFixed(2) : ""}
                         </td>
                         <td className="border-r border-black border-t border-black text-center text-[8px] text-gray-600 font-semibold" colSpan={postPriceColCount}>
                            {totalPages > 1 ? `(Page ${pageNumber} of ${totalPages})` : ''}
                         </td>
                     </tr>
                   ) : (
                     <tr className={`${isHalfPage ? 'h-[18px]' : 'h-[21px]'} font-bold text-[10px]`}>
                         <td className="border-r border-black border-t border-black text-center text-[8px] font-bold tracking-wider text-[#800000] bg-gray-50 uppercase" colSpan={prePriceColCount}>
                            *** CONTINUED ON PAGE {pageNumber + 1} ***
                         </td>
                         <td className="border-r border-black border-t border-black text-right px-1 bg-gray-200 text-black whitespace-nowrap text-[9px]">
                            SUBTOTAL (PG {pageNumber})
                         </td>
                         <td className="border-r border-black border-t border-black text-right px-1 text-black font-bold">
                            {showPrices && pageSubtotal > 0 ? pageSubtotal.toFixed(2) : ""}
                         </td>
                         <td className="border-r border-black border-t border-black text-center text-[8px] font-bold text-[#800000]" colSpan={postPriceColCount}>
                            SEE PAGE {pageNumber + 1} &gt;&gt;
                         </td>
                     </tr>
                   )
                 )}
              </tbody>
           </table>
        </div>

        {/* Footer / Signatories Section */}
        {isLastPage ? (
          // ONLY the last page has the signatories in 3 rows by 2 columns grid
          <div className="mt-auto text-[9px] font-bold shrink-0 text-black pt-1">
             <div className="grid grid-cols-2 gap-x-8 gap-y-1.5 mb-1">
                {/* Row 1, Left: Prepared By */}
                <div className="flex flex-col items-start">
                   <div className="w-[85%] flex flex-col items-start">
                      <div className="mb-0.5 text-left w-full">PREPARED BY:</div>
                      <div className="border-b border-black w-full mb-0.5 text-center uppercase text-[10px] min-h-[15px]">{data.preparedBy}</div>
                      <div className="text-[8px] text-center w-full">REQUESTOR</div>
                   </div>
                </div>

                {/* Row 1, Right: Received By / Released By */}
                <div className="flex flex-col items-end">
                   <div className="w-[85%] flex flex-col items-start">
                      <div className="mb-0.5 text-left w-full">{isWarehouseDoc ? "RELEASED BY:" : "RECEIVED BY:"}</div>
                      <div className="border-b border-black w-full mb-0.5 text-center uppercase text-[10px] min-h-[15px]">
                        {isWarehouseDoc 
                          ? (data.receivedBy === "JULIUS CORNELIA" ? "" : (data.receivedBy || "")) 
                          : (data.receivedBy || "JULIUS CORNELIA")}
                      </div>
                      <div className="text-[8px] text-center w-full">
                        {isWarehouseDoc ? "PURCHASING DEPARTMENT" : "PURCHASING SUPERVISOR"}
                      </div>
                   </div>
                </div>

                {/* Row 2, Left: Noted By */}
                <div className="flex flex-col items-start">
                   <div className="w-[85%] flex flex-col items-start">
                      <div className="mb-0.5 text-left w-full">NOTED BY:</div>
                      <div className="border-b border-black w-full mb-0.5 text-center uppercase text-[10px] min-h-[15px]">{data.notedBy}</div>
                      <div className="text-[8px] text-center w-full">DEPARTMENT HEAD</div>
                   </div>
                </div>

                {/* Row 2, Right: Reviewed By (Manila Purchasing) or Checked By (Others) */}
                <div className="flex flex-col items-end">
                   <div className="w-[85%] flex flex-col items-start">
                      <div className="mb-0.5 text-left w-full">{isManilaPurchasing ? "REVIEWED BY:" : "CHECKED BY:"}</div>
                      <div className="border-b border-black w-full mb-0.5 text-center uppercase text-[10px] min-h-[15px]">
                        {isManilaPurchasing ? "MA. BERNADETTE ALFARAS" : (data.checkedBy || "HANNAH JOANNA ROMERO")}
                      </div>
                      <div className="text-[8px] text-center w-full">
                        {isManilaPurchasing ? "CORPORATE PURCHASING MANAGER" : "FINANCE SUPERVISOR"}
                      </div>
                   </div>
                </div>

                {/* Row 3: Manila Purchasing (Checked By on Left, Approved By on Right) vs Non-Purchasing Manila / Local (Approved By Centered) */}
                {isManilaPurchasing ? (
                  <>
                    {/* Row 3, Left: Checked By */}
                    <div className="flex flex-col items-start">
                       <div className="w-[85%] flex flex-col items-start">
                          <div className="mb-0.5 text-left w-full">CHECKED BY:</div>
                          <div className="border-b border-black w-full mb-0.5 text-center uppercase text-[10px] min-h-[15px]">{data.checkedBy || "HANNAH JOANNA ROMERO"}</div>
                          <div className="text-[8px] text-center w-full">FINANCE SUPERVISOR</div>
                       </div>
                    </div>

                    {/* Row 3, Right: Approved By */}
                    <div className="flex flex-col items-end">
                       <div className="w-[85%] flex flex-col items-start">
                          <div className="mb-0.5 text-left w-full">APPROVED BY:</div>
                          <div className="border-b border-black w-full mb-0.5 text-center uppercase text-[10px] min-h-[15px]">{data.approvedBy || "ANGELO LIZARES"}</div>
                          <div className="text-[8px] text-center w-full">RESIDENT MANAGER</div>
                       </div>
                    </div>
                  </>
                ) : (
                  <div className="col-span-2 flex justify-center">
                     <div className="w-[42%] flex flex-col items-start">
                        <div className="mb-0.5 text-left w-full">APPROVED BY:</div>
                        <div className="border-b border-black w-full mb-0.5 text-center uppercase text-[10px] min-h-[15px]">{data.approvedBy || "ANGELO LIZARES"}</div>
                        <div className="text-[8px] text-center w-full">RESIDENT MANAGER</div>
                     </div>
                  </div>
                )}
             </div>

             {totalPages > 1 && (
               <div className="text-[7px] text-gray-500 font-normal tracking-wide text-center mt-0.5">
                  Page {pageNumber} of {totalPages} • Final Page
               </div>
             )}
          </div>
        ) : (
          // Non-last page: NO signatories, clean continuation footer bar
          <div className="mt-auto shrink-0 text-black pt-1 pb-0.5">
            <div className="flex justify-between items-center text-[7.5px] font-bold text-gray-600 tracking-wider uppercase px-1 border-t border-gray-300 pt-0.5">
              <span>{data.id}</span>
              <span className="text-[#800000]">Page {pageNumber} of {totalPages} • Continued on next page (Signatures on Page {totalPages})</span>
              <span>{data.department}</span>
            </div>
          </div>
        )}
        
      </div>
    </div>
  );
};

export const PrintableDocument: React.FC<PrintableDocumentProps> = ({ 
  data, 
  secondaryData,
  settings 
}) => {
  const copies = settings?.copies || 1;
  const showDraft = settings?.showDraft ?? true;

  const dataPages = splitItemsIntoPages(data.items);
  const secondaryPages = secondaryData ? splitItemsIntoPages(secondaryData.items) : [];

  const isHalfPage = data.items.length <= ITEM_LIMIT_HALF_PAGE;
  const totalPages = dataPages.length;

  const secondarySettings = settings?.secondarySettings;
  const isSecondaryWarehouse = secondaryData ? (
    secondaryData.id.includes('-WH-') || 
    (secondaryData.pr_for || '').toLowerCase() === 'warehouse' || 
    (secondaryData.type as string) === 'Warehouse Withdrawal Form'
  ) : (
    data.id.includes('-WH-') || 
    (data.pr_for || '').toLowerCase() === 'warehouse' || 
    (data.type as string) === 'Warehouse Withdrawal Form'
  );

  const effectiveSecondarySettings: PrintSettings = {
    copies: 1,
    paperSize: settings?.paperSize || 'A4',
    orientation: settings?.orientation || 'portrait',
    priceDisplay: secondarySettings?.priceDisplay ?? settings?.priceDisplay ?? 'hidden',
    showActualDel: secondarySettings?.showActualDel !== undefined 
      ? secondarySettings.showActualDel 
      : (isSecondaryWarehouse ? true : (settings?.showActualDel ?? false)),
    autoZeroSOH: secondarySettings?.autoZeroSOH ?? settings?.autoZeroSOH ?? false,
  };

  return (
    <div 
      id="printable-area" 
      className="mx-auto print:m-0"
    >
      {Array.from({ length: copies }).map((_, copyIndex) => (
        <React.Fragment key={`copy-${copyIndex}`}>
          {isHalfPage ? (
            // Half-page layout: can pair original + draft or primary + secondary on single sheet
            <div 
              className="page-sheet-container print:m-0 box-border w-[210mm] max-w-[210mm]"
              style={{ 
                pageBreakAfter: copyIndex < copies - 1 ? 'always' : 'auto', 
                breakAfter: copyIndex < copies - 1 ? 'page' : 'auto',
                pageBreakInside: 'avoid',
                breakInside: 'avoid'
              }}
            >
              {/* Primary Receipt (Top Half) */}
              <Receipt 
                data={data} 
                pageNumber={1} 
                totalPages={1} 
                pageItems={dataPages[0] || []} 
                allItems={data.items} 
                isDraft={false} 
                settings={settings}
              />

              {/* Secondary Receipt (Bottom Half) */}
              {secondaryData ? (
                <Receipt 
                  data={secondaryData} 
                  pageNumber={1} 
                  totalPages={1} 
                  pageItems={secondaryPages[0] || secondaryData.items} 
                  allItems={secondaryData.items} 
                  isDraft={secondarySettings?.isDraft ?? false} 
                  settings={effectiveSecondarySettings}
                />
              ) : (
                showDraft && (
                  <Receipt 
                    data={data} 
                    pageNumber={1} 
                    totalPages={1} 
                    pageItems={dataPages[0] || []} 
                    allItems={data.items} 
                    isDraft={true} 
                    settings={effectiveSecondarySettings}
                  />
                )
              )}
            </div>
          ) : (
            // Full-page / Multi-page layout (exceeds 10 items)
            <>
              {/* Original Pages */}
              {dataPages.map((pageItems, pageIdx) => {
                const pageNumber = pageIdx + 1;
                const isLast = !showDraft && pageIdx === totalPages - 1 && copyIndex === copies - 1;
                return (
                  <div 
                    key={`orig-p${pageNumber}-c${copyIndex}`}
                    className="page-sheet-container print:m-0 mb-6 print:mb-0 shadow-2xl print:shadow-none box-border w-[210mm] max-w-[210mm]"
                    style={{ 
                      pageBreakAfter: isLast ? 'auto' : 'always', 
                      breakAfter: isLast ? 'auto' : 'page',
                      pageBreakInside: 'avoid',
                      breakInside: 'avoid'
                    }}
                  >
                    <Receipt 
                      data={data} 
                      pageNumber={pageNumber} 
                      totalPages={totalPages} 
                      pageItems={pageItems} 
                      allItems={data.items} 
                      isDraft={false} 
                      settings={settings}
                    />
                  </div>
                );
              })}

              {/* Draft Pages (if enabled) */}
              {showDraft && dataPages.map((pageItems, pageIdx) => {
                const pageNumber = pageIdx + 1;
                const isLast = pageIdx === totalPages - 1 && copyIndex === copies - 1;
                return (
                  <div 
                    key={`draft-p${pageNumber}-c${copyIndex}`}
                    className="page-sheet-container print:m-0 mb-6 print:mb-0 shadow-2xl print:shadow-none box-border w-[210mm] max-w-[210mm]"
                    style={{ 
                      pageBreakAfter: isLast ? 'auto' : 'always', 
                      breakAfter: isLast ? 'auto' : 'page',
                      pageBreakInside: 'avoid',
                      breakInside: 'avoid'
                    }}
                  >
                    <Receipt 
                      data={data} 
                      pageNumber={pageNumber} 
                      totalPages={totalPages} 
                      pageItems={pageItems} 
                      allItems={data.items} 
                      isDraft={true} 
                      settings={settings}
                    />
                  </div>
                );
              })}
            </>
          )}
        </React.Fragment>
      ))}
    </div>
  );
};

export default PrintableDocument;
