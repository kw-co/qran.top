import React, { useState, useMemo, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { 
  SearchIcon, PlayIcon, SpinnerIcon, DocumentDuplicateIcon, 
  ShareIcon, CheckIcon, DownloadIcon, BookmarkIcon, ClearIcon
} from '../icons';
import { QURAN_INDEX } from '../../quranIndex';
import { FULL_29_MUQATTAAT_LIST } from '../../data/quranConstants';
import type { JummalMethod, NumericSearchMode, SurahData } from '../../types';
import { useSettingsContext } from '../../contexts/SettingsContext';
import { useJummalEngine } from '../../utils/jummalLoader';
import { UnifiedAyahIcon } from '../QuranUnifiedBadges';
import { getJuzDisplayName } from '../../utils/naturalSearch';

interface MuqattaatStatItem {
  surah: number;
  name: string;
  letters: string;
  count: number;
  ayahsCount: number;
  isMentioned: boolean;
  isDisplayed: boolean;
  isFilterActive: boolean;
  isSurahFiltered: boolean;
  isFormulaFiltered: boolean;
}

interface UnifiedSearchHeaderBarProps {
  searchType: 'text' | 'number';
  query: string;
  correctedQuery?: string;
  targetSurahNumber?: number;
  targetJuzNumber?: number;
  targetAyahNumberFilter?: number;
  targetLetter?: string;
  onClearScope?: () => void;
  displayedResultsCount: number;
  totalResultsCount: number;
  isSingleWordSearch: boolean;
  generalOccurrences: number;
  exactOccurrences: number;
  exactMatch: boolean;
  setExactMatch: (val: boolean) => void;
  isRootSearch?: boolean;
  onToggleRootSearch?: (val: boolean) => void;
  isDigitSum?: boolean;
  onToggleDigitSum?: (val: boolean) => void;
  numericMode?: NumericSearchMode;
  searchRangeMax?: number;
  jummalMethod?: JummalMethod;
  zaytounaWesternTarget?: number;
  jummalScope?: 'word' | 'ayah';
  jummalWordScopeCount?: number;
  jummalAyahScopeCount?: number;
  onChangeNumberMode?: (mode: NumericSearchMode) => void;
  onChangeJummalScope?: (scope: 'word' | 'ayah') => void;
  // Muqattaat active filter and map drawer props
  allMuqattaatStats?: MuqattaatStatItem[];
  activeMuqattaatFilter?: string;
  onSelectMuqattaatFilter?: (filter: string) => void;
  onClearMuqattaatFilter?: () => void;
  // Action handlers placed directly outside
  onPlayAll: () => void;
  isPlaybackLoading: boolean;
  onCopyAll: () => void;
  isAllCopied: boolean;
  onDownloadAll?: () => void;
  onShareSearch: () => void;
  isShareCopied: boolean;
  onSaveSearch?: () => void;
  onCopyHighlightedWords?: () => void;
  isHighlightedCopied?: boolean;
  highlightedWordsCount?: number;
  copyHighlightedToast?: string;
  onNewSearch: (query: string) => void;
  uthmaniData?: SurahData[];
  simpleCleanData?: SurahData[];
}

export const UnifiedSearchHeaderBar: React.FC<UnifiedSearchHeaderBarProps> = ({
  searchType,
  query,
  correctedQuery,
  targetSurahNumber,
  targetJuzNumber,
  targetAyahNumberFilter,
  targetLetter,
  onClearScope,
  displayedResultsCount,
  totalResultsCount,
  isSingleWordSearch,
  generalOccurrences,
  exactOccurrences,
  exactMatch,
  setExactMatch,
  isRootSearch = false,
  onToggleRootSearch,
  isDigitSum = false,
  onToggleDigitSum,
  numericMode = 'ayah_number',
  searchRangeMax,
  jummalMethod,
  zaytounaWesternTarget,
  jummalScope = 'word',
  jummalWordScopeCount = 0,
  jummalAyahScopeCount = 0,
  onChangeNumberMode,
  onChangeJummalScope,
  allMuqattaatStats = [],
  activeMuqattaatFilter = '',
  onSelectMuqattaatFilter,
  onClearMuqattaatFilter,
  onPlayAll,
  isPlaybackLoading,
  onCopyAll,
  isAllCopied,
  onDownloadAll,
  onShareSearch,
  isShareCopied,
  onSaveSearch,
  onCopyHighlightedWords,
  isHighlightedCopied,
  highlightedWordsCount = 0,
  copyHighlightedToast,
  onNewSearch,
  uthmaniData,
  simpleCleanData,
}) => {
  const [isMuqattaatOpen, setIsMuqattaatOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem('qran_muqattaat_open') === 'true';
    } catch {
      return false;
    }
  });
  const { enableJummal } = useSettingsContext();
  const jummalEngine = useJummalEngine(enableJummal && searchType === 'text');
  const [hoveredSurah, setHoveredSurah] = useState<MuqattaatStatItem | null>(null);

  const wordJummalHint = useMemo(() => {
    if (!enableJummal || !jummalEngine || searchType !== 'text') return null;
    const effectiveText = !isRootSearch && correctedQuery ? correctedQuery : query;
    return jummalEngine.calculateQueryUthmaniJummal(effectiveText, uthmaniData, simpleCleanData);
  }, [enableJummal, jummalEngine, searchType, isRootSearch, correctedQuery, query, uthmaniData, simpleCleanData]);

  const [isWordJummalOpen, setIsWordJummalOpen] = useState(false);
  const [jummalPopoverScope, setJummalPopoverScope] = useState<'word' | 'ayah'>('word');
  const jummalTriggerRef = useRef<HTMLButtonElement>(null);
  const jummalPopoverRef = useRef<HTMLDivElement>(null);
  const [jummalPopoverStyle, setJummalPopoverStyle] = useState<React.CSSProperties>({ opacity: 0, pointerEvents: 'none' });

  useEffect(() => {
    setIsWordJummalOpen(false);
    setJummalPopoverScope((wordJummalHint?.wordCount || 1) > 1 ? 'ayah' : 'word');
  }, [query, correctedQuery, searchType, wordJummalHint?.wordCount]);

  useEffect(() => {
    if (!isWordJummalOpen) return;
    const handleDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        jummalPopoverRef.current &&
        !jummalPopoverRef.current.contains(target) &&
        jummalTriggerRef.current &&
        !jummalTriggerRef.current.contains(target)
      ) {
        setIsWordJummalOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsWordJummalOpen(false);
    };
    document.addEventListener('mousedown', handleDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isWordJummalOpen]);

  useLayoutEffect(() => {
    if (!isWordJummalOpen || !jummalPopoverRef.current || !jummalTriggerRef.current) return;
    const popover = jummalPopoverRef.current;
    const rect = jummalTriggerRef.current.getBoundingClientRect();
    const popWidth = popover.offsetWidth;
    const popHeight = popover.offsetHeight;
    const vw = window.innerWidth;
    const margin = 10;

    let left = rect.left + window.scrollX + rect.width / 2 - popWidth / 2;
    if (left < margin) left = margin;
    else if (left + popWidth > vw - margin) left = vw - popWidth - margin;

    let top = rect.bottom + window.scrollY + 8;
    if (rect.bottom + popHeight + 16 > window.innerHeight && rect.top - popHeight - 8 > 10) {
      top = rect.top + window.scrollY - popHeight - 8;
    }

    setJummalPopoverStyle({
      position: 'absolute',
      top: `${top}px`,
      left: `${left}px`,
      opacity: 1,
      pointerEvents: 'auto',
    });
  }, [isWordJummalOpen, wordJummalHint, jummalPopoverScope]);

  const handleTriggerJummalValueSearch = (val: number, method: 'eastern' | 'western' | 'zaytouna', westernVal?: number) => {
    setIsWordJummalOpen(false);
    const scopeToken = jummalPopoverScope === 'ayah' ? ' آية' : '';
    const methodToken = method === 'zaytouna' ? 'زيتونة' : method === 'western' ? 'جمل غربي' : 'جمل شرقي';
    const numToken = method === 'zaytouna' && westernVal && westernVal !== val ? `${val}/${westernVal}` : String(val);
    onNewSearch(`${numToken}${scopeToken} ${methodToken}`);
  };

  const toggleMuqattaat = () => {
    const nextState = !isMuqattaatOpen;
    setIsMuqattaatOpen(nextState);
    try {
      localStorage.setItem('qran_muqattaat_open', String(nextState));
    } catch {}
  };

  const handleSurahClick = (item: MuqattaatStatItem) => {
    if (!onSelectMuqattaatFilter) return;
    const currentFilters = (activeMuqattaatFilter || '').split(',').map(f => f.trim()).filter(Boolean);
    const surahKey = `s:${item.surah}`;
    
    let nextFilters: string[];
    if (currentFilters.includes(surahKey)) {
      nextFilters = currentFilters.filter(f => f !== surahKey);
    } else if (currentFilters.includes(item.letters)) {
      nextFilters = currentFilters.filter(f => f !== item.letters);
      nextFilters.push(surahKey);
    } else {
      nextFilters = [...currentFilters, surahKey];
    }
    onSelectMuqattaatFilter(nextFilters.join(','));
  };

  const handleFormulaClick = (formula: string) => {
    if (!onSelectMuqattaatFilter) return;
    const currentFilters = (activeMuqattaatFilter || '').split(',').map(f => f.trim()).filter(Boolean);
    let nextFilters: string[];
    if (currentFilters.includes(formula)) {
      nextFilters = currentFilters.filter(f => f !== formula);
    } else {
      const formulaSurahKeys = FULL_29_MUQATTAAT_LIST.filter(s => s.letters === formula).map(s => `s:${s.surah}`);
      nextFilters = currentFilters.filter(f => !formulaSurahKeys.includes(f));
      nextFilters.push(formula);
    }
    onSelectMuqattaatFilter(nextFilters.join(','));
  };

  const targetSurahObj = targetSurahNumber ? QURAN_INDEX[targetSurahNumber - 1] : null;

  return (
    <div className="mb-2.5 bg-surface rounded-xl border border-border-default shadow-2xs overflow-hidden transition-all">
      {/* Discreet spelling correction banner if applicable */}
      {correctedQuery && !isRootSearch && (
        <div className="px-3 py-2 bg-blue-500/10 border-b border-blue-500/20 text-xs text-text-secondary flex items-center justify-between gap-2 flex-wrap">
          <span>
            لم نجد نتائج لـ "{query}". نعرض أقرب لفظ: <strong className="text-primary font-bold">{correctedQuery}</strong>
          </span>
          <button 
            onClick={() => onNewSearch(query)} 
            className="text-xs font-bold text-primary hover:underline cursor-pointer"
          >
            البحث عن "{query}" كما هي
          </button>
        </div>
      )}

      {/* Main Compact Single-Row Command Bar */}
      <div className="p-2 sm:p-2.5 flex items-center justify-between gap-2 flex-wrap">
        {/* Right side (RTL): Quick Mode Toggles + Stats Pills */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {searchType === 'text' && !targetLetter && (isSingleWordSearch || isRootSearch) && onToggleRootSearch && (
            <button
              type="button"
              onClick={() => onToggleRootSearch(!isRootSearch)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                isRootSearch
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'bg-surface-subtle text-text-secondary border border-border-default hover:text-text-primary hover:bg-surface-hover'
              }`}
              title="البحث عن كافة تصريفات ومشتقات هذا الجذر في شيفرة الهدهد"
            >
              <span>🌱</span>
              <span>{isRootSearch ? 'البحث بالجذر (مُفعّل)' : 'البحث بالجذر'}</span>
            </button>
          )}

          {searchType === 'text' && !targetLetter && isSingleWordSearch && !isRootSearch && (
            <button
              type="button"
              onClick={() => setExactMatch(!exactMatch)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                exactMatch
                  ? 'bg-purple-600 text-white shadow-2xs'
                  : 'bg-surface-subtle text-text-secondary border border-border-default hover:text-text-primary hover:bg-surface-hover'
              }`}
              title="تفعيل المطابقة التامة للحروف فقط"
            >
              <span>{exactMatch ? '✓' : '🎯'}</span>
              <span>مطابقة تامة ({exactOccurrences})</span>
            </button>
          )}

          {searchType === 'number' && onChangeNumberMode ? (
            <div className="flex items-center gap-1 flex-wrap">
              <button
                type="button"
                onClick={() => onChangeNumberMode('ayah_number')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  numericMode === 'ayah_number'
                    ? 'bg-primary text-white shadow-2xs'
                    : 'bg-surface-subtle text-text-secondary border border-border-default hover:text-text-primary hover:bg-surface-hover'
                }`}
                title="البحث عن الآيات التي تحمل هذا الرقم في السور"
              >
                <UnifiedAyahIcon className="w-3.5 h-3.5" />
                <span>رقم الآية</span>
              </button>
              {(enableJummal || Boolean(jummalMethod)) && (
                <button
                  type="button"
                  onClick={() => onChangeNumberMode(jummalMethod ? (`jummal_${jummalMethod}` as NumericSearchMode) : 'jummal_eastern')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    jummalMethod
                      ? (jummalMethod === 'zaytouna'
                          ? 'bg-teal-600 text-white shadow-2xs'
                          : jummalMethod === 'western'
                          ? 'bg-amber-600 text-white shadow-2xs'
                          : 'bg-emerald-600 text-white shadow-2xs')
                      : 'bg-surface-subtle text-text-secondary border border-border-default hover:text-text-primary hover:bg-surface-hover'
                  }`}
                  title="البحث في الكلمات والآيات بحساب الجُمَّل العثماني (شرقي / غربي / زيتونة)"
                >
                  <span>{jummalMethod === 'zaytouna' ? '🫒' : '🔢'}</span>
                  <span>الجُمَّل</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onChangeNumberMode('word_count')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  numericMode === 'word_count'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'bg-surface-subtle text-text-secondary border border-border-default hover:text-text-primary hover:bg-surface-hover'
                }`}
                title="البحث عن الآيات حسب عدد كلماتها بالرسم العثماني"
              >
                <span>📝</span>
                <span>عدد الكلمات</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeNumberMode('letter_count')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  numericMode === 'letter_count'
                    ? 'bg-sky-600 text-white shadow-2xs'
                    : 'bg-surface-subtle text-text-secondary border border-border-default hover:text-text-primary hover:bg-surface-hover'
                }`}
                title="البحث في الكلمات والآيات حسب عدد حروفها المرسومة بالرسم العثماني"
              >
                <span>🔤</span>
                <span>عدد الأحرف</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeNumberMode('digit_sum')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  numericMode === 'digit_sum'
                    ? 'bg-amber-600 text-white shadow-2xs'
                    : 'bg-surface-subtle text-text-secondary border border-border-default hover:text-text-primary hover:bg-surface-hover'
                }`}
                title="إظهار الآيات التي يساوي مجموع خانات أرقامها هذا الرقم"
              >
                <span>🧮</span>
                <span>مجموع الأرقام</span>
              </button>
            </div>
          ) : (
            searchType === 'number' && onToggleDigitSum && (
              <button
                type="button"
                onClick={() => onToggleDigitSum(!isDigitSum)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  isDigitSum
                    ? 'bg-amber-600 text-white shadow-2xs'
                    : 'bg-surface-subtle text-text-secondary border border-border-default hover:text-text-primary hover:bg-surface-hover'
                }`}
                title="إظهار الآيات التي يساوي مجموع أرقامها هذا الرقم"
              >
                <span>🧮</span>
                <span>{isDigitSum ? 'مجموع الأرقام (مُفعّل)' : 'مجموع أرقام الآيات'}</span>
              </button>
            )
          )}

          {/* Total count pill */}
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30">
            <UnifiedAyahIcon className="w-3.5 h-3.5" />
            <span>{displayedResultsCount} آية</span>
          </span>

          {/* Occurrences count (if single word) */}
          {searchType === 'text' && isSingleWordSearch && !isRootSearch && generalOccurrences > 0 && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-500/15 text-blue-800 dark:text-blue-300 border border-blue-500/30" title="إجمالي مرات ورود الكلمة">
              {generalOccurrences} تكراراً
            </span>
          )}

          {targetSurahObj && (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold px-2 py-0.5 rounded-md bg-surface-subtle border border-border-default text-text-secondary">
              <span>في {targetSurahObj.name}</span>
              {onClearScope && (
                <button
                  type="button"
                  onClick={onClearScope}
                  className="text-text-muted hover:text-text-primary transition-colors cursor-pointer"
                  title="البحث في القرآن كاملاً"
                  aria-label="إزالة نطاق السورة"
                >
                  ×
                </button>
              )}
            </span>
          )}

          {targetJuzNumber && (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold px-2 py-0.5 rounded-md bg-surface-subtle border border-border-default text-text-secondary">
              <span>في {getJuzDisplayName(targetJuzNumber)}</span>
              {onClearScope && (
                <button
                  type="button"
                  onClick={onClearScope}
                  className="text-text-muted hover:text-text-primary transition-colors cursor-pointer"
                  title="البحث في القرآن كاملاً"
                  aria-label="إزالة نطاق الجزء"
                >
                  ×
                </button>
              )}
            </span>
          )}

          {targetAyahNumberFilter && (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold px-2 py-0.5 rounded-md bg-surface-subtle border border-border-default text-text-secondary">
              <span>في الآيات رقم {targetAyahNumberFilter}</span>
              {onClearScope && (
                <button
                  type="button"
                  onClick={onClearScope}
                  className="text-text-muted hover:text-text-primary transition-colors cursor-pointer"
                  title="البحث في كل الآيات"
                  aria-label="إزالة تصفية رقم الآية"
                >
                  ×
                </button>
              )}
            </span>
          )}

          {/* Discreet Uthmani Jummal hint pill (Scenario 4) */}
          {searchType === 'text' && wordJummalHint && (
            <button
              ref={jummalTriggerRef}
              type="button"
              onClick={() => setIsWordJummalOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono font-medium border transition-colors cursor-pointer ${
                isWordJummalOpen
                  ? 'bg-surface-hover text-text-primary border-border-default shadow-2xs'
                  : 'bg-surface-subtle/70 hover:bg-surface-hover text-text-muted hover:text-text-primary border-border-default/60'
              }`}
              title="قيمة الجُمَّل العثماني — اضغط للبحث بهذه القيمة"
              aria-expanded={isWordJummalOpen}
            >
              <span>∑</span>
              <span>
                {wordJummalHint.easternTotal === wordJummalHint.westernTotal
                  ? wordJummalHint.easternTotal
                  : `${wordJummalHint.easternTotal}/${wordJummalHint.westernTotal}`}
              </span>
            </button>
          )}

          {/* Active Muqattaat filter pill */}
          {activeMuqattaatFilter && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30">
              <span>تصفية: {activeMuqattaatFilter}</span>
              {onClearMuqattaatFilter && (
                <button
                  type="button"
                  onClick={onClearMuqattaatFilter}
                  className="hover:text-red-500 px-0.5 cursor-pointer"
                  title="إلغاء تصفية السور"
                >
                  ✕
                </button>
              )}
            </span>
          )}
        </div>

        {/* Left side (RTL): Action Buttons */}
        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          {/* Play All */}
          <button
            type="button"
            onClick={onPlayAll}
            disabled={isPlaybackLoading || displayedResultsCount === 0}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-white bg-primary hover:bg-primary-hover active:scale-95 transition-all shadow-xs disabled:opacity-50 cursor-pointer"
            title="تشغيل متتالٍ لآيات النتائج"
          >
            {isPlaybackLoading ? <SpinnerIcon className="w-4 h-4 animate-spin" /> : <PlayIcon className="w-4 h-4" />}
            <span>تشغيل الكل</span>
          </button>

          {/* Copy All */}
          <button
            type="button"
            onClick={onCopyAll}
            disabled={isAllCopied || displayedResultsCount === 0}
            className="p-2 rounded-xl text-text-secondary hover:text-text-primary bg-surface-subtle hover:bg-surface border border-border-default transition-all cursor-pointer shadow-2xs"
            title="نسخ الآيات المطابقة للحافظة"
            aria-label="نسخ جميع النتائج"
          >
            {isAllCopied ? <CheckIcon className="w-4 h-4 text-emerald-500" /> : <DocumentDuplicateIcon className="w-4 h-4" />}
          </button>

          {/* Download Text File (Export) */}
          {onDownloadAll && (
            <button
              type="button"
              onClick={onDownloadAll}
              disabled={displayedResultsCount === 0}
              className="p-2 rounded-xl text-text-secondary hover:text-text-primary bg-surface-subtle hover:bg-surface border border-border-default transition-all cursor-pointer shadow-2xs"
              title="تحميل نتائج البحث كملف نصي (TXT)"
              aria-label="تحميل النتائج كملف"
            >
              <DownloadIcon className="w-4 h-4" />
            </button>
          )}

          {/* Share */}
          <button
            type="button"
            onClick={onShareSearch}
            className="p-2 rounded-xl text-text-secondary hover:text-text-primary bg-surface-subtle hover:bg-surface border border-border-default transition-all cursor-pointer shadow-2xs"
            title="مشاركة رابط البحث مع الفلاتر"
            aria-label="مشاركة رابط البحث"
          >
            {isShareCopied ? <CheckIcon className="w-4 h-4 text-emerald-500" /> : <ShareIcon className="w-4 h-4" />}
          </button>

          {/* Save Search Bookmark */}
          {onSaveSearch && searchType === 'text' && (
            <button
              type="button"
              onClick={onSaveSearch}
              className="p-2 rounded-xl text-text-secondary hover:text-text-primary bg-surface-subtle hover:bg-surface border border-border-default transition-all cursor-pointer shadow-2xs"
              title="حفظ البحث في المفضلة"
              aria-label="حفظ البحث في المفضلة"
            >
              <BookmarkIcon className="w-4 h-4" />
            </button>
          )}

          {/* Copy Highlighted Words (if present) */}
          {onCopyHighlightedWords && highlightedWordsCount > 0 && (
            <button
              type="button"
              onClick={onCopyHighlightedWords}
              className="flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-bold text-text-secondary hover:text-text-primary bg-surface-subtle hover:bg-surface border border-border-default transition-all cursor-pointer shadow-2xs"
              title={copyHighlightedToast || "نسخ الألفاظ المستخرجة وتكرارها"}
              aria-label="نسخ الكلمات المظللة"
            >
              {isHighlightedCopied ? <CheckIcon className="w-4 h-4 text-emerald-500" /> : <DocumentDuplicateIcon className="w-4 h-4" />}
              <span className="hidden sm:inline font-mono text-[11px]">({highlightedWordsCount})</span>
            </button>
          )}

          {/* Noorani Surahs 29-Map Button - Icon ONLY, works in both text & number search */}
          {allMuqattaatStats && allMuqattaatStats.length > 0 && (
            <button
              type="button"
              onClick={toggleMuqattaat}
              className={`p-2 rounded-xl transition-all cursor-pointer shadow-2xs border ${
                isMuqattaatOpen
                  ? 'bg-primary text-white border-primary shadow-xs'
                  : activeMuqattaatFilter
                  ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30'
                  : 'text-text-secondary hover:text-text-primary bg-surface-subtle hover:bg-surface border border-border-default'
              }`}
              title="خريطة السور النورانية الـ 29 (فتح/إغلاق)"
              aria-label="خريطة السور النورانية"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="7" height="7" rx="1.5" />
                <rect x="14" y="3" width="7" height="7" rx="1.5" />
                <rect x="3" y="14" width="7" height="7" rx="1.5" />
                <rect x="14" y="14" width="7" height="7" rx="1.5" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* Sub-Bar for Jummal / Word Count / Letter Count (Clean Matrix Controls) */}
      {searchType === 'number' && jummalMethod && onChangeJummalScope && (
        <div className="border-t border-border-subtle px-2.5 py-2 bg-surface-subtle/70 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            {onChangeNumberMode && (
              <div className="inline-flex items-center bg-surface p-0.5 rounded-lg border border-border-default text-[11px]">
                <button
                  type="button"
                  onClick={() => onChangeNumberMode('jummal_eastern')}
                  className={`px-2 py-0.5 rounded-md font-bold transition-all cursor-pointer ${
                    jummalMethod === 'eastern'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  شرقي
                </button>
                <button
                  type="button"
                  onClick={() => onChangeNumberMode('jummal_western')}
                  className={`px-2 py-0.5 rounded-md font-bold transition-all cursor-pointer ${
                    jummalMethod === 'western'
                      ? 'bg-amber-600 text-white shadow-2xs'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  غربي
                </button>
                <button
                  type="button"
                  onClick={() => onChangeNumberMode('jummal_zaytouna')}
                  className={`px-2 py-0.5 rounded-md font-bold transition-all cursor-pointer ${
                    jummalMethod === 'zaytouna'
                      ? 'bg-teal-600 text-white shadow-2xs'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                  title="شرقي قبل كلمة زيتونة (النور 24:35) وغربي من عندها فما بعد"
                >
                  🫒 زيتونة
                </button>
              </div>
            )}

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => onChangeJummalScope('word')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                  jummalScope === 'word'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                    : 'bg-surface text-text-secondary border-border-default hover:text-text-primary hover:bg-surface-hover'
                }`}
              >
                <span>كلمات قيمتها {jummalMethod === 'zaytouna' && zaytounaWesternTarget ? `${query} / ${zaytounaWesternTarget}` : query}</span>
                <span className={`px-1.5 py-0.2 rounded font-mono text-[10px] ${
                  jummalScope === 'word'
                    ? 'bg-white/25 text-white'
                    : 'bg-surface-subtle text-text-muted'
                }`}>
                  {jummalWordScopeCount} آية
                </span>
              </button>

              <button
                type="button"
                onClick={() => onChangeJummalScope('ayah')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                  jummalScope === 'ayah'
                    ? 'bg-amber-600 text-white border-amber-600 shadow-2xs'
                    : 'bg-surface text-text-secondary border-border-default hover:text-text-primary hover:bg-surface-hover'
                }`}
              >
                <span>آيات مجموعها {jummalMethod === 'zaytouna' && zaytounaWesternTarget ? `${query} / ${zaytounaWesternTarget}` : query}</span>
                <span className={`px-1.5 py-0.2 rounded font-mono text-[10px] ${
                  jummalScope === 'ayah'
                    ? 'bg-white/25 text-white'
                    : 'bg-surface-subtle text-text-muted'
                }`}>
                  {jummalAyahScopeCount} آية
                </span>
              </button>
            </div>
          </div>

          <span className="text-[11px] font-medium text-text-muted">
            وفق الرسم العثماني (
            {jummalMethod === 'zaytouna'
              ? zaytounaWesternTarget
                ? `زيتونة: شرقي (${query}) قبل النور 24:35 / غربي (${zaytounaWesternTarget}) بعدها`
                : 'زيتونة: شرقي قبل النور 24:35 / غربي بعدها'
              : jummalMethod === 'eastern'
              ? 'الجُمَّل الشرقي'
              : 'الجُمَّل الغربي'}
            )
          </span>
        </div>
      )}

      {searchType === 'number' && numericMode === 'letter_count' && onChangeJummalScope && (
        <div className="border-t border-border-subtle px-2.5 py-2 bg-surface-subtle/70 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => onChangeJummalScope('word')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                jummalScope === 'word'
                  ? 'bg-sky-600 text-white border-sky-600 shadow-2xs'
                  : 'bg-surface text-text-secondary border-border-default hover:text-text-primary hover:bg-surface-hover'
              }`}
            >
              <span>كلمات من {searchRangeMax ? `${query}–${searchRangeMax}` : query} أحرف</span>
              <span className={`px-1.5 py-0.2 rounded font-mono text-[10px] ${
                jummalScope === 'word' ? 'bg-white/25 text-white' : 'bg-surface-subtle text-text-muted'
              }`}>
                {jummalWordScopeCount} آية
              </span>
            </button>

            <button
              type="button"
              onClick={() => onChangeJummalScope('ayah')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                jummalScope === 'ayah'
                  ? 'bg-sky-700 text-white border-sky-700 shadow-2xs'
                  : 'bg-surface text-text-secondary border-border-default hover:text-text-primary hover:bg-surface-hover'
              }`}
            >
              <span>آيات من {searchRangeMax ? `${query}–${searchRangeMax}` : query} أحرف</span>
              <span className={`px-1.5 py-0.2 rounded font-mono text-[10px] ${
                jummalScope === 'ayah' ? 'bg-white/25 text-white' : 'bg-surface-subtle text-text-muted'
              }`}>
                {jummalAyahScopeCount} آية
              </span>
            </button>
          </div>

          <span className="text-[11px] font-medium text-text-muted">
            الحروف المرسومة بالرسم العثماني (نفس قاعدة الجُمَّل)
          </span>
        </div>
      )}

      {searchType === 'number' && numericMode === 'word_count' && (
        <div className="border-t border-border-subtle px-2.5 py-2 bg-surface-subtle/70 flex items-center justify-between gap-2 flex-wrap text-xs">
          <span className="font-bold text-indigo-700 dark:text-indigo-300">
            📝 آيات مكوّنة من <span className="font-mono">{searchRangeMax ? `${query}–${searchRangeMax}` : query}</span> كلمات
          </span>
          <span className="text-[11px] font-medium text-text-muted">
            وفق الرسم العثماني (مستثنياً علامات الوقف والسجدة والحزب)
          </span>
        </div>
      )}

      {/* Slide-down Noorani Surahs 29-Map Drawer (سحاب بيفتح ويسكر - منمنم بسطرين أو ثلاثة) */}
      {isMuqattaatOpen && allMuqattaatStats && allMuqattaatStats.length > 0 && (
        <div className="border-t border-border-subtle p-2.5 sm:p-3 bg-surface-subtle/90 animate-fade-in space-y-2">
          {/* Dynamic Top Hint & Info Banner */}
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-surface border border-border-default text-xs min-h-[34px]">
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              {hoveredSurah ? (
                <>
                  <span className="font-bold text-text-primary text-xs sm:text-sm">
                    سورة {hoveredSurah.name} ({hoveredSurah.surah})
                  </span>
                  <span className="font-uthmani text-xs sm:text-sm font-bold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30">
                    فاتحتها: [{hoveredSurah.letters}]
                  </span>
                  {hoveredSurah.isMentioned ? (
                    <span className="text-emerald-700 dark:text-emerald-400 font-bold bg-emerald-500/10 px-1.5 py-0.2 rounded text-[11px] sm:text-xs">
                      {searchType === 'number' && hoveredSurah.count === hoveredSurah.ayahsCount
                        ? `${hoveredSurah.ayahsCount} ${hoveredSurah.ayahsCount === 1 ? 'آية مطابقة' : hoveredSurah.ayahsCount <= 10 ? 'آيات مطابقة' : 'آية مطابقة'}`
                        : `وردت ${hoveredSurah.count} مرة في ${hoveredSurah.ayahsCount} آية`}
                    </span>
                  ) : (
                    <span className="text-text-muted text-[11px]">
                      {searchType === 'number' ? 'لا توجد نتائج مطابقة في هذه السورة' : 'لم ترد في هذه السورة'}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-text-muted text-[11px]">
                  مرّر الفأرة أو انقر على أي فاتحة لعرض اسم السورة وتكرارها وتصفيتها
                </span>
              )}
            </div>

            {activeMuqattaatFilter && onSelectMuqattaatFilter && (
              <button
                type="button"
                onClick={() => onSelectMuqattaatFilter('')}
                className="text-xs text-red-500 hover:text-red-600 dark:text-red-400 hover:underline font-bold cursor-pointer shrink-0"
              >
                إلغاء التصفية ✕
              </button>
            )}
          </div>

          {/* Compact Chips: Letters + Count only (Fits in 2-3 rows) */}
          <div className="flex flex-wrap gap-1 sm:gap-1.5 items-center justify-center sm:justify-start">
            {allMuqattaatStats.map((item) => (
              <button
                key={item.surah}
                type="button"
                onMouseEnter={() => setHoveredSurah(item)}
                onClick={() => {
                  setHoveredSurah(item);
                  handleSurahClick(item);
                }}
                className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer border select-none ${
                  item.isFilterActive
                    ? 'bg-primary text-white border-primary shadow-xs ring-2 ring-primary/30 scale-105'
                    : item.isMentioned
                    ? 'bg-surface hover:bg-primary/10 border-border-default text-text-primary hover:border-primary/50 shadow-2xs'
                    : 'bg-surface/50 hover:bg-surface border-border-subtle/60 text-text-muted/70 opacity-60 hover:opacity-100'
                }`}
                title={`سورة ${item.name} (${item.surah}) - فاتحتها [${item.letters}] - تكررت ${item.count} مرة`}
                aria-label={`سورة ${item.name}`}
              >
                <span className="font-uthmani font-bold text-xs sm:text-sm">{item.letters}</span>
                <span className={`px-1 py-0.2 rounded font-mono text-[10px] font-bold ${
                  item.count > 0 
                    ? (item.isFilterActive ? 'bg-white/25 text-white' : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300')
                    : 'bg-black/5 dark:bg-white/5 text-text-muted'
                }`}>
                  {item.count}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Discreet Jummal Value Quick-Search Popover */}
      {isWordJummalOpen && wordJummalHint && createPortal(
        <div
          ref={jummalPopoverRef}
          style={jummalPopoverStyle}
          dir="rtl"
          className="z-50 bg-surface rounded-2xl shadow-xl border border-border-default p-3 w-72 sm:w-80 animate-fade-in text-text-primary backdrop-blur-md space-y-2.5"
          role="dialog"
          aria-label={`البحث بقيمة جُمَّل ${wordJummalHint.cleanedQuery}`}
        >
          <div className="flex items-start justify-between gap-2 pb-2 border-b border-border-subtle">
            <div className="min-w-0">
              <div className="text-xs font-bold text-text-primary truncate">
                قيمة «{wordJummalHint.cleanedQuery}»
              </div>
              <div className="text-[11px] text-text-muted mt-0.5 flex items-center gap-1 flex-wrap">
                <span>الرسم العثماني:</span>
                <span className="font-uthmani text-sm text-text-secondary font-bold">
                  {wordJummalHint.uthmaniDisplay}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsWordJummalOpen(false)}
              className="text-text-muted hover:text-text-primary p-1 rounded-full hover:bg-surface-hover transition-colors cursor-pointer shrink-0"
              title="إغلاق"
            >
              <ClearIcon className="w-4 h-4" />
            </button>
          </div>

          {/* Scope switcher inside popover */}
          <div className="grid grid-cols-2 gap-1 bg-surface-subtle p-1 rounded-xl border border-border-default/60 text-[11px]">
            <button
              type="button"
              onClick={() => setJummalPopoverScope('word')}
              className={`py-1 rounded-lg font-bold transition-all cursor-pointer ${
                jummalPopoverScope === 'word'
                  ? 'bg-primary text-white shadow-2xs'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              كلمات بنفس القيمة
            </button>
            <button
              type="button"
              onClick={() => setJummalPopoverScope('ayah')}
              className={`py-1 rounded-lg font-bold transition-all cursor-pointer ${
                jummalPopoverScope === 'ayah'
                  ? 'bg-primary text-white shadow-2xs'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              آيات بنفس المجموع
            </button>
          </div>

          <div className="space-y-1.5 text-xs">
            <button
              type="button"
              onClick={() => handleTriggerJummalValueSearch(wordJummalHint.easternTotal, 'eastern')}
              className="w-full px-2.5 py-2 rounded-xl bg-surface-subtle/70 hover:bg-emerald-500/10 border border-border-default/80 hover:border-emerald-500/35 flex items-center justify-between transition-colors cursor-pointer"
            >
              <span className="font-bold text-text-primary">الجُمَّل الشرقي</span>
              <span className="inline-flex items-center gap-1.5 font-mono font-bold text-emerald-700 dark:text-emerald-300">
                <span>{wordJummalHint.easternTotal}</span>
                <span className="text-[10px] font-sans">بحث ⟵</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleTriggerJummalValueSearch(wordJummalHint.westernTotal, 'western')}
              className="w-full px-2.5 py-2 rounded-xl bg-surface-subtle/70 hover:bg-amber-500/10 border border-border-default/80 hover:border-amber-500/35 flex items-center justify-between transition-colors cursor-pointer"
            >
              <span className="font-bold text-text-primary">الجُمَّل الغربي</span>
              <span className="inline-flex items-center gap-1.5 font-mono font-bold text-amber-700 dark:text-amber-300">
                <span>{wordJummalHint.westernTotal}</span>
                <span className="text-[10px] font-sans">بحث ⟵</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                handleTriggerJummalValueSearch(
                  wordJummalHint.easternTotal,
                  'zaytouna',
                  wordJummalHint.westernTotal
                )
              }
              className="w-full px-2.5 py-2 rounded-xl bg-surface-subtle/70 hover:bg-teal-500/10 border border-border-default/80 hover:border-teal-500/35 flex items-center justify-between gap-2 transition-colors cursor-pointer"
              title="شرقي قبل كلمة زيتونة (النور 24:35) وغربي من عندها فما بعد"
            >
              <span className="font-bold text-text-primary">🫒 زيتونة</span>
              <span className="inline-flex items-center gap-1.5 font-mono font-bold text-teal-700 dark:text-teal-300">
                <span>
                  {wordJummalHint.easternTotal === wordJummalHint.westernTotal
                    ? wordJummalHint.easternTotal
                    : `${wordJummalHint.easternTotal} / ${wordJummalHint.westernTotal}`}
                </span>
                <span className="text-[10px] font-sans">بحث ⟵</span>
              </span>
            </button>

            {wordJummalHint.letterCount > 0 && (
              <div className="pt-1.5 mt-1.5 border-t border-border-subtle space-y-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsWordJummalOpen(false);
                    const cmd = jummalPopoverScope === 'ayah'
                      ? `${wordJummalHint.letterCount} حرف آية`
                      : `${wordJummalHint.letterCount} حروف`;
                    onNewSearch(cmd);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-surface-subtle/60 hover:bg-sky-500/10 border border-border-default/80 hover:border-sky-500/35 flex items-center justify-between transition-colors cursor-pointer"
                  title={`البحث عن ${jummalPopoverScope === 'ayah' ? 'الآيات' : 'الكلمات'} ذات ${wordJummalHint.letterCount} أحرف عثمانية`}
                >
                  <span className="font-bold text-text-secondary">🔤 عدد الأحرف (عثماني)</span>
                  <span className="inline-flex items-center gap-1.5 font-mono font-bold text-sky-700 dark:text-sky-300">
                    <span>{wordJummalHint.letterCount} ح</span>
                    <span className="text-[10px] font-sans">بحث ⟵</span>
                  </span>
                </button>

                {wordJummalHint.wordCount > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsWordJummalOpen(false);
                      onNewSearch(`${wordJummalHint.wordCount} كلمات`);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-xl bg-surface-subtle/60 hover:bg-indigo-500/10 border border-border-default/80 hover:border-indigo-500/35 flex items-center justify-between transition-colors cursor-pointer"
                    title={`البحث عن الآيات المكوّنة من ${wordJummalHint.wordCount} كلمات`}
                  >
                    <span className="font-bold text-text-secondary">📝 عدد الكلمات</span>
                    <span className="inline-flex items-center gap-1.5 font-mono font-bold text-indigo-700 dark:text-indigo-300">
                      <span>{wordJummalHint.wordCount} ك</span>
                      <span className="text-[10px] font-sans">بحث ⟵</span>
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default UnifiedSearchHeaderBar;
