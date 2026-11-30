import React, { useState, useRef, useEffect, useCallback } from 'react';
import { 
  X, 
  Camera, 
  Upload, 
  FileText, 
  Check, 
  Trash2, 
  Plus, 
  Sparkles, 
  Loader2, 
  RefreshCw, 
  AlertCircle, 
  Maximize2, 
  CheckSquare, 
  Square,
  Image as ImageIcon,
  ClipboardPaste,
  Eye,
  Info
} from 'lucide-react';
import { InventoryItem } from '../types';
import { normalizeItemName, normalizeUnit } from '../src/utils/itemCategory';
import { toast } from 'sonner';

export interface ExtractedIntakeItem {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  category?: string;
  subCategory?: string;
  notes?: string;
  selected: boolean;
  matchedInventoryName?: string;
}

interface SmartItemIntakeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInsertItems: (
    items: Array<{ name: string; quantity: number; unit: string; notes?: string; category?: string; subCategory?: string }>,
    suggestedTitle?: string
  ) => void;
  inventory?: InventoryItem[];
}

const COMMON_HOTEL_UNITS = [
  'KGS',
  'PCS',
  'BOX',
  'PACK',
  'CAN',
  'SACK',
  'BOTTLE',
  'CASE',
  'ROLL',
  'GALLON',
  'LITERS',
  'TIN',
  'TRAY',
  'BUNDLE',
  'UNITS'
];

