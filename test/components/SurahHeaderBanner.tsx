import React from 'react';
import { QURAN_INDEX } from '../quranIndex';
import { formatSurahNameForDisplay } from '../utils/text';
import { CopyIcon, CheckIcon, ArrowUpTrayIcon, ShareIcon } from './icons';
import { UnifiedSurahBadge, UnifiedAyahBadge } from './QuranUnifiedBadges';

interface SurahHeaderBannerProps {
  surahNumber: number;
  surahName?: string;
  compact?: boolean;
  researchInfo?: { bookName: string; prophet: string; description?: string; evidenceAyah?: string } | null;
  onCopySurah?: () => void;
  isCopied?: boolean;
  onDownloadSurah?: () => void;
  onShareSurah?: () => void;
}

/**
 * Simple Mushaf-style Surah Title Frame:
 * - Clean double-line ornamental border separating preceding & following ayahs
 * - Centered Surah name without Tashkeel
 * - Explicit flanking metadata ("ترتيبها" + Surah badge, "آياتها" + Ayah badge)
 */
export const SurahHeaderBanner: React.FC<SurahHeaderBannerProps> = ({
  surahNumber,
  surahName,
  compact = false,
  researchInfo,
  onCopySurah,
  isCopied,
  onDownloadSurah,
  onShareSurah
}) => {
  const info = QURAN_INDEX.find(s => s.number === surahNumber);
  const ayahsCount = info?.numberOfAyahs || 0;
  const cleanName = formatSurahNameForDisplay(surahName || info?.name || '');

  return (
    <div className={`${compact ? 'my-1.5' : 'my-3'} w-full select-none`} dir="rtl">
      <div
        className={`relative w-full rounded-xl border border-primary/40 bg-primary/[0.035] dark:bg-primary/[0.06] ${
          compact ? 'px-2.5 sm:px-4 py-1.5 sm:py-2' : 'px-3 sm:px-5 py-2 sm:py-2.5'
        }`}
      >
        {/* Subtle inner Mushaf hairline frame */}
        <div
          className="pointer-events-none absolute inset-[3px] rounded-[9px] border border-primary/20"
          aria-hidden="true"
        />

        {/* Minimal corner rosette accents mimicking printed Madinah Mushaf surah bands */}
        <svg
          viewBox="0 0 16 16"
          className="pointer-events-none absolute top-1.5 right-1.5 w-2.5 h-2.5 text-primary/45"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          aria-hidden="true"
        >
          <path d="M14 2H5C3.3 2 2 3.3 2 5v9" />
        </svg>
        <svg
          viewBox="0 0 16 16"
          className="pointer-events-none absolute top-1.5 left-1.5 w-2.5 h-2.5 text-primary/45"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          aria-hidden="true"
        >
          <path d="M2 2h9c1.7 0 3 1.3 3 3v9" />
        </svg>
        <svg
          viewBox="0 0 16 16"
          className="pointer-events-none absolute bottom-1.5 right-1.5 w-2.5 h-2.5 text-primary/45"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          aria-hidden="true"
        >
          <path d="M14 14H5c-1.7 0-3-1.3-3-3V2" />
        </svg>
        <svg
          viewBox="0 0 16 16"
          className="pointer-events-none absolute bottom-1.5 left-1.5 w-2.5 h-2.5 text-primary/45"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          aria-hidden="true"
        >
          <path d="M2 14h9c1.7 0 3-1.3 3-3V2" />
        </svg>

        {/* Main Symmetrical 3-Column Mushaf Cartouche */}
        <div className="relative z-10 grid grid-cols-[auto_1fr_auto] items-center gap-2 sm:gap-4">
          {/* Right Side: Explicit Surah Order */}
          <div
            className="inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap"
            title={`ترتيب السورة في المصحف: ${surahNumber}`}
          >
            <span className="text-[11px] sm:text-xs font-bold text-text-secondary">ترتيبها</span>
            <UnifiedSurahBadge surahNumber={surahNumber} asSpan size="sm" />
          </div>

          {/* Center: Clean Surah Name (No Tashkeel) */}
          <div className="min-w-0 text-center px-1">
            <a
              href={`#/surah/${surahNumber}`}
              className="inline-flex items-center justify-center max-w-full hover:opacity-85 transition-opacity cursor-pointer"
              title={`سورة ${cleanName} • ترتيبها: ${surahNumber} • آياتها: ${ayahsCount}`}
            >
              <h2
                className={`font-quran-title font-extrabold text-primary-text-strong truncate ${
                  compact ? 'text-base sm:text-xl' : 'text-lg sm:text-2xl'
                }`}
              >
                سورة {cleanName}
              </h2>
            </a>
          </div>

          {/* Left Side: Explicit Ayah Count */}
          <div
            className="inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap"
            title={`عدد آيات السورة: ${ayahsCount} آية`}
          >
            <UnifiedAyahBadge ayahNumber={ayahsCount} asSpan size="sm" />
            <span className="text-[11px] sm:text-xs font-bold text-text-secondary">آياتها</span>
          </div>
        </div>

        {/* Optional Action Buttons */}
        {(onCopySurah || onDownloadSurah || onShareSurah) && (
          <div className="relative z-10 mt-2 pt-1.5 border-t border-primary/15 flex items-center justify-center gap-1.5 text-xs">
            {onCopySurah && (
              <button
                type="button"
                onClick={onCopySurah}
                title="نسخ السورة كاملة"
                className="px-2 py-1 text-text-muted hover:text-primary rounded-lg transition-colors cursor-pointer flex items-center gap-1 hover:bg-surface"
              >
                {isCopied ? <CheckIcon className="w-3.5 h-3.5 text-emerald-500" /> : <CopyIcon className="w-3.5 h-3.5" />}
                <span className="text-[11px] font-medium">{isCopied ? 'تم النسخ' : 'نسخ'}</span>
              </button>
            )}
            {onDownloadSurah && (
              <button
                type="button"
                onClick={onDownloadSurah}
                title="تحميل السورة كملف"
                className="px-2 py-1 text-text-muted hover:text-primary rounded-lg transition-colors cursor-pointer flex items-center gap-1 hover:bg-surface"
              >
                <ArrowUpTrayIcon className="w-3.5 h-3.5" />
                <span className="text-[11px] font-medium">تحميل</span>
              </button>
            )}
            {onShareSurah && (
              <button
                type="button"
                onClick={onShareSurah}
                title="مشاركة السورة"
                className="px-2 py-1 text-text-muted hover:text-primary rounded-lg transition-colors cursor-pointer flex items-center gap-1 hover:bg-surface"
              >
                <ShareIcon className="w-3.5 h-3.5" />
                <span className="text-[11px] font-medium">مشاركة</span>
              </button>
            )}
          </div>
        )}

        {/* Research Data (if available) */}
        {researchInfo && (
          <div className="relative z-10 mt-1.5 text-[11px] text-text-muted flex items-center justify-center gap-2">
            <span className="text-orange-600 dark:text-orange-400 font-semibold">{researchInfo.bookName}</span>
            <span>•</span>
            <span>الرسول المخاطب: <strong className="text-text-primary">{researchInfo.prophet}</strong></span>
          </div>
        )}
      </div>
    </div>
  );
};

export default SurahHeaderBanner;
