import React from 'react';
import type { Ayah, SurahData, Collections, SavedItem, JummalMethod, NumericSearchMode } from '../types';
import type { JummalSearchResponse, UthmaniStatSearchResponse, TextSearchResponse } from '../hooks/useSearch';

import HomeView from './HomeView';
import { lazyRetry } from '../utils/lazyRetry';

const loadSurahDetailView = () => import('./SurahDetailView');
const loadSearchView = () => import('./SearchView');

const SurahDetailView = lazyRetry(loadSurahDetailView);
const SearchView = lazyRetry(loadSearchView);
const HistoryView = lazyRetry(() => import('./HistoryView'));
const FingerprintToolView = lazyRetry(() => import('./FingerprintToolView'));
const SettingsView = lazyRetry(() => import('./SettingsView'));
const SavedView = lazyRetry(() => import('./SavedView'));
const WordAnalysisView = lazyRetry(() => import('./WordAnalysisView'));
const PrivacyPolicyView = lazyRetry(() => import('./PrivacyPolicyView'));
const AboutView = lazyRetry(() => import('./AboutView'));
const ManualView = lazyRetry(() => import('./ManualView'));
const GroupKhatmahView = lazyRetry(() => import('./khatmiyah/GroupKhatmahView'));
const ResearchView = lazyRetry(() => import('./ResearchView'));
const QuranStructureView = lazyRetry(() => import('./QuranStructureView'));
const MuqattaatView = lazyRetry(() => import('./MuqattaatView'));
const HawameemSearchView = lazyRetry(() => import('./HawameemSearchView'));
const AlphabetScannerView = lazyRetry(() => import('./AlphabetScannerView'));
const NooraniAyahsView = lazyRetry(() => import('./NooraniAyahsView'));
const UniversalAlphabetMatrixView = lazyRetry(() => import('./UniversalAlphabetMatrixView'));
const SyllableClusterView = lazyRetry(() => import('./SyllableClusterView'));
const NooraniReverseCipherView = lazyRetry(() => import('./NooraniReverseCipherView'));
const WordSurahGeometryView = lazyRetry(() => import('./WordSurahGeometryView'));
const NooraniCipherLabView = lazyRetry(() => import('./NooraniCipherLabView'));
const MizanWawView = lazyRetry(() => import('./MizanWawView'));
const HijaziCalligraphyView = lazyRetry(() => import('./HijaziCalligraphyView'));
const FawatihNumbersView = lazyRetry(() => import('./FawatihNumbersView'));

import { QURAN_INDEX } from '../quranIndex';
import { JUZ_INDEX, HIZB_INDEX } from '../quranPartitions';
import { formatSurahNameForDisplay, safeDecodeURIComponent, normalizeDigits, tryParseSingleAyahNumber, cleanAyahSearchQuery } from '../utils/text';
import { computeLetterCountStats, getArabicLetterLabel, getJuzDisplayName, getSurahDisplayName, normalizeUthmaniLetter } from '../utils/naturalSearch';
import { useSettingsContext } from '../contexts/SettingsContext';
import type { AiSearchState } from '../App';
import { SparklesIcon } from './icons';

let hasPrefetchedCoreChunks = false;

interface AppRouterProps {
    pathParts: string[];
    queryParams: URLSearchParams;
    isInitialLoading: boolean;
    quranData: SurahData[] | undefined;
    simpleSearchableAyahs: Ayah[];
    collections: Collections;
    allQuranData: { [key: string]: SurahData[] } | null;
    fetchCustomEditionData: (id: string) => void;
    handleDeleteCollection: (id: string) => void;
    handleDeleteSavedItem: (collectionId: string, itemId: string) => void;
    updateItemNotes: (collectionId: string, itemId: string, notes: string) => void;
    updateSavedItem?: (itemId: string, updates: { notes?: string; customText?: string | null }) => void;
    handleReorderItems?: (newItems: SavedItem[]) => void;
    handleMoveItem?: (itemId: string, direction: 'up' | 'down') => void;
    handleClearAll?: () => void;
    handleExportNotebook: () => Promise<string>;
    handleImportNotebook: (code: string) => Promise<void>;
    handleSearch: (query: string, sourceEdition?: string, position?: { surah: number; ayah: number; wordIndex: number; }) => void;
    handleAiSearch?: (query: string) => void;
    aiSearchState?: AiSearchState;
    onOpenAiProvidersModal?: (pendingQuery?: string) => void;
    handleSaveItem: (item: SavedItem) => void;
    handleSearchByAyahNumber: (num: number) => void;
    currentlyPlayingAyahGlobalNumber: number | null;
    playbackInfo: any;
    handleStartPlayback: (ayahs: Ayah[], audioEditionIdentifier: string, startIndex?: number, options?: any) => void;
    handlePlayPause?: () => void;
    hizbQuarterStartMap: Map<number, number>;
    setIsSearching: (isSearching: boolean) => void;
    performSearchByAyahNumberAsync: (num: number, hawameemOnly?: boolean, includeDigitSum?: boolean) => Promise<Ayah[]>;
    performSearchByJummalAsync: (targetNumber: number | string, method?: JummalMethod, hawameemOnly?: boolean, westernTargetNumber?: number | string) => Promise<JummalSearchResponse>;
    performSearchByUthmaniStatAsync: (stat: 'words' | 'letters', targetMin: number | string, targetMax?: number | string, hawameemOnly?: boolean) => Promise<UthmaniStatSearchResponse>;
    performSearchAsync: (query: string, isRootSearch?: boolean, overrideTargetSurah?: number, targetMuqattaat?: string, hawameemOnly?: boolean, overrideTargetJuz?: number) => Promise<TextSearchResponse>;
    setIsSidePanelOpen?: (open: boolean) => void;
}

const EMPTY_TEXT_SEARCH_RESULT: TextSearchResponse = {
    results: [],
    finalSearchEdition: 'quran-simple-clean',
    correctedQuery: undefined,
    targetSurahNumber: undefined,
    parsedQuery: undefined,
};

