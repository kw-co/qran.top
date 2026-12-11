import React from 'react';
import { toEasternArabicDigits } from '../utils/text';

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

  const baseClass = `group relative inline-flex items-center justify-center ${sizeClasses} text-primary hover:scale-105 active:scale-95 transition-all ${asSpan ? '' : 'cursor-pointer'} select-none flex-shrink-0 ${className}`;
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
  const baseClass = `group relative inline-flex items-center justify-center ${sizeClasses} text-amber-600 dark:text-amber-400 hover:scale-105 active:scale-95 transition-all ${asSpan ? '' : 'cursor-pointer'} select-none flex-shrink-0 ${className}`;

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
  const baseClass = `group relative inline-flex items-center justify-center ${sizeClasses} text-emerald-600 dark:text-emerald-400 hover:scale-105 active:scale-95 transition-all ${asSpan ? '' : 'cursor-pointer'} select-none flex-shrink-0 ${className}`;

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

/**
 * 4. Unified Ayah Symbol (رمز الآية الموحد)
 * The authentic Double-Ring Rosette Medallion with top/bottom crown finials.
 */
export const UnifiedAyahIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 40 40"
    className={className}
    fill="none"
    stroke="currentColor"
    aria-hidden="true"
  >
    <circle cx="20" cy="20" r="13.5" strokeWidth="2.1" />
    <circle cx="20" cy="20" r="9.5" strokeWidth="1.3" strokeOpacity="0.7" />
    <path d="M16.2 6.5 C16.8 3.4 18.4 1.5 20 1.5 C21.6 1.5 23.2 3.4 23.8 6.5 Z" fill="currentColor" strokeWidth="0.5" />
    <circle cx="20" cy="1.3" r="1.2" fill="currentColor" stroke="none" />
    <path d="M16.2 33.5 C16.8 36.6 18.4 38.5 20 38.5 C21.6 38.5 23.2 36.6 23.8 33.5 Z" fill="currentColor" strokeWidth="0.5" />
    <circle cx="20" cy="38.7" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="4.5" cy="20" r="1.15" fill="currentColor" stroke="none" />
    <circle cx="35.5" cy="20" r="1.15" fill="currentColor" stroke="none" />
  </svg>
);

