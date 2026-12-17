import React, { useState, useMemo, useCallback, useEffect } from 'react';
import type { PhraseFilterItem, DiacriticVariantItem } from './SearchFiltersDrawer';
import type { Ayah } from '../../types';
import FormattedDiacriticWord from './FormattedDiacriticWord';
import { ClearIcon, CheckIcon, DocumentDuplicateIcon, ListBulletIcon } from '../icons';
import { escapeRegExp, formatSurahNameForDisplay, copyToClipboard, normalizeArabicText, normalizeForDaggerAlifSearch, cleanVoweledText, formatDaggerAlifPatternForDisplay, type WordPositionMode } from '../../utils/text';
import { getAyahInEdition } from '../../utils/quranLookup';
import {
  analyzeWordDiacritics,
  HARAKAH_CATEGORY_META,
  HARAKAH_CATEGORIES_ORDERED,
  type DiacriticSortMode,
  type HarakahCategory,
  type WordDiacriticAnalysis,
} from '../../utils/diacriticSorting';

interface QuickFilterCapsulesProps {
  diacriticVariants: DiacriticVariantItem[];
  activeDiacriticFilter: string;
  onSelectDiacritic: (diacritic: string) => void;
  phraseFilters: PhraseFilterItem[];
  activePhraseFilter: string;
  onSelectPhrase: (phrase: string) => void;
  resultsCount: number;
  totalResultsCount?: number;
  neighboringWords?: string[];
  onNeighborClick?: (word: string) => void;
  isRootSearch?: boolean;
  isDaggerAlifSearch?: boolean;
  isSingleWordSearch?: boolean;
  wordPositionMode?: WordPositionMode;
  onChangeWordPositionMode?: (mode: WordPositionMode) => void;
  positionCounts?: { any: number; start: number; middle: number; end: number };
  // Detailed analysis copy props
  query?: string;
  allResults?: Ayah[];
  displayedResults?: Ayah[];
  displayEditionData?: any[];
}

export interface EnrichedDiacriticItem extends DiacriticVariantItem {
  analysis: WordDiacriticAnalysis;
}

const INITIAL_LIMIT = 8;

const POSITION_OPTIONS: { id: WordPositionMode; label: string; title: string }[] = [
  { id: 'any', label: 'الكل', title: 'مطابقة النمط في أي موضع داخل الكلمة' },
  { id: 'start', label: 'بداية الكلمة', title: 'الكلمات التي تبدأ بالنمط (اختصار: كلمة*)' },
  { id: 'middle', label: 'وسط الكلمة', title: 'الكلمات التي يقع النمط في وسطها فقط (اختصار: *كلمة*)' },
  { id: 'end', label: 'نهاية الكلمة', title: 'الكلمات التي تنتهي بالنمط (اختصار: *كلمة)' },
];

const SORT_OPTIONS: { id: DiacriticSortMode; label: string; title: string; diacriticsOnly?: boolean }[] = [
  { id: 'freq', label: 'الأكثر تكراراً', title: 'ترتيب تنازلي حسب عدد مرات الورود في القرآن' },
  { id: 'alpha', label: 'أبجدياً (أ-ي)', title: 'ترتيب هجائي معجمي لتجميع المشتقات المتقاربة' },
  { id: 'ending', label: 'حركة الآخر', title: 'فرز وفصل الصيغ حسب حركة الحرف الأخير (الضم، الفتح، الكسر، السكون)', diacriticsOnly: true },
];

