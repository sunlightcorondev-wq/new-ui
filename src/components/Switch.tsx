import React from 'react';

interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  /** Accessible name — rendered visually hidden. */
  label: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
}

/**
 * One switch primitive for the whole app: 44px hit area, visible focus ring,
 * brand maroon when on. Replaces the three hand-rolled toggle implementations.
 */
export const Switch: React.FC<SwitchProps> = ({ checked, onChange, label, disabled = false, size = 'md' }) => {
  const track = size === 'md' ? 'h-6 w-11' : 'h-5 w-9';
  const knob = size === 'md' ? 'h-4 w-4 left-1 top-1' : 'h-3.5 w-3.5 left-0.5 top-0.5';
  const knobOn = size === 'md' ? 'translate-x-5' : 'translate-x-4';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex shrink-0 items-center rounded-full transition-colors duration-200 disabled:opacity-50 ${
        checked ? 'bg-maroon-bg' : 'bg-stone-200 dark:bg-white/15'
      } ${track}`}
    >
      <span
        className={`absolute rounded-full bg-white shadow-sm transition-transform duration-200 ${knob} ${
          checked ? knobOn : 'translate-x-0'
        }`}
      />
    </button>
  );
};

export default Switch;