const AppRouter: React.FC<AppRouterProps> = (props) => {
    const {
        pathParts, queryParams, isInitialLoading, quranData, simpleSearchableAyahs, collections,
        allQuranData, fetchCustomEditionData,
        handleDeleteCollection, handleDeleteSavedItem, updateItemNotes, 
        handleReorderItems, handleMoveItem, handleClearAll,
        handleExportNotebook,
        handleImportNotebook, handleSearch, handleAiSearch, aiSearchState, onOpenAiProvidersModal, handleSaveItem,
        handleSearchByAyahNumber, currentlyPlayingAyahGlobalNumber, playbackInfo, handleStartPlayback, handlePlayPause,
        hizbQuarterStartMap, setIsSearching, performSearchByAyahNumberAsync, performSearchByJummalAsync, performSearchByUthmaniStatAsync, performSearchAsync,
        setIsSidePanelOpen
    } = props;

    // Network-aware idle prefetch of the two highest-traffic lazy chunks (SurahDetailView & SearchView)
    React.useEffect(() => {
        if (hasPrefetchedCoreChunks || isInitialLoading || typeof window === 'undefined') return;
        const nav = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } };
        if (nav.onLine === false) return;
        const conn = nav.connection;
        if (conn?.saveData || conn?.effectiveType === 'slow-2g' || conn?.effectiveType === '2g') return;

        const runPrefetch = () => {
            if (hasPrefetchedCoreChunks) return;
            hasPrefetchedCoreChunks = true;
            void loadSurahDetailView().catch(() => {});
            void loadSearchView().catch(() => {});
        };

        if ('requestIdleCallback' in window) {
            const id = (window as Window & { requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number; cancelIdleCallback: (id: number) => void }).requestIdleCallback(runPrefetch, { timeout: 3500 });
            return () => (window as Window & { cancelIdleCallback: (id: number) => void }).cancelIdleCallback(id);
        }
        const timer = setTimeout(runPrefetch, 1800);
        return () => clearTimeout(timer);
    }, [isInitialLoading]);

    // Use Context for AudioEditions and selections
    const { selectedAudioEdition, followPlayingAyah } = useSettingsContext();

    // Prepare route info for memoized computations at top level (Rules of Hooks)
    
    const prevPlayingLocationRef = React.useRef<{ page: number; surah: number } | null>(null);
    const prevFollowPlayingRef = React.useRef<boolean>(followPlayingAyah);

    React.useEffect(() => {
        const wasFollowing = prevFollowPlayingRef.current;
        const justEnabledFollow = followPlayingAyah && !wasFollowing;
        prevFollowPlayingRef.current = followPlayingAyah;

        if (!playbackInfo?.isPlaying) {
            if (!playbackInfo) {
                prevPlayingLocationRef.current = null;
            }
            return;
        }

        if (!followPlayingAyah) {
            return;
        }

        const currentItem = playbackInfo.playlist?.[playbackInfo.currentIndex];
        const refData = allQuranData?.['quran-simple-clean'] || allQuranData?.['quran-uthmani-quran-academy'] || quranData;
        if (!refData) return;

        let playingPage: number | undefined;
        let playingSurah: number | undefined;

        if (currentlyPlayingAyahGlobalNumber !== null && currentlyPlayingAyahGlobalNumber > 0) {
            for (const s of refData) {
                const ayah = s.ayahs.find(a => a.number === currentlyPlayingAyahGlobalNumber);
                if (ayah) {
                    playingPage = ayah.page;
                    playingSurah = s.number;
                    break;
                }
            }
        } else if (currentItem?.surah?.number) {
            const s = refData.find(sr => sr.number === currentItem.surah.number);
            if (s && s.ayahs.length > 0) {
                const targetAyah = currentItem.numberInSurah > 0
                    ? s.ayahs.find(a => a.numberInSurah === currentItem.numberInSurah)
                    : s.ayahs[0];
                const resolvedAyah = targetAyah || s.ayahs[0];
                playingPage = resolvedAyah?.page;
                playingSurah = s.number;
            }
        }

        if (playingPage === undefined || playingSurah === undefined) {
            return;
        }

        const prevLoc = prevPlayingLocationRef.current;

        if (pathParts[0] === 'page' && pathParts[1]) {
            const currentPage = parseInt(pathParts[1], 10);
            if (
                currentPage !== playingPage &&
                (justEnabledFollow || prevLoc === null || prevLoc.page === currentPage)
            ) {
                window.location.hash = `#/page/${playingPage}`;
            }
        } else if (pathParts[0] === 'surah' && pathParts[1]) {
            const currentSurah = parseInt(pathParts[1], 10);
            if (
                currentSurah !== playingSurah &&
                (justEnabledFollow || prevLoc === null || prevLoc.surah === currentSurah)
            ) {
                window.location.hash = `#/surah/${playingSurah}`;
            }
        }

        prevPlayingLocationRef.current = { page: playingPage, surah: playingSurah };
    }, [currentlyPlayingAyahGlobalNumber, playbackInfo, pathParts, allQuranData, quranData, followPlayingAyah]);

    const isSearchPage = pathParts[0] === 'search';
    const rawSearchArg1 = pathParts[1] ? safeDecodeURIComponent(pathParts[1]) : "";
    const rawSearchArg2 = pathParts[2] ? safeDecodeURIComponent(pathParts[2]) : "";

    const isAiSearchRoute = isSearchPage && rawSearchArg1 === 'ai';
    const aiSearchRouteQuery = isAiSearchRoute ? rawSearchArg2.trim() : "";

    // Check if the route is explicit #/search/number/:num OR implicit #/search/:num (or #/search/آية 5, #/search/٥)
    const isExplicitSearchNumber = isSearchPage && !isAiSearchRoute && rawSearchArg1 === 'number' && !!rawSearchArg2;
    const singleNumFromArg1 = isSearchPage && !isAiSearchRoute && !isExplicitSearchNumber ? tryParseSingleAyahNumber(rawSearchArg1) : null;
    const isSearchNumber = isExplicitSearchNumber || singleNumFromArg1 !== null;
    const searchNumberVal = isExplicitSearchNumber 
        ? parseInt(normalizeDigits(rawSearchArg2), 10) 
        : (singleNumFromArg1 || 0);

    const searchQueryVal = isSearchPage && !isSearchNumber && !isAiSearchRoute ? cleanAyahSearchQuery(rawSearchArg1) : "";
    const isRootSearchVal = isSearchPage && !isSearchNumber && queryParams.get('mode') === 'root';
    const targetSurahNumberVal = isSearchPage && queryParams.has('ts') ? parseInt(normalizeDigits(queryParams.get('ts')!), 10) : undefined;
    const rawJuzParam = isSearchPage && queryParams.has('juz') ? parseInt(normalizeDigits(queryParams.get('juz')!), 10) : NaN;
    const targetJuzNumberVal = !isNaN(rawJuzParam) && rawJuzParam >= 1 && rawJuzParam <= 30 ? rawJuzParam : undefined;
    const rawLetterParam = isSearchPage && !isSearchNumber && queryParams.get('letter') ? safeDecodeURIComponent(queryParams.get('letter')!).trim() : '';
    const targetLetterVal = rawLetterParam ? (normalizeUthmaniLetter(rawLetterParam[0]) || undefined) : undefined;

    const rawAyahNumFilterParam = isSearchPage && queryParams.has('an') ? parseInt(normalizeDigits(queryParams.get('an')!), 10) : NaN;
    const targetAyahNumberFilterVal = !isNaN(rawAyahNumFilterParam) && rawAyahNumFilterParam >= 1 && rawAyahNumFilterParam <= 286 ? rawAyahNumFilterParam : undefined;

    // Fetch Uthmani edition automatically if a letter count route is opened directly (e.g. bookmark/share)
    React.useEffect(() => {
        if (targetLetterVal && !allQuranData?.['quran-uthmani-quran-academy']) {
            fetchCustomEditionData('quran-uthmani-quran-academy');
        }
    }, [targetLetterVal, allQuranData, fetchCustomEditionData]);

    const uthmaniAcademyEdition = allQuranData?.['quran-uthmani-quran-academy'];
    const isLetterCountLoading = !!targetLetterVal && (!uthmaniAcademyEdition || uthmaniAcademyEdition.length === 0);
    const letterCountStats = React.useMemo(() => {
        if (!targetLetterVal || !uthmaniAcademyEdition || uthmaniAcademyEdition.length === 0) return null;
        return computeLetterCountStats(uthmaniAcademyEdition, targetLetterVal, {
            targetSurahNumber: targetSurahNumberVal,
            targetJuzNumber: targetJuzNumberVal,
            targetAyahNumber: targetAyahNumberFilterVal,
        });
    }, [targetLetterVal, uthmaniAcademyEdition, targetSurahNumberVal, targetJuzNumberVal, targetAyahNumberFilterVal]);

    const statParamRaw = queryParams.get('stat');
    const uthmaniStatType: 'words' | 'letters' | undefined =
        statParamRaw === 'words' || statParamRaw === 'letters' ? statParamRaw : undefined;
    const maxParamRaw = queryParams.get('max');
    const parsedMax = maxParamRaw ? parseInt(normalizeDigits(maxParamRaw), 10) : NaN;
    const searchRangeMax = !isNaN(parsedMax) && parsedMax > searchNumberVal ? parsedMax : undefined;

    const isDigitSumRoute = !uthmaniStatType && (queryParams.get('digitsum') === '1' || queryParams.get('sum') === '1');
    const jummalParamRaw = queryParams.get('jummal');
    const jummalMethod: JummalMethod | undefined =
        !uthmaniStatType && (jummalParamRaw === 'eastern' || jummalParamRaw === 'western' || jummalParamRaw === 'zaytouna')
            ? jummalParamRaw
            : undefined;
    const jscopeParamRaw = queryParams.get('jscope');
    const explicitJummalScope: 'word' | 'ayah' | null =
        jscopeParamRaw === 'word' || jscopeParamRaw === 'ayah' ? jscopeParamRaw : null;
    const zwParamRaw = queryParams.get('zw');
    const parsedZw = jummalMethod === 'zaytouna' && zwParamRaw ? parseInt(normalizeDigits(zwParamRaw), 10) : NaN;
    const zaytounaWesternVal = !isNaN(parsedZw) && parsedZw > 0 && parsedZw !== searchNumberVal ? parsedZw : undefined;

    const [jummalSearchResult, setJummalSearchResult] = React.useState<JummalSearchResponse | null>(null);
    React.useEffect(() => {
        if (!isSearchNumber || !searchNumberVal || !jummalMethod) {
            setJummalSearchResult(null);
            return;
        }
        let cancelled = false;
        performSearchByJummalAsync(searchNumberVal, jummalMethod, false, zaytounaWesternVal).then((res) => {
            if (!cancelled) {
                setJummalSearchResult(res);
                setIsSearching(false);
            }
        });
        return () => { cancelled = true; };
    }, [performSearchByJummalAsync, isSearchNumber, searchNumberVal, jummalMethod, zaytounaWesternVal, setIsSearching]);

    const [statSearchResult, setStatSearchResult] = React.useState<UthmaniStatSearchResponse | null>(null);
    React.useEffect(() => {
        if (!isSearchNumber || !searchNumberVal || !uthmaniStatType) {
            setStatSearchResult(null);
            return;
        }
        let cancelled = false;
        performSearchByUthmaniStatAsync(uthmaniStatType, searchNumberVal, searchRangeMax, false).then((res) => {
            if (!cancelled) {
                setStatSearchResult(res);
                setIsSearching(false);
            }
        });
        return () => { cancelled = true; };
    }, [performSearchByUthmaniStatAsync, isSearchNumber, searchNumberVal, uthmaniStatType, searchRangeMax, setIsSearching]);

    const effectiveJummalScope: 'word' | 'ayah' = React.useMemo(() => {
        if (uthmaniStatType === 'words') return 'ayah';
        if (uthmaniStatType === 'letters') {
            if (explicitJummalScope) return explicitJummalScope;
            if (statSearchResult && statSearchResult.wordResults.length === 0 && statSearchResult.ayahResults.length > 0) {
                return 'ayah';
            }
            return 'word';
        }
        if (explicitJummalScope) return explicitJummalScope;
        if (jummalSearchResult && jummalSearchResult.wordResults.length === 0 && jummalSearchResult.ayahResults.length > 0) {
            return 'ayah';
        }
        return 'word';
    }, [uthmaniStatType, explicitJummalScope, jummalSearchResult, statSearchResult]);

    const activeNumericMode: NumericSearchMode = uthmaniStatType === 'words'
        ? 'word_count'
        : uthmaniStatType === 'letters'
        ? 'letter_count'
        : jummalMethod === 'eastern'
        ? 'jummal_eastern'
        : jummalMethod === 'western'
        ? 'jummal_western'
        : jummalMethod === 'zaytouna'
        ? 'jummal_zaytouna'
        : isDigitSumRoute
        ? 'digit_sum'
        : 'ayah_number';

    const [plainNumberResults, setPlainNumberResults] = React.useState<Ayah[]>([]);
    React.useEffect(() => {
        if (!isSearchNumber || !searchNumberVal || uthmaniStatType || jummalMethod) {
            setPlainNumberResults([]);
            return;
        }
        let cancelled = false;
        performSearchByAyahNumberAsync(searchNumberVal, false, isDigitSumRoute).then((res) => {
            if (!cancelled) {
                setPlainNumberResults(res);
                setIsSearching(false);
            }
        });
        return () => { cancelled = true; };
    }, [performSearchByAyahNumberAsync, isSearchNumber, searchNumberVal, isDigitSumRoute, uthmaniStatType, jummalMethod, setIsSearching]);

    const searchNumberResults = React.useMemo(() => {
        if (!isSearchNumber || !searchNumberVal) return [] as Ayah[];
        if (uthmaniStatType) {
            if (!statSearchResult) return [] as Ayah[];
            return effectiveJummalScope === 'ayah' || uthmaniStatType === 'words'
                ? statSearchResult.ayahResults
                : statSearchResult.wordResults;
        }
        if (jummalMethod) {
            if (!jummalSearchResult) return [] as Ayah[];
            return effectiveJummalScope === 'ayah'
                ? jummalSearchResult.ayahResults
                : jummalSearchResult.wordResults;
        }
        return plainNumberResults;
    }, [isSearchNumber, searchNumberVal, uthmaniStatType, statSearchResult, jummalMethod, jummalSearchResult, effectiveJummalScope, plainNumberResults]);

    const [searchTextResult, setSearchTextResult] = React.useState<TextSearchResponse>(EMPTY_TEXT_SEARCH_RESULT);
    React.useEffect(() => {
        if (!isSearchPage || isSearchNumber || targetLetterVal) {
            setSearchTextResult(EMPTY_TEXT_SEARCH_RESULT);
            if (targetLetterVal && !isLetterCountLoading) setIsSearching(false);
            return;
        }
        let cancelled = false;
        performSearchAsync(searchQueryVal, isRootSearchVal, targetSurahNumberVal, undefined, false, targetJuzNumberVal).then((res) => {
            if (!cancelled) {
                setSearchTextResult(res);
                setIsSearching(false);
            }
        });
        return () => { cancelled = true; };
    }, [performSearchAsync, isSearchPage, isSearchNumber, targetLetterVal, isLetterCountLoading, searchQueryVal, isRootSearchVal, targetSurahNumberVal, targetJuzNumberVal, setIsSearching]);

    // Hawameem ("حم") search route handling
    const isHmPage = pathParts[0] === 'hm' || pathParts[0] === 'hawameem';
    const rawHmArg1 = pathParts[1] ? safeDecodeURIComponent(pathParts[1]) : "";
    const rawHmArg2 = pathParts[2] ? safeDecodeURIComponent(pathParts[2]) : "";
    const isExplicitHmNumber = isHmPage && rawHmArg1 === 'number' && !!rawHmArg2;
    const singleHmNumFromArg1 = isHmPage && !isExplicitHmNumber ? tryParseSingleAyahNumber(rawHmArg1) : null;
    const isHmNumber = isExplicitHmNumber || singleHmNumFromArg1 !== null;
    const hmNumberVal = isExplicitHmNumber ? parseInt(normalizeDigits(rawHmArg2), 10) : (singleHmNumFromArg1 || 0);
    const hmQueryVal = isHmPage && !isHmNumber ? (rawHmArg1 || (queryParams.get('q') ? safeDecodeURIComponent(queryParams.get('q')!) : '')) : '';
    const isHmRootSearchVal = isHmPage && !isHmNumber && queryParams.get('mode') === 'root';
    const targetHmSurahNumberVal = isHmPage && (queryParams.has('ts') || queryParams.has('surah')) 
        ? parseInt(normalizeDigits(queryParams.get('ts') || queryParams.get('surah')!), 10) 
        : undefined;

    const [hmNumberResults, setHmNumberResults] = React.useState<Ayah[]>([]);
    React.useEffect(() => {
        if (!isHmNumber || !hmNumberVal) {
            setHmNumberResults([]);
            return;
        }
        let cancelled = false;
        performSearchByAyahNumberAsync(hmNumberVal, true, isDigitSumRoute).then((res) => {
            if (!cancelled) {
                setHmNumberResults(res);
                setIsSearching(false);
            }
        });
        return () => { cancelled = true; };
    }, [performSearchByAyahNumberAsync, isHmNumber, hmNumberVal, isDigitSumRoute, setIsSearching]);

    const [hmTextResult, setHmTextResult] = React.useState<TextSearchResponse>(EMPTY_TEXT_SEARCH_RESULT);
    React.useEffect(() => {
        if (!isHmPage || isHmNumber) {
            setHmTextResult(EMPTY_TEXT_SEARCH_RESULT);
            return;
        }
        let cancelled = false;
        performSearchAsync(hmQueryVal, isHmRootSearchVal, targetHmSurahNumberVal, undefined, true).then((res) => {
            if (!cancelled) {
                setHmTextResult(res);
                setIsSearching(false);
            }
        });
        return () => { cancelled = true; };
    }, [performSearchAsync, isHmPage, isHmNumber, hmQueryVal, isHmRootSearchVal, targetHmSurahNumberVal, setIsSearching]);

    // Dynamic Title Management
    React.useEffect(() => {
        let title = 'المصحف الشريف';
        const route = pathParts[0] || '';

        if (!route) {
            title = 'قرآن توب QRAN.TOP | الباحث في القرآن الكريم';
        } else if (route === 'surah' && pathParts[1]) {
            const surahNum = parseInt(pathParts[1], 10);
            const surah = QURAN_INDEX.find(s => s.number === surahNum);
            if (surah) {
                const cleanName = formatSurahNameForDisplay(surah.name);
                const ayahFocus = queryParams.get('a');
                title = ayahFocus ? `📖 ${cleanName} ${ayahFocus}` : `📖 ${cleanName}`;
            }
        } else if (route === 'page' && pathParts[1]) {
            title = `📖 صفحة ${pathParts[1]}`;
        } else if (route === 'search') {
            if (isSearchNumber) {
                const rangeLabel = searchRangeMax ? `${searchNumberVal}–${searchRangeMax}` : `${searchNumberVal}`;
                if (uthmaniStatType === 'words') {
                    title = `📝 آيات من ${rangeLabel} كلمات`;
                } else if (uthmaniStatType === 'letters') {
                    title = `🔤 ${effectiveJummalScope === 'ayah' ? 'آيات' : 'كلمات'} من ${rangeLabel} أحرف`;
                } else {
                    title = jummalMethod
                        ? (jummalMethod === 'zaytouna'
                            ? (zaytounaWesternVal
                                ? `🫒 زيتونة: ${searchNumberVal} / ${zaytounaWesternVal}`
                                : `🫒 زيتونة: ${searchNumberVal}`)
                            : `🔢 جُمَّل ${jummalMethod === 'eastern' ? 'شرقي' : 'غربي'}: ${searchNumberVal}`)
                        : `🔍 رقم ${searchNumberVal}`;
                }
            } else if (targetLetterVal) {
                const scopeParts: string[] = [];
                if (targetAyahNumberFilterVal) scopeParts.push(`الآيات رقم ${targetAyahNumberFilterVal}`);
                if (targetSurahNumberVal) scopeParts.push(getSurahDisplayName(targetSurahNumberVal));
                if (targetJuzNumberVal) scopeParts.push(getJuzDisplayName(targetJuzNumberVal));
                const scopeSuffix = scopeParts.length > 0 ? ` في ${scopeParts.join(' · ')}` : '';
                title = `حرف ${getArabicLetterLabel(targetLetterVal)}${scopeSuffix}`;
            } else {
                title = searchQueryVal.trim() ? `🔍 ${searchQueryVal}` : '🔍 البحث';
            }
        } else if (route === 'hm' || route === 'hawameem') {
            const query = isHmNumber ? hmNumberVal.toString() : hmQueryVal;
            title = query.trim() ? `حم: ${query}` : 'حم البحث';
        } else if (route === 'structure') {
            title = '🏛️ بنية المصحف';
        } else if (route === 'noorani' || route === 'noorani-ayahs') {
            title = '✨ الآيات النورانية';
        } else if (route === 'letter-matrix' || route === 'alphabet-matrix' || route === 'matrix') {
            title = '🧬 المصفوفة الأبجدية الشاملة';
        } else if (route === 'alm') {
            title = queryParams.get('tab') === 'pairing' ? '✨ أزواج السور' : '💡 الم';
        } else if (route === 'pairs' || route === 'surah-pairs') {
            title = '✨ أزواج السور';
        } else if (route === 'khatmah' || route === 'khatmiyah') {
            title = '🤝 الختمة الجماعية';
        } else if (route === 'saved') {
            title = '📝 الدفتر';
        } else if (route === 'analysis') {
            const query = pathParts[1] ? decodeURIComponent(pathParts[1]) : '';
            title = query.trim() ? `📊 ${query}` : '📊 تحليل';
        } else if (route === 'research') {
            title = '📚 الكتب الإلهية';
        } else if (route === 'settings') {
            title = '⚙️ الإعدادات';
        } else if (route === 'manual') {
            title = '📘 دليل الاستخدام';
        } else if (route === 'about') {
            title = 'ℹ️ عن التطبيق';
        } else if (route === 'history') {
            title = '🕒 السجل';
        } else if (route === 'syllable-cluster' || route === 'affix-letters' || route === 'attached-letters') {
            title = '🔤 مصفوفة اتصال الحروف والمقاطع';
        } else if (route === 'noorani-cipher' || route === 'cipher-reverse' || route === 'reverse-cipher') {
            title = '🔐 هندسة شيفرة الحروف النورانية';
        } else if (route === 'word-geometry' || route === 'word-gravity' || route === 'surah-geometry') {
            const q = pathParts[1] ? decodeURIComponent(pathParts[1]) : '';
            title = q ? `⚖️ مركز ثقل: ${q}` : '⚖️ مركز ثقل المفردة وهندسة السور';
        } else if (route === 'structure') {
            title = '🏛️ بنية المصحف الشريف | فهرس الأقسام والبحوث';
        } else if (route === 'cipher-lab') {
            title = '🔐 مختبر التشفير وفك التشفير النوراني';
        } else if (route === 'mizan-waw' || route === 'waw-balance' || route === 'mizan') {
            title = '⚖️ ميزان الواو في الكلمات الثلاثية';
        }

        document.title = title;
    }, [pathParts, queryParams, searchQueryVal, hmQueryVal, isHmNumber, hmNumberVal]);

    const renderRoute = () => {
        if (isInitialLoading) return null;
        if (pathParts[0] === 'hijazi' || pathParts[0] === 'hijazi-calligraphy') {
            return (
                <HijaziCalligraphyView
                    simpleCleanData={allQuranData?.['quran-simple-clean'] || (Array.isArray(quranData) ? quranData : [])}
                    uthmaniData={allQuranData?.['quran-uthmani-quran-academy'] || (Array.isArray(quranData) ? quranData : [])}
                    onSearch={handleSearch}
                />
            );
        }
        if (pathParts[0] === 'mizan-waw' || pathParts[0] === 'waw-balance' || pathParts[0] === 'mizan') {
            return (
                <MizanWawView 
                    simpleCleanData={allQuranData?.['quran-simple-clean'] || (Array.isArray(quranData) ? quranData : [])}
                    onSearch={handleSearch}
                    onStartPlayback={handleStartPlayback as any}
                    currentlyPlayingAyahGlobalNumber={currentlyPlayingAyahGlobalNumber}
                />
            );
        }
        if (pathParts[0] === 'noorani-cipher' || pathParts[0] === 'cipher-reverse' || pathParts[0] === 'reverse-cipher') {
            return (
                <NooraniReverseCipherView 
                    simpleCleanData={allQuranData?.['quran-simple-clean'] || []} 
                />
            );
        }
        if (pathParts[0] === 'word-geometry' || pathParts[0] === 'word-gravity' || pathParts[0] === 'surah-geometry') {
            const initialWord = pathParts[1] ? decodeURIComponent(pathParts[1]) : undefined;
            return (
                <WordSurahGeometryView 
                    simpleCleanData={allQuranData?.['quran-simple-clean'] || (Array.isArray(quranData) ? quranData : [])}
                    initialWord={initialWord}
                    onSearch={handleSearch}
                />
            );
        }
        if (pathParts[0] === 'syllable-cluster' || pathParts[0] === 'affix-letters' || pathParts[0] === 'attached-letters' || pathParts[0] === 'syllable-letters') {
            return (
                <SyllableClusterView 
                    simpleCleanData={allQuranData?.['quran-simple-clean'] || []} 
                    onSearch={handleSearch} 
                />
            );
        }
        if (pathParts[0] === 'saved' || pathParts[0] === 'history') {
            return (
                <HistoryView 
                    surahList={QURAN_INDEX}
                    allQuranData={allQuranData}
                    initialTab={pathParts[0] === 'saved' ? 'saved' : 'history'}
                    collections={collections} 
                    collectionId={pathParts[1] || null} 
                    onDeleteCollection={handleDeleteCollection} 
                    onDeleteSavedItem={handleDeleteSavedItem} 
                    onUpdateNotes={updateItemNotes} 
                    onUpdateItem={props.updateSavedItem}
                    onExportNotebook={handleExportNotebook}
                    onImportNotebook={handleImportNotebook}
                    onClearAll={props.handleClearAll}
                    onReorderItems={props.handleReorderItems}
                    onMoveItem={props.handleMoveItem}
                />
            );
        }
        if (pathParts[0] === 'fingerprint') return <FingerprintToolView simpleCleanData={allQuranData?.['quran-simple-clean'] || []} displayEditionData={quranData || []} allQuranData={allQuranData} onNewSearch={handleSearch} />;
        if (pathParts[0] === 'alphabet-scanner') return <AlphabetScannerView simpleCleanData={allQuranData?.['quran-simple-clean'] || []} />;
        if (pathParts[0] === 'analysis') return <WordAnalysisView simpleCleanData={allQuranData?.['quran-simple-clean'] || []} initialWord={pathParts[1] ? decodeURIComponent(pathParts[1]) : undefined} />;
        if (pathParts[0] === 'settings') return <SettingsView 
            onExportNotebook={handleExportNotebook} 
            onImportNotebook={handleImportNotebook}
        />;
        if (pathParts[0] === 'khatmah' || pathParts[0] === 'khatmiyah') {
            return <GroupKhatmahView 
                initialKhatmahId={pathParts[1]} 
                onNavigateToJuz={(surah, ayah) => {
                    window.location.hash = `#/surah/${surah}?ayah=${ayah}`;
                }} 
            />;
        }
        if (pathParts[0] === 'about') return <AboutView />;
        if (pathParts[0] === 'manual') return <ManualView onTrySearch={handleSearch} />;
        if (pathParts[0] === 'alm') {
            const initialTab = queryParams.get('tab') as 'intersection' | 'lexicon' | 'pairing' | null;
            const surahParam = queryParams.get('surah');
            const parsedSurah = surahParam ? parseInt(surahParam, 10) : undefined;
            return (
                <MuqattaatView 
                    simpleCleanData={allQuranData?.['quran-simple-clean'] || (Array.isArray(quranData) ? quranData : [])} 
                    initialTab={initialTab || undefined}
                    initialSurahNumber={parsedSurah}
                    onWordClick={(word, isRoot) => {
                        if (isRoot) {
                            window.location.hash = `#/search/${encodeURIComponent(word)}?mode=root`;
                        } else {
                            handleSearch(word, 'quran-simple-clean');
                        }
                    }} 
                />
            );
        }
        if (pathParts[0] === 'privacy-policy') return <PrivacyPolicyView />;
        if (pathParts[0] === 'research') return <ResearchView />;
        if (pathParts[0] === 'cipher-lab') {
            return (
                <NooraniCipherLabView 
                    simpleCleanData={allQuranData?.['quran-simple-clean'] || (Array.isArray(quranData) ? quranData : [])} 
                    onSearch={handleSearch}
                />
            );
        }
        if (pathParts[0] === 'structure') {
            return (
                <QuranStructureView 
                    simpleCleanData={allQuranData?.['quran-simple-clean'] || (Array.isArray(quranData) ? quranData : [])} 
                    onSearch={handleSearch}
                />
            );
        }
        if (pathParts[0] === 'fawatih-numbers' || pathParts[0] === 'numbers-fawatih') {
            const initialNumberParam = pathParts[1] || queryParams.get('n') || queryParams.get('number');
            const parsedNum = initialNumberParam ? parseInt(initialNumberParam, 10) : undefined;
            return (
                <FawatihNumbersView 
                    initialNumber={parsedNum && !isNaN(parsedNum) ? parsedNum : undefined}
                    simpleCleanData={allQuranData?.['quran-simple-clean'] || (Array.isArray(quranData) ? quranData : [])}
                    uthmaniData={allQuranData?.['quran-uthmani-quran-academy'] || allQuranData?.['quran-uthmani'] || (Array.isArray(quranData) ? quranData : [])}
                    onSearch={handleSearch}
                />
            );
        }
        if (pathParts[0] === 'noorani' || pathParts[0] === 'noorani-ayahs') {
            return (
                <NooraniAyahsView 
                    simpleCleanData={allQuranData?.['quran-simple-clean'] || (Array.isArray(quranData) ? quranData : [])} 
                    displayEditionData={quranData || []}
                    onSaveAyah={(item) => handleSaveItem(item)}
                    onStartPlayback={handleStartPlayback}
                    currentlyPlayingAyahGlobalNumber={currentlyPlayingAyahGlobalNumber}
                />
            );
        }
        if (pathParts[0] === 'letter-matrix' || pathParts[0] === 'alphabet-matrix' || pathParts[0] === 'matrix') {
            return (
                <UniversalAlphabetMatrixView 
                    simpleCleanData={allQuranData?.['quran-simple-clean'] || (Array.isArray(quranData) ? quranData : [])} 
                    displayEditionData={quranData || []}
                    onSaveAyah={(item) => handleSaveItem(item)}
                    onStartPlayback={handleStartPlayback}
                    currentlyPlayingAyahGlobalNumber={currentlyPlayingAyahGlobalNumber}
                />
            );
        }
        if (pathParts[0] === 'pairs' || pathParts[0] === 'surah-pairs') {
            const initialSurah = pathParts[1] ? parseInt(pathParts[1], 10) : 19;
            return (
                <MuqattaatView
                    simpleCleanData={allQuranData?.['quran-simple-clean'] || (Array.isArray(quranData) ? quranData : [])}
                    initialTab="pairing"
                    initialSurahNumber={isNaN(initialSurah) ? 19 : initialSurah}
                    onWordClick={(word, isRoot) => {
                        if (isRoot) {
                            window.location.hash = `#/search/${encodeURIComponent(word)}?mode=root`;
                        } else {
                            handleSearch(word, 'quran-simple-clean');
                        }
                    }}
                />
            );
        }
        
        // Handle Page Route
        if (pathParts[0] === 'page' && pathParts[1]) {
            if (isInitialLoading || !quranData) {
                return (
                    <div className="flex flex-col justify-center items-center h-[60vh] gap-4">
                        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary"></div>
                        <p className="text-text-secondary font-medium animate-pulse">جاري تحميل بيانات المصحف...</p>
                    </div>
                );
            }
            const pageNumber = parseInt(pathParts[1], 10);
            
            const pageSurahs: SurahData[] = [];
            let startAyahInFirstSurah: number | null = null;

            for (const surah of quranData) {
                const ayahsOnPage = surah.ayahs.filter(a => a.page === pageNumber);
                if (ayahsOnPage.length > 0) {
                    pageSurahs.push({ ...surah, ayahs: ayahsOnPage });
                    if (startAyahInFirstSurah === null) {
                        startAyahInFirstSurah = ayahsOnPage[0].numberInSurah;
                    }
                }
            }

            if (pageSurahs.length > 0) {
                const queryAyah = queryParams.get('ayah') ? parseInt(queryParams.get('ayah')!, 10) : null;
                const querySurah = queryParams.get('surah') ? parseInt(queryParams.get('surah')!, 10) : null;
                const targetSurahForPage =
                    (querySurah ? pageSurahs.find(s => s.number === querySurah) : undefined) ||
                    (queryAyah ? pageSurahs.find(s => s.ayahs.some(a => a.numberInSurah === queryAyah)) : undefined) ||
                    pageSurahs[0];

                return <SurahDetailView 
                    surah={targetSurahForPage}
                    pageSurahs={pageSurahs}
                    highlightAyahNumber={queryAyah}
                    onWordClick={handleSearch}
                    onSaveAyah={handleSaveItem}
                    onSearchByAyahNumber={handleSearchByAyahNumber}
                    currentlyPlayingAyahGlobalNumber={currentlyPlayingAyahGlobalNumber}
                    onStartPlayback={handleStartPlayback as (ayahs: Ayah[], audioEditionIdentifier: string, startIndex?: number) => void}
                    selectedAudioEdition={selectedAudioEdition}
                    simpleCleanData={allQuranData?.['quran-simple-clean'] || []}
                    uthmaniData={allQuranData?.['quran-uthmani-quran-academy'] || []}
                    hizbQuarterStartMap={hizbQuarterStartMap}
                    forcedPageNumber={pageNumber}
                    continuousPlaylist={simpleSearchableAyahs}
                />;
            } else {
                 return <div className="text-center p-10">الصفحة غير موجودة</div>;
            }
        }

        if (pathParts[0] === 'surah' && pathParts[1]) {
            if (isInitialLoading || !quranData) {
                return (
                    <div className="flex flex-col justify-center items-center h-[60vh] gap-4">
                        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary"></div>
                        <p className="text-text-secondary font-medium animate-pulse">جاري تحميل بيانات المصحف...</p>
                    </div>
                );
            }
            const surahNumber = parseInt(pathParts[1], 10);
            const queryAyah = queryParams.get('ayah') ? parseInt(queryParams.get('ayah')!, 10) : null;
            const navOnly = queryParams.get('navOnly') === 'true';
            
            const surah = quranData.find(s => s.number === surahNumber);
            if (surah) {
                const targetPage = queryAyah ? surah.ayahs.find(a => a.numberInSurah === queryAyah)?.page : undefined;

                return <SurahDetailView 
                    surah={surah}
                    highlightAyahNumber={navOnly ? null : queryAyah}
                    forcedPageNumber={targetPage}
                    onWordClick={handleSearch}
                    onSaveAyah={handleSaveItem}
                    onSearchByAyahNumber={handleSearchByAyahNumber}
                    currentlyPlayingAyahGlobalNumber={currentlyPlayingAyahGlobalNumber}
                    onStartPlayback={handleStartPlayback as (ayahs: Ayah[], audioEditionIdentifier: string, startIndex?: number) => void}
                    selectedAudioEdition={selectedAudioEdition}
                    simpleCleanData={allQuranData?.['quran-simple-clean'] || []}
                    uthmaniData={allQuranData?.['quran-uthmani-quran-academy'] || []}
                    hizbQuarterStartMap={hizbQuarterStartMap}
                    continuousPlaylist={simpleSearchableAyahs}
                />;
            }
        }
        if (pathParts[0] === 'hm' || pathParts[0] === 'hawameem') {
            const commonProps = {
                onSearchByAyahNumber: (num: number) => {
                    setIsSearching(true);
                    window.location.hash = `#/hm/number/${num}`;
                },
                onNewSearch: (word: string, sourceEdition?: string, position?: { surah: number, ayah: number, wordIndex: number }, isRoot?: boolean, targetSurah?: number, exactMatchOverride?: boolean) => {
                    setIsSearching(true);
                    let url = `#/hm/${encodeURIComponent(word)}?search_edition=${sourceEdition || 'quran-simple-clean'}`;
                    if (isRoot) url += '&mode=root';
                    if (targetSurah) url += `&ts=${targetSurah}`;
                    if (position) url += `&s=${position.surah}&a=${position.ayah}&w=${position.wordIndex}`;
                    if (exactMatchOverride) url += '&exact=1';
                    window.location.hash = url;
                },
                onSearchComplete: () => setIsSearching(false),
                displayEditionData: quranData || [], 
                simpleCleanData: allQuranData?.['quran-simple-clean'] || [],
                onSaveAyah: handleSaveItem, 
                onSaveSearch: handleSaveItem,
                currentlyPlayingAyahGlobalNumber: currentlyPlayingAyahGlobalNumber, 
                isPlaybackLoading: !!playbackInfo?.trigger,
                onStartPlayback: handleStartPlayback,
            };

            const isNumberSearch = pathParts[1] === 'number' && !!pathParts[2];
            const activeQuery = isNumberSearch ? pathParts[2] : (hmTextResult.parsedQuery || hmQueryVal);
            const activeResults = isNumberSearch ? hmNumberResults : hmTextResult.results;
            const activeEdition = isNumberSearch ? 'quran-simple-clean' : (hmTextResult.finalSearchEdition || 'quran-simple-clean');

            return (
                <HawameemSearchView 
                    {...commonProps}
                    query={activeQuery}
                    results={activeResults}
                    correctedQuery={hmTextResult.correctedQuery}
                    searchEdition={activeEdition}
                    searchType={isNumberSearch ? 'number' : 'text'}
                    isRootSearch={isHmRootSearchVal}
                    targetSurahNumber={targetHmSurahNumberVal}
                    isDigitSum={isDigitSumRoute}
                    onToggleDigitSum={(active) => {
                        const hash = window.location.hash || '';
                        const [path, queryString] = hash.split('?');
                        const params = new URLSearchParams(queryString || '');
                        if (active) {
                            params.set('digitsum', '1');
                        } else {
                            params.delete('digitsum');
                            params.delete('sum');
                        }
                        const pStr = params.toString();
                        window.location.hash = pStr ? `${path}?${pStr}` : path;
                    }}
                    onSelectSurahFilter={(surahNum?: number) => {
                        let url = activeQuery ? `#/hm/${encodeURIComponent(activeQuery)}` : `#/hm`;
                        const params: string[] = [];
                        if (isHmRootSearchVal) params.push('mode=root');
                        if (surahNum) params.push(`ts=${surahNum}`);
                        if (isDigitSumRoute) params.push('digitsum=1');
                        if (params.length > 0) url += `?${params.join('&')}`;
                        window.location.hash = url;
                    }}
                />
            );
        }
        if (pathParts[0] === 'search') {
            const commonProps = {
                onNewSearch: handleSearch, onSearchByAyahNumber: handleSearchByAyahNumber,
                onSearchComplete: () => setIsSearching(false),
                displayEditionData: quranData || [], 
                simpleCleanData: allQuranData?.['quran-simple-clean'] || [],
                imlaeiSimpleData: allQuranData?.['quran-simple'] || [],
                uthmaniData: allQuranData?.['quran-uthmani-quran-academy'] || [],
                onSaveAyah: handleSaveItem, onSaveSearch: handleSaveItem,
                currentlyPlayingAyahGlobalNumber: currentlyPlayingAyahGlobalNumber, isPlaybackLoading: !!playbackInfo?.trigger,
                onStartPlayback: handleStartPlayback,
                queryParams: queryParams,
            };
            if (isAiSearchRoute) {
                const isSameQuery = Boolean(aiSearchState && aiSearchState.rawQuery.trim() === aiSearchRouteQuery);

                if (isSameQuery && aiSearchState?.status === 'loading') {
                    return (
                        <div className="w-full max-w-2xl mx-auto px-4 py-12" dir="rtl">
                            <div className="bg-surface border border-accent/30 rounded-2xl p-6 sm:p-8 text-center shadow-xs space-y-4">
                                <div className="w-14 h-14 mx-auto rounded-2xl bg-accent/15 text-accent-text flex items-center justify-center animate-pulse">
                                    <SparklesIcon className="w-7 h-7" />
                                </div>
                                <div className="space-y-1.5">
                                    <h2 className="text-base sm:text-lg font-bold text-text-primary">
                                        جاري تحليل طلبك بالبحث الذكي...
                                    </h2>
                                    <p className="text-xs sm:text-sm text-text-secondary">
                                        «{aiSearchRouteQuery}»
                                    </p>
                                </div>
                                <div className="flex flex-col items-center justify-center gap-1.5 text-xs text-text-muted pt-1">
                                    <div className="flex items-center gap-2">
                                        <div className="w-4 h-4 border-2 border-accent/30 border-t-accent rounded-full animate-spin" />
                                        <span className="font-semibold text-accent-text">
                                            {aiSearchState.activeProviderLabel || 'جاري الاتصال بأقرب خادم مفتوح المصدر...'}
                                        </span>
                                    </div>
                                    <span>ترجمة الاستعلام ثم فلترة المصحف محلياً بدقة 100%</span>
                                </div>
                            </div>
                        </div>
                    );
                }

                if (isSameQuery && (aiSearchState?.status === 'error' || aiSearchState?.status === 'unsupported')) {
                    return (
                        <div className="w-full max-w-2xl mx-auto px-4 py-10" dir="rtl">
                            <div className="bg-surface border border-border-default rounded-2xl p-6 text-center shadow-xs space-y-4">
                                <div className="w-12 h-12 mx-auto rounded-2xl bg-accent/12 text-accent-text flex items-center justify-center">
                                    <SparklesIcon className="w-6 h-6" />
                                </div>
                                <h2 className="text-base sm:text-lg font-bold text-text-primary">
                                    {aiSearchState.status === 'unsupported'
                                        ? 'تعذر تحويل الطلب إلى بحث قرآني'
                                        : 'تعذر إتمام البحث الذكي'}
                                </h2>
                                <p className="text-xs sm:text-sm text-text-secondary leading-relaxed max-w-lg mx-auto whitespace-pre-line">
                                    {aiSearchState.errorMessage || 'حدث خطأ غير متوقع أثناء الاتصال بخوادم الذكاء الاصطناعي.'}
                                </p>
                                <div className="flex items-center justify-center gap-2 flex-wrap pt-2">
                                    {handleAiSearch && aiSearchRouteQuery && (
                                        <button
                                            type="button"
                                            onClick={() => handleAiSearch(aiSearchRouteQuery)}
                                            className="px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer"
                                        >
                                            إعادة المحاولة
                                        </button>
                                    )}
                                    {aiSearchState.needsProviderSetup && onOpenAiProvidersModal && (
                                        <button
                                            type="button"
                                            onClick={() => onOpenAiProvidersModal(aiSearchRouteQuery)}
                                            className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer"
                                        >
                                            إعداد سريع / مفتاح مجاني
                                        </button>
                                    )}
                                    {aiSearchRouteQuery && (
                                        <button
                                            type="button"
                                            onClick={() => handleSearch(aiSearchRouteQuery)}
                                            className="px-4 py-2 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-border-default text-text-primary text-xs sm:text-sm font-bold transition-colors cursor-pointer"
                                        >
                                            جرّب البحث العادي أوفلاين
                                        </button>
                                    )}
                                    <a
                                        href="#/settings?tab=ai"
                                        className="px-3.5 py-2 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-border-default text-text-secondary text-xs font-bold transition-colors"
                                    >
                                        إدارة مصادر الخوادم
                                    </a>
                                </div>
                            </div>
                        </div>
                    );
                }

                if (isSameQuery && aiSearchState?.status === 'ready' && aiSearchState.result) {
                    const aiRes = aiSearchState.result;
                    const highlightQueryStr = aiRes.highlightTerms.join(' ');
                    return (
                        <SearchView
                            {...commonProps}
                            query={highlightQueryStr}
                            results={aiRes.results}
                            searchEdition={aiRes.searchEdition}
                            aiSearchResult={aiRes}
                            aiRawQuery={aiSearchRouteQuery}
                            aiProviderMeta={aiSearchState.providerMeta}
                            onRunOfflineFallbackSearch={(q) => handleSearch(q)}
                        />
                    );
                }

                // Direct URL revisit without re-firing network request automatically on browser Back
                return (
                    <div className="w-full max-w-2xl mx-auto px-4 py-10" dir="rtl">
                        <div className="bg-surface border border-accent/30 rounded-2xl p-6 text-center shadow-xs space-y-4">
                            <div className="w-12 h-12 mx-auto rounded-2xl bg-accent/12 text-accent-text flex items-center justify-center">
                                <SparklesIcon className="w-6 h-6" />
                            </div>
                            <h2 className="text-base sm:text-lg font-bold text-text-primary">
                                استعلام بحث ذكي جاهز للتشغيل
                            </h2>
                            {aiSearchRouteQuery && (
                                <p className="text-sm font-semibold text-accent-text">«{aiSearchRouteQuery}»</p>
                            )}
                            <div className="flex items-center justify-center gap-2 flex-wrap pt-1">
                                {handleAiSearch && aiSearchRouteQuery && (
                                    <button
                                        type="button"
                                        onClick={() => handleAiSearch(aiSearchRouteQuery)}
                                        className="px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-white text-sm font-bold transition-colors cursor-pointer"
                                    >
                                        تشغيل البحث الذكي ✨
                                    </button>
                                )}
                                {aiSearchRouteQuery && (
                                    <button
                                        type="button"
                                        onClick={() => handleSearch(aiSearchRouteQuery)}
                                        className="px-4 py-2.5 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-border-default text-text-primary text-xs sm:text-sm font-bold transition-colors cursor-pointer"
                                    >
                                        البحث العادي أوفلاين
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                );
            }
            if (isSearchNumber) {
                const activeScopeForSearch = (jummalMethod || uthmaniStatType) ? effectiveJummalScope : undefined;
                const activeMatchedWords = jummalMethod
                    ? jummalSearchResult?.matchedWordVariants
                    : uthmaniStatType === 'letters'
                    ? statSearchResult?.matchedWordVariants
                    : undefined;
                const activeWordScopeCount = jummalMethod
                    ? (jummalSearchResult?.wordResults.length || 0)
                    : uthmaniStatType === 'letters'
                    ? (statSearchResult?.wordResults.length || 0)
                    : 0;
                const activeAyahScopeCount = jummalMethod
                    ? (jummalSearchResult?.ayahResults.length || 0)
                    : uthmaniStatType
                    ? (statSearchResult?.ayahResults.length || 0)
                    : 0;

                return (
                    <SearchView 
                        {...commonProps} 
                        query={String(searchNumberVal)} 
                        results={searchNumberResults} 
                        searchEdition={'quran-simple-clean'} 
                        searchType="number" 
                        isDigitSum={isDigitSumRoute}
                        numericMode={activeNumericMode}
                        searchRangeMax={searchRangeMax}
                        jummalMethod={jummalMethod}
                        zaytounaWesternTarget={zaytounaWesternVal}
                        jummalScope={activeScopeForSearch}
                        jummalMatchedWords={activeMatchedWords}
                        jummalWordScopeCount={activeWordScopeCount}
                        jummalAyahScopeCount={activeAyahScopeCount}
                        onChangeNumberMode={(mode) => {
                            const params = new URLSearchParams();
                            let targetPathNum = searchNumberVal;
                            if (mode === 'digit_sum') {
                                params.set('digitsum', '1');
                            } else if (mode === 'word_count') {
                                params.set('stat', 'words');
                                if (searchRangeMax) params.set('max', String(searchRangeMax));
                            } else if (mode === 'letter_count') {
                                params.set('stat', 'letters');
                                if (searchRangeMax) params.set('max', String(searchRangeMax));
                                if (explicitJummalScope) params.set('jscope', explicitJummalScope);
                            } else if (mode === 'jummal_eastern') {
                                params.set('jummal', 'eastern');
                                if (explicitJummalScope) params.set('jscope', explicitJummalScope);
                            } else if (mode === 'jummal_western') {
                                if (zaytounaWesternVal) targetPathNum = zaytounaWesternVal;
                                params.set('jummal', 'western');
                                if (explicitJummalScope) params.set('jscope', explicitJummalScope);
                            } else if (mode === 'jummal_zaytouna') {
                                params.set('jummal', 'zaytouna');
                                if (zaytounaWesternVal) params.set('zw', String(zaytounaWesternVal));
                                if (explicitJummalScope) params.set('jscope', explicitJummalScope);
                            }
                            const pStr = params.toString();
                            window.location.hash = pStr ? `#/search/number/${targetPathNum}?${pStr}` : `#/search/number/${targetPathNum}`;
                        }}
                        onChangeJummalScope={(scope) => {
                            const params = new URLSearchParams();
                            if (uthmaniStatType) {
                                params.set('stat', uthmaniStatType);
                                if (searchRangeMax) params.set('max', String(searchRangeMax));
                                params.set('jscope', scope);
                            } else if (jummalMethod) {
                                params.set('jummal', jummalMethod);
                                if (jummalMethod === 'zaytouna' && zaytounaWesternVal) {
                                    params.set('zw', String(zaytounaWesternVal));
                                }
                                params.set('jscope', scope);
                            } else {
                                return;
                            }
                            window.location.hash = `#/search/number/${searchNumberVal}?${params.toString()}`;
                        }}
                        onToggleDigitSum={(active) => {
                            const hash = window.location.hash || '';
                            const [path, queryString] = hash.split('?');
                            const params = new URLSearchParams(queryString || '');
                            params.delete('jummal');
                            params.delete('stat');
                            params.delete('max');
                            params.delete('jscope');
                            if (active) {
                                params.set('digitsum', '1');
                            } else {
                                params.delete('digitsum');
                                params.delete('sum');
                            }
                            const pStr = params.toString();
                            window.location.hash = pStr ? `${path}?${pStr}` : path;
                        }}
                    />
                );
            }
            const query = cleanAyahSearchQuery(rawSearchArg1);
            const isRootSearch = queryParams.get('mode') === 'root';
            const isExactMatch = queryParams.get('exact') === '1';
            const position = queryParams.get('s') ? { surah: parseInt(queryParams.get('s')!), ayah: parseInt(queryParams.get('a')!), wordIndex: parseInt(queryParams.get('w')!) } : undefined;
            const effectiveResults = targetLetterVal ? (letterCountStats?.matchingAyahs || []) : searchTextResult.results;
            const effectiveSearchEdition = targetLetterVal ? 'quran-uthmani-quran-academy' : searchTextResult.finalSearchEdition;
            const effectiveSurah = targetLetterVal ? targetSurahNumberVal : searchTextResult.targetSurahNumber;
            const effectiveJuz = targetLetterVal ? targetJuzNumberVal : (searchTextResult.targetJuzNumber ?? targetJuzNumberVal);
            return (
                <SearchView
                    {...commonProps}
                    query={targetLetterVal ? '' : (searchTextResult.parsedQuery || query)}
                    results={effectiveResults}
                    correctedQuery={targetLetterVal ? undefined : searchTextResult.correctedQuery}
                    autoOpenDiscussion={!!queryParams.get('from')}
                    searchEdition={effectiveSearchEdition}
                    position={position}
                    isRootSearch={targetLetterVal ? false : isRootSearch}
                    targetSurahNumber={effectiveSurah}
                    targetJuzNumber={effectiveJuz}
                    targetAyahNumberFilter={targetLetterVal ? targetAyahNumberFilterVal : undefined}
                    targetLetter={targetLetterVal}
                    letterCountStats={letterCountStats}
                    isLetterCountLoading={isLetterCountLoading}
                    initialFilters={{ exact: isExactMatch }}
                />
            );
        }
        return (
            <HomeView
                surahList={QURAN_INDEX}
                juzList={JUZ_INDEX}
                hizbList={HIZB_INDEX}
                onStartPlayback={handleStartPlayback}
                onPlayPause={handlePlayPause}
                activeJuzNumber={playbackInfo?.activeJuzNumber ?? null}
                activeHizbNumber={playbackInfo?.activeHizbNumber ?? null}
                isAudioPlaying={Boolean(playbackInfo?.isPlaying)}
                isAudioLoading={Boolean(playbackInfo?.trigger)}
            />
        );
    };

    return (
        <React.Suspense fallback={
            <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center animate-pulse">
                <div className="w-10 h-10 border-4 border-primary/20 border-t-primary rounded-full animate-spin mb-4" />
                <p className="text-sm text-text-secondary font-medium">جاري التحميل...</p>
            </div>
        }>
            {renderRoute()}
        </React.Suspense>
    );
};

export default AppRouter;