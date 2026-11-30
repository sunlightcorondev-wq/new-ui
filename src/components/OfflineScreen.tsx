import React, { useState } from 'react';
import { WifiOff, RefreshCw } from 'lucide-react';

export const OfflineScreen = () => {
  const [isChecking, setIsChecking] = useState(false);

  const handleRetry = () => {
    setIsChecking(true);
    setTimeout(() => {
      setIsChecking(false);
      if (navigator.onLine) {
        // The App.tsx event listener will catch this and remove the screen automatically
        window.dispatchEvent(new Event('online'));
      }
    }, 800);
  };

  return (
    <div className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-stone-50 p-6 text-center transition-colors dark:bg-[#0c0a09]">
      <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-full bg-maroon-bg/10 text-maroon-bg dark:bg-gold-bg/10 dark:text-gold-bg">
        <WifiOff size={24} />
      </div>
      <h1 className="font-serif text-2xl text-stone-900 dark:text-white">No Connection</h1>
      <p className="mt-2 mb-7 max-w-sm text-[13px] leading-relaxed text-stone-500 dark:text-stone-400">
        It seems you are offline. The system will automatically reconnect when your internet is restored.
      </p>
      <button
        onClick={handleRetry}
        disabled={isChecking}
        className="inline-flex items-center gap-2 rounded-xl bg-maroon-bg px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-[#f2dd9b] transition-colors hover:bg-[#5d0606] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
      >
        <RefreshCw size={14} className={isChecking ? "animate-spin" : ""} />
        {isChecking ? "Checking…" : "Check connection"}
      </button>
    </div>
  );
};