export const QuickFilterCapsules: React.FC<QuickFilterCapsulesProps> = ({
  diacriticVariants,
  activeDiacriticFilter,
  onSelectDiacritic,
  phraseFilters,
  activePhraseFilter,
  onSelectPhrase,
  resultsCount,
  totalResultsCount,
  neighboringWords = [],
  onNeighborClick,
  isRootSearch = false,
  isDaggerAlifSearch = false,
  isSingleWordSearch = false,
  wordPositionMode = 'any',
  onChangeWordPositionMode,
  positionCounts,
  query,
  allResults = [],
  displayedResults = [],
  displayEditionData = [],
}) => {
  const [activeMode, setActiveMode] = useState<'diacritics' | 'phrases' | 'neighbors'>(
    isRootSearch || isDaggerAlifSearch || diacriticVariants.length > 1
      ? 'diacritics'
      : phraseFilters.length > 1
      ? 'phrases'
      : 'diacritics'
  );

  // When switching into root search or dagger-alif search, ensure Hudhud Cipher tab is active
  useEffect(() => {
    if (isRootSearch || isDaggerAlifSearch) {
      setActiveMode('diacritics');
    }
  }, [isRootSearch, isDaggerAlifSearch]);

  const [sortMode, setSortMode] = useState<DiacriticSortMode>('freq');
  const [isExpanded, setIsExpanded] = useState(false);
  const [isCopiedDetailed, setIsCopiedDetailed] = useState(false);

  const activeDiacriticTokens = useMemo(() => {
    if (!activeDiacriticFilter || activeDiacriticFilter.trim() === '') return [];
    return activeDiacriticFilter.split(',').map(s => s.trim()).filter(Boolean);
  }, [activeDiacriticFilter]);

  const activePhraseTokens = useMemo(() => {
    if (!activePhraseFilter || activePhraseFilter === 'all') return [];
    return activePhraseFilter.split(',').map(s => s.trim()).filter(Boolean);
  }, [activePhraseFilter]);

  const hasMultipleDiacritics =
    diacriticVariants.length > 1 || ((isRootSearch || isDaggerAlifSearch) && diacriticVariants.length > 0);
  // In root search, do not duplicate unvoweled root words in the phrases tab
  const hasPhrases = !isRootSearch && phraseFilters.length > 0;
  const hasNeighbors = !isRootSearch && !isDaggerAlifSearch && neighboringWords.length > 0;

  // Enrich all diacritic variants with morphological & harakah analysis
  const enrichedDiacritics = useMemo<EnrichedDiacriticItem[]>(() => {
    return diacriticVariants.map(item => ({
      ...item,
      analysis: analyzeWordDiacritics(item.word, query),
    }));
  }, [diacriticVariants, query]);

  // Sort Diacritic Variants
  const sortedDiacritics = useMemo<EnrichedDiacriticItem[]>(() => {
    const list = [...enrichedDiacritics];

    list.sort((a, b) => {
      switch (sortMode) {
        case 'alpha': {
          const cmpPlain = a.analysis.plainWord.localeCompare(b.analysis.plainWord, 'ar');
          if (cmpPlain !== 0) return cmpPlain;
          return a.word.localeCompare(b.word, 'ar');
        }
        case 'ending': {
          const catOrderA = HARAKAH_CATEGORY_META[a.analysis.endingCategory].order;
          const catOrderB = HARAKAH_CATEGORY_META[b.analysis.endingCategory].order;
          if (catOrderA !== catOrderB) return catOrderA - catOrderB;
          if (a.analysis.endingSubRank !== b.analysis.endingSubRank) {
            return a.analysis.endingSubRank - b.analysis.endingSubRank;
          }
          return b.count - a.count || a.analysis.plainWord.localeCompare(b.analysis.plainWord, 'ar');
        }
        case 'freq':
        default:
          return b.count - a.count || a.analysis.plainWord.localeCompare(b.analysis.plainWord, 'ar');
      }
    });

    return list;
  }, [enrichedDiacritics, sortMode]);

  // Sort Phrase Filters
  const sortedPhrases = useMemo<PhraseFilterItem[]>(() => {
    const list = [...phraseFilters];
    list.sort((a, b) => {
      if (sortMode === 'alpha') {
        return a.phrase.localeCompare(b.phrase, 'ar');
      }
      return b.count - a.count || a.phrase.localeCompare(b.phrase, 'ar');
    });
    return list;
  }, [phraseFilters, sortMode]);

  // Multi-select toggle for diacritic variants
  const handleToggleDiacritic = (word: string) => {
    const next = activeDiacriticTokens.includes(word)
      ? activeDiacriticTokens.filter(t => t !== word)
      : [...activeDiacriticTokens, word];
    onSelectDiacritic(next.join(','));
  };

  // Toggle all words belonging to a specific Harakah group in the ayah results filter
  const handleToggleHarakahGroupInAyahs = useCallback(
    (items: EnrichedDiacriticItem[]) => {
      if (items.length === 0) return;
      const groupWords = items.map(i => i.word);
      const allSelected = groupWords.every(w => activeDiacriticTokens.includes(w));
      if (allSelected) {
        const remaining = activeDiacriticTokens.filter(w => !groupWords.includes(w));
        onSelectDiacritic(remaining.join(','));
      } else {
        const merged = Array.from(new Set([...activeDiacriticTokens, ...groupWords]));
        onSelectDiacritic(merged.join(','));
      }
    },
    [activeDiacriticTokens, onSelectDiacritic]
  );

  // Multi-select toggle for phrase filters
  const handleTogglePhrase = (phrase: string) => {
    const next = activePhraseTokens.includes(phrase)
      ? activePhraseTokens.filter(t => t !== phrase)
      : [...activePhraseTokens, phrase];
    onSelectPhrase(next.length === 0 ? 'all' : next.join(','));
  };

  const handleClearAll = () => {
    if (activeDiacriticTokens.length > 0) onSelectDiacritic('');
    if (activePhraseTokens.length > 0) onSelectPhrase('all');
  };

  const handleModeChange = (mode: 'diacritics' | 'phrases' | 'neighbors') => {
    setActiveMode(mode);
    setIsExpanded(false);
    if (mode !== 'diacritics' && sortMode === 'ending') {
      setSortMode('freq');
    }
  };

  const handleSortModeChange = (newSort: DiacriticSortMode) => {
    setSortMode(newSort);
    if (newSort === 'ending') {
      setIsExpanded(true);
    }
  };

  const hasAnyFilterActive = activeDiacriticTokens.length > 0 || activePhraseTokens.length > 0;
  const isGroupedByHarakah = activeMode === 'diacritics' && sortMode === 'ending';

  // Sliced items calculation with safe fallback for active tokens
  const currentTotalCount =
    activeMode === 'diacritics'
      ? sortedDiacritics.length
      : activeMode === 'phrases'
      ? sortedPhrases.length
      : neighboringWords.length;

  const visibleDiacritics = useMemo(() => {
    if (isExpanded || isGroupedByHarakah || sortedDiacritics.length <= INITIAL_LIMIT) {
      return sortedDiacritics;
    }
    const initial = sortedDiacritics.slice(0, INITIAL_LIMIT);
    const activeBeyond = sortedDiacritics
      .slice(INITIAL_LIMIT)
      .filter(item => activeDiacriticTokens.includes(item.word));
    return [...initial, ...activeBeyond];
  }, [isExpanded, isGroupedByHarakah, sortedDiacritics, activeDiacriticTokens]);

  const visiblePhrases = useMemo(() => {
    if (isExpanded || sortedPhrases.length <= INITIAL_LIMIT) {
      return sortedPhrases;
    }
    const initial = sortedPhrases.slice(0, INITIAL_LIMIT);
    const activeBeyond = sortedPhrases
      .slice(INITIAL_LIMIT)
      .filter(item => activePhraseTokens.includes(item.phrase));
    return [...initial, ...activeBeyond];
  }, [isExpanded, sortedPhrases, activePhraseTokens]);

  const visibleNeighbors = useMemo(() => {
    if (isExpanded || neighboringWords.length <= INITIAL_LIMIT) {
      return neighboringWords;
    }
    return neighboringWords.slice(0, INITIAL_LIMIT);
  }, [isExpanded, neighboringWords]);

  /**
   * Detailed Categorized Copy:
   * Copies each selected (or all visible/sorted when none selected) diacritic variant/phrase
   * separately into its own distinct section with exact occurrences, ending harakah info,
   * Surah name, Ayah number, and vocalized Quranic text in brackets ﴿...﴾.
   */
  const handleCopyDetailedAnalysis = useCallback(async () => {
    let targetItems: { token: string; expectedCount: number; harakahNote?: string }[] = [];
    let modeLabel = '';

    if (activeMode === 'diacritics') {
      const sourceList =
        activeDiacriticTokens.length > 0
          ? sortedDiacritics.filter(v => activeDiacriticTokens.includes(v.word))
          : sortedDiacritics;

      const finalSource =
        sourceList.length > 0
          ? sourceList
          : activeDiacriticTokens.map(w => {
              const found = enrichedDiacritics.find(
                v => v.word === w || cleanVoweledText(v.word) === cleanVoweledText(w)
              );
              return (
                found || {
                  word: w,
                  count: 0,
                  analysis: analyzeWordDiacritics(w, query),
                }
              );
            });

      targetItems = finalSource.map(v => ({
        token: v.word,
        expectedCount: v.count,
        harakahNote: `حركة الآخر: ${v.analysis.endingDetail}`,
      }));
      modeLabel = 'شيفرة الهدهد';
    } else if (activeMode === 'phrases') {
      if (activePhraseTokens.length > 0) {
        targetItems = sortedPhrases
          .filter(f => activePhraseTokens.includes(f.phrase))
          .map(f => ({ token: f.phrase, expectedCount: f.count }));
      } else {
        targetItems = sortedPhrases.map(p => ({ token: p.phrase, expectedCount: p.count }));
      }
      modeLabel = 'التراكيب المقترنة';
    }

    if (targetItems.length === 0) return;

    const pool = allResults && allResults.length > 0 ? allResults : displayedResults || [];

    const sections: {
      token: string;
      harakahNote?: string;
      ayahCount: number;
      wordOccurrences: number;
      ayahs: {
        surahName: string;
        ayahNumber: number;
        text: string;
      }[];
    }[] = [];

    for (const { token, harakahNote } of targetItems) {
      const cleanTarget = cleanVoweledText(token);
      const normTarget = isDaggerAlifSearch ? normalizeForDaggerAlifSearch(token) : normalizeArabicText(token);
      const matchedAyahs: {
        surahName: string;
        ayahNumber: number;
        text: string;
      }[] = [];
      let totalWordOccurrences = 0;

      for (const ayah of pool) {
        const sNum = ayah.surah?.number || (typeof ayah.surah === 'number' ? ayah.surah : 0);
        const found = getAyahInEdition(displayEditionData, sNum, ayah.numberInSurah);
        const displaySurah = found?.surah;
        const displayAyah = found?.ayah;
        const rawText = String(displayAyah?.text || ayah.text || '').trim();
        if (!rawText) continue;

        let matchesInThisAyah = 0;

        if (activeMode === 'diacritics') {
          const cleanAyah = cleanVoweledText(rawText);
          const ayahWords = cleanAyah.split(' ').filter(Boolean);

          if (!cleanTarget.includes(' ')) {
            matchesInThisAyah = ayahWords.filter(w => w === cleanTarget).length;
          } else {
            const targetParts = cleanTarget.split(' ').filter(Boolean);
            for (let i = 0; i <= ayahWords.length - targetParts.length; i++) {
              let ok = true;
              for (let j = 0; j < targetParts.length; j++) {
                if (ayahWords[i + j] !== targetParts[j]) {
                  ok = false;
                  break;
                }
              }
              if (ok) matchesInThisAyah++;
            }
          }
        } else {
          const normAyah = isDaggerAlifSearch
            ? normalizeForDaggerAlifSearch(rawText)
            : normalizeArabicText(ayah.text || rawText);
          const normAyahWords = normAyah.split(/\s+/).filter(Boolean);

          if (!normTarget.includes(' ')) {
            matchesInThisAyah = normAyahWords.filter(w => w === normTarget).length;
          } else {
            const escaped = escapeRegExp(normTarget);
            const regex = new RegExp(`(^|\\s)${escaped}(\\s|$)`, 'g');
            const m = normAyah.match(regex);
            matchesInThisAyah = m ? m.length : normAyah.includes(normTarget) ? 1 : 0;
          }
        }

        if (matchesInThisAyah > 0) {
          totalWordOccurrences += matchesInThisAyah;
          const rawSurahName = displaySurah?.name || ayah.surah?.name || '';
          const cleanSurahName = formatSurahNameForDisplay(rawSurahName) || `سورة ${sNum}`;
          const cleanVocalized = isDaggerAlifSearch
            ? rawText.replace(/[\u200A\u2060\u200B\u06D6-\u06DC\u06DE\u06E9]/g, '').trim()
            : rawText.replace(/[\u06D6-\u06ED]/g, '').trim();

          matchedAyahs.push({
            surahName: cleanSurahName,
            ayahNumber: ayah.numberInSurah,
            text: cleanVocalized,
          });
        }
      }

      sections.push({
        token,
        harakahNote,
        ayahCount: matchedAyahs.length,
        wordOccurrences: totalWordOccurrences,
        ayahs: matchedAyahs,
      });
    }

    const totalAyahsAcrossSections = sections.reduce((acc, sec) => acc + sec.ayahCount, 0);
    const currentSortOption = SORT_OPTIONS.find(o => o.id === sortMode);

    let reportText = `══════════════════════════════════════════════════
تفصيل نتائج (${modeLabel}) - البحث عن: «${query || ''}»
• الترتيب: ${currentSortOption?.label || 'الأكثر تكراراً'}
• عدد الصيغ المفصلة: ${sections.length}
• مجموع الشواهد القرآنية: ${totalAyahsAcrossSections} آية
══════════════════════════════════════════════════\n\n`;

    sections.forEach((sec, idx) => {
      const countDisplay = sec.ayahCount;
      const timesStr =
        countDisplay === 1
          ? 'مرة واحدة'
          : countDisplay === 2
          ? 'مرتان'
          : countDisplay <= 10
          ? `${countDisplay} مرات`
          : `${countDisplay} مرة`;
      const noteStr = sec.harakahNote ? ` [${sec.harakahNote}]` : '';

      reportText += `[${idx + 1}] الصيغة: «${sec.token}»${noteStr} — وردت في (${timesStr})\n`;

      if (sec.ayahs.length === 0) {
        reportText += `  (لا توجد آيات مطابقة)\n`;
      } else {
        sec.ayahs.forEach((a, aIdx) => {
          reportText += `  ${aIdx + 1}. ﴿${a.text}﴾ [سورة ${a.surahName}: ${a.ayahNumber}]\n`;
        });
      }

      if (idx < sections.length - 1) {
        reportText += `\n──────────────────────────────────────────────────\n\n`;
      }
    });

    reportText += `\n══════════════════════════════════════════════════\n`;

    const success = await copyToClipboard(reportText);
    if (success) {
      setIsCopiedDetailed(true);
      setTimeout(() => setIsCopiedDetailed(false), 2500);
    }
  }, [
    activeMode,
    activeDiacriticTokens,
    sortedDiacritics,
    enrichedDiacritics,
    activePhraseTokens,
    sortedPhrases,
    allResults,
    displayedResults,
    displayEditionData,
    query,
    sortMode,
    isDaggerAlifSearch,
  ]);

  const showDetailedCopyButton =
    (activeMode === 'diacritics' && (hasMultipleDiacritics || activeDiacriticTokens.length > 0)) ||
    (activeMode === 'phrases' && (phraseFilters.length > 1 || activePhraseTokens.length > 0));

  const showPositionBar = Boolean(
    isSingleWordSearch &&
      !isRootSearch &&
      onChangeWordPositionMode &&
      positionCounts &&
      (positionCounts.any > 0 || wordPositionMode !== 'any')
  );

  if (
    !showPositionBar &&
    !hasMultipleDiacritics &&
    !hasPhrases &&
    !hasNeighbors &&
    activeDiacriticTokens.length === 0 &&
    activePhraseTokens.length === 0
  ) {
    return null;
  }

  const renderDiacriticCapsule = (item: EnrichedDiacriticItem) => {
    const isSelected = activeDiacriticTokens.includes(item.word);

    return (
      <button
        key={item.word}
        type="button"
        onClick={() => handleToggleDiacritic(item.word)}
        title={`${item.word} (${item.analysis.endingDetail}) - وردت في ${item.count} آية`}
        className={`px-2.5 py-1 rounded-lg text-xs transition-colors cursor-pointer flex items-center gap-1.5 border ${
          isSelected
            ? 'bg-primary text-white border-primary shadow-2xs'
            : 'bg-surface text-text-primary border-border-default hover:border-primary/40 hover:bg-surface-hover'
        }`}
      >
        <span className="leading-none">
          <FormattedDiacriticWord
            word={item.word}
            isActive={isSelected}
            fontSizeClass="text-sm sm:text-base"
            useUthmaniFont={isDaggerAlifSearch}
          />
        </span>
        <span
          className={`px-1.5 py-0.2 rounded font-mono text-[10px] font-bold ${
            isSelected ? 'bg-white/20 text-white' : 'bg-surface-subtle text-text-muted'
          }`}
        >
          {item.count}
        </span>
      </button>
    );
  };

  return (
    <div className="mb-3 bg-surface-subtle/70 hover:bg-surface-subtle border border-border-default rounded-xl p-2.5 sm:p-3 transition-colors shadow-2xs">
      {/* Row 1: Mode Switcher + 3 Sort Buttons + Action Controls */}
      <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
        {/* Right side: Mode Selector Tabs */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="flex items-center gap-1 bg-surface p-1 rounded-lg border border-border-subtle text-xs font-bold">
            {hasMultipleDiacritics && (
              <button
                type="button"
                onClick={() => handleModeChange('diacritics')}
                className={`px-2.5 py-1 rounded-md transition-all cursor-pointer flex items-center gap-1.5 ${
                  activeMode === 'diacritics'
                    ? 'bg-primary text-white shadow-2xs'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                <span>شيفرة الهدهد</span>
                <span
                  className={`px-1.5 py-0.2 rounded font-mono text-[10px] ${
                    activeMode === 'diacritics' ? 'bg-white/20 text-white' : 'bg-surface-subtle text-text-muted'
                  }`}
                >
                  {diacriticVariants.length}
                </span>
              </button>
            )}

          {hasPhrases && (
            <button
              type="button"
              onClick={() => handleModeChange('phrases')}
              className={`px-2.5 py-1 rounded-md transition-all cursor-pointer flex items-center gap-1.5 ${
                activeMode === 'phrases'
                  ? 'bg-primary text-white shadow-2xs'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              <span>التراكيب المقترنة</span>
              <span
                className={`px-1.5 py-0.2 rounded font-mono text-[10px] ${
                  activeMode === 'phrases' ? 'bg-white/20 text-white' : 'bg-surface-subtle text-text-muted'
                }`}
              >
                {phraseFilters.length}
              </span>
            </button>
          )}

            {hasNeighbors && onNeighborClick && (
              <button
                type="button"
                onClick={() => handleModeChange('neighbors')}
                className={`px-2.5 py-1 rounded-md transition-all cursor-pointer flex items-center gap-1.5 ${
                  activeMode === 'neighbors'
                    ? 'bg-primary text-white shadow-2xs'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                <span>الكلمات المجاورة</span>
                <span
                  className={`px-1.5 py-0.2 rounded font-mono text-[10px] ${
                    activeMode === 'neighbors' ? 'bg-white/20 text-white' : 'bg-surface-subtle text-text-muted'
                  }`}
                >
                  {neighboringWords.length}
                </span>
              </button>
            )}
          </div>
          {isDaggerAlifSearch && query && (
            <span
              className="px-2 py-1 rounded-lg text-[11px] font-bold bg-accent/15 text-accent-text border border-accent/30 flex items-center gap-1"
              title="بحث في الرسم العثماني بالألف الخنجرية (ـٰ)"
            >
              <span>الألف الخنجرية</span>
              <span className="font-uthmani text-sm leading-none">«{formatDaggerAlifPatternForDisplay(query)}»</span>
            </span>
          )}
        </div>

        {/* Left side: 3 Sort Options + Copy + Clear Filters */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {((activeMode === 'diacritics' && diacriticVariants.length > 1) ||
            (activeMode === 'phrases' && phraseFilters.length > 1)) && (
            <div className="flex items-center gap-1 bg-surface p-0.5 rounded-lg border border-border-default/70">
              {SORT_OPTIONS.filter(opt => activeMode === 'diacritics' || !opt.diacriticsOnly).map(opt => {
                const isActive = sortMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSortModeChange(opt.id)}
                    title={opt.title}
                    className={`px-2 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                      isActive
                        ? 'bg-primary/15 text-primary border border-primary/30 shadow-2xs'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}

          {showDetailedCopyButton && (
            <button
              type="button"
              onClick={handleCopyDetailedAnalysis}
              className={`flex items-center gap-1 px-2 py-1.5 rounded-lg transition-all cursor-pointer shadow-2xs border ${
                isCopiedDetailed
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 ring-1 ring-emerald-500/20'
                  : 'bg-primary/10 hover:bg-primary/20 text-primary border-primary/25 hover:border-primary/40'
              }`}
              title={
                activeDiacriticTokens.length > 0 || activePhraseTokens.length > 0
                  ? 'نسخ مفصل للصيغ المحددة (حسب الترتيب الحالي مع آيات كل صيغة)'
                  : 'نسخ مفصل لجميع الصيغ المعروضة (حسب الترتيب الحالي مع آيات كل صيغة)'
              }
              aria-label="نسخ مفصل للصيغ"
            >
              {isCopiedDetailed ? (
                <CheckIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <>
                  <DocumentDuplicateIcon className="w-4 h-4 shrink-0" />
                  <ListBulletIcon className="w-4 h-4 shrink-0" />
                </>
              )}
            </button>
          )}

          {hasAnyFilterActive && (
            <button
              type="button"
              onClick={handleClearAll}
              className="flex items-center gap-1 px-2 py-1 rounded-md text-xs font-bold text-red-600 dark:text-red-400 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 transition-colors cursor-pointer"
              title="إلغاء جميع الفلاتر النشطة"
            >
              <ClearIcon className="w-3.5 h-3.5" />
              <span>الكل ({totalResultsCount ?? resultsCount})</span>
            </button>
          )}
        </div>
      </div>

      {/* Row 1b: Word-Position Filter Bar (الكل / بداية الكلمة / وسط الكلمة / نهاية الكلمة) */}
      {showPositionBar && positionCounts && onChangeWordPositionMode && (
        <div className="flex items-center gap-1.5 flex-wrap mb-2 pb-2 border-b border-border-subtle/70">
          <span className="text-[11px] font-bold text-text-muted ml-0.5">موضع النمط:</span>
          {POSITION_OPTIONS.map(opt => {
            const count = positionCounts[opt.id];
            const isActive = wordPositionMode === opt.id;
            const isDisabled = opt.id !== 'any' && count === 0 && !isActive;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={isDisabled}
                onClick={() => onChangeWordPositionMode(opt.id)}
                title={opt.title}
                className={`px-2 py-0.5 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1 border ${
                  isActive
                    ? 'bg-accent text-white border-accent shadow-2xs cursor-pointer'
                    : isDisabled
                    ? 'bg-surface/40 text-text-muted/50 border-border-subtle cursor-not-allowed'
                    : 'bg-surface text-text-secondary border-border-default hover:border-accent/50 hover:text-text-primary cursor-pointer'
                }`}
              >
                <span>{opt.label}</span>
                <span
                  className={`px-1 rounded font-mono text-[10px] ${
                    isActive ? 'bg-white/20 text-white' : 'bg-surface-subtle text-text-muted'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Capsules Stream (Grouped into separated sections when sortMode === 'ending', or flat list) */}
      {isGroupedByHarakah ? (
        <div className="space-y-2 pt-0.5">
          {HARAKAH_CATEGORIES_ORDERED.map((cat: HarakahCategory) => {
            const groupItems = sortedDiacritics.filter(item => item.analysis.endingCategory === cat);
            if (groupItems.length === 0) return null;
            const meta = HARAKAH_CATEGORY_META[cat];
            const allGroupSelected = groupItems.every(i => activeDiacriticTokens.includes(i.word));
            const totalAyahOccurrencesInGroup = groupItems.reduce((sum, i) => sum + i.count, 0);

            return (
              <div
                key={cat}
                className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-lg bg-surface/60 border border-border-default/50"
              >
                {/* Clickable Group Header Badge: clicking it selects/deselects all variants of this harakah */}
                <button
                  type="button"
                  onClick={() => handleToggleHarakahGroupInAyahs(groupItems)}
                  title={`اضغط لتحديد/إلغاء تحديد كل صيغ ${meta.label} في نتائج الآيات (${groupItems.length} صيغة • ${totalAyahOccurrencesInGroup} موضع)`}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer border flex items-center gap-1.5 ${
                    allGroupSelected ? meta.activeClass : meta.badgeClass
                  }`}
                >
                  {allGroupSelected && <CheckIcon className="w-3 h-3 shrink-0" />}
                  <span>{meta.label}</span>
                  <span className="text-[10px] font-mono opacity-85">({groupItems.length})</span>
                </button>

                {/* Group Capsules */}
                {groupItems.map(item => renderDiacriticCapsule(item))}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {/* "الكل" (All) tool button */}
          <button
            type="button"
            onClick={handleClearAll}
            className={`px-2.5 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 border-2 border-dashed ${
              !hasAnyFilterActive
                ? 'bg-amber-600/15 text-amber-700 dark:text-amber-300 border-amber-500/70 shadow-2xs'
                : 'bg-surface-subtle text-text-secondary border-border-default hover:border-amber-500/50 hover:text-text-primary'
            }`}
            title="إلغاء التصفية وعرض جميع النتائج"
          >
            <span>الكل</span>
            <span
              className={`px-1.5 py-0.2 rounded-full font-mono text-[10px] font-bold ${
                !hasAnyFilterActive
                  ? 'bg-amber-500/20 text-amber-800 dark:text-amber-200'
                  : 'bg-surface text-text-muted'
              }`}
            >
              {totalResultsCount ?? resultsCount}
            </span>
          </button>

          {/* Mode: شيفرة الهدهد (Diacritic Variants) */}
          {activeMode === 'diacritics' && visibleDiacritics.map(item => renderDiacriticCapsule(item))}

          {/* Mode: التراكيب المقترنة (Phrases) */}
          {activeMode === 'phrases' &&
            visiblePhrases.map(item => {
              const isSelected = activePhraseTokens.includes(item.phrase);
              return (
                <button
                  key={item.phrase}
                  type="button"
                  onClick={() => handleTogglePhrase(item.phrase)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 border ${
                    isSelected
                      ? 'bg-primary text-white border-primary shadow-2xs'
                      : 'bg-surface text-text-primary border-border-default hover:border-primary/40 hover:bg-surface-hover'
                  }`}
                >
                  <span>{item.phrase}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded font-mono text-[10px] font-bold ${
                      isSelected ? 'bg-white/20 text-white' : 'bg-surface-subtle text-text-muted'
                    }`}
                  >
                    {item.count}
                  </span>
                </button>
              );
            })}

          {/* Mode: الكلمات المجاورة (Neighboring Words) */}
          {activeMode === 'neighbors' &&
            visibleNeighbors.map(word => (
              <button
                key={word}
                type="button"
                onClick={() => onNeighborClick && onNeighborClick(word)}
                className="px-2.5 py-1 rounded-lg text-xs font-medium bg-surface text-text-primary border border-border-default hover:border-primary hover:text-primary hover:bg-surface-hover transition-colors cursor-pointer flex items-center gap-1"
                title={`إضافة كلمة "${word}" للبحث`}
              >
                <span>+ {word}</span>
              </button>
            ))}

          {/* Expand / Collapse Tool Button */}
          {currentTotalCount > INITIAL_LIMIT && (
            <button
              type="button"
              onClick={() => setIsExpanded(!isExpanded)}
              className="px-2.5 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 border-2 border-dashed border-amber-500/60 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300"
            >
              {isExpanded ? (
                <>
                  <span>عرض أقل</span>
                  <span className="text-[10px]">▲</span>
                </>
              ) : (
                <>
                  <span>عرض المزيد (+{currentTotalCount - INITIAL_LIMIT})</span>
                  <span className="text-[10px]">▼</span>
                </>
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default QuickFilterCapsules;
