import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  Printer, 
  Search, 
  RefreshCw, 
  CheckCircle2, 
  Clock, 
  Layers, 
  FileText, 
  ZoomIn, 
  ZoomOut, 
  Sliders, 
  Filter, 
  Check, 
  Tag, 
  Calendar, 
  User, 
  MapPin, 
  ChevronRight,
  Sparkles,
  Download,
  ExternalLink,
  FileDown
} from 'lucide-react';
import { Requisition, DocumentData, PrintSettings, SecondaryPrintSettings, convertRequisitionToDocumentData, RequestStatus, Department } from '../types';
import PrintableDocument, { ITEM_LIMIT_HALF_PAGE } from './PrintableDocument';
import { 
  hydrateDocumentSOH, 
  getProcessedDocIds, 
  markDocumentAsPrinted,
  executeVoucherPrint,
  exportVoucherToPdf,
  openVoucherInNewTab
} from '../services/printService';
import { toast } from 'sonner';

interface PRPrintStudioProps {
  requisitions: Requisition[];
  departmentHeads?: Record<string, string>;
  defaultDept?: Department | null;
  onStatusUpdate: (id: string, status: RequestStatus, reason?: string) => void;
  onRefreshRequisitions?: () => void;
}

export const PRPrintStudio: React.FC<PRPrintStudioProps> = ({
  requisitions,
  departmentHeads,
  defaultDept,
  onStatusUpdate,
  onRefreshRequisitions
}) => {
  const [selectedReqId, setSelectedReqId] = useState<string | null>(() => {
    return requisitions.length > 0 ? requisitions[0].id : null;
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<'All' | 'Pending' | 'For signing' | 'Manila' | 'Local' | 'Warehouse'>('All');
  const [scale, setScale] = useState(0.85);
  const [secondaryDocId, setSecondaryDocId] = useState<string | null>(null);
  const [isLoadingSOH, setIsLoadingSOH] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [processedIds, setProcessedIds] = useState<Set<string>>(() => getProcessedDocIds());

  // Cached hydrated document data to preserve fetched SOH
  const [hydratedDocs, setHydratedDocs] = useState<Record<string, DocumentData>>({});

  const [settings, setSettings] = useState<PrintSettings>({
    copies: 1,
    paperSize: 'A4',
    orientation: 'portrait',
    showDraft: true,
    priceDisplay: 'hidden',
    showActualDel: false
  });

  const previewContainerRef = useRef<HTMLDivElement>(null);

  // If selected document was removed or none selected, pick first valid
  useEffect(() => {
    if ((!selectedReqId || !requisitions.find(r => r.id === selectedReqId)) && requisitions.length > 0) {
      setSelectedReqId(requisitions[0].id);
    }
  }, [requisitions, selectedReqId]);

  // Selected Requisition
  const currentReq = useMemo(() => {
    return requisitions.find(r => r.id === selectedReqId) || requisitions[0] || null;
  }, [requisitions, selectedReqId]);

  // Primary DocumentData
  const primaryDoc = useMemo<DocumentData | null>(() => {
    if (!currentReq) return null;
    if (hydratedDocs[currentReq.id]) {
      return hydratedDocs[currentReq.id];
    }
    return convertRequisitionToDocumentData(currentReq, departmentHeads);
  }, [currentReq, hydratedDocs, departmentHeads]);

  const isWarehouseDoc = Boolean(
    currentReq && (
      currentReq.id.includes('-WH-') || 
      currentReq.prFor === 'Warehouse' || 
      (currentReq as any).type === 'Warehouse Withdrawal Form' ||
      primaryDoc?.pr_for === 'Warehouse'
    )
  );

  // Secondary DocumentData for Half-Page pairing
  const secondaryDoc = useMemo<DocumentData | undefined>(() => {
    if (!secondaryDocId) return undefined;
    const found = requisitions.find(r => r.id === secondaryDocId);
    if (!found) return undefined;
    if (hydratedDocs[found.id]) return hydratedDocs[found.id];
    return convertRequisitionToDocumentData(found, departmentHeads);
  }, [secondaryDocId, requisitions, hydratedDocs, departmentHeads]);

  const [secondarySettings, setSecondarySettings] = useState<SecondaryPrintSettings>({
    priceDisplay: 'hidden',
    showActualDel: undefined,
    autoZeroSOH: false,
    isDraft: false
  });

  const isSecondaryWarehouse = Boolean(
    secondaryDoc ? (
      secondaryDoc.id.includes('-WH-') || 
      secondaryDoc.pr_for === 'Warehouse' || 
      (secondaryDoc.type as string) === 'Warehouse Withdrawal Form'
    ) : isWarehouseDoc
  );

  const combinedStudioSettings = useMemo<PrintSettings>(() => ({
    ...settings,
    secondaryDocId,
    secondarySettings: {
      ...secondarySettings,
      showActualDel: secondarySettings.showActualDel !== undefined 
        ? secondarySettings.showActualDel 
        : isSecondaryWarehouse
    }
  }), [settings, secondaryDocId, secondarySettings, isSecondaryWarehouse]);

  // Filtered requisitions list
  const filteredRequisitions = useMemo(() => {
    let list = [...requisitions];

    // Filter tab
    if (filterTab === 'Pending') {
      list = list.filter(r => r.status === 'Pending');
    } else if (filterTab === 'For signing') {
      list = list.filter(r => r.status === 'For signing');
    } else if (filterTab === 'Warehouse') {
      list = list.filter(r => r.id.includes('-WH-'));
    } else if (filterTab === 'Manila') {
      list = list.filter(r => (r.prFor || (r.id.includes('MNL') ? 'Manila' : 'Local')) === 'Manila');
    } else if (filterTab === 'Local') {
      list = list.filter(r => !r.id.includes('-WH-') && (r.prFor || (r.id.includes('MNL') ? 'Manila' : 'Local')) === 'Local');
    }

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(r => 
        r.id.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q) ||
        r.requester.toLowerCase().includes(q) ||
        (r.description && r.description.toLowerCase().includes(q)) ||
        (r.items || []).some(item => item.name.toLowerCase().includes(q))
      );
    }

    return list;
  }, [requisitions, filterTab, searchQuery]);

  // Candidates for pairing: other requisitions with <= 10 items
  const pairingCandidates = useMemo(() => {
    if (!currentReq) return [];
    return requisitions.filter(r => 
      r.id !== currentReq.id && 
      (r.items || []).length <= ITEM_LIMIT_HALF_PAGE
    );
  }, [requisitions, currentReq]);

  const isHalfPage = primaryDoc ? primaryDoc.items.length <= ITEM_LIMIT_HALF_PAGE : false;

  // Auto-scale to fit preview canvas on resize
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
  }, [selectedReqId]);

  // Refresh SOH for current document
  const handleRefreshSOH = async () => {
    if (!primaryDoc || !currentReq) return;
    setIsLoadingSOH(true);
    try {
      const hydrated = await hydrateDocumentSOH(primaryDoc);
      setHydratedDocs(prev => ({ ...prev, [currentReq.id]: hydrated }));
      toast.success(`SOH synchronized for ${currentReq.id}`);
    } catch (e) {
      toast.error("Failed to update SOH");
    } finally {
      setIsLoadingSOH(false);
    }
  };

  // Trigger Print
  const handlePrint = async () => {
    if (!currentReq) return;

    markDocumentAsPrinted(currentReq.id);
    if (secondaryDocId) {
      markDocumentAsPrinted(secondaryDocId);
    }
    setProcessedIds(getProcessedDocIds());

    if (currentReq.status === 'Pending') {
      onStatusUpdate(currentReq.id, 'For signing', 'Printed official voucher for signing');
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
    if (!currentReq || !primaryDoc) return;
    setIsExportingPdf(true);
    try {
      markDocumentAsPrinted(currentReq.id);
      if (secondaryDocId) {
        markDocumentAsPrinted(secondaryDocId);
      }
      setProcessedIds(getProcessedDocIds());

      if (currentReq.status === 'Pending') {
        onStatusUpdate(currentReq.id, 'For signing', 'Exported official voucher PDF for signing');
      }

      toast.info("Generating crisp A4 PDF voucher...");
      const filePrefix = primaryDoc.id.includes('-WH-') ? 'Warehouse_Withdrawal_' : 'Requisition_';
      const success = await exportVoucherToPdf(`${filePrefix}${primaryDoc.id}`, 'printable-area');
      if (success) {
        toast.success("Voucher PDF downloaded successfully!");
      } else {
        toast.error("PDF generation failed, opening clean print window instead");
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
      toast.error("Pop-up was blocked. Please enable pop-ups or use 'Download PDF'.");
    }
  };

  return (
    <div className="flex flex-col lg:flex-row h-full min-h-[calc(100vh-5rem)] bg-stone-900 text-stone-100 rounded-2xl border border-stone-800/80 overflow-hidden shadow-2xl">
      
      {/* ============================================================ */}
      {/* LEFT SIDEBAR: Requisition Queue & Selector */}
      {/* ============================================================ */}
      <div className="w-full lg:w-80 xl:w-96 flex flex-col border-b lg:border-b-0 lg:border-r border-stone-800 bg-stone-950/70 shrink-0">
        
        {/* Header Title & Sync */}
        <div className="p-4 border-b border-stone-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center">
              <Printer size={16} />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white tracking-wide">PR Print Studio</h2>
              <p className="text-[10px] text-stone-400">Official Hotel Voucher Station</p>
            </div>
          </div>
          {onRefreshRequisitions && (
            <button
              onClick={onRefreshRequisitions}
              className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800 transition-colors"
              title="Refresh queue"
            >
              <RefreshCw size={14} />
            </button>
          )}
        </div>

        {/* Search Bar */}
        <div className="p-3 border-b border-stone-800/80">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search serial, dept, requester..."
              className="w-full pl-9 pr-3 py-1.5 bg-stone-900 border border-stone-800 rounded-xl text-xs text-stone-200 placeholder-stone-500 focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-1 p-2 border-b border-stone-800/80 overflow-x-auto text-[11px] font-medium no-scrollbar">
          {(['All', 'Pending', 'For signing', 'Manila', 'Local', 'Warehouse'] as const).map(tab => (
            <button
              key={tab}
              onClick={() => setFilterTab(tab)}
              className={`px-2.5 py-1 rounded-lg transition-all whitespace-nowrap ${
                filterTab === tab
                  ? 'bg-amber-500 text-stone-950 font-bold'
                  : 'text-stone-400 hover:text-white hover:bg-stone-800/50'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {/* Document Queue List */}
        <div className="flex-1 overflow-y-auto divide-y divide-stone-800/40">
          {filteredRequisitions.length === 0 ? (
            <div className="p-8 text-center text-stone-500 text-xs">
              No requisitions match your criteria.
            </div>
          ) : (
            filteredRequisitions.map((req) => {
              const isSelected = req.id === selectedReqId;
              const isPrinted = processedIds.has(req.id);
              const itemCount = req.items?.length || 0;
              const isReqHalf = itemCount <= ITEM_LIMIT_HALF_PAGE;
              const isManila = (req.prFor || (req.id.includes('MNL') ? 'Manila' : 'Local')) === 'Manila';
              const isWarehouseReq = req.id.includes('-WH-');

              return (
                <button
                  key={req.id}
                  onClick={() => {
                    setSelectedReqId(req.id);
                    if (secondaryDocId === req.id) setSecondaryDocId(null);
                  }}
                  className={`w-full text-left p-3.5 transition-all flex items-start justify-between gap-3 group ${
                    isSelected
                      ? 'bg-amber-500/10 border-l-4 border-amber-500'
                      : 'hover:bg-stone-900/60'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`font-mono text-xs font-bold ${isSelected ? 'text-amber-400' : 'text-stone-200'}`}>
                        {req.id}
                      </span>
                      {isWarehouseReq && (
                        <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                          WH
                        </span>
                      )}
                      {isPrinted && (
                        <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                          <Check size={9} /> Printed
                        </span>
                      )}
                      {isReqHalf && (
                        <span className="px-1.5 py-0.2 rounded text-[10px] font-medium bg-stone-800 text-stone-400">
                          Half-A4
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-[11px] text-stone-400">
                      <span className="font-semibold text-stone-300 truncate">{req.department}</span>
                      <span>•</span>
                      <span>{itemCount} items</span>
                    </div>

                    <div className="text-[10px] text-stone-500 truncate">
                      {req.requester} • {req.date}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                      (req.status === 'Completed' || (req.status as string) === 'Approved') ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' :
                      req.status === 'For signing' ? 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/20' :
                      req.status === 'In Progress' ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20' :
                      'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                    }`}>
                      {req.status}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>

      </div>

      {/* ============================================================ */}
      {/* RIGHT MAIN WORKSTATION: Interactive Preview + Quick Controls */}
      {/* ============================================================ */}
      <div className="flex-1 flex flex-col overflow-hidden bg-stone-950">
        
        {/* Top Action Bar */}
        <div className="px-5 py-3.5 border-b border-stone-800 flex flex-wrap items-center justify-between gap-3 bg-stone-900/85">
          
          <div className="flex items-center gap-3">
            {primaryDoc ? (
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-white tracking-wide">
                    {primaryDoc.id}
                  </h3>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-400/20 text-amber-300 border border-amber-400/30 uppercase">
                    {primaryDoc.department}
                  </span>
                  <span className="text-[10px] font-semibold text-stone-400">
                    ({primaryDoc.items.length} items)
                  </span>
                </div>
                <p className="text-[11px] text-stone-400 mt-0.5">
                  Requested by <strong className="text-stone-200">{primaryDoc.preparedBy}</strong> on {primaryDoc.date}
                </p>
              </div>
            ) : (
              <span className="text-stone-400 text-sm">Select a requisition from the queue</span>
            )}
          </div>

          {/* Quick Settings & Big Print Action */}
          <div className="flex items-center gap-2">
            
            {/* SOH Live Sync Button */}
            <button
              onClick={handleRefreshSOH}
              disabled={isLoadingSOH || !primaryDoc}
              className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 font-medium text-xs flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
              title="Query Turso database for live Stock on Hand"
            >
              <RefreshCw size={13} className={isLoadingSOH ? 'animate-spin text-amber-400' : ''} />
              <span className="hidden sm:inline">{isLoadingSOH ? 'Syncing...' : 'Live SOH'}</span>
            </button>

            {/* Advance Status to For Signing if Pending */}
            {currentReq && currentReq.status === 'Pending' && (
              <button
                onClick={() => {
                  onStatusUpdate(currentReq.id, 'For signing', 'Advanced to For signing from PR Print Studio');
                  toast.success(`Marked ${currentReq.id} as For signing`);
                }}
                className="px-3 py-2 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/30 text-indigo-300 font-medium text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                title="Mark this request as For Signing"
              >
                <Clock size={13} />
                <span className="hidden md:inline">Mark For Signing</span>
              </button>
            )}

            {/* Download PDF button */}
            <button
              onClick={handleExportPdf}
              disabled={isExportingPdf || !primaryDoc}
              className="px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer shadow-sm disabled:opacity-50"
              title="Download high-resolution official A4 PDF document"
            >
              <Download size={14} className={isExportingPdf ? 'animate-spin text-amber-400' : 'text-amber-400'} />
              <span className="hidden sm:inline">{isExportingPdf ? 'Exporting...' : 'Download PDF'}</span>
            </button>

            {/* Main Print Button */}
            <button
              onClick={handlePrint}
              disabled={isPrinting || !primaryDoc}
              className="px-5 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-stone-950 font-bold rounded-xl text-xs flex items-center gap-2 shadow-lg shadow-amber-500/20 transition-all cursor-pointer disabled:opacity-50"
              title="Trigger printer dialog"
            >
              <Printer size={16} />
              <span>{isPrinting ? 'Printing...' : 'Print Official Voucher'}</span>
            </button>

            {/* Open in New Tab fallback */}
            <button
              onClick={handleOpenInNewTab}
              className="p-2 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 transition-colors cursor-pointer hidden md:flex"
              title="Open and print in a clean standalone window"
            >
              <ExternalLink size={16} />
            </button>
          </div>

        </div>

        {/* Secondary Settings Strip */}
        <div className="px-5 py-2 border-b border-stone-800/80 bg-stone-900/30 flex flex-wrap items-center justify-between gap-4 text-xs">
          
          <div className="flex items-center gap-4 flex-wrap">
            {/* Price Display Toggle */}
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase text-stone-400">Pricing:</span>
              <div className="flex rounded-lg border border-stone-800 bg-stone-900 p-0.5">
                {(['hidden', 'blank', 'show'] as const).map(mode => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setSettings(s => ({ ...s, priceDisplay: mode }))}
                    className={`px-2 py-0.5 rounded text-[10px] font-medium uppercase transition-all ${
                      settings.priceDisplay === mode
                        ? 'bg-amber-500 text-stone-950 font-bold'
                        : 'text-stone-400 hover:text-white'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            {/* Draft Watermark Toggle */}
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.showDraft ?? true}
                onChange={(e) => setSettings(s => ({ ...s, showDraft: e.target.checked }))}
                className="w-3.5 h-3.5 rounded text-amber-500 bg-stone-900 border-stone-700 cursor-pointer accent-amber-500"
              />
              <span className="text-stone-300 text-[11px]">Draft Copy</span>
            </label>

            {/* Actual Delivery Toggle */}
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={isWarehouseDoc ? true : (settings.showActualDel ?? false)}
                disabled={isWarehouseDoc}
                onChange={(e) => setSettings(s => ({ ...s, showActualDel: e.target.checked }))}
                className="w-3.5 h-3.5 rounded text-amber-500 bg-stone-900 border-stone-700 cursor-pointer accent-amber-500 disabled:opacity-75"
              />
              <span className="text-stone-300 text-[11px]">
                Actual Del. Col {isWarehouseDoc && <span className="text-amber-400 font-bold text-[10px]">(Auto WH)</span>}
              </span>
            </label>

            {/* Auto-0 SOH Toggle */}
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.autoZeroSOH ?? false}
                onChange={(e) => setSettings(s => ({ ...s, autoZeroSOH: e.target.checked }))}
                className="w-3.5 h-3.5 rounded text-amber-500 bg-stone-900 border-stone-700 cursor-pointer accent-amber-500"
              />
              <span className="text-stone-300 text-[11px]">Auto-0 SOH</span>
            </label>

            {/* Copies */}
            <div className="flex items-center gap-1">
              <span className="text-[10px] font-bold uppercase text-stone-400">Copies:</span>
              {[1, 2, 3].map(c => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setSettings(s => ({ ...s, copies: c }))}
                  className={`w-5 h-5 rounded text-[10px] font-bold ${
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

          {/* Dual-PR Pairing for Half-Page PRs */}
          {isHalfPage && pairingCandidates.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase text-sky-400">Pair 2nd Half-PR:</span>
              <select
                value={secondaryDocId || ''}
                onChange={(e) => setSecondaryDocId(e.target.value || null)}
                className="bg-stone-900 border border-stone-800 rounded-lg px-2 py-1 text-stone-200 text-xs focus:outline-none focus:border-sky-500"
              >
                <option value="">None (Single or Draft pair)</option>
                {pairingCandidates.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.id} - {c.department} ({c.items?.length || 0} items)
                  </option>
                ))}
              </select>
            </div>
          )}

        </div>

        {/* 2nd Half-Page Options Strip (Applicable for Half-Page PRs) */}
        {isHalfPage && (
          <div className="px-5 py-1.5 border-b border-stone-800/70 bg-stone-950/60 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-4 flex-wrap">
              <span className="text-[10px] font-bold uppercase text-sky-400 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-400"></span>
                2nd Half Options:
              </span>

              {/* Price Display Toggle 2nd Half */}
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase text-stone-400">Pricing:</span>
                <div className="flex rounded-lg border border-stone-800 bg-stone-900 p-0.5">
                  {(['hidden', 'blank', 'show'] as const).map(mode => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setSecondarySettings(s => ({ ...s, priceDisplay: mode }))}
                      className={`px-2 py-0.5 rounded text-[10px] font-medium uppercase transition-all ${
                        (secondarySettings.priceDisplay ?? settings.priceDisplay) === mode
                          ? 'bg-sky-500 text-stone-950 font-bold'
                          : 'text-stone-400 hover:text-white'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              {/* Actual Delivery Toggle 2nd Half */}
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isSecondaryWarehouse ? true : (secondarySettings.showActualDel ?? false)}
                  disabled={isSecondaryWarehouse}
                  onChange={(e) => setSecondarySettings(s => ({ ...s, showActualDel: e.target.checked }))}
                  className="w-3.5 h-3.5 rounded text-sky-500 bg-stone-900 border-stone-700 cursor-pointer accent-sky-500 disabled:opacity-75"
                />
                <span className="text-stone-300 text-[11px]">
                  Actual Del. Col {isSecondaryWarehouse && <span className="text-sky-400 font-bold text-[10px]">(Auto WH)</span>}
                </span>
              </label>

              {/* Auto-0 SOH Toggle 2nd Half */}
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={secondarySettings.autoZeroSOH ?? false}
                  onChange={(e) => setSecondarySettings(s => ({ ...s, autoZeroSOH: e.target.checked }))}
                  className="w-3.5 h-3.5 rounded text-sky-500 bg-stone-900 border-stone-700 cursor-pointer accent-sky-500"
                />
                <span className="text-stone-300 text-[11px]">Auto-0 SOH</span>
              </label>

              {/* Draft toggle if secondary is paired */}
              {secondaryDoc && (
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={secondarySettings.isDraft ?? false}
                    onChange={(e) => setSecondarySettings(s => ({ ...s, isDraft: e.target.checked }))}
                    className="w-3.5 h-3.5 rounded text-sky-500 bg-stone-900 border-stone-700 cursor-pointer accent-sky-500"
                  />
                  <span className="text-stone-300 text-[11px]">Draft 2nd PR</span>
                </label>
              )}
            </div>

            <span className="text-[10px] text-stone-400">
              {secondaryDoc ? `${secondaryDoc.id} (${secondaryDoc.department})` : 'Draft copy on bottom half'}
            </span>
          </div>
        )}

        {/* Central Interactive Preview Canvas */}
        <div 
          ref={previewContainerRef}
          className="flex-1 overflow-y-auto p-4 sm:p-8 flex flex-col items-center justify-start relative"
        >
          {/* Zoom floating pills */}
          <div className="sticky top-2 z-20 flex items-center gap-1.5 px-3 py-1.5 bg-stone-900/90 backdrop-blur-md rounded-full border border-stone-800 shadow-2xl mb-6">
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

          {/* Render Printable Document */}
          {primaryDoc ? (
            <div 
              style={{ 
                transform: `scale(${scale})`, 
                transformOrigin: 'top center',
                transition: 'transform 0.15s ease-out'
              }}
              className="shadow-2xl print:shadow-none voucher-scale-container"
            >
              <PrintableDocument
                data={primaryDoc}
                secondaryData={secondaryDoc}
                settings={combinedStudioSettings}
              />
            </div>
          ) : (
            <div className="py-20 text-center text-stone-500">
              <Printer size={48} className="mx-auto mb-3 opacity-30" />
              <p>No document selected for printing.</p>
            </div>
          )}
        </div>

      </div>

    </div>
  );
};

export default PRPrintStudio;