export const UnifiedAyahBadge: React.FC<{
  ayahNumber: number | string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  href?: string;
  title?: string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'badge' | 'mushaf';
  easternDigits?: boolean;
  className?: string;
  asSpan?: boolean;
  ariaLabel?: string;
}> = ({
  ayahNumber,
  onClick,
  href,
  title,
  size = 'md',
  variant = 'badge',
  easternDigits = false,
  className = '',
  asSpan = false,
  ariaLabel,
}) => {
  const numVal = typeof ayahNumber === 'number' ? ayahNumber : parseInt(String(ayahNumber), 10);
  const displayStr = easternDigits && !isNaN(numVal) ? toEasternArabicDigits(numVal) : String(ayahNumber);
  const isThreeDigits = String(ayahNumber).length >= 3;

  const medallionSvg = (
    <svg
      viewBox="0 0 40 40"
      className={
        variant === 'mushaf'
          ? 'ayah-marker-medallion absolute inset-0 w-full h-full text-primary pointer-events-none stroke-current fill-none overflow-visible'
          : 'w-full h-full stroke-current fill-rose-500/8 group-hover:fill-rose-500/18 transition-colors overflow-visible'
      }
      aria-hidden="true"
    >
      {/* Outer Ring */}
      <circle cx="20" cy="20" r="14.2" strokeWidth="1.35" />
      {/* Inner Concentric Ring */}
      <circle cx="20" cy="20" r="11.6" strokeWidth="0.85" strokeOpacity="0.7" />
      {/* Top Crown Finial (تاج علوي ثلاثي الرؤوس) */}
      <path d="M16.5 6 C17 3.2 18.5 1.2 20 1.2 C21.5 1.2 23 3.2 23.5 6 Z" fill="currentColor" strokeWidth="0.4" />
      <circle cx="20" cy="1" r="1" fill="currentColor" />
      <circle cx="16.5" cy="4.8" r="0.7" fill="currentColor" />
      <circle cx="23.5" cy="4.8" r="0.7" fill="currentColor" />
      {/* Bottom Crown Finial (تاج سفلي ثلاثي الرؤوس) */}
      <path d="M16.5 34 C17 36.8 18.5 38.8 20 38.8 C21.5 38.8 23 36.8 23.5 34 Z" fill="currentColor" strokeWidth="0.4" />
      <circle cx="20" cy="39" r="1" fill="currentColor" />
      <circle cx="16.5" cy="35.2" r="0.7" fill="currentColor" />
      <circle cx="23.5" cy="35.2" r="0.7" fill="currentColor" />
      {/* Side Accent Jewel Pips (حبتان زخرفيتان على الجانبين) */}
      <circle cx="4.5" cy="20" r="0.9" fill="currentColor" />
      <circle cx="35.5" cy="20" r="0.9" fill="currentColor" />
    </svg>
  );

  if (variant === 'mushaf') {
    const mushafContent = (
      <>
        {medallionSvg}
        <span className="ayah-marker-number-container">
          <span className={`ayah-marker-number-text ${isThreeDigits ? 'text-[0.62em] tracking-tighter' : 'text-[0.76em]'}`}>
            {displayStr}
          </span>
        </span>
      </>
    );

    if (asSpan) {
      return (
        <span className={`select-none ayah-marker ${className}`} title={title || `الآية ${displayStr}`}>
          {mushafContent}
        </span>
      );
    }

    return (
      <button
        type="button"
        onClick={onClick}
        className={`popover-trigger mx-1 select-none cursor-pointer ayah-marker ${className}`}
        aria-label={ariaLabel || `إجراءات للآية ${ayahNumber}`}
        aria-haspopup="true"
        title={title || `الآية ${displayStr}`}
      >
        {mushafContent}
      </button>
    );
  }

  const sizeClasses =
    size === 'lg'
      ? 'w-10 h-10'
      : size === 'sm'
      ? 'w-7.5 h-7.5'
      : 'w-8.5 h-8.5';

  const textSizeClass =
    size === 'lg'
      ? isThreeDigits ? 'text-[10.5px]' : 'text-xs'
      : isThreeDigits ? 'text-[8.5px] tracking-tighter' : 'text-[10.5px]';

  const resolvedTitle = title || `الآية ${ayahNumber}`;
  const baseClass = `group relative inline-flex items-center justify-center ${sizeClasses} text-rose-600 dark:text-rose-400 hover:scale-105 active:scale-95 transition-all ${asSpan ? '' : 'cursor-pointer'} select-none flex-shrink-0 ${className}`;

  const badgeContent = (
    <>
      {medallionSvg}
      <span className={`absolute inset-0 flex items-center justify-center font-mono font-extrabold text-text-primary leading-none ${textSizeClass}`}>
        {displayStr}
      </span>
    </>
  );

  if (asSpan) {
    return (
      <span className={baseClass} title={resolvedTitle} aria-label={ariaLabel || resolvedTitle}>
        {badgeContent}
      </span>
    );
  }

  if (href) {
    return (
      <a href={href} onClick={onClick as any} className={baseClass} title={resolvedTitle} aria-label={ariaLabel || resolvedTitle}>
        {badgeContent}
      </a>
    );
  }

  return (
    <button type="button" onClick={onClick} className={baseClass} title={resolvedTitle} aria-label={ariaLabel || resolvedTitle}>
      {badgeContent}
    </button>
  );
};

/**
 * 5. Unified Surah Order Symbol (رمز ترتيب السورة الموحد)
 * An ornate octagonal/arch Surah Cartouche distinct from Page (sheet), Juz (open book), Hizb (8-star), and Ayah (crown rosette).
 */
export const UnifiedSurahIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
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
    <path d="M18 3L25.5 6.5L32 10.5V25.5L25.5 29.5L18 33L10.5 29.5L4 25.5V10.5L10.5 6.5L18 3Z" />
    <circle cx="18" cy="18" r="4" strokeWidth="1.5" />
  </svg>
);

