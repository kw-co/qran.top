import React from 'react';

/**
 * 1. Unified Page Symbol (رمز الصفحة الموحد)
 * A distinct Mushaf page sheet with a folded top-left corner and the page number centered inside.
 */
export const UnifiedPageIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 28 32"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M6 2.5H19L24.5 8V27.5C24.5 28.6 23.6 29.5 22.5 29.5H6C4.9 29.5 4 28.6 4 27.5V4.5C4 3.4 4.9 2.5 6 2.5Z" />
    <path d="M18.5 2.5V8.5H24.5" />
    <line x1="8.5" y1="14" x2="19.5" y2="14" strokeWidth="1.5" />
    <line x1="8.5" y1="19" x2="19.5" y2="19" strokeWidth="1.5" />
    <line x1="8.5" y1="24" x2="15.5" y2="24" strokeWidth="1.5" />
  </svg>
);

export const UnifiedPageBadge: React.FC<{
  pageNumber: number | string;
  href?: string;
  onClick?: (e: React.MouseEvent) => void;
  title?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  asSpan?: boolean;
}> = ({ pageNumber, href, onClick, title, size = 'md', className = '', asSpan = false }) => {
  const numStr = String(pageNumber);
  const isThreeDigits = numStr.length >= 3;

  const sizeClasses =
    size === 'lg'
      ? 'w-10 h-10 text-sm'
      : size === 'sm'
      ? 'w-7.5 h-7.5 text-[10px]'
      : 'w-8.5 h-8 text-[11px]';

  const textSizeClass =
    size === 'lg'
      ? isThreeDigits
        ? 'text-xs'
        : 'text-sm'
      : isThreeDigits
      ? 'text-[9.5px] tracking-tighter'
      : 'text-[11px]';

  const content = (
    <>
      <svg
        viewBox="0 0 34 34"
        className="w-full h-full stroke-current fill-primary/8 group-hover:fill-primary/18 transition-colors"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {/* Page Sheet with Folded Top-Left Corner */}
        <path d="M11 3.5H25.5C26.9 3.5 28 4.6 28 6V28C28 29.4 26.9 30.5 25.5 30.5H8.5C7.1 30.5 6 29.4 6 28V8.5L11 3.5Z" />
        <path d="M6 8.5H11V3.5" fill="currentColor" fillOpacity="0.18" />
      </svg>
      <span
        className={`absolute inset-0 flex items-center justify-center font-mono font-extrabold text-text-primary leading-none pt-1 ${textSizeClass}`}
      >
        {pageNumber}
      </span>
    </>
  );

  const baseClass = `group relative inline-flex items-center justify-center ${sizeClasses} text-primary hover:scale-105 active:scale-95 transition-all cursor-pointer select-none flex-shrink-0 ${className}`;
  const resolvedTitle = title || `الصفحة ${pageNumber}`;

  if (asSpan) {
    return (
      <span className={baseClass} title={resolvedTitle} aria-label={resolvedTitle}>
        {content}
      </span>
    );
  }

  if (href) {
    return (
      <a href={href} onClick={onClick} className={baseClass} title={resolvedTitle} aria-label={resolvedTitle}>
        {content}
      </a>
    );
  }

  return (
    <button type="button" onClick={onClick} className={baseClass} title={resolvedTitle} aria-label={resolvedTitle}>
      {content}
    </button>
  );
};

/**
 * 2. Unified Juz Symbol (رمز الجزء الموحد)
 * A distinct Open Mushaf / Book Emblem with the Juz number centered inside.
 */
export const UnifiedJuzIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 36 32"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M18 7C14.5 4.8 9.5 4.2 4 5.5V25.5C9.5 24.2 14.5 24.8 18 27C21.5 24.8 26.5 24.2 32 25.5V5.5C26.5 4.2 21.5 4.8 18 7Z" />
    <path d="M18 7V27" strokeOpacity="0.45" />
  </svg>
);