export default function SmartItemIntakeModal({
  isOpen,
  onClose,
  onInsertItems,
  inventory = []
}: SmartItemIntakeModalProps) {
  // Mode: 'image' (camera/file) vs 'text' (type/paste raw text)
  const [activeTab, setActiveTab] = useState<'image' | 'text'>('image');

  // Image capture states
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string>('image/jpeg');
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Text input state
  const [rawText, setRawText] = useState('');

  // Requisition reason / details suggested by AI or edited by user
  const [suggestedTitle, setSuggestedTitle] = useState('');

  // AI Extraction states
  const [isProcessing, setIsProcessing] = useState(false);
  const [extractedItems, setExtractedItems] = useState<ExtractedIntakeItem[]>([]);
  const [isReviewMode, setIsReviewMode] = useState(false);
  const [showImagePreview, setShowImagePreview] = useState(true);

  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Stop camera when modal closes or switching tabs
  const stopCamera = useCallback(() => {
    if (cameraStream) {
      cameraStream.getTracks().forEach(track => track.stop());
      setCameraStream(null);
    }
    setIsCameraActive(false);
  }, [cameraStream]);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      // Reset states
      setSelectedImage(null);
      setRawText('');
      setExtractedItems([]);
      setIsReviewMode(false);
    }
  }, [isOpen, stopCamera]);

  useEffect(() => {
    if (activeTab === 'text') {
      stopCamera();
    }
  }, [activeTab, stopCamera]);

  // Handle file select
  const handleFileSelect = (file: File) => {
    if (!file.type.startsWith('image/') && file.type !== 'application/pdf') {
      toast.error('Please upload an image file (PNG, JPG, WebP) or PDF slip.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result as string;
      setSelectedImage(result);
      setImageMime(file.type);
      stopCamera();
    };
    reader.readAsDataURL(file);
  };

  // Start Webcam
  const startCamera = async () => {
    try {
      setSelectedImage(null);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }
      });
      setCameraStream(stream);
      setIsCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }
    } catch (err) {
      console.error(err);
      toast.error('Camera access denied or unavailable. You can upload an image file instead.');
      setIsCameraActive(false);
    }
  };

  // Snap photo from webcam
  const capturePhoto = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth || 1280;
    canvas.height = videoRef.current.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
      setSelectedImage(dataUrl);
      setImageMime('image/jpeg');
      stopCamera();
    }
  };

  // Clipboard paste listener
  useEffect(() => {
    if (!isOpen || isReviewMode) return;

    const handlePaste = (e: ClipboardEvent) => {
      // If user pasted an image file
      const items = e.clipboardData?.items;
      if (items) {
        for (let i = 0; i < items.length; i++) {
          if (items[i].type.startsWith('image/')) {
            const blob = items[i].getAsFile();
            if (blob) {
              handleFileSelect(blob);
              setActiveTab('image');
              return;
            }
          }
        }
      }

      // If user is already focused on a textarea or input, let standard browser paste proceed
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) {
        return;
      }

      // If user pasted text and active tab is text but textarea was not focused
      if (activeTab === 'text' && !rawText) {
        const text = e.clipboardData?.getData('text');
        if (text) {
          setRawText(text);
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [isOpen, isReviewMode, activeTab, rawText]);

  // Inventory matcher helper
  const findInventoryMatch = useCallback((rawName: string) => {
    const clean = normalizeItemName(rawName);
    if (!clean) return undefined;
    const match = inventory.find(i => normalizeItemName(i.name) === clean);
    return match?.name;
  }, [inventory]);

// Offline regex fallback for text parsing if server API is unavailable or unconfigured on Vercel
function parseTextFallback(rawText: string): { items: Array<{ name: string; quantity: number; unit: string; notes?: string }>; suggestedTitle: string } {
  const lines = rawText.split('\n').map(l => l.trim()).filter(l => l.length > 0);
  const items: Array<{ name: string; quantity: number; unit: string; notes?: string }> = [];

  for (const line of lines) {
    // Clean bullet points: •, -, *, 1., 1)
    const cleanLine = line.replace(/^[•\-\*\d+\.\)]+\s*/, '').trim();
    if (!cleanLine) continue;

    let matched = false;

    // Pattern 1: "Ampalaya - 5 kg" or "Patatas small - 30 kg" or "Item : 10 pcs"
    const match1 = cleanLine.match(/^(.*?)\s*[\-:]\s*(\d+(?:\.\d+)?)\s*([a-zA-Z]+)?$/i);
    if (match1) {
      const name = match1[1].trim().toUpperCase();
      const qty = parseFloat(match1[2]) || 1;
      const unit = (match1[3] || 'PCS').toUpperCase();
      if (name) {
        items.push({ name, quantity: qty, unit, notes: '' });
        matched = true;
      }
    }

    if (!matched) {
      // Pattern 2: "5 kg Ampalaya" or "30 trays Egg"
      const match2 = cleanLine.match(/^(\d+(?:\.\d+)?)\s*([a-zA-Z]+)?\s+(.*)$/i);
      if (match2) {
        const qty = parseFloat(match2[1]) || 1;
        const potentialUnit = (match2[2] || '').toUpperCase();
        const rest = match2[3].trim();
        let unit = 'PCS';
        let name = rest;

        const commonUnits = ['KG', 'KGS', 'KILO', 'KILOS', 'PC', 'PCS', 'BOX', 'BOXES', 'BXS', 'PACK', 'PACKS', 'PKS', 'CAN', 'CANS', 'SACK', 'SACKS', 'BAG', 'BAGS', 'BOTTLE', 'BOTTLES', 'BTL', 'CASE', 'CASES', 'ROLL', 'ROLLS', 'GALLON', 'GALLONS', 'LITERS', 'LITER', 'TIN', 'TRAY', 'TRAYS', 'BUNDLE', 'HEAD', 'HEADS', 'UNITS'];
        if (commonUnits.includes(potentialUnit)) {
          unit = potentialUnit;
        } else if (potentialUnit) {
          name = `${potentialUnit} ${rest}`;
        }

        name = name.toUpperCase();
        if (name) {
          items.push({ name, quantity: qty, unit, notes: '' });
          matched = true;
        }
      }
    }

    if (!matched) {
      // Pattern 3: "Ampalaya 5kg" or "Patatas 30kg"
      const match3 = cleanLine.match(/^(.*?)\s+(\d+(?:\.\d+)?)\s*([a-zA-Z]+)?$/i);
      if (match3) {
        const name = match3[1].trim().toUpperCase();
        const qty = parseFloat(match3[2]) || 1;
        const unit = (match3[3] || 'PCS').toUpperCase();
        if (name) {
          items.push({ name, quantity: qty, unit, notes: '' });
          matched = true;
        }
      }
    }

    if (!matched) {
      items.push({ name: cleanLine.toUpperCase(), quantity: 1, unit: 'PCS', notes: '' });
    }
  }

  const topNames = items.slice(0, 2).map(i => i.name).join(', ');
  const extra = items.length > 2 ? ` + ${items.length - 2} MORE` : '';
  const suggestedTitle = items.length > 0 ? `${topNames}${extra}`.toUpperCase() : 'REQUISITION ITEMS';

  return { items, suggestedTitle };
}

  // Extract items using backend Gemini API
  const handleExtract = async () => {
    if (activeTab === 'image' && !selectedImage) {
      toast.error('Please snap a photo or upload an image first.');
      return;
    }
    if (activeTab === 'text' && !rawText.trim()) {
      toast.error('Please enter or paste item text to parse.');
      return;
    }

    setIsProcessing(true);
    try {
      const payload: any = {
        mode: activeTab
      };

      if (activeTab === 'image') {
        payload.imageBase64 = selectedImage;
        payload.mimeType = imageMime;
      } else {
        payload.text = rawText.trim();
      }

      const res = await fetch('/api/ocr/requisition', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        
        // If in text mode, fall back to offline text parser
        if (activeTab === 'text') {
          console.warn("Server API call failed; using client-side fallback text parser:", errJson);
          const fallback = parseTextFallback(rawText.trim());
          if (fallback.items.length > 0) {
            const mapped: ExtractedIntakeItem[] = fallback.items.map((it, idx) => ({
              id: `extracted-${Date.now()}-${idx}`,
              name: it.name,
              quantity: it.quantity,
              unit: normalizeUnit(it.unit),
              notes: it.notes || '',
              selected: true,
              matchedInventoryName: findInventoryMatch(it.name)
            }));
            setSuggestedTitle(fallback.suggestedTitle);
            setExtractedItems(mapped);
            setIsReviewMode(true);
            toast.success(`Extracted ${mapped.length} item(s)!`);
            setIsProcessing(false);
            return;
          }
        }

        throw new Error(errJson.error || `Server responded with ${res.status}`);
      }

      const data = await res.json();
      const rawItems: Array<{ name: string; quantity: number; unit: string; notes?: string }> = 
        Array.isArray(data) ? data : (data.items || []);

      if (rawItems.length === 0) {
        toast.warning('No requisition items could be recognized. Please check the image/text clarity and try again.');
        setIsProcessing(false);
        return;
      }

      const extractedTitle: string = data.suggestedTitle || '';
      if (extractedTitle) {
        setSuggestedTitle(extractedTitle.toUpperCase());
      } else if (rawItems.length > 0) {
        const topNames = rawItems.slice(0, 2).map(i => i.name).join(', ');
        const extra = rawItems.length > 2 ? ` + ${rawItems.length - 2} MORE` : '';
        setSuggestedTitle(`${topNames}${extra}`.toUpperCase());
      }

      const mapped: ExtractedIntakeItem[] = rawItems.map((it, idx) => ({
        id: `extracted-${Date.now()}-${idx}`,
        name: it.name || 'UNNAMED ITEM',
        quantity: Math.max(0.001, Number(it.quantity) || 1),
        unit: normalizeUnit(it.unit || 'UNITS'),
        notes: it.notes || '',
        selected: true,
        matchedInventoryName: findInventoryMatch(it.name)
      }));

      setExtractedItems(mapped);
      setIsReviewMode(true);
      toast.success(`Successfully extracted ${mapped.length} item(s)! Please review before inserting.`);
    } catch (err: any) {
      console.error(err);
      toast.error(`Extraction failed: ${err.message || 'Please verify image clarity or network connection.'}`);
    } finally {
      setIsProcessing(false);
    }
  };

  // Toggle item selection
  const toggleSelect = (id: string) => {
    setExtractedItems(prev => prev.map(it => it.id === id ? { ...it, selected: !it.selected } : it));
  };

  const toggleSelectAll = () => {
    const allSelected = extractedItems.every(i => i.selected);
    setExtractedItems(prev => prev.map(it => ({ ...it, selected: !allSelected })));
  };

  // Update item field
  const updateItemField = (id: string, field: keyof ExtractedIntakeItem, val: any) => {
    setExtractedItems(prev => prev.map(it => {
      if (it.id === id) {
        const updated = { ...it, [field]: val };
        if (field === 'name') {
          updated.matchedInventoryName = findInventoryMatch(val);
        }
        return updated;
      }
      return it;
    }));
  };

  // Delete an item from review list
  const deleteItem = (id: string) => {
    setExtractedItems(prev => prev.filter(it => it.id !== id));
  };

  // Add empty row
  const addNewRow = () => {
    setExtractedItems(prev => [
      ...prev,
      {
        id: `extracted-${Date.now()}-${prev.length}`,
        name: '',
        quantity: 1,
        unit: 'UNITS',
        notes: '',
        selected: true
      }
    ]);
  };

  // Final confirmation to insert into form
  const handleConfirmInsert = () => {
    const selected = extractedItems.filter(i => i.selected && i.name.trim().length > 0);
    if (selected.length === 0) {
      toast.error('No items selected for insertion.');
      return;
    }

    onInsertItems(
      selected.map(it => ({
        name: it.name.trim().toUpperCase(),
        quantity: it.quantity,
        unit: it.unit,
        notes: it.notes,
        category: it.category,
        subCategory: it.subCategory
      })),
      suggestedTitle.trim()
    );

    toast.success(`Inserted ${selected.length} item(s) into your requisition!`);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/55 backdrop-blur-xs p-3 sm:p-5 animate-in fade-in duration-200">
      <div className="bg-white dark:bg-stone-900 border border-stone-200/80 rounded-2xl shadow-[0_30px_80px_-30px_rgba(28,25,23,0.45)] dark:border-white/[0.08] max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden text-stone-900 dark:text-stone-100">
        
        {/* MODAL HEADER */}
        <div className="p-4 sm:p-5 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-3 bg-stone-50/80 dark:bg-stone-950/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 dark:bg-amber-400/10 border border-amber-300 dark:border-amber-700/60 flex items-center justify-center text-amber-700 dark:text-amber-400">
              <Sparkles size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
                  {isReviewMode ? 'Review & Edit Scanned Items' : 'AI Smart Intake for Requisitions'}
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                  Gemini 3.1 Flash-Lite
                </span>
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                {isReviewMode 
                  ? 'Verify quantities and units before inserting into your requisition'
                  : 'Scan handwritten slips, photo vouchers, or paste informal text/chat notes'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* MODAL BODY */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {!isReviewMode ? (
            /* STEP 1: CHOOSE INPUT METHOD & CAPTURE */
            <div className="space-y-4">
              {/* TAB SELECTOR: IMAGE/CAMERA VS TEXT */}
              <div className="flex items-center bg-stone-100 dark:bg-stone-950 p-1 rounded-2xl border border-stone-200 dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => setActiveTab('image')}
                  className={`flex-1 py-2 px-3 rounded-xl text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    activeTab === 'image'
                      ? 'bg-white dark:bg-stone-800 text-stone-950 dark:text-stone-50 shadow-xs'
                      : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                  }`}
                >
                  <Camera size={14} className="text-amber-600 dark:text-amber-400" />
                  <span>Scan / Photo Slip (Camera or File)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('text')}
                  className={`flex-1 py-2 px-3 rounded-xl text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    activeTab === 'text'
                      ? 'bg-white dark:bg-stone-800 text-stone-950 dark:text-stone-50 shadow-xs'
                      : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                  }`}
                >
                  <FileText size={14} className="text-amber-600 dark:text-amber-400" />
                  <span>Paste / Type Text (Chat, SMS, Notes)</span>
                </button>
              </div>

              {/* TAB 1: CAMERA & FILE UPLOAD */}
              {activeTab === 'image' && (
                <div className="space-y-4">
                  {/* LIVE CAMERA VIEW */}
                  {isCameraActive ? (
                    <div className="relative rounded-2xl overflow-hidden bg-black aspect-video max-h-[380px] flex items-center justify-center border border-stone-800 shadow-inner">
                      <video 
                        ref={videoRef} 
                        autoPlay 
                        playsInline 
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute bottom-4 inset-x-0 flex items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={capturePhoto}
                          className="px-5 py-2.5 rounded-full bg-amber-500 hover:bg-amber-600 text-stone-950 font-extrabold text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg transition-transform active:scale-95 cursor-pointer"
                        >
                          <Camera size={16} />
                          <span>Snap Photo</span>
                        </button>
                        <button
                          type="button"
                          onClick={stopCamera}
                          className="px-4 py-2.5 rounded-full bg-stone-800/80 hover:bg-stone-700 text-white font-bold text-xs uppercase tracking-wider backdrop-blur-xs transition-colors cursor-pointer"
                        >
                          Cancel Camera
                        </button>
                      </div>
                    </div>
                  ) : selectedImage ? (
                    /* IMAGE PREVIEW AFTER SELECTION/CAPTURE */
                    <div className="relative rounded-2xl overflow-hidden border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-2 flex flex-col items-center">
                      <div className="relative max-h-[320px] overflow-hidden rounded-xl w-full flex items-center justify-center bg-stone-900/5">
                        <img 
                          src={selectedImage} 
                          alt="Requisition slip" 
                          className="max-h-[320px] object-contain rounded-lg"
                        />
                      </div>
                      <div className="flex items-center justify-between w-full mt-3 px-2">
                        <div className="flex items-center gap-1.5 text-xs text-stone-500">
                          <Check size={14} className="text-emerald-500" />
                          <span>Image captured & ready for OCR extraction</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => { setSelectedImage(null); }}
                            className="px-3 py-1.5 rounded-xl text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-800 text-xs font-bold transition-colors cursor-pointer"
                          >
                            Remove
                          </button>
                          <button
                            type="button"
                            onClick={startCamera}
                            className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 text-xs font-bold border border-amber-300/60 dark:border-amber-800 transition-colors flex items-center gap-1 cursor-pointer"
                          >
                            <Camera size={13} />
                            <span>Retake</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* DRAG AND DROP / UPLOAD / CAMERA PROMPT */
                    <div
                      onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                      onDragLeave={() => setIsDragging(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDragging(false);
                        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                          handleFileSelect(e.dataTransfer.files[0]);
                        }
                      }}
                      className={`border-2 border-dashed rounded-2xl p-8 sm:p-12 text-center transition-all ${
                        isDragging
                          ? 'border-amber-500 bg-amber-500/5 scale-[1.01]'
                          : 'border-stone-300 dark:border-stone-700 hover:border-amber-400 dark:hover:border-amber-600 bg-stone-50/50 dark:bg-stone-950/40'
                      }`}
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*,application/pdf"
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files && e.target.files[0]) {
                            handleFileSelect(e.target.files[0]);
                          }
                        }}
                      />

                      <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center mb-4 shadow-xs">
                        <Upload size={28} />
                      </div>

                      <h4 className="text-sm sm:text-base font-extrabold text-stone-900 dark:text-stone-100 mb-1">
                        Snap Photo or Upload Document
                      </h4>
                      <p className="text-xs text-stone-500 dark:text-stone-400 max-w-md mx-auto mb-5">
                        Take a photo of your handwritten kitchen/maintenance slip, physical purchase request, or quotation. You can also paste screenshots directly with <kbd className="px-1.5 py-0.5 rounded bg-stone-200 dark:bg-stone-800 font-mono text-[10px]">Ctrl+V</kbd>.
                      </p>

                      <div className="flex items-center justify-center gap-3 flex-wrap">
                        <button
                          type="button"
                          onClick={startCamera}
                          className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-stone-950 font-extrabold text-xs uppercase tracking-wider flex items-center gap-2 shadow-sm transition-transform active:scale-95 cursor-pointer"
                        >
                          <Camera size={15} />
                          <span>Take Photo (Camera)</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="px-4 py-2 rounded-xl bg-stone-200 hover:bg-stone-300 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-200 font-bold text-xs uppercase tracking-wider flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <Upload size={15} />
                          <span>Choose File</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: RAW TEXT INPUT */}
              {activeTab === 'text' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                      <ClipboardPaste size={14} className="text-amber-500" />
                      <span>Paste or Type Unformatted Items List</span>
                    </label>

                    {/* Pre-fill quick samples */}
                    <div className="flex items-center gap-1.5 text-[10px]">
                      <span className="text-stone-400">Sample:</span>
                      <button
                        type="button"
                        onClick={() => setRawText("Kitchen Morning Request:\n5 kgs red onions\n10 kgs potatoes (washed)\n2 boxes evaporated milk\n15 pcs sayote\n1 sack jasmine rice")}
                        className="px-2 py-0.5 rounded bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 text-stone-600 dark:text-stone-300 font-semibold cursor-pointer"
                      >
                        Kitchen Produce
                      </button>
                      <button
                        type="button"
                        onClick={() => setRawText("Engineering Supplies:\n10 pcs LED bulb 9W daylight\n2 rolls electrical tape\n1 gallon thinner\n5 pcs paint brush 2 inch")}
                        className="px-2 py-0.5 rounded bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 text-stone-600 dark:text-stone-300 font-semibold cursor-pointer"
                      >
                        Maintenance
                      </button>
                    </div>
                  </div>

                  <textarea
                    rows={6}
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    placeholder="e.g.&#10;5 kgs red onion&#10;10 kgs potato&#10;2 cases evaporated milk&#10;15 pcs sayote&#10;1 sack jasmine rice (urgent for cafeteria)"
                    className="w-full p-3.5 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-2xl text-xs font-mono font-medium text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-amber-500/50 transition-all placeholder:text-stone-400"
                  />

                  <div className="flex items-center justify-between text-xs text-stone-500">
                    <span>Tip: Type items in any format, with or without units. Gemini will parse and standardize everything.</span>
                    {rawText && (
                      <button
                        type="button"
                        onClick={() => setRawText('')}
                        className="text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 text-xs underline cursor-pointer"
                      >
                        Clear Text
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* STEP 2: INTERACTIVE REVIEW & VERIFICATION GRID */
            <div className="space-y-4">
              {/* STATUS & CONTROLS BAR */}
              <div className="flex items-center justify-between flex-wrap gap-2 pb-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-stone-700 dark:text-stone-300">
                    Extracted <strong>{extractedItems.length}</strong> items:
                  </span>
                  <button
                    type="button"
                    onClick={toggleSelectAll}
                    className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                  >
                    {extractedItems.every(i => i.selected) ? 'Deselect All' : 'Select All'}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {selectedImage && (
                    <button
                      type="button"
                      onClick={() => setShowImagePreview(!showImagePreview)}
                      className="px-2.5 py-1 text-xs font-bold rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-200 flex items-center gap-1 cursor-pointer"
                    >
                      <Eye size={13} />
                      <span>{showImagePreview ? 'Hide Document Preview' : 'Show Document Preview'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={addNewRow}
                    className="px-2.5 py-1 text-xs font-bold rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 flex items-center gap-1 cursor-pointer"
                  >
                    <Plus size={13} />
                    <span>Add Row</span>
                  </button>
                </div>
              </div>

              {/* OPTIONAL SIDE/TOP IMAGE PREVIEW */}
              {selectedImage && showImagePreview && (
                <div className="p-2.5 bg-stone-50 dark:bg-stone-950 rounded-2xl border border-stone-200 dark:border-stone-800 flex items-center gap-3">
                  <img 
                    src={selectedImage} 
                    alt="Document preview" 
                    className="h-20 w-auto rounded-lg object-contain border border-stone-300 dark:border-stone-700" 
                  />
                  <div className="text-xs text-stone-500">
                    <p className="font-bold text-stone-800 dark:text-stone-200">Original Document Preview</p>
                    <p className="text-[11px]">Compare the transcribed line items below against the original slip to ensure 100% accuracy.</p>
                  </div>
                </div>
              )}

              {/* REQUEST DETAILS / REASON */}
              <div className="bg-amber-500/5 dark:bg-amber-500/10 p-3 rounded-2xl border border-amber-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex-1">
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-amber-700 dark:text-amber-400 mb-1 flex items-center gap-1.5">
                    <FileText size={11} /> Request Details / Reason
                  </label>
                  <input
                    type="text"
                    value={suggestedTitle}
                    onChange={(e) => setSuggestedTitle(e.target.value.toUpperCase())}
                    placeholder="ENTER SPECIFIC DETAILS OR REASON (e.g. KITCHEN PRODUCE)"
                    className="w-full px-3 py-1.5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-1 focus:ring-amber-500 uppercase"
                  />
                </div>
                <div className="text-[11px] text-stone-400 self-end sm:self-center font-medium">
                  Auto-fills Requisition Details
                </div>
              </div>

              {/* EDITABLE REVIEW TABLE */}
              <div className="border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden shadow-2xs">
                <div className="overflow-x-auto max-h-[380px]">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-stone-100 dark:bg-stone-950 text-[10px] uppercase font-extrabold tracking-wider text-stone-600 dark:text-stone-400 sticky top-0 z-10 border-b border-stone-200 dark:border-stone-800">
                      <tr>
                        <th className="p-2.5 w-10 text-center">
                          <input
                            type="checkbox"
                            checked={extractedItems.length > 0 && extractedItems.every(i => i.selected)}
                            onChange={toggleSelectAll}
                            className="rounded border-stone-300 accent-amber-600 cursor-pointer"
                          />
                        </th>
                        <th className="p-2.5 min-w-[220px]">Item Description</th>
                        <th className="p-2.5 w-24">Qty</th>
                        <th className="p-2.5 w-32">Unit</th>
                        <th className="p-2.5 min-w-[150px]">Notes / Specs</th>
                        <th className="p-2.5 w-10 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-200 dark:divide-stone-800 bg-white dark:bg-stone-900 font-medium">
                      {extractedItems.map((item, idx) => (
                        <tr 
                          key={item.id} 
                          className={`hover:bg-amber-500/5 transition-colors ${!item.selected ? 'opacity-40 bg-stone-50 dark:bg-stone-950/50' : ''}`}
                        >
                          <td className="p-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={item.selected}
                              onChange={() => toggleSelect(item.id)}
                              className="rounded border-stone-300 accent-amber-600 cursor-pointer"
                            />
                          </td>
                          <td className="p-2.5">
                            <div className="space-y-1">
                              <input
                                type="text"
                                value={item.name}
                                onChange={(e) => updateItemField(item.id, 'name', e.target.value.toUpperCase())}
                                placeholder="ITEM NAME"
                                className="w-full px-2 py-1 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg text-xs font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-1 focus:ring-amber-500"
                              />
                              {item.matchedInventoryName && item.matchedInventoryName !== item.name && (
                                <button
                                  type="button"
                                  onClick={() => updateItemField(item.id, 'name', item.matchedInventoryName!)}
                                  className="text-[10px] text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 font-semibold cursor-pointer"
                                  title="Match with catalog"
                                >
                                  <span>Suggested Catalog Name:</span>
                                  <strong className="underline">{item.matchedInventoryName}</strong>
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="p-2.5">
                            <input
                              type="number"
                              step="any"
                              min="0.001"
                              value={item.quantity}
                              onChange={(e) => updateItemField(item.id, 'quantity', parseFloat(e.target.value) || 0)}
                              className="w-full px-2 py-1 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg text-xs font-mono font-bold text-stone-900 dark:text-stone-100 outline-none focus:ring-1 focus:ring-amber-500 text-right"
                            />
                          </td>
                          <td className="p-2.5">
                            <select
                              value={item.unit}
                              onChange={(e) => updateItemField(item.id, 'unit', e.target.value)}
                              className="w-full px-2 py-1 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg text-xs font-bold text-stone-800 dark:text-stone-200 outline-none focus:ring-1 focus:ring-amber-500"
                            >
                              {!COMMON_HOTEL_UNITS.includes(item.unit) && (
                                <option value={item.unit}>{item.unit}</option>
                              )}
                              {COMMON_HOTEL_UNITS.map(u => (
                                <option key={u} value={u}>{u}</option>
                              ))}
                            </select>
                          </td>
                          <td className="p-2.5">
                            <input
                              type="text"
                              value={item.notes || ''}
                              onChange={(e) => updateItemField(item.id, 'notes', e.target.value)}
                              placeholder="e.g. brand, size"
                              className="w-full px-2 py-1 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg text-xs text-stone-700 dark:text-stone-300 outline-none focus:ring-1 focus:ring-amber-500"
                            />
                          </td>
                          <td className="p-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => deleteItem(item.id)}
                              className="p-1 text-stone-400 hover:text-red-500 rounded-lg transition-colors cursor-pointer"
                              title="Delete row"
                            >
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* MODAL FOOTER */}
        <div className="p-4 sm:p-5 border-t border-stone-200 dark:border-stone-800 flex items-center justify-between gap-3 bg-stone-50/80 dark:bg-stone-950/60 flex-wrap">
          {!isReviewMode ? (
            <div className="flex items-center justify-between w-full">
              <div className="text-xs text-stone-400 flex items-center gap-1.5">
                <Info size={13} />
                <span>
                  {activeTab === 'image' 
                    ? 'Supports handwritten kitchen slips, invoices, and photos'
                    : 'Paste any text or message; Gemini will extract clean items'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-bold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isProcessing || (activeTab === 'image' && !selectedImage) || (activeTab === 'text' && !rawText.trim())}
                  onClick={handleExtract}
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-stone-950 font-extrabold text-xs uppercase tracking-wider flex items-center gap-2 shadow-md transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                >
                  {isProcessing ? (
                    <>
                      <Loader2 size={15} className="animate-spin text-stone-950" />
                      <span>Transcribing Items...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={15} />
                      <span>Extract Items with AI</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between w-full flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setIsReviewMode(false)}
                className="px-3.5 py-2 rounded-xl text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <RefreshCw size={13} />
                <span>Scan Another Document / Start Over</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-bold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmInsert}
                  disabled={extractedItems.filter(i => i.selected).length === 0}
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-stone-950 font-extrabold text-xs uppercase tracking-wider flex items-center gap-2 shadow-md transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                >
                  <Check size={16} />
                  <span>Insert Selected ({extractedItems.filter(i => i.selected).length}) Items into Request</span>
                </button>
              </div>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
