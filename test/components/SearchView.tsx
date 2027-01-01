import React, { useState, useEffect, useRef, useMemo, useDeferredValue, useCallback } from 'react';
import type { Ayah, SurahData, SavedAyahItem, SavedSearchItem, JummalMethod, NumericSearchMode } from '../types';
import type { JummalMatchedWordVariant } from '../hooks/useSearch';
import { SearchIcon, ClearIcon, DocumentDuplicateIcon, SparklesIcon } from './icons';
import { normalizeArabicText, formatSurahNameForDisplay, formatAyahForCopy, copyToClipboard, normalizeDigits, containsDaggerAlifPattern, normalizeForDaggerAlifSearch, type WordPositionMode } from '../utils/text';
import { getAyahInEdition } from '../utils/quranLookup';
import { useJummalEngine } from '../utils/jummalLoader';
import { useSearchLogic } from '../hooks/useSearchLogic';
import { useSettingsContext } from '../contexts/SettingsContext';
import { ALL_AUDIO_EDITIONS } from '../data/audioEditions';

import AyahActionPopover from './AyahActionPopover';
import SearchResultItem, { MULTI_LETTER_HIGHLIGHT_STYLES } from './SearchResultItem';
import UnifiedSearchHeaderBar from './search/UnifiedSearchHeaderBar';
import QuickFilterCapsules from './search/QuickFilterCapsules';
import { computeMuqattaatStats } from '../utils/muqattaatStats';
import type { LetterCountStats } from '../utils/naturalSearch';
import { getArabicLetterLabel, getJuzDisplayName, getSurahDisplayName } from '../utils/naturalSearch';
import type { AiQueryExecutionResult } from '../utils/aiQueryEngine';

interface SearchViewProps {
  query: string;
  results: Ayah[];
  onNewSearch: (word: string, sourceEdition?: string, position?: { surah: number, ayah: number, wordIndex: number }, isRootSearch?: boolean, targetSurahNumber?: number, exactMatchOverride?: boolean) => void;
  onSearchByAyahNumber: (ayahNumber: number) => void;
  onSearchComplete: () => void;
  autoOpenDiscussion?: boolean;
  displayEditionData: SurahData[];
  searchEdition: string;
  position?: { surah: number, ayah: number, wordIndex: number };
  simpleCleanData: SurahData[];
  imlaeiSimpleData?: SurahData[];
  uthmaniData?: SurahData[];
  onSaveAyah: (item: SavedAyahItem) => void;
  onSaveSearch: (item: SavedSearchItem) => void;
  searchType?: 'text' | 'number';
  // --- Props for audio playback ---
  currentlyPlayingAyahGlobalNumber: number | null;
  isPlaybackLoading: boolean;
  onStartPlayback: (ayahs: Ayah[], audioEditionIdentifier: string, startIndex?: number, options?: any) => void;
  correctedQuery?: string;
  isRootSearch?: boolean;
  targetSurahNumber?: number;
  targetJuzNumber?: number;
  targetAyahNumberFilter?: number;
  targetLetter?: string;
  letterCountStats?: LetterCountStats | null;
  isLetterCountLoading?: boolean;
  aiSearchResult?: AiQueryExecutionResult | null;
  aiRawQuery?: string;
  aiProviderMeta?: {
    providerName: string;
    model: string;
    latencyMs: number;
    fellBack: boolean;
    attemptsCount: number;
  };
  onRunOfflineFallbackSearch?: (rawQuery: string) => void;
  queryParams?: URLSearchParams;
  initialFilters?: { exact?: boolean; phrase?: string; diacritic?: string; };
  isDigitSum?: boolean;
  onToggleDigitSum?: (active: boolean) => void;
  numericMode?: NumericSearchMode;
  searchRangeMax?: number;
  jummalMethod?: JummalMethod;
  zaytounaWesternTarget?: number;
  jummalScope?: 'word' | 'ayah';
  jummalMatchedWords?: JummalMatchedWordVariant[];
  jummalWordScopeCount?: number;
  jummalAyahScopeCount?: number;
  onChangeNumberMode?: (mode: NumericSearchMode) => void;
  onChangeJummalScope?: (scope: 'word' | 'ayah') => void;
}

