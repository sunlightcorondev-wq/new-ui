import React from 'react';
import { X } from 'lucide-react';

interface AttachmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  attachmentUrl: string;
}

export default function AttachmentModal({ isOpen, onClose, attachmentUrl }: AttachmentModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white dark:bg-stone-950 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col relative animate-in zoom-in-95 duration-200">
        <button 
          onClick={onClose}
          className="absolute top-4 right-4 p-2 bg-stone-100 dark:bg-stone-800 rounded-full hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors"
          aria-label="Close"
        >
          <X size={20} />
        </button>
        
        <div className="p-4 border-b border-stone-200 dark:border-stone-800">
          <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100">Attachment Preview</h3>
        </div>
        
        <div className="flex-1 overflow-auto p-4 flex items-center justify-center bg-stone-100 dark:bg-stone-900">
          <img 
            src={attachmentUrl} 
            alt="Attachment" 
            className="max-w-full max-h-[60vh] object-contain rounded-lg"
            onError={(e) => {
                (e.target as HTMLImageElement).src = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>';
            }}
          />
        </div>
        
        <div className="p-4 border-t border-stone-200 dark:border-stone-800">
            <a 
                href={attachmentUrl} 
                target="_blank" 
                rel="noopener noreferrer" 
                className="w-full py-3 bg-maroon-bg dark:bg-gold-text text-white dark:text-stone-950 rounded-xl font-bold text-center block"
            >
                Open in New Tab
            </a>
        </div>
      </div>
    </div>
  );
}
