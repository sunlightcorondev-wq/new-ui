import React from 'react';
import { Wrench } from 'lucide-react';

export const MaintenanceScreen = () => {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#140303] p-6 text-center">
      <div
        className="pointer-events-none absolute inset-0"
        style={{ background: 'radial-gradient(55% 45% at 50% 35%, rgba(124, 14, 14, 0.45) 0%, rgba(20, 3, 3, 0) 72%)' }}
        aria-hidden="true"
      />
      <div className="relative flex h-14 w-14 items-center justify-center rounded-full border border-gold-bg/25 bg-gold-bg/10 text-[#e2c15c]">
        <Wrench size={22} />
      </div>
      <h1 className="relative mt-6 font-serif text-2xl text-white">Scheduled maintenance</h1>
      <p className="relative mt-2 max-w-sm text-[13px] leading-relaxed text-stone-400">
        The purchasing system is being updated to improve service. Please check back shortly — no action is required from you.
      </p>
      <p className="relative mt-10 text-[10px] uppercase tracking-[0.2em] text-stone-600">Sunlight Hotel, Coron</p>
    </div>
  );
};