export const SearchView: React.FC<SearchViewProps> = ({ 
    query, results, onNewSearch, onSearchByAyahNumber, onSearchComplete, autoOpenDiscussion, 
    displayEditionData, searchEdition, position, 
    simpleCleanData, imlaeiSimpleData, uthmaniData, onSaveAyah, onSaveSearch, searchType = 'text',
    currentlyPlayingAyahGlobalNumber, isPlaybackLoading, onStartPlayback,
    correctedQuery, isRootSearch = false, targetSurahNumber, targetJuzNumber, targetAyahNumberFilter, targetLetter, letterCountStats, isLetterCountLoading = false,
    aiSearchResult = null, aiRawQuery, aiProviderMeta, onRunOfflineFallbackSearch, queryParams,
    isDigitSum, onToggleDigitSum,
    numericMode = 'ayah_number', searchRangeMax,
    jummalMethod, zaytounaWesternTarget, jummalScope = 'word', jummalMatchedWords = [],
    jummalWordScopeCount = 0, jummalAyahScopeCount = 0,
    onChangeNumberMode, onChangeJummalScope
}) => {
  const targetNumberVal = useMemo(() => {
    if (searchType !== 'number') return undefined;
    const n = parseInt(normalizeDigits(query), 10);
    return isNaN(n) ? undefined : n;
  }, [searchType, query]);

  const [editableQuery, setEditableQuery] = useState(query);
  const [isAllCopied, setIsAllCopied] = useState(false);
  const [isHighlightedCopied, setIsHighlightedCopied] = useState(false);
  const [copyHighlightedMode, setCopyHighlightedMode] = useState<number>(0);
  const [copyHighlightedToast, setCopyHighlightedToast] = useState<string>('');
  const [isShareCopied, setIsShareCopied] = useState(false);
  

  // Consume Settings from Context
  const { displayEdition, fontStyle, selectedAudioEdition, setSelectedAudioEdition, fontSize, copyTextFormat, copyCitationFormat, followPlayingAyah } = useSettingsContext();
  const jummalEngine = useJummalEngine(Boolean(searchType === 'number' && (jummalMethod || numericMode === 'letter_count')));

  const itemRefs = useRef<React.RefObject<HTMLLIElement>[]>([]);
  
  const [wordPopoverState, setWordPopoverState] = useState<{
    resultIndex: number;
    simpleText: string;
    triggerElement: HTMLElement;
  } | null>(null);
  const wordPopoverRef = useRef<HTMLDivElement>(null);

  const [activePopover, setActivePopover] = useState<{ ayah: Ayah; triggerElement: HTMLElement } | null>(null);
  const [copiedAyah, setCopiedAyah] = useState<number | null>(null);
  const [cachedAnalysisExists, setCachedAnalysisExists] = useState(false);
  const [pulsingWord, setPulsingWord] = useState<{ itemIndex: number; wordIndex: number } | null>(null);

  // Parse initial filters from URL or props
  const initialFilters = useMemo(() => {
    try {
      const hash = window.location.hash || '';
      const qIndex = hash.indexOf('?');
      const params = qIndex !== -1 ? new URLSearchParams(hash.substring(qIndex + 1)) : queryParams;
      if (!params) return {};
      const rawPos = params.get('pos');
      const pos: WordPositionMode | undefined =
        rawPos === 'start' || rawPos === 'middle' || rawPos === 'end' ? rawPos : undefined;
      return {
        phrase: params.get('phrase') || params.get('p') || undefined,
        diacritic: params.get('diacritic') || params.get('d') || undefined,
        exact: (params.get('exact') === '1' || params.get('exact') === 'true') ? true : undefined,
        pos,
        sort: (params.get('sort') === 'freq' ? 'freq' : 'alpha') as 'alpha' | 'freq',
        tab: (params.get('tab') === 'phrases' ? 'phrases' : 'diacritics') as 'phrases' | 'diacritics',
      };
    } catch {
      return {};
    }
  }, [queryParams]);

  // Pagination / Batching for super-fast DOM rendering on frequent queries (like "الله")
  const INITIAL_BATCH_SIZE = 30;
  const [visibleCount, setVisibleCount] = useState<number>(INITIAL_BATCH_SIZE);
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);

  const isDaggerAlifSearch = useMemo(() => {
    return searchType === 'text' && !isRootSearch && containsDaggerAlifPattern(correctedQuery || query);
  }, [searchType, isRootSearch, correctedQuery, query]);

  const effectiveEditionData = useMemo(() => {
    if (isDaggerAlifSearch && uthmaniData && uthmaniData.length > 0) {
      return uthmaniData;
    }
    return (imlaeiSimpleData && imlaeiSimpleData.length > 0) ? imlaeiSimpleData : displayEditionData;
  }, [isDaggerAlifSearch, uthmaniData, imlaeiSimpleData, displayEditionData]);

  const {
    exactMatch, setExactMatch,
    wordPositionMode, setWordPositionMode, positionCounts,
    visibleSuggestionsCount, handleShowMore,
    activePhraseFilter, setActivePhraseFilter, activeMuqattaatFilter, setActiveMuqattaatFilter, activeDiacriticFilter, setActiveDiacriticFilter, diacriticVariants,
    queryWords, isSingleWordSearch,
    phraseFilters,
    displayedResults,
    baseUnfilteredCount,
    muqattaatSourceResults,
    occurrencesMap, totalOccurrences,
    generalOccurrences, exactOccurrences,
    neighboringWords,
    formatResultsForExport,
  } = useSearchLogic(
    query, correctedQuery, results, searchType as 'text' | 'number', simpleCleanData, isRootSearch, effectiveEditionData,
    {
      phrase: initialFilters.phrase,
      diacritic: initialFilters.diacritic,
      exact: initialFilters.exact,
      pos: initialFilters.pos,
      preserveOrder: Boolean(aiSearchResult),
    }
  );

  const prevUrlSyncKeyRef = useRef(`${query}|${correctedQuery || ''}|${Boolean(isRootSearch)}`);

  // Sync URL hash with search query, filters and settings so sharing the link reproduces the exact state
  useEffect(() => {
    if (searchType === 'number' || aiSearchResult) return;
    const currentSyncKey = `${query}|${correctedQuery || ''}|${Boolean(isRootSearch)}`;
    if (prevUrlSyncKeyRef.current !== currentSyncKey) {
      prevUrlSyncKeyRef.current = currentSyncKey;
      return;
    }
    try {
      const currentHash = window.location.hash || '';
      if (!currentHash.startsWith('#/search')) return;

      const [pathPart, currentQuery = ''] = currentHash.split('?');
      const currentParams = new URLSearchParams(currentQuery);
      const params = new URLSearchParams();

      // The router reads these straight from the URL, so dropping one here silently widens the search to the whole Quran
      for (const key of ['ts', 'juz', 'letter', 'an']) {
        const value = currentParams.get(key);
        if (value) params.set(key, value);
      }

      if (isRootSearch) params.set('mode', 'root');
      if (position) {
        params.set('s', position.surah.toString());
        params.set('a', position.ayah.toString());
        params.set('w', position.wordIndex.toString());
      }
      if (exactMatch) params.set('exact', '1');
      if (wordPositionMode && wordPositionMode !== 'any' && !exactMatch) {
        params.set('pos', wordPositionMode);
      }
      if (activePhraseFilter && activePhraseFilter !== 'all') {
        params.set('phrase', activePhraseFilter);
      }
      if (activeDiacriticFilter && activeDiacriticFilter.trim() !== '') {
        params.set('diacritic', activeDiacriticFilter);
      }

      const queryString = params.toString();
      const newHash = queryString ? `${pathPart}?${queryString}` : pathPart;

      if (window.location.hash !== newHash) {
        window.history.replaceState(null, '', newHash);
      }
    } catch {
      // ignore
    }
  }, [
    query, correctedQuery, aiSearchResult,
    searchType, isRootSearch, position,
    exactMatch, wordPositionMode, activePhraseFilter, activeDiacriticFilter
  ]);

  const handleShareSearch = useCallback(() => {
    const fullUrl = window.location.href;
    copyToClipboard(fullUrl);
    setIsShareCopied(true);
    setTimeout(() => setIsShareCopied(false), 2500);
  }, []);

  // Live In-Results Filtering (allows filtering current results on the fly without losing context)
  const [inResultsFilter, setInResultsFilter] = useState<string>('');
  const [activeJummalCleanWords, setActiveJummalCleanWords] = useState<string[]>([]);
  const [jummalCapsuleSort, setJummalCapsuleSort] = useState<'freq' | 'alpha'>('freq');
  const [showAllJummalCapsules, setShowAllJummalCapsules] = useState<boolean>(false);

  // Listen to live search input from the top search bar
  useEffect(() => {
    const handleLiveSearch = (e: any) => {
      const raw = typeof e?.detail?.query === 'string' ? e.detail.query.trim() : '';
      const isSameQuery = isDaggerAlifSearch
        ? normalizeForDaggerAlifSearch(raw) === normalizeForDaggerAlifSearch(query)
        : normalizeArabicText(raw) === normalizeArabicText(query);
      if (raw && !isSameQuery) {
        setInResultsFilter(raw);
      } else {
        setInResultsFilter('');
      }
    };
    window.addEventListener('quran-live-search', handleLiveSearch);
    return () => window.removeEventListener('quran-live-search', handleLiveSearch);
  }, [query, isDaggerAlifSearch]);

  // Reset in-results filter and Jummal/Stat word capsules when query/mode/scope changes
  useEffect(() => {
    setInResultsFilter('');
    setActiveJummalCleanWords([]);
    setShowAllJummalCapsules(false);
  }, [query, aiRawQuery, numericMode, searchRangeMax, jummalMethod, jummalScope]);

  // Reset pagination whenever query, filters or sorting change
  useEffect(() => {
    setVisibleCount(INITIAL_BATCH_SIZE);
  }, [query, aiRawQuery, correctedQuery, activePhraseFilter, activeDiacriticFilter, activeMuqattaatFilter, exactMatch, wordPositionMode, searchType, isRootSearch, inResultsFilter, numericMode, searchRangeMax, jummalMethod, jummalScope, activeJummalCleanWords]);

  const sortedJummalWords = useMemo(() => {
    if (!jummalMatchedWords || jummalMatchedWords.length === 0) return [];
    const copy = [...jummalMatchedWords];
    if (jummalCapsuleSort === 'alpha') {
      copy.sort((a, b) => a.cleanWord.localeCompare(b.cleanWord, 'ar'));
    } else {
      copy.sort((a, b) => b.count - a.count || b.occurrences - a.occurrences || a.cleanWord.localeCompare(b.cleanWord, 'ar'));
    }
    return copy;
  }, [jummalMatchedWords, jummalCapsuleSort]);

  const uthmaniAyahLookup = useMemo(() => {
    const map = new Map<number, string>();
    if (uthmaniData && uthmaniData.length > 0) {
      for (const s of uthmaniData) {
        for (const a of s.ayahs) {
          map.set(a.number, a.text || '');
        }
      }
    }
    return map;
  }, [uthmaniData]);

  const applyJummalAndInResultsFilter = useCallback((sourceList: Ayah[]) => {
    let list = sourceList;

    if (jummalEngine && searchType === 'number' && (jummalMethod || numericMode === 'letter_count') && jummalScope === 'word' && activeJummalCleanWords.length > 0) {
      const targetSet = new Set(activeJummalCleanWords);
      list = list.filter(ayah => {
        const uText = uthmaniAyahLookup.get(ayah.number) || ayah.text || '';
        const tokens = uText.replace(/<[^>]*>/g, '').replace(/([۞۩])/g, ' $1 ').split(/\s+/).filter(Boolean);
        const isPivot = jummalMethod === 'zaytouna' && ayah.surah?.number === jummalEngine.ZAYTOUNA_PIVOT_SURAH && ayah.numberInSurah === jummalEngine.ZAYTOUNA_PIVOT_AYAH;
        const pivotIdx = isPivot ? jummalEngine.findZaytounaPivotTokenIndex(tokens) : -1;
        return tokens.some((tok, tIdx) => {
          const cleanTok = jummalEngine.stripForUthmaniJummal(tok);
          if (!cleanTok || !targetSet.has(cleanTok)) return false;
          if (numericMode === 'letter_count' && targetNumberVal) {
            const maxVal = searchRangeMax && searchRangeMax > targetNumberVal ? searchRangeMax : targetNumberVal;
            const lCount = jummalEngine.countUthmaniWordLetters(cleanTok);
            return lCount >= targetNumberVal && lCount <= maxVal;
          }
          if (jummalMethod === 'zaytouna' && zaytounaWesternTarget && targetNumberVal) {
            const dir = jummalEngine.resolveJummalDirection('zaytouna', {
              surahNumber: ayah.surah?.number,
              ayahNumberInSurah: ayah.numberInSurah,
              wordIndex: tIdx,
              zaytounaWordIndex: pivotIdx,
            });
            const expectedVal = dir === 'western' ? zaytounaWesternTarget : targetNumberVal;
            return jummalEngine.calculateWordJummal(cleanTok, dir).total === expectedVal;
          }
          return true;
        });
      });
    }

    const trimmed = inResultsFilter.trim();
    if (!trimmed) return list;

    if (containsDaggerAlifPattern(trimmed)) {
      const daggerFilter = normalizeForDaggerAlifSearch(trimmed);
      if (!daggerFilter) return list;
      const daggerTokens = daggerFilter.split(/\s+/).filter(Boolean);
      if (daggerTokens.length === 0) return list;
      return list.filter(ayah => {
        const uDaggerNorm = normalizeForDaggerAlifSearch(uthmaniAyahLookup.get(ayah.number) || ayah.text || '');
        return uDaggerNorm.length > 0 && daggerTokens.every(token => uDaggerNorm.includes(token));
      });
    }

    const normFilter = normalizeArabicText(trimmed);
    if (!normFilter) return list;

    const filterTokens = normFilter.split(/\s+/).filter(Boolean);
    if (filterTokens.length === 0) return list;

    return list.filter(ayah => {
      const uthmaniNorm = normalizeArabicText(uthmaniAyahLookup.get(ayah.number) || ayah.text || '');
      const simpleAyah = getAyahInEdition(simpleCleanData, ayah.surah?.number, ayah.numberInSurah)?.ayah;
      const simpleNorm = normalizeArabicText(simpleAyah?.text || '');

      return filterTokens.every(token => (uthmaniNorm.length > 0 && uthmaniNorm.includes(token)) || (simpleNorm.length > 0 && simpleNorm.includes(token)));
    });
  }, [jummalEngine, inResultsFilter, simpleCleanData, searchType, jummalMethod, numericMode, jummalScope, activeJummalCleanWords, uthmaniAyahLookup, targetNumberVal, searchRangeMax, zaytounaWesternTarget]);

  // Filter current displayedResults by activeJummalCleanWords and inResultsFilter
  const filteredResults = useMemo(() => {
    return applyJummalAndInResultsFilter(displayedResults);
  }, [displayedResults, applyJummalAndInResultsFilter]);

  const paginatedResults = useMemo(() => {
    return filteredResults.slice(0, visibleCount);
  }, [filteredResults, visibleCount]);

  const numberWordTargetSet = useMemo(() => {
    if (searchType !== 'number' || jummalScope !== 'word' || (!jummalMethod && numericMode !== 'letter_count')) {
      return undefined;
    }
    if (activeJummalCleanWords.length > 0) {
      return new Set(activeJummalCleanWords);
    }
    if (jummalMatchedWords && jummalMatchedWords.length > 0) {
      return new Set(jummalMatchedWords.map(w => w.cleanWord));
    }
    return undefined;
  }, [searchType, jummalScope, jummalMethod, numericMode, activeJummalCleanWords, jummalMatchedWords]);

  // Muqatta'at statistics calculation for 29 surahs (supports both text and number searches)
  const allMuqattaatStats = useMemo(() => {
    const sourceForMap = applyJummalAndInResultsFilter(muqattaatSourceResults || displayedResults);
    return computeMuqattaatStats(
      sourceForMap,
      filteredResults,
      correctedQuery || query,
      exactMatch,
      activeMuqattaatFilter,
      activePhraseFilter,
      activeDiacriticFilter,
      effectiveEditionData,
      numberWordTargetSet,
      uthmaniAyahLookup
    );
  }, [
    muqattaatSourceResults,
    displayedResults,
    filteredResults,
    applyJummalAndInResultsFilter,
    correctedQuery, 
    query, 
    exactMatch, 
    activeMuqattaatFilter, 
    activePhraseFilter, 
    activeDiacriticFilter, 
    effectiveEditionData,
    numberWordTargetSet,
    uthmaniAyahLookup
  ]);

  // Infinite scroll trigger via IntersectionObserver
  useEffect(() => {
    if (visibleCount >= filteredResults.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          requestAnimationFrame(() => {
            setVisibleCount(prev => Math.min(prev + 40, filteredResults.length));
          });
        }
      },
      { rootMargin: '300px' }
    );

    const currentSentinel = loadMoreSentinelRef.current;
    if (currentSentinel) observer.observe(currentSentinel);

    return () => {
      if (currentSentinel) observer.unobserve(currentSentinel);
    };
  }, [visibleCount, filteredResults.length]);

  useEffect(() => { setEditableQuery(query); }, [query]);
  useEffect(() => { onSearchComplete(); }, [results, onSearchComplete]);
  
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
        if (wordPopoverRef.current && !wordPopoverRef.current.contains(event.target as Node)) {
            if (!(event.target as HTMLElement).closest('.word-trigger')) {
                setWordPopoverState(null);
            }
        }
        if (!(event.target as HTMLElement).closest('.popover-trigger, .popover-content')) {
            setActivePopover(null);
        }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    setCachedAnalysisExists(false);
  }, [query, correctedQuery, searchType]);

  itemRefs.current = filteredResults.map((_, i) => itemRefs.current[i] ?? React.createRef());

  const lastScrolledPlayingAyahRef = useRef<number | null>(null);

  useEffect(() => {
    if (!currentlyPlayingAyahGlobalNumber || !followPlayingAyah) {
      lastScrolledPlayingAyahRef.current = null;
      return;
    }
    const playingIndex = filteredResults.findIndex(ayah => ayah.number === currentlyPlayingAyahGlobalNumber);
    if (playingIndex !== -1) {
      if (playingIndex >= visibleCount) {
        setVisibleCount(playingIndex + 20);
        return;
      }
      if (lastScrolledPlayingAyahRef.current !== currentlyPlayingAyahGlobalNumber) {
        lastScrolledPlayingAyahRef.current = currentlyPlayingAyahGlobalNumber;
        setTimeout(() => {
          const el = itemRefs.current[playingIndex]?.current;
          if (el) {
            const rect = el.getBoundingClientRect();
            const isAlreadyWellVisible = rect.top >= 70 && rect.bottom <= window.innerHeight - 100;
            if (!isAlreadyWellVisible) {
              el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
          }
        }, 100);
      }
    }
  }, [currentlyPlayingAyahGlobalNumber, followPlayingAyah, filteredResults, visibleCount]);

  const handleSaveSearch = () => {
    const queryToSave = aiRawQuery || correctedQuery || query;
    if (queryToSave) onSaveSearch({ type: 'search', id: queryToSave, query: queryToSave, createdAt: Date.now() });
  };

  const handleCopyAll = () => {
    const useUthmaniExport = Boolean(isDaggerAlifSearch || jummalMethod || numericMode === 'word_count' || numericMode === 'letter_count');
    const exportEdition = useUthmaniExport && uthmaniData && uthmaniData.length > 0 ? uthmaniData : displayEditionData;
    const textToCopy = formatResultsForExport(exportEdition);
    if (textToCopy) navigator.clipboard.writeText(textToCopy).then(() => {
        setIsAllCopied(true);
        setTimeout(() => setIsAllCopied(false), 2500);
    });
  };

  const handleCopyHighlightedWords = () => {
    if (phraseFilters.length === 0) return;
    let textToCopy = '';
    let toastMsg = '';
    let nextMode = 0;

    if (copyHighlightedMode === 0) {
        textToCopy = phraseFilters.map(w => w.phrase).join('، ');
        toastMsg = 'تم النسخ: الكلمات فقط';
        nextMode = 1;
    } else {
        textToCopy = phraseFilters.map(w => {
            const timesStr = w.count === 1 ? 'مرة' : w.count === 2 ? 'مرتان' : w.count <= 10 ? 'مرات' : 'مرة';
            return `${w.phrase} (${w.count} ${timesStr})`;
        }).join('، ');
        toastMsg = 'تم النسخ: الكلمات + عدد التكرار';
        nextMode = 0;
    }

    if (navigator.clipboard) {
        navigator.clipboard.writeText(textToCopy);
    }
    
    setCopyHighlightedMode(nextMode);
    setCopyHighlightedToast(toastMsg);
    setIsHighlightedCopied(true);
    setTimeout(() => {
        setIsHighlightedCopied(false);
    }, 2500);
  };

  const handleDownloadAll = () => {
    const useUthmaniExport = Boolean(isDaggerAlifSearch || jummalMethod || numericMode === 'word_count' || numericMode === 'letter_count');
    const exportEdition = useUthmaniExport && uthmaniData && uthmaniData.length > 0 ? uthmaniData : displayEditionData;
    const textToDownload = formatResultsForExport(exportEdition);
    if (textToDownload) {
        const blob = new Blob([textToDownload], { type: 'text/plain;charset=utf-8' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        const safeQuery = String(aiRawQuery || correctedQuery || query || '').replace(/[^a-zA-Z0-9-ء-ي ]/g, "").trim() || 'results';
        link.download = `qran-top-search-${safeQuery}.txt`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(link.href);
    }
  };
  
  const activePlaylistResults = useMemo(() => {
    return filteredResults.length > 0 ? filteredResults : displayedResults;
  }, [filteredResults, displayedResults]);

  const handlePlayAll = useCallback(() => {
    if (activePlaylistResults.length > 0) {
      onStartPlayback(activePlaylistResults, selectedAudioEdition, 0, {
        isExplicitPlaylist: true,
        repeatAyahTarget: 1,
        repeatPlaylistTarget: 1,
      });
    }
  }, [activePlaylistResults, onStartPlayback, selectedAudioEdition]);

  const handlePlaySingleAyah = useCallback((index: number) => {
    if (activePlaylistResults.length > 0) {
      onStartPlayback(activePlaylistResults, selectedAudioEdition, index, {
        isExplicitPlaylist: true,
      });
    }
  }, [activePlaylistResults, onStartPlayback, selectedAudioEdition]);

  // Listen for the bottom floating Toolbox Play button to play the ayah currently in front of the user
  useEffect(() => {
    const handlePlayFromViewport = () => {
      if (activePlaylistResults.length === 0) return;

      const elements = document.querySelectorAll('[id^="search-result-ayah-"]');
      let targetGlobalAyahNumber: number | null = null;

      if (elements.length > 0) {
        let chosenElement: Element | null = null;
        const headerOffset = 120;

        // 1. Check if a tall card spans across the upper/middle reading area of the screen
        for (let i = 0; i < elements.length; i++) {
          const el = elements[i];
          const rect = el.getBoundingClientRect();
          if (rect.top <= headerOffset && rect.bottom >= window.innerHeight * 0.45) {
            chosenElement = el;
            break;
          }
        }

        // 2. Otherwise find the visible card whose top is closest to the reading line just below the header
        if (!chosenElement) {
          let closestDistance = Infinity;
          elements.forEach((el) => {
            const rect = el.getBoundingClientRect();
            if (rect.bottom > 150 && rect.top < window.innerHeight - 60) {
              const distance = Math.abs(rect.top - headerOffset);
              if (distance < closestDistance) {
                closestDistance = distance;
                chosenElement = el;
              }
            }
          });
        }

        // 3. Fallback to any visible card in the viewport
        if (!chosenElement) {
          elements.forEach((el) => {
            if (chosenElement) return;
            const rect = el.getBoundingClientRect();
            if (rect.bottom > 0 && rect.top < window.innerHeight) {
              chosenElement = el;
            }
          });
        }

        if (chosenElement) {
          const idAttr = (chosenElement as HTMLElement).id || '';
          const parsedNum = parseInt(idAttr.replace('search-result-ayah-', ''), 10);
          if (!isNaN(parsedNum) && parsedNum > 0) {
            targetGlobalAyahNumber = parsedNum;
          }
        }
      }

      let startIndex = 0;
      if (targetGlobalAyahNumber !== null) {
        const foundIdx = activePlaylistResults.findIndex(a => a.number === targetGlobalAyahNumber);
        if (foundIdx !== -1) {
          startIndex = foundIdx;
        }
      }

      onStartPlayback(activePlaylistResults, selectedAudioEdition, startIndex, {
        isExplicitPlaylist: true,
      });
    };

    window.addEventListener('toolbox-play-from-viewport', handlePlayFromViewport);
    return () => window.removeEventListener('toolbox-play-from-viewport', handlePlayFromViewport);
  }, [activePlaylistResults, onStartPlayback, selectedAudioEdition]);

  // --- Ayah Action Handlers ---
  const handleUthmaniWordClick = useCallback((e: React.MouseEvent<HTMLButtonElement>, resultIndex: number, simpleAyahText: string) => {
    setWordPopoverState(prev => prev?.resultIndex === resultIndex ? null : { resultIndex, simpleText: simpleAyahText, triggerElement: e.currentTarget });
  }, []);

  const handleSaveClick = useCallback((ayah: Ayah) => {
    onSaveAyah({ type: 'ayah', id: `${ayah.surah!.number}:${ayah.numberInSurah}`, surah: ayah.surah!.number, ayah: ayah.numberInSurah, text: ayah.text || '', createdAt: Date.now() });
    setActivePopover(null);
  }, [onSaveAyah]);

  const handleCopyAyah = useCallback((ayah: Ayah) => {
    let ayahText = ayah.text || '';
    const sNum = ayah.surah?.number;
    const aNum = ayah.numberInSurah;

    if (!ayahText && simpleCleanData && sNum) {
        const foundAyah = getAyahInEdition(simpleCleanData, sNum, aNum)?.ayah;
        if (foundAyah?.text) {
            ayahText = foundAyah.text;
        }
    }

    const surahName = ayah.surah?.name;
    const textToCopy = formatAyahForCopy({
        ayahText,
        surahName,
        surahNumber: sNum,
        ayahNumber: aNum,
        textFormat: copyTextFormat,
        citationFormat: copyCitationFormat,
        fontStyle
    });

    navigator.clipboard.writeText(textToCopy).then(() => {
        setCopiedAyah(ayah.number || aNum);
        setTimeout(() => setCopiedAyah(null), 2000);
        setActivePopover(null);
    });
  }, [copyTextFormat, copyCitationFormat, fontStyle, simpleCleanData]);

  const handleSearchByAyahText = (ayah: Ayah) => {
    const simpleAyah = getAyahInEdition(simpleCleanData, ayah.surah?.number, ayah.numberInSurah)?.ayah;
    if (simpleAyah?.text) onNewSearch(simpleAyah.text, 'quran-simple-clean', { surah: ayah.surah!.number, ayah: ayah.numberInSurah, wordIndex: 0 });
    else if (ayah.text) onNewSearch(ayah.text, displayEdition.identifier, { surah: ayah.surah!.number, ayah: ayah.numberInSurah, wordIndex: 0 });
    setActivePopover(null);
  };

  const handlePlayFromAyah = (ayah: Ayah) => {
    const listToPlay = displayedResults.length > 0 ? displayedResults : results;
    let startIndex = listToPlay.findIndex(a => 
      a.number === ayah.number || 
      (a.surah?.number === ayah.surah?.number && a.numberInSurah === ayah.numberInSurah)
    );
    if (startIndex !== -1) {
      onStartPlayback(listToPlay, selectedAudioEdition, startIndex, { isExplicitPlaylist: true });
    } else {
      onStartPlayback([ayah], selectedAudioEdition, 0, { isExplicitPlaylist: true });
    }
    setActivePopover(null);
  };

  return (
    <div className="animate-fade-in w-full max-w-4xl mx-auto px-2 sm:px-4 overflow-x-hidden pb-12">
      {/* 1. Unified Search Command Bar */}
      <UnifiedSearchHeaderBar
        searchType={searchType as 'text' | 'number'}
        query={aiSearchResult && aiSearchResult.highlightTerms.length === 0 ? '' : query}
        correctedQuery={aiSearchResult && aiSearchResult.highlightTerms.length === 0 ? undefined : correctedQuery}
        targetSurahNumber={targetSurahNumber}
        targetJuzNumber={targetJuzNumber}
        targetAyahNumberFilter={targetAyahNumberFilter}
        targetLetter={targetLetter}
        onClearScope={() => {
          if (targetLetter) {
            window.location.hash = `#/search/?letter=${encodeURIComponent(targetLetter)}&search_edition=quran-uthmani-quran-academy`;
          } else if (query) {
            onNewSearch(query, undefined, undefined, isRootSearch);
          }
        }}
        displayedResultsCount={filteredResults.length}
        totalResultsCount={displayedResults.length}
        isSingleWordSearch={aiSearchResult && aiSearchResult.highlightTerms.length === 0 ? false : isSingleWordSearch}
        generalOccurrences={aiSearchResult && aiSearchResult.highlightTerms.length === 0 ? 0 : generalOccurrences}
        exactOccurrences={aiSearchResult && aiSearchResult.highlightTerms.length === 0 ? 0 : exactOccurrences}
        exactMatch={exactMatch}
        setExactMatch={setExactMatch}
        isRootSearch={isRootSearch}
        onToggleRootSearch={(val) => onNewSearch(query, undefined, undefined, val)}
        isDigitSum={isDigitSum}
        onToggleDigitSum={onToggleDigitSum}
        numericMode={numericMode}
        searchRangeMax={searchRangeMax}
        jummalMethod={jummalMethod}
        zaytounaWesternTarget={zaytounaWesternTarget}
        jummalScope={jummalScope}
        jummalWordScopeCount={jummalWordScopeCount}
        jummalAyahScopeCount={jummalAyahScopeCount}
        onChangeNumberMode={onChangeNumberMode}
        onChangeJummalScope={onChangeJummalScope}
        allMuqattaatStats={allMuqattaatStats}
        activeMuqattaatFilter={activeMuqattaatFilter}
        onSelectMuqattaatFilter={setActiveMuqattaatFilter}
        onClearMuqattaatFilter={() => setActiveMuqattaatFilter?.('')}
        onPlayAll={handlePlayAll}
        isPlaybackLoading={isPlaybackLoading}
        onCopyAll={handleCopyAll}
        isAllCopied={isAllCopied}
        onDownloadAll={handleDownloadAll}
        onShareSearch={handleShareSearch}
        isShareCopied={isShareCopied}
        onSaveSearch={handleSaveSearch}
        onCopyHighlightedWords={handleCopyHighlightedWords}
        isHighlightedCopied={isHighlightedCopied}
        highlightedWordsCount={phraseFilters.length}
        copyHighlightedToast={copyHighlightedToast}
        onNewSearch={(newQ) => onNewSearch(newQ)}
        uthmaniData={uthmaniData}
        simpleCleanData={simpleCleanData}
      />

      {/* 1a. AI Search Transparency Card (Open-Source Multi-Provider Failover -> Deterministic Local Execution) */}
      {aiSearchResult && (
        <section
          aria-label="ملخص البحث الذكي"
          className="mb-3 bg-accent/8 rounded-2xl border border-accent/30 p-3.5 sm:p-4 shadow-xs space-y-2.5"
        >
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="flex items-start gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-accent text-white flex items-center justify-center shrink-0 shadow-xs">
                <SparklesIcon className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm sm:text-base font-bold text-text-primary leading-snug">
                    البحث الذكي
                  </h2>
                  <span
                    className={`text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                      aiSearchResult.isSemantic
                        ? 'bg-accent/15 text-accent-text border-accent/35'
                        : 'bg-primary/12 text-primary-text-strong border-primary/30'
                    }`}
                  >
                    {aiSearchResult.isSemantic
                      ? 'دلالي وموضوعي (مُتحقّق من المصحف)'
                      : 'فلترة محلية دقيقة 100%'}
                  </span>
                  {aiProviderMeta && (
                    <span className="text-[10px] sm:text-[11px] font-semibold px-2 py-0.5 rounded-full bg-surface border border-border-default text-text-secondary">
                      {aiProviderMeta.providerName} • {(aiProviderMeta.latencyMs / 1000).toFixed(1)} ث
                      {aiProviderMeta.fellBack ? ` (تحوّل تلقائياً #${aiProviderMeta.attemptsCount})` : ''}
                    </span>
                  )}
                </div>
                <p className="text-xs sm:text-[13px] text-text-secondary mt-1 leading-relaxed">
                  {aiSearchResult.plan.explanation}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {aiRawQuery && onRunOfflineFallbackSearch && (
                <button
                  type="button"
                  onClick={() => onRunOfflineFallbackSearch(aiRawQuery)}
                  className="px-2.5 py-1.5 rounded-lg bg-surface hover:bg-surface-hover border border-border-default text-[11px] font-bold text-text-secondary hover:text-text-primary transition-colors cursor-pointer"
                >
                  بحث عادي أوفلاين
                </button>
              )}
              <a
                href="#/settings?tab=ai"
                className="px-2.5 py-1.5 rounded-lg bg-surface hover:bg-surface-hover border border-border-default text-[11px] font-bold text-accent-text transition-colors"
              >
                مصادر الخوادم
              </a>
            </div>
          </div>

          {(aiSearchResult.filterChips.length > 0 || (aiSearchResult.letterTotals && aiSearchResult.letterTotals.length > 0)) && (
            <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-accent/15">
              {aiSearchResult.filterChips.map((chip, idx) => (
                <span
                  key={`${chip}-${idx}`}
                  className="px-2.5 py-1 rounded-lg bg-surface border border-accent/25 text-[11px] font-bold text-text-primary"
                >
                  {chip}
                </span>
              ))}
              {aiSearchResult.letterTotals && aiSearchResult.letterTotals.length > 0 ? (
                aiSearchResult.letterTotals.map((item, idx) => {
                  const style = MULTI_LETTER_HIGHLIGHT_STYLES[idx % MULTI_LETTER_HIGHLIGHT_STYLES.length];
                  return (
                    <span
                      key={`lt-${item.letter}`}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold tabular-nums ${style.pill}`}
                    >
                      حرف {getArabicLetterLabel(item.letter)}: {item.total.toLocaleString('ar-EG')} ({item.total})
                    </span>
                  );
                })
              ) : aiSearchResult.highlightLetter && typeof aiSearchResult.totalLetterOccurrences === 'number' ? (
                <span className="px-2.5 py-1 rounded-lg bg-primary/12 border border-primary/25 text-[11px] font-bold text-primary-text-strong tabular-nums">
                  إجمالي حرف {getArabicLetterLabel(aiSearchResult.highlightLetter)}: {aiSearchResult.totalLetterOccurrences.toLocaleString('ar-EG')} ({aiSearchResult.totalLetterOccurrences})
                </span>
              ) : null}
            </div>
          )}
        </section>
      )}

      {/* 1b. Dedicated Uthmani Letter Counter Card */}
      {targetLetter && (
        <section
          aria-label={`عداد حرف ${getArabicLetterLabel(targetLetter)}`}
          className="mb-3 bg-surface rounded-2xl border border-border-default p-4 sm:p-5 shadow-xs space-y-3"
        >
          {isLetterCountLoading ? (
            <div className="flex items-center justify-center gap-2.5 py-6 text-sm text-text-secondary">
              <div className="w-5 h-5 border-2 border-primary/25 border-t-primary rounded-full animate-spin" />
              <span>جاري تحميل نص الرسم العثماني لحساب الحرف...</span>
            </div>
          ) : letterCountStats ? (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                    <span className="font-uthmani text-3xl sm:text-4xl text-primary leading-none">
                      {letterCountStats.letter}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base sm:text-lg font-bold text-text-primary leading-snug">
                      عدد حرف {letterCountStats.letterLabel}
                    </h2>
                    <div className="text-xs sm:text-sm text-text-secondary mt-0.5 truncate">
                      {letterCountStats.scopeLabel}
                    </div>
                  </div>
                </div>

                <div className="flex items-baseline gap-2 sm:flex-col sm:items-end sm:gap-0.5 border-t sm:border-t-0 border-border-subtle pt-3 sm:pt-0">
                  <div className="text-3xl sm:text-4xl font-bold text-primary tabular-nums leading-none">
                    {letterCountStats.totalOccurrences.toLocaleString('ar-EG')}
                  </div>
                  <div className="text-xs text-text-muted font-medium">
                    مرة ({letterCountStats.totalOccurrences})
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-x-2 gap-y-1 flex-wrap text-xs sm:text-[13px] text-text-secondary border-t border-border-subtle pt-3">
                <span className="tabular-nums">
                  ورد في <strong className="text-text-primary font-bold">{letterCountStats.matchingAyahCount}</strong> آية من أصل <strong className="text-text-primary font-bold">{letterCountStats.totalScopeAyahs}</strong> آية
                </span>
                <span className="text-text-muted">·</span>
                <span>حسب الرسم العثماني</span>
              </div>

              <p className="text-[11px] sm:text-xs text-text-muted leading-relaxed">
                يتم العد بعد تجريد التشكيل وعلامات الوقف والألف الخنجرية، مع توحيد صور الألف والهمزة (ا أ إ آ ٱ ء → ا)، والياء والألف المقصورة (ى ئ → ي)، والتاء المربوطة والهاء (ة → هـ).
              </p>

              <div className="flex items-center gap-2 flex-wrap pt-1">
                {targetSurahNumber && (
                  <a
                    href={`#/surah/${targetSurahNumber}`}
                    className="inline-flex items-center justify-center min-h-[38px] px-3.5 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-border-default text-xs font-bold text-text-primary transition-colors"
                  >
                    فتح {getSurahDisplayName(targetSurahNumber)} كاملة
                  </a>
                )}
                {targetAyahNumberFilter && (
                  <a
                    href={`#/search/number/${targetAyahNumberFilter}`}
                    className="inline-flex items-center justify-center min-h-[38px] px-3.5 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-border-default text-xs font-bold text-text-primary transition-colors"
                  >
                    عرض كل الآيات رقم {targetAyahNumberFilter}
                  </a>
                )}
                {(targetSurahNumber || targetJuzNumber || targetAyahNumberFilter) && (
                  <button
                    type="button"
                    onClick={() => {
                      window.location.hash = `#/search/?letter=${encodeURIComponent(letterCountStats.letter)}&search_edition=quran-uthmani-quran-academy`;
                    }}
                    className="inline-flex items-center justify-center min-h-[38px] px-3.5 rounded-xl bg-primary/10 hover:bg-primary/15 border border-primary/25 text-xs font-bold text-primary transition-colors cursor-pointer"
                  >
                    عدّ حرف {letterCountStats.letterLabel} في القرآن كاملاً
                  </button>
                )}
                {targetJuzNumber && !targetSurahNumber && (
                  <span className="text-[11px] text-text-muted">
                    النطاق الحالي: {getJuzDisplayName(targetJuzNumber)}
                  </span>
                )}
              </div>
            </>
          ) : null}
        </section>
      )}

      {/* 2. Fast Horizontal Filter Capsules (Diacritics / Phrases / Neighbors) */}
      {searchType === 'text' && !targetLetter && (
        <QuickFilterCapsules
          query={query}
          allResults={results}
          displayedResults={displayedResults}
          displayEditionData={effectiveEditionData}
          diacriticVariants={diacriticVariants}
          activeDiacriticFilter={activeDiacriticFilter}
          onSelectDiacritic={setActiveDiacriticFilter}
          phraseFilters={phraseFilters}
          activePhraseFilter={activePhraseFilter}
          onSelectPhrase={setActivePhraseFilter}
          resultsCount={displayedResults.length}
          totalResultsCount={baseUnfilteredCount}
          neighboringWords={neighboringWords}
          onNeighborClick={(word) => onNewSearch(`${editableQuery.trim()} ${word}`)}
          isRootSearch={isRootSearch}
          isDaggerAlifSearch={isDaggerAlifSearch}
          isSingleWordSearch={isSingleWordSearch}
          wordPositionMode={wordPositionMode}
          onChangeWordPositionMode={setWordPositionMode}
          positionCounts={positionCounts}
        />
      )}

      {/* 2b. Jummal / Letter-Count Matched Word Capsules */}
      {searchType === 'number' && (jummalMethod || numericMode === 'letter_count') && jummalScope === 'word' && sortedJummalWords.length > 0 && (
        <div className="mb-3 bg-surface rounded-xl border border-border-default p-2.5 sm:p-3 shadow-2xs space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-text-primary">
                {numericMode === 'letter_count' ? (
                  <>
                    الكلمات ذات <span className="font-mono text-sky-600 dark:text-sky-400">{searchRangeMax ? `${query}–${searchRangeMax}` : query}</span> أحرف ({sortedJummalWords.length})
                  </>
                ) : (
                  <>
                    الكلمات التي قيمتها <span className="font-mono text-primary">{jummalMethod === 'zaytouna' && zaytounaWesternTarget ? `${query} / ${zaytounaWesternTarget}` : query}</span> ({sortedJummalWords.length})
                  </>
                )}
              </span>
              {activeJummalCleanWords.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveJummalCleanWords([])}
                  className="text-[11px] font-bold text-red-500 hover:underline cursor-pointer"
                >
                  عرض الكل
                </button>
              )}
            </div>
            <div className="flex items-center gap-1 bg-surface-subtle p-0.5 rounded-lg border border-border-default text-[11px]">
              <button
                type="button"
                onClick={() => setJummalCapsuleSort('freq')}
                className={`px-2 py-0.5 rounded-md font-bold transition-colors cursor-pointer ${
                  jummalCapsuleSort === 'freq' ? 'bg-primary text-white' : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                الأكثر تكراراً
              </button>
              <button
                type="button"
                onClick={() => setJummalCapsuleSort('alpha')}
                className={`px-2 py-0.5 rounded-md font-bold transition-colors cursor-pointer ${
                  jummalCapsuleSort === 'alpha' ? 'bg-primary text-white' : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                أبجدياً
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setActiveJummalCleanWords([])}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                activeJummalCleanWords.length === 0
                  ? 'bg-primary text-white border-primary shadow-2xs'
                  : 'bg-surface-subtle text-text-secondary border-border-default hover:text-text-primary'
              }`}
            >
              الكل ({jummalWordScopeCount})
            </button>

            {(showAllJummalCapsules ? sortedJummalWords : sortedJummalWords.slice(0, 24)).map((variant) => {
              const isSelected = activeJummalCleanWords.includes(variant.cleanWord);
              return (
                <button
                  key={variant.cleanWord}
                  type="button"
                  onClick={() => {
                    setActiveJummalCleanWords(prev =>
                      prev.includes(variant.cleanWord)
                        ? prev.filter(w => w !== variant.cleanWord)
                        : [...prev, variant.cleanWord]
                    );
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs transition-all cursor-pointer border ${
                    isSelected
                      ? (numericMode === 'letter_count'
                          ? 'bg-sky-600 text-white border-sky-600 shadow-2xs'
                          : jummalMethod === 'zaytouna'
                          ? 'bg-teal-600 text-white border-teal-600 shadow-2xs'
                          : jummalMethod === 'eastern'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                          : 'bg-amber-600 text-white border-amber-600 shadow-2xs')
                      : 'bg-surface-subtle hover:bg-surface-hover text-text-primary border-border-default'
                  }`}
                  title={`تكررت ${variant.occurrences} مرة في ${variant.count} آية (اضغط للتصفية)`}
                >
                  <span className="font-uthmani text-sm font-bold">{variant.word}</span>
                  <span className={`px-1 rounded font-mono text-[10px] font-bold ${
                    isSelected ? 'bg-white/25 text-white' : 'bg-black/5 dark:bg-white/10 text-text-muted'
                  }`}>
                    {variant.count}
                  </span>
                </button>
              );
            })}

            {sortedJummalWords.length > 24 && (
              <button
                type="button"
                onClick={() => setShowAllJummalCapsules(prev => !prev)}
                className="px-2.5 py-1 rounded-lg text-xs font-bold text-primary hover:bg-primary/10 border border-primary/25 transition-colors cursor-pointer"
              >
                {showAllJummalCapsules ? 'عرض أقل' : `+${sortedJummalWords.length - 24} كلمة أخرى`}
              </button>
            )}
          </div>
        </div>
      )}

      {/* 3. Main Quran Results Stream */}
      <main className="transition-colors duration-300 w-full max-w-full">
        {displayedResults.length > 0 ? (
          <>
            {filteredResults.length === 0 ? (
              <div className="p-8 text-center bg-surface border border-border-default rounded-2xl space-y-3 shadow-xs">
                <div className="text-3xl">🔍</div>
                <div className="text-base font-bold text-text-primary">
                  لا توجد آيات تحتوي على "{inResultsFilter}" ضمن نتائج البحث الحالية عن "{aiRawQuery || query}"
                </div>
                <p className="text-xs text-text-muted">
                  يمكنك إلغاء التصفية للعودة لكافة النتائج ({displayedResults.length} آية)، أو الضغط على مفتاح الإدخال للبحث عنها في كامل المصحف الشريف.
                </p>
                <button
                  type="button"
                  onClick={() => setInResultsFilter('')}
                  className="px-4 py-2 bg-primary text-white rounded-xl text-xs font-bold hover:bg-primary-hover transition-colors cursor-pointer"
                >
                  إلغاء التصفية وعرض كل النتائج
                </button>
              </div>
            ) : (
              <ul className="space-y-3.5">
                {paginatedResults.map((ayah, index) => {
                  const simpleAyah = getAyahInEdition(simpleCleanData, ayah.surah?.number, ayah.numberInSurah)?.ayah;
                  return (
                    <SearchResultItem
                      key={ayah.number}
                      itemRef={itemRefs.current[index]}
                      ayah={ayah}
                      queryWords={searchType === 'number' ? [] : queryWords}
                      currentQuery={query}
                      onNewSearch={onNewSearch}
                      displayEdition={displayEdition}
                      displayEditionData={displayEditionData}
                      searchEdition={searchEdition}
                      imlaeiSimpleData={imlaeiSimpleData}
                      simpleCleanData={simpleCleanData}
                      uthmaniData={uthmaniData}
                      fontSize={fontSize}
                      fontStyle={fontStyle}
                      searchType={searchType}
                      isCurrentlyPlaying={ayah.number === currentlyPlayingAyahGlobalNumber}
                      isPlaybackLoading={isPlaybackLoading}
                      pulsingWordIndex={pulsingWord?.itemIndex === index ? pulsingWord.wordIndex : -1}
                      resultIndex={index}
                      simpleAyahText={simpleAyah?.text || ''}
                      onUthmaniWordClick={handleUthmaniWordClick}
                      onSaveAyah={handleSaveClick}
                      onCopyAyah={handleCopyAyah}
                      onPlayAyah={handlePlaySingleAyah}
                      copiedAyah={copiedAyah}
                      isDigitSum={isDigitSum}
                      targetAyahNumber={targetNumberVal}
                      numericMode={numericMode}
                      searchRangeMax={searchRangeMax}
                      jummalMethod={jummalMethod}
                      zaytounaWesternTarget={zaytounaWesternTarget}
                      jummalScope={jummalScope}
                      activeJummalCleanWords={activeJummalCleanWords}
                      inResultsFilter={inResultsFilter}
                      activeDiacriticFilter={activeDiacriticFilter}
                      activePhraseFilter={activePhraseFilter}
                      exactMatch={exactMatch}
                      wordPositionMode={wordPositionMode}
                      isRootSearch={isRootSearch}
                      targetLetter={targetLetter || aiSearchResult?.highlightLetter}
                      targetLetters={targetLetter ? [targetLetter] : aiSearchResult?.highlightLetters}
                      targetLetterCount={
                        targetLetter
                          ? letterCountStats?.ayahOccurrences.get(ayah.number)
                          : aiSearchResult?.highlightLetters?.length
                          ? aiSearchResult.letterCountsByAyah?.get(ayah.number)
                          : undefined
                      }
                    />
                  );
                })}
              </ul>
            )}

            {/* Seamless Load More Sentinel */}
            {filteredResults.length > visibleCount && (
              <div ref={loadMoreSentinelRef} className="mt-6 py-5 px-4 bg-surface border border-border-default rounded-2xl text-center space-y-2 shadow-xs">
                <div className="text-xs sm:text-sm font-bold text-text-primary">
                  تم عرض <span className="text-primary font-mono">{visibleCount}</span> من إجمالي <span className="text-primary font-mono">{filteredResults.length}</span> آية
                </div>
                <div className="flex items-center justify-center gap-2 flex-wrap pt-1">
                  <button
                    onClick={() => setVisibleCount(prev => Math.min(prev + 50, filteredResults.length))}
                    className="px-4 py-2 bg-primary text-white rounded-xl text-xs font-bold hover:bg-primary-hover active:scale-95 transition-all shadow-xs cursor-pointer flex items-center gap-1.5"
                  >
                    <span>عرض 50 آية إضافية</span>
                  </button>
                  <button
                    onClick={() => setVisibleCount(filteredResults.length)}
                    className="px-4 py-2 bg-surface text-text-primary border border-border-default hover:bg-surface-hover rounded-xl text-xs font-semibold active:scale-95 transition-all cursor-pointer shadow-2xs"
                  >
                    عرض كل النتائج ({filteredResults.length})
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="text-center p-8 sm:p-10 bg-surface border border-border-default rounded-2xl space-y-4 shadow-xs">
            <div className="text-sm sm:text-base font-bold text-text-primary">
              {isLetterCountLoading
                ? 'جاري حساب مواضع الحرف في الرسم العثماني...'
                : 'لم يتم العثور على نتائج مطابقة.'}
            </div>
            {!isLetterCountLoading && (
              <>
                <p className="text-xs text-text-muted max-w-md mx-auto leading-relaxed">
                  يمكنك البحث بعبارات عربية طبيعية مثل هذه الأمثلة:
                </p>
                <div className="flex items-center justify-center gap-2 flex-wrap">
                  {[
                    'سورة يوسف حرف الجيم',
                    'الرحمة في جزء عم',
                    'الصبر في سورة البقرة',
                    'البقرة آية 255',
                    'جذر رحم',
                  ].map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => onNewSearch(example)}
                      className="px-3 py-1.5 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-border-default text-xs font-semibold text-text-primary hover:text-primary transition-colors cursor-pointer"
                    >
                      {example}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </main>

      {/* 4. Advanced Tools Modal (Muqattaat 29-Surah Grid, Dhikr, Export, Digit Sum) */}

      {/* Word Popover for search refinement */}
      {wordPopoverState && (
        <div ref={wordPopoverRef} className="absolute p-3 bg-surface rounded-xl shadow-xl border border-border-default flex items-center gap-2 z-20 animate-fade-in flex-wrap leading-loose"
          style={(() => {
              if (!wordPopoverState.triggerElement) return { opacity: 0, top: 0, left: 0 };
              const rect = wordPopoverState.triggerElement.getBoundingClientRect();
              return { top: `${rect.bottom + window.scrollY + 5}px`, left: `${rect.left + window.scrollX + rect.width / 2}px`, transform: 'translateX(-50%)' };
          })()}
        >
          {wordPopoverState.simpleText.split(' ').map((word, wordIndex) => {
              const originalAyah = displayedResults[wordPopoverState.resultIndex];
              return (
                  <button key={wordIndex} onClick={() => { onNewSearch(word, 'quran-simple-clean', { surah: originalAyah.surah!.number, ayah: originalAyah.numberInSurah, wordIndex: wordIndex }); setWordPopoverState(null); }} className="px-2.5 py-1 text-xs font-bold bg-surface-subtle hover:bg-primary/20 rounded-lg transition-colors cursor-pointer">
                      {word}
                  </button>
              );
          })}
        </div>
      )}

      {/* Ayah Action Popover */}
      {activePopover && (
        <AyahActionPopover 
          activePopover={activePopover} 
          onClose={() => setActivePopover(null)} 
          onSave={handleSaveClick} 
          onCopy={handleCopyAyah} 
          onSearchText={handleSearchByAyahText} 
          onSearchNumber={onSearchByAyahNumber} 
          onPlayFrom={handlePlayFromAyah} 
          copiedAyah={copiedAyah} 
        />
      )}
    </div>
  );
};
export default SearchView;