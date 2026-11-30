import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  X, 
  Printer, 
  Eye, 
  Sliders, 
  RefreshCw, 
  Layers, 
  FileText, 
  ZoomIn, 
  ZoomOut, 
  Maximize2,
  Check, 
  ChevronDown,
  FileDown,
  ExternalLink,
  Download,
  AlertCircle
} from 'lucide-react';
import { Requisition, DocumentData, PrintSettings, SecondaryPrintSettings, convertRequisitionToDocumentData, RequestStatus } from '../types';
import PrintableDocument, { ITEM_LIMIT_HALF_PAGE } from './PrintableDocument';
import { 
  hydrateDocumentSOH, 
  markDocumentAsPrinted, 
  executeVoucherPrint, 
  exportVoucherToPdf, 
  openVoucherInNewTab 
} from '../services/printService';
import { toast } from 'sonner';

interface PrintVoucherModalProps {
  requisition: Requisition;
  allRequisitions?: Requisition[];
  departmentHeads?: Record<string, string>;
  onClose: () => void;
  onStatusUpdate?: (id: string, status: RequestStatus, reason?: string) => void;
}

export const PrintVoucherModal: React.FC<PrintVoucherModalProps> = ({
  requisition,
  allRequisitions = [],
  departmentHeads,
  onClose,
  onStatusUpdate
}) => {
  const [docData, setDocData] = useState<DocumentData>(() => 
    convertRequisitionToDocumentData(requisition, departmentHeads)
  );
  
  const [secondaryDocId, setSecondaryDocId] = useState<string | null>(null);
  const [isLoadingSOH, setIsLoadingSOH] = useState(false);
  const [isLoadingSecondarySOH, setIsLoadingSecondarySOH] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [scale, setScale] = useState(0.85);

  const isWarehouse = requisition.id.includes('-WH-') || 
    requisition.prFor === 'Warehouse' || 
    (requisition as any).type === 'Warehouse Withdrawal Form' ||
    docData.pr_for === 'Warehouse';

  const [settings, setSettings] = useState<PrintSettings>({
    copies: 1,
    paperSize: 'A4',
    orientation: 'portrait',
    showDraft: true,
    priceDisplay: 'hidden',
    showActualDel: isWarehouse,
    autoZeroSOH: false
  });

  const previewContainerRef = useRef<HTMLDivElement>(null);
  const isIframe = typeof window !== 'undefined' && window.self !== window.top;

  // Convert secondary requisition if selected
  const secondaryDoc = useMemo<DocumentData | undefined>(() => {
    if (!secondaryDocId) return undefined;
    const found = allRequisitions.find(r => r.id === secondaryDocId);
    return found ? convertRequisitionToDocumentData(found, departmentHeads) : undefined;
  }, [secondaryDocId, allRequisitions, departmentHeads]);

  const [secondaryDocData, setSecondaryDocData] = useState<DocumentData | undefined>(undefined);

  useEffect(() => {
    setSecondaryDocData(secondaryDoc);
  }, [secondaryDoc]);

  const isSecondaryWarehouse = Boolean(
    (secondaryDocData || secondaryDoc) ? (
      (secondaryDocData || secondaryDoc)!.id.includes('-WH-') || 
      (secondaryDocData || secondaryDoc)!.pr_for === 'Warehouse' || 
      ((secondaryDocData || secondaryDoc)!.type as string) === 'Warehouse Withdrawal Form'
    ) : isWarehouse
  );

  const [secondarySettings, setSecondarySettings] = useState<SecondaryPrintSettings>({
    priceDisplay: 'hidden',
    showActualDel: undefined,
    autoZeroSOH: false,
    isDraft: false
  });

  // Automatically update secondary Actual Delivery Column if secondary doc is warehouse
  useEffect(() => {
    if (secondaryDoc) {
      const isSecWH = secondaryDoc.id.includes('-WH-') || 
        secondaryDoc.pr_for === 'Warehouse' || 
        (secondaryDoc.type as string) === 'Warehouse Withdrawal Form';
      setSecondarySettings(s => ({
        ...s,
        showActualDel: isSecWH ? true : s.showActualDel
      }));
    }
  }, [secondaryDoc]);

  // Combined settings passed to PrintableDocument
  const combinedSettings = useMemo<PrintSettings>(() => ({
    ...settings,
    secondaryDocId,
    secondarySettings: {
      ...secondarySettings,
      showActualDel: secondarySettings.showActualDel !== undefined 
        ? secondarySettings.showActualDel 
        : isSecondaryWarehouse
    }
  }), [settings, secondaryDocId, secondarySettings, isSecondaryWarehouse]);

  // Candidates for pairing: other requisitions with <= 10 items
  const pairingCandidates = useMemo(() => {
    return allRequisitions.filter(r => 
      r.id !== requisition.id && 
      (r.items || []).length <= ITEM_LIMIT_HALF_PAGE
    );
  }, [allRequisitions, requisition.id]);

  const isHalfPage = docData.items.length <= ITEM_LIMIT_HALF_PAGE;

  const handleRefreshSecondarySOH = async () => {
    const target = secondaryDocData || secondaryDoc;
    if (!target) return;
    setIsLoadingSecondarySOH(true);
    try {
      const hydrated = await hydrateDocumentSOH(target);
      setSecondaryDocData(hydrated);
      toast.success(`Stock on Hand (SOH) synchronized for ${target.id}`);
    } catch (e) {
      toast.error("Failed to update 2nd PR SOH");
    } finally {
      setIsLoadingSecondarySOH(false);
    }
  };

  // Auto-scale to fit container on load or resize
  useEffect(() => {
    const handleFitScale = () => {
      if (previewContainerRef.current) {
        const containerWidth = previewContainerRef.current.clientWidth - 48;
        const targetWidth = 210 * 3.7795; // 210mm in pixels (~794px)
        if (containerWidth < targetWidth) {
          setScale(Math.max(0.4, Number(((containerWidth / targetWidth) * 0.96).toFixed(2))));
        } else {
          setScale(0.88);
        }
      }
    };
    handleFitScale();
    window.addEventListener('resize', handleFitScale);
    return () => window.removeEventListener('resize', handleFitScale);
  }, []);

  // Fetch real-time SOH
  const handleRefreshSOH = async () => {
    setIsLoadingSOH(true);
    try {
      const hydrated = await hydrateDocumentSOH(docData);
      setDocData(hydrated);
      toast.success("Stock on Hand (SOH) synchronized");
    } catch (e) {
      toast.error("Failed to update SOH");
    } finally {
      setIsLoadingSOH(false);
    }
  };

  // Trigger Print
  const handlePrint = async () => {
    markDocumentAsPrinted(requisition.id);
    if (secondaryDocId) {
      markDocumentAsPrinted(secondaryDocId);
    }

    if (onStatusUpdate && requisition.status === 'Pending') {
      onStatusUpdate(requisition.id, 'For signing', 'Printed official voucher for signing');
    }

    try {
      const opened = openVoucherInNewTab('printable-area');
      if (!opened) {
        toast.info("Popup blocked. Exporting PDF voucher instead...");
        await handleExportPdf();
      } else {
        toast.success("Voucher opened in print window");
      }
    } catch (err) {
      console.warn("Print error:", err);
      toast.info("Browser print restricted, generating PDF voucher instead...");
      await handleExportPdf();
    }
  };

  // Download PDF
  const handleExportPdf = async () => {
    setIsExportingPdf(true);
    try {
      markDocumentAsPrinted(requisition.id);
      if (secondaryDocId) {
        markDocumentAsPrinted(secondaryDocId);
      }

      if (onStatusUpdate && requisition.status === 'Pending') {
        onStatusUpdate(requisition.id, 'For signing', 'Exported official voucher PDF for signing');
      }

      toast.info("Generating crisp A4 PDF voucher...");
      const filePrefix = docData.id.includes('-WH-') ? 'Warehouse_Withdrawal_' : 'Requisition_';
      const success = await exportVoucherToPdf(`${filePrefix}${docData.id}`, 'printable-area');
      if (success) {
        toast.success("Voucher PDF downloaded successfully!");
      } else {
        toast.error("PDF generation failed, opening print window instead");
        openVoucherInNewTab('printable-area');
      }
    } catch (e) {
      console.error("Export PDF error:", e);
      toast.error("Failed to export PDF");
    } finally {
      setIsExportingPdf(false);
    }
  };

  // Open in New Tab
  const handleOpenInNewTab = () => {
    const success = openVoucherInNewTab('printable-area');
    if (!success) {
      toast.error("Pop-up blocked. Please enable pop-ups or use 'Download PDF'.");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-stone-900 border border-stone-800 text-stone-100 rounded-2xl shadow-2xl flex flex-col w-full max-w-6xl h-[94vh] overflow-hidden">
        
        {/* Top Header Bar */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-stone-800 bg-stone-950/90">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center">
              <Printer size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-bold text-sm sm:text-base text-white tracking-wide">
                  {docData.id.includes('-WH-') ? 'Warehouse Withdrawal Print Preview' : 'Official Voucher Print Preview'}
                </h2>
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold uppercase tracking-[0.08em] bg-amber-400/20 text-amber-300 border border-amber-400/30">
                  {docData.id}
                </span>
                {docData.id.includes('-WH-') ? (
                  <span className="hidden sm:inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-blue-500/20 text-blue-300 border border-blue-500/30">
                    Warehouse Withdrawal
                  </span>
                ) : (
                  isHalfPage && (
                    <span className="hidden sm:inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                      Half-A4 Calibrated
                    </span>
                  )
                )}
              </div>
              <p className="text-[11px] text-stone-400">
                {docData.department} • {docData.items.length} items • {docData.id.includes('-WH-') ? 'Warehouse Withdrawal Form' : 'Standard A4 Official Layout'}
              </p>
            </div>
          </div>

          {/* Quick Actions in Header */}
          <div className="flex items-center gap-2">
            
            {/* Download PDF button */}
            <button
              onClick={handleExportPdf}
              disabled={isExportingPdf}
              className="px-3.5 py-2 bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 font-bold rounded-xl text-xs flex items-center gap-1.5 transition-all cursor-pointer shadow-sm disabled:opacity-50"
              title="Download high-resolution official A4 PDF document"
            >
              <Download size={14} className={isExportingPdf ? 'animate-spin text-amber-400' : 'text-amber-400'} />
              <span className="hidden sm:inline">{isExportingPdf ? 'Exporting...' : 'Download PDF'}</span>
            </button>

            {/* Print Voucher button */}
            <button
              onClick={handlePrint}
              disabled={isPrinting}
              className="px-4 py-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-stone-950 font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-lg shadow-amber-500/20 transition-all cursor-pointer disabled:opacity-50"
              title="Trigger printer dialog"
            >
              <Printer size={15} />
              <span>{isPrinting ? 'Printing...' : 'Print Voucher'}</span>
            </button>

            {/* Open in new tab fallback */}
            <button
              onClick={handleOpenInNewTab}
              className="p-2 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 transition-colors cursor-pointer hidden md:flex"
              title="Open and print in a clean standalone window"
            >
              <ExternalLink size={16} />
            </button>

            {/* Close Button */}
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 transition-colors cursor-pointer"
              aria-label="Close modal"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Content Body: Sidebar Settings + Centered Canvas */}
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden min-h-0">
          
          {/* Settings Control Panel */}
          <div className="w-full md:w-80 border-b md:border-b-0 md:border-r border-stone-800 bg-stone-950/60 p-4 overflow-y-auto space-y-5 shrink-0 text-xs">
            
            {/* 1st Half Page (Primary Voucher) */}
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-1 border-b border-stone-800">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-400"></span>
                  {isHalfPage ? '1st Half Page (Primary)' : 'Document Options'}
                </span>
                <span className="text-[10px] text-stone-400 font-mono font-bold">
                  {docData.id}
                </span>
              </div>

              {/* Price Visibility */}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1.5">
                  Pricing Format
                </label>
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-stone-900 rounded-xl border border-stone-800">
                  <button
                    type="button"
                    onClick={() => setSettings(s => ({ ...s, priceDisplay: 'hidden' }))}
                    className={`py-1.5 px-2 rounded-lg font-medium text-center transition-all ${
                      settings.priceDisplay === 'hidden'
                        ? 'bg-amber-500 text-stone-950 font-bold shadow'
                        : 'text-stone-400 hover:text-white'
                    }`}
                  >
                    Hidden
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettings(s => ({ ...s, priceDisplay: 'blank' }))}
                    className={`py-1.5 px-2 rounded-lg font-medium text-center transition-all ${
                      settings.priceDisplay === 'blank'
                        ? 'bg-amber-500 text-stone-950 font-bold shadow'
                        : 'text-stone-400 hover:text-white'
                    }`}
                  >
                    Blank
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettings(s => ({ ...s, priceDisplay: 'show' }))}
                    className={`py-1.5 px-2 rounded-lg font-medium text-center transition-all ${
                      settings.priceDisplay === 'show'
                        ? 'bg-amber-500 text-stone-950 font-bold shadow'
                        : 'text-stone-400 hover:text-white'
                    }`}
                  >
                    Show
                  </button>
                </div>
                <p className="text-[10px] text-stone-500 mt-1">
                  {settings.priceDisplay === 'hidden' && 'Columns hidden for standard operational request.'}
                  {settings.priceDisplay === 'blank' && 'Empty columns printed for manual handwritten prices.'}
                  {settings.priceDisplay === 'show' && 'Estimated costs & totals printed directly.'}
                </p>
              </div>

              {/* Toggle Switches */}
              <div className="space-y-3 pt-1 border-t border-stone-800/80">
                
                {/* Draft Watermark Toggle (when not paired with another PR) */}
                {!secondaryDocId && (
                  <label className="flex items-center justify-between cursor-pointer group">
                    <span className="text-stone-300 font-medium">Include Draft Copy</span>
                    <input
                      type="checkbox"
                      checked={settings.showDraft ?? true}
                      onChange={(e) => setSettings(s => ({ ...s, showDraft: e.target.checked }))}
                      className="w-4 h-4 rounded text-amber-500 bg-stone-900 border-stone-700 focus:ring-0 cursor-pointer accent-amber-500"
                    />
                  </label>
                )}

                {/* Actual Delivery Column Toggle */}
                <label className="flex items-center justify-between cursor-pointer group">
                  <div className="flex items-center gap-2">
                    <span className="text-stone-300 font-medium">Actual Delivery Column</span>
                    {isWarehouse && (
                      <span className="text-[10px] bg-amber-500/20 text-amber-400 border border-amber-500/30 px-1.5 py-0.5 rounded font-bold uppercase tracking-wider">
                        Auto (WH)
                      </span>
                    )}
                  </div>
                  <input
                    type="checkbox"
                    checked={isWarehouse ? true : (settings.showActualDel ?? false)}
                    disabled={isWarehouse}
                    onChange={(e) => setSettings(s => ({ ...s, showActualDel: e.target.checked }))}
                    className="w-4 h-4 rounded text-amber-500 bg-stone-900 border-stone-700 focus:ring-0 cursor-pointer accent-amber-500 disabled:opacity-75"
                  />
                </label>

                {/* Auto-0 Blank SOH Toggle */}
                <label className="flex items-center justify-between cursor-pointer group">
                  <span className="text-stone-300 font-medium">Auto-0 Blank SOH</span>
                  <input
                    type="checkbox"
                    checked={settings.autoZeroSOH ?? false}
                    onChange={(e) => setSettings(s => ({ ...s, autoZeroSOH: e.target.checked }))}
                    className="w-4 h-4 rounded text-amber-500 bg-stone-900 border-stone-700 focus:ring-0 cursor-pointer accent-amber-500"
                  />
                </label>

                {/* Number of Copies */}
                <div className="flex items-center justify-between pt-1">
                  <span className="text-stone-300 font-medium">Copies</span>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3].map(c => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setSettings(s => ({ ...s, copies: c }))}
                        className={`w-7 h-7 rounded-lg text-xs font-bold transition-all ${
                          settings.copies === c
                            ? 'bg-amber-500 text-stone-950'
                            : 'bg-stone-900 text-stone-400 hover:text-white border border-stone-800'
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* SOH Live Sync Button */}
              <div className="pt-2 border-t border-stone-800/80">
                <button
                  type="button"
                  onClick={handleRefreshSOH}
                  disabled={isLoadingSOH}
                  className="w-full py-2 px-3 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 font-medium flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw size={13} className={isLoadingSOH ? 'animate-spin text-amber-400' : ''} />
                  <span>{isLoadingSOH ? 'Syncing SOH...' : 'Refresh SOH from Turso'}</span>
                </button>
              </div>
            </div>

            {/* 2nd Half-Page Options (Applicable for Half-Page documents) */}
            {isHalfPage && (
              <div className="pt-3 border-t border-stone-800/90 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-sky-400 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-sky-400"></span>
                    2nd Half Page Options
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-wider bg-sky-500/20 text-sky-300 border border-sky-500/30 px-1.5 py-0.5 rounded">
                    Applicable (Half-A4)
                  </span>
                </div>

                {/* Pairing Dropdown */}
                {pairingCandidates.length > 0 && (
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1">
                      Pair with 2nd Half-Page PR
                    </label>
                    <p className="text-[10px] text-stone-400 mb-1.5">
                      Pair two requests onto a single A4 sheet to reduce paper usage.
                    </p>
                    <select
                      value={secondaryDocId || ''}
                      onChange={(e) => setSecondaryDocId(e.target.value || null)}
                      className="w-full bg-stone-900 border border-stone-800 rounded-xl px-2.5 py-2 text-stone-200 text-xs focus:outline-none focus:border-sky-500"
                    >
                      <option value="">None (Single PR or Draft Pair)</option>
                      {pairingCandidates.map(c => (
                        <option key={c.id} value={c.id}>
                          {c.id} - {c.department} ({c.items?.length || 0} items)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Options Panel for 2nd Half Page */}
                <div className="p-3 bg-stone-900/85 rounded-xl border border-stone-800 space-y-3">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-stone-300 font-semibold truncate max-w-[170px]" title={secondaryDoc ? secondaryDoc.id : 'Draft Copy (2nd Half)'}>
                      {secondaryDoc ? secondaryDoc.id : 'Draft Copy (2nd Half)'}
                    </span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold uppercase border ${
                      isSecondaryWarehouse 
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/30' 
                        : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                    }`}>
                      {isSecondaryWarehouse ? 'Warehouse' : 'Purchase'}
                    </span>
                  </div>

                  {/* Pricing Format (2nd Half) */}
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1.5">
                      Pricing Format
                    </label>
                    <div className="grid grid-cols-3 gap-1.5 p-1 bg-stone-950 rounded-xl border border-stone-800">
                      {(['hidden', 'blank', 'show'] as const).map(mode => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setSecondarySettings(s => ({ ...s, priceDisplay: mode }))}
                          className={`py-1.5 px-2 rounded-lg font-medium text-center capitalize transition-all ${
                            (secondarySettings.priceDisplay ?? settings.priceDisplay) === mode
                              ? 'bg-sky-500 text-stone-950 font-bold shadow'
                              : 'text-stone-400 hover:text-white'
                          }`}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Actual Delivery Column Toggle (2nd Half) */}
                  <label className="flex items-center justify-between cursor-pointer group">
                    <div className="flex items-center gap-1.5">
                      <span className="text-stone-300 font-medium">Actual Delivery Column</span>
                      {isSecondaryWarehouse && (
                        <span className="text-[10px] bg-sky-500/20 text-sky-400 border border-sky-500/30 px-1.5 py-0.5 rounded font-bold uppercase tracking-wider">
                          Auto (WH)
                        </span>
                      )}
                    </div>
                    <input
                      type="checkbox"
                      checked={isSecondaryWarehouse ? true : (secondarySettings.showActualDel ?? false)}
                      disabled={isSecondaryWarehouse}
                      onChange={(e) => setSecondarySettings(s => ({ ...s, showActualDel: e.target.checked }))}
                      className="w-4 h-4 rounded text-sky-500 bg-stone-900 border-stone-700 focus:ring-0 cursor-pointer accent-sky-500 disabled:opacity-75"
                    />
                  </label>

                  {/* Auto-0 Blank SOH (2nd Half) */}
                  <label className="flex items-center justify-between cursor-pointer group">
                    <span className="text-stone-300 font-medium">Auto-0 Blank SOH</span>
                    <input
                      type="checkbox"
                      checked={secondarySettings.autoZeroSOH ?? false}
                      onChange={(e) => setSecondarySettings(s => ({ ...s, autoZeroSOH: e.target.checked }))}
                      className="w-4 h-4 rounded text-sky-500 bg-stone-900 border-stone-700 focus:ring-0 cursor-pointer accent-sky-500"
                    />
                  </label>

                  {/* Print 2nd PR as Draft (if paired with another PR) */}
                  {secondaryDoc && (
                    <label className="flex items-center justify-between cursor-pointer group pt-1 border-t border-stone-800/60">
                      <span className="text-stone-300 font-medium">Include Draft Copy</span>
                      <input
                        type="checkbox"
                        checked={secondarySettings.isDraft ?? false}
                        onChange={(e) => setSecondarySettings(s => ({ ...s, isDraft: e.target.checked }))}
                        className="w-4 h-4 rounded text-sky-500 bg-stone-900 border-stone-700 focus:ring-0 cursor-pointer accent-sky-500"
                      />
                    </label>
                  )}

                  {/* Refresh SOH for 2nd PR */}
                  {secondaryDoc && (
                    <button
                      type="button"
                      onClick={handleRefreshSecondarySOH}
                      disabled={isLoadingSecondarySOH}
                      className="w-full py-1.5 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 text-[10px]"
                    >
                      <RefreshCw size={11} className={isLoadingSecondarySOH ? 'animate-spin text-sky-400' : ''} />
                      <span>{isLoadingSecondarySOH ? 'Syncing SOH...' : `Refresh SOH for ${secondaryDoc.id}`}</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Direct Actions in Sidebar */}
            <div className="pt-3 border-t border-stone-800/80 space-y-2">
              <button
                type="button"
                onClick={handleExportPdf}
                disabled={isExportingPdf}
                className="w-full py-2.5 px-3 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-300 font-bold flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <FileDown size={14} />
                <span>Save Voucher as PDF</span>
              </button>

              <button
                type="button"
                onClick={handleOpenInNewTab}
                className="w-full py-2 px-3 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-200 font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer text-[11px]"
              >
                <ExternalLink size={12} />
                <span>Open in Standalone Tab</span>
              </button>
            </div>

            {/* Document Info Summary */}
            <div className="pt-3 border-t border-stone-800/80 space-y-1 text-[11px] text-stone-400">
              <div className="flex justify-between">
                <span>Signatories:</span>
                <span className="text-stone-300 font-semibold">5 Official Roles</span>
              </div>
              <div className="flex justify-between">
                <span>Paper Calibration:</span>
                <span className="text-stone-300 font-semibold">{isHalfPage ? '144mm (Half A4)' : '296.5mm (A4)'}</span>
              </div>
              <div className="flex justify-between">
                <span>Resident Manager:</span>
                <span className="text-stone-300 font-semibold">ANGELO LIZARES</span>
              </div>
            </div>

          </div>

          {/* Main Interactive Preview Container */}
          <div 
            ref={previewContainerRef}
            className="flex-1 bg-stone-950 flex flex-col items-center justify-start p-4 sm:p-6 overflow-y-auto relative"
          >
            {/* Zoom Floating Toolbar */}
            <div className="sticky top-2 z-20 flex items-center gap-1.5 px-3 py-1.5 bg-stone-900/90 backdrop-blur-md rounded-full border border-stone-800 shadow-xl mb-4">
              <button
                type="button"
                onClick={() => setScale(s => Math.max(0.4, Number((s - 0.1).toFixed(2))))}
                className="p-1 rounded-full text-stone-400 hover:text-white hover:bg-stone-800 transition-colors"
                title="Zoom Out"
              >
                <ZoomOut size={14} />
              </button>
              <span className="text-[11px] font-mono font-bold text-stone-300 w-12 text-center">
                {Math.round(scale * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setScale(s => Math.min(1.5, Number((s + 0.1).toFixed(2))))}
                className="p-1 rounded-full text-stone-400 hover:text-white hover:bg-stone-800 transition-colors"
                title="Zoom In"
              >
                <ZoomIn size={14} />
              </button>
              <div className="w-[1px] h-3 bg-stone-700 mx-1"></div>
              <button
                type="button"
                onClick={() => setScale(1)}
                className="px-2 py-0.5 rounded text-[10px] font-semibold text-stone-300 hover:text-white hover:bg-stone-800"
              >
                100%
              </button>
            </div>

            {/* Printable Document Scaled Wrapper */}
            <div 
              style={{ 
                transform: `scale(${scale})`, 
                transformOrigin: 'top center',
                transition: 'transform 0.15s ease-out'
              }}
              className="shadow-2xl print:shadow-none voucher-scale-container"
            >
              <PrintableDocument
                data={docData}
                secondaryData={secondaryDocData || secondaryDoc}
                settings={combinedSettings}
              />
            </div>
          </div>

        </div>

      </div>
    </div>
  );
};

export default PrintVoucherModal;