export const UnifiedSurahBadge: React.FC<{
  surahNumber: number | string;
  href?: string;
  onClick?: (e: React.MouseEvent) => void;
  title?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  asSpan?: boolean;
}> = ({ surahNumber, href, onClick, title, size = 'md', className = '', asSpan = false }) => {
  const numStr = String(surahNumber);
  const isThreeDigits = numStr.length >= 3;

  const sizeClasses =
    size === 'lg'
      ? 'w-10 h-10'
      : size === 'sm'
      ? 'w-7.5 h-7.5'
      : 'w-8.5 h-8.5';

  const textSizeClass =
    size === 'lg'
      ? isThreeDigits ? 'text-xs' : 'text-sm'
      : isThreeDigits ? 'text-[9.5px] tracking-tighter' : 'text-[11px]';

  const resolvedTitle = title || `ترتيب السورة في المصحف: ${surahNumber}`;
  const baseClass = `group relative inline-flex items-center justify-center ${sizeClasses} text-violet-600 dark:text-violet-400 hover:scale-105 active:scale-95 transition-all ${asSpan ? '' : 'cursor-pointer'} select-none flex-shrink-0 ${className}`;

  const content = (
    <>
      <svg
        viewBox="0 0 36 36"
        className="w-full h-full stroke-current fill-violet-500/12 group-hover:fill-violet-500/22 transition-colors"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {/* Pointed Islamic Hexagonal/Cartouche Crest */}
        <path d="M18 2.8L26 6.8L31.8 11.2V24.8L26 29.2L18 33.2L10 29.2L4.2 24.8V11.2L10 6.8L18 2.8Z" />
        {/* Inner top & bottom crown dots */}
        <circle cx="18" cy="6.8" r="0.9" fill="currentColor" stroke="none" />
        <circle cx="18" cy="29.2" r="0.9" fill="currentColor" stroke="none" />
      </svg>
      <span className={`absolute inset-0 flex items-center justify-center font-mono font-extrabold text-text-primary leading-none ${textSizeClass}`}>
        {surahNumber}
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
 * Compact Icon Key / Legend so every user instantly recognizes the 5 core unified symbols.
 */
export const UnifiedIconsLegend: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div
    className={`flex flex-wrap items-center justify-center gap-x-4 sm:gap-x-6 gap-y-2 py-2 px-3 bg-surface rounded-xl border border-border-default/80 text-xs text-text-secondary select-none ${className}`}
    dir="rtl"
    aria-label="دليل الرموز الموحدة في التطبيق"
  >
    <span className="text-[11px] font-bold text-text-muted">دليل الرموز:</span>
    <span className="inline-flex items-center gap-1.5" title="رمز رقم الصفحة في مصحف المدينة">
      <UnifiedPageIcon className="w-4 h-4 text-primary" />
      <span className="font-semibold text-text-primary">صفحة</span>
    </span>
    <span className="text-border-default hidden sm:inline" aria-hidden="true">·</span>
    <span className="inline-flex items-center gap-1.5" title="رمز رقم الجزء القرآني (1 - 30)">
      <UnifiedJuzIcon className="w-4 h-4 text-amber-600 dark:text-amber-400" />
      <span className="font-semibold text-text-primary">جزء</span>
    </span>
    <span className="text-border-default hidden sm:inline" aria-hidden="true">·</span>
    <span className="inline-flex items-center gap-1.5" title="رمز الحزب وأرباعه (1 - 60)">
      <UnifiedHizbIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
      <span className="font-semibold text-text-primary">حزب</span>
    </span>
    <span className="text-border-default hidden sm:inline" aria-hidden="true">·</span>
    <span className="inline-flex items-center gap-1.5" title="رمز رقم الآية أو عدد آيات السورة">
      <UnifiedAyahIcon className="w-4 h-4 text-rose-600 dark:text-rose-400" />
      <span className="font-semibold text-text-primary">آية</span>
    </span>
    <span className="text-border-default hidden sm:inline" aria-hidden="true">·</span>
    <span className="inline-flex items-center gap-1.5" title="رمز ترتيب السورة في المصحف (1 - 114)">
      <UnifiedSurahIcon className="w-4 h-4 text-violet-600 dark:text-violet-400" />
      <span className="font-semibold text-text-primary">ترتيب السورة</span>
    </span>
  </div>
);