export const UnifiedJuzBadge: React.FC<{
  juzNumber: number | string;
  onClick?: (e: React.MouseEvent) => void;
  title?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  asSpan?: boolean;
}> = ({ juzNumber, onClick, title, size = 'md', className = '', asSpan = false }) => {
  const sizeClasses =
    size === 'lg'
      ? 'w-10 h-9 text-sm'
      : size === 'sm'
      ? 'w-8 h-7.5 text-[10px]'
      : 'w-9 h-8 text-[11px]';

  const resolvedTitle = title || `الجزء ${juzNumber} - اضغط لمعرفة التفاصيل`;
  const baseClass = `group relative inline-flex items-center justify-center ${sizeClasses} text-amber-600 dark:text-amber-400 hover:scale-105 active:scale-95 transition-all cursor-pointer select-none flex-shrink-0 ${className}`;

  const content = (
    <>
      <svg
        viewBox="0 0 38 34"
        className="w-full h-full stroke-current fill-amber-500/12 group-hover:fill-amber-500/22 transition-colors"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {/* Open Mushaf Frame */}
        <path d="M19 6.5C15.2 4.3 9.8 3.8 3.5 5.2V26.8C9.8 25.4 15.2 25.9 19 28.2C22.8 25.9 28.2 25.4 34.5 26.8V5.2C28.2 3.8 22.8 4.3 19 6.5Z" />
        {/* Subtle bottom book cradle */}
        <path d="M5.5 29.5C10.5 28.3 15.2 28.8 19 30.8C22.8 28.8 27.5 28.3 32.5 29.5" strokeWidth="1.2" strokeOpacity="0.6" />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-mono font-extrabold text-[11px] sm:text-xs text-text-primary leading-none pb-0.5">
        {juzNumber}
      </span>
    </>
  );

  if (asSpan) {
    return (
      <span className={baseClass} title={resolvedTitle} aria-label={`الجزء ${juzNumber}`}>
        {content}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={baseClass}
      title={resolvedTitle}
      aria-label={`الجزء ${juzNumber}`}
    >
      {content}
    </button>
  );
};

/**
 * 3. Unified Hizb / Rub-el-Hizb Symbol (رمز الحزب والربع الموحد ۞)
 * The authentic 8-pointed Islamic Rub-el-Hizb star (two overlapping squares rotated 45°) with the number inside.
 */
export const UnifiedHizbIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 36 36"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect x="7" y="7" width="22" height="22" rx="2" />
    <rect x="7" y="7" width="22" height="22" rx="2" transform="rotate(45 18 18)" />
    <circle cx="18" cy="18" r="2.5" fill="currentColor" />
  </svg>
);

export const UnifiedHizbBadge: React.FC<{
  hizbNumber?: number | string;
  hizbOrQuarterNumber?: number | string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  title?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  asSpan?: boolean;
}> = ({ hizbNumber, hizbOrQuarterNumber, onClick, title, size = 'md', className = '', asSpan = false }) => {
  const displayValue = hizbNumber ?? hizbOrQuarterNumber ?? '';
  const numStr = String(displayValue);
  const isThreeDigits = numStr.length >= 3;

  const sizeClasses =
    size === 'lg'
      ? 'w-10 h-10'
      : size === 'sm'
      ? 'w-7.5 h-7.5'
      : 'w-8.5 h-8';

  const textSizeClass = isThreeDigits ? 'text-[9px] tracking-tighter' : 'text-[10.5px]';
  const resolvedTitle = title || `الحزب / الربع ${displayValue} - اضغط لعرض التفاصيل`;
  const baseClass = `group relative inline-flex items-center justify-center ${sizeClasses} text-emerald-600 dark:text-emerald-400 hover:scale-105 active:scale-95 transition-all cursor-pointer select-none flex-shrink-0 ${className}`;

  const content = (
    <>
      <svg
        viewBox="0 0 36 36"
        className="w-full h-full stroke-current fill-emerald-500/12 group-hover:fill-emerald-500/22 transition-colors"
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="6.5" y="6.5" width="23" height="23" rx="2.2" />
        <rect x="6.5" y="6.5" width="23" height="23" rx="2.2" transform="rotate(45 18 18)" />
      </svg>
      <span className={`absolute inset-0 flex items-center justify-center font-mono font-extrabold text-text-primary leading-none ${textSizeClass}`}>
        {displayValue}
      </span>
    </>
  );

  if (asSpan) {
    return (
      <span className={baseClass} title={resolvedTitle} aria-label={resolvedTitle}>
        {content}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={baseClass}
      title={resolvedTitle}
      aria-label={resolvedTitle}
    >
      {content}
    </button>
  );
};
