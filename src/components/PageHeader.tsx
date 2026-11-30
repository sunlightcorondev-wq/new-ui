import React from 'react';

interface PageHeaderProps {
  /** Short uppercase context line, e.g. "Purchasing · Overview". Optional. */
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  className?: string;
}

/**
 * One header rhythm for every view: serif title, single-line purpose, actions right.
 * Keeps page-level hierarchy identical across Dashboard, Requisitions, Inventory, etc.
 */
export const PageHeader: React.FC<PageHeaderProps> = ({ eyebrow, title, description, actions, className = '' }) => {
  return (
    <div className={`flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between ${className}`}>
      <div className="min-w-0">
        {eyebrow && (
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-stone-400 dark:text-stone-500">
            {eyebrow}
          </p>
        )}
        <h1 className="font-serif text-[26px] font-semibold leading-tight tracking-[-0.015em] text-stone-900 dark:text-stone-50 md:text-[32px]">
          {title}
        </h1>
        {description && (
          <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-stone-500 dark:text-stone-400">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
};

export default PageHeader;
