import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import './index.css';
import type { SurahData, Ayah, SavedItem, JummalMethod } from './types';
import { useQuranData } from './hooks/useQuranData';
import { useSettings } from './hooks/useSettings';
import { useRouting } from './hooks/useRouting';
import { useAudioPlayer } from './hooks/useAudioPlayer';
import { useNotebook } from './hooks/useNotebook';
import { useSearch } from './hooks/useSearch';
import { useServiceWorkerUpdater } from './hooks/useServiceWorkerUpdater';
import { useNetworkStatus } from './hooks/useNetworkStatus';
import { SettingsProvider } from './contexts/SettingsContext';
import { safeLocalStorage } from './utils/storage';
import AppRouter from './components/AppRouter';
import TopProgressBar from './components/TopProgressBar';
import { lazyRetry } from './utils/lazyRetry';

import { RefreshIcon, WifiOffIcon, ArrowRightIcon, HomeIcon, CheckIcon } from './components/icons';
import Header from './components/Header';
import type { OpenQuranSymbolModalOptions } from './utils/symbolModal';
import { parseNumericSearchIntent, normalizeDigits, cleanAyahSearchQuery, containsDaggerAlifPattern, parseWordPositionQuery } from './utils/text';
import { parseNaturalSearchQuery, getJuzBounds } from './utils/naturalSearch';
import { useWakeLock } from './hooks/useWakeLock';
import { navigateWithViewTransition } from './utils/navigation';
import type { AiQueryExecutionResult } from './utils/aiQueryEngine';
import { HIZB_INDEX } from './quranPartitions';

const SidePanel = lazyRetry(() => import('./components/SidePanel'));
const AudioPlayerBar = lazyRetry(() => import('./components/AudioPlayerBar'));
const Toolbox = lazyRetry(() => import('./components/Toolbox'));
const ExternalLinkModal = lazyRetry(() => import('./components/ExternalLinkModal'));
const DownloadMushafModal = lazyRetry(() => import('./components/DownloadMushafModal'));
const QuranSymbolInfoModal = lazyRetry(() => import('./components/QuranSymbolInfoModal'));
const AiProvidersModal = lazyRetry(() => import('./components/AiProvidersModal'));

export interface AiProviderRuntimeMeta {
    providerName: string;
    model: string;
    latencyMs: number;
    fellBack: boolean;
    attemptsCount: number;
}

export interface AiSearchState {
    status: 'idle' | 'loading' | 'ready' | 'error' | 'unsupported';
    rawQuery: string;
    result: AiQueryExecutionResult | null;
    activeProviderLabel?: string;
    providerMeta?: AiProviderRuntimeMeta;
    errorMessage?: string;
    needsProviderSetup?: boolean;
}


const App: React.FC = () => {
    // --- State from Hooks ---
    const {
        allQuranData, isInitialLoading, isBackgroundLoading, loadingEditions,
        fetchCustomEditionData, dataSourceStatus, error: dataError, clearError
    } = useQuranData();

    const { currentPath, pathParts, queryParams } = useRouting();

    // Initialize settings hook here, then pass results to Provider
    const settings = useSettings();
    const { selectedEdition, selectedAudioEdition, setSelectedAudioEdition, displayEdition } = settings;
    
    const { 
        simpleSearchableAyahs, 
        tryParseAyahReference, 
        performSearchAsync, 
        performSearchByAyahNumberAsync,
        performSearchByJummalAsync,
        performSearchByUthmaniStatAsync
    } = useSearch(allQuranData, settings.enableJummal, true);

    const {
        playbackInfo, currentlyPlayingAyahGlobalNumber, selectedAudioEditionDetails,
        handleStartPlayback, handleFallbackToSecondaryReciter, handlePlayPause, handlePlay, handlePause, handleNext, handlePrev, handleSeekToIndex,
        handleAyahEnded, handleClosePlayback,
        repeatAyahTarget, setRepeatAyahTarget, currentAyahRepeatCount,
        repeatPlaylistTarget, setRepeatPlaylistTarget, currentPlaylistCycle,
        delaySeconds, setDelaySeconds, playbackSpeed, setPlaybackSpeed
    } = useAudioPlayer(currentPath, allQuranData, selectedAudioEdition, setSelectedAudioEdition, fetchCustomEditionData);

    useWakeLock(Boolean(playbackInfo?.isPlaying));

    const {
        collections, handleSaveItem,
        handleDeleteCollection, handleDeleteSavedItem, handleExportNotebook,
        handleImportNotebook, updateItemNotes, updateSavedItem, handleClearAll,
        handleReorderItems, handleMoveItem,
    } = useNotebook();
    
    useServiceWorkerUpdater();
    
    const { isUpdateAvailable: isAppUpdateAvailable, applyUpdate: handleAppUpdate } = { isUpdateAvailable: false, applyUpdate: () => {} };
    
    // --- App-level State ---
    const [isSearching, setIsSearching] = useState<boolean>(false);
    const [isSidePanelOpen, setIsSidePanelOpen] = useState(false);
    const [hasOpenedSidePanel, setHasOpenedSidePanel] = useState(false);
    const [externalLinkUrl, setExternalLinkUrl] = useState<string | null>(null);

    const handleSetSidePanelOpen = useCallback((open: boolean) => {
        if (open) setHasOpenedSidePanel(true);
        setIsSidePanelOpen(open);
    }, []);

    // Load optional Imlaei-tashkeel edition (quran-simple) on demand when user selects it
    useEffect(() => {
        if ((selectedEdition === 'quran-simple' || settings.showImlaeiTashkeel) && !allQuranData?.['quran-simple']) {
            fetchCustomEditionData('quran-simple');
        }
    }, [selectedEdition, settings.showImlaeiTashkeel, allQuranData, fetchCustomEditionData]);
    const [appToast, setAppToast] = useState<{ message: string; type?: 'success' | 'info' | 'offline'; link?: string; linkText?: string } | null>(null);
    const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const { isOnline } = useNetworkStatus();
    const prevIsOnlineRef = useRef<boolean>(isOnline);
    const hasShownBootOfflineFlashRef = useRef<boolean>(false);

    const showAppToast = useCallback(
        (detail: { message: string; type?: 'success' | 'info' | 'offline'; link?: string; linkText?: string; duration?: number }) => {
            if (toastTimerRef.current) {
                clearTimeout(toastTimerRef.current);
            }
            setAppToast({
                message: detail.message,
                type: detail.type || 'success',
                link: detail.link,
                linkText: detail.linkText,
            });
            const durationMs = typeof detail.duration === 'number' ? detail.duration : 3500;
            toastTimerRef.current = setTimeout(() => {
                setAppToast(null);
                toastTimerRef.current = null;
            }, durationMs);
        },
        []
    );

    // Global Toast listener
    useEffect(() => {
        const handleToastEvent = (e: any) => {
            if (e.detail && e.detail.message) {
                showAppToast(e.detail);
            }
        };

        window.addEventListener('app-toast', handleToastEvent);
        return () => {
            window.removeEventListener('app-toast', handleToastEvent);
            if (toastTimerRef.current) {
                clearTimeout(toastTimerRef.current);
            }
        };
    }, [showAppToast]);

    const [symbolModalState, setSymbolModalState] = useState<{
        isOpen: boolean;
        initialType?: 'sajdah' | 'hizb' | 'juz';
        initialSajdahNumber?: number;
        initialHizbNumber?: number;
        initialQuarterNumber?: number;
        initialJuzNumber?: number;
    }>({ isOpen: false });

    useEffect(() => {
        const handleShowModal = (e: Event) => {
            const customEvent = e as CustomEvent<{ url: string }>;
            if (customEvent.detail?.url) {
                setExternalLinkUrl(customEvent.detail.url);
            }
        };
        window.addEventListener('show-external-link-modal', handleShowModal);
        return () => window.removeEventListener('show-external-link-modal', handleShowModal);
    }, []);

    useEffect(() => {
        let isMounted = true;
        const handleOpenSymbolModal = async (e: Event) => {
            const customEvent = e as CustomEvent<OpenQuranSymbolModalOptions>;
            const detail = customEvent.detail || {};
            let sajdahNum = detail.sajdahNumber;
            if (!sajdahNum && detail.surahNumber && detail.ayahNumberInSurah) {
                try {
                    const { findSajdahByAyah } = await import('./data/quranSymbolsData');
                    const sInfo = findSajdahByAyah(detail.surahNumber, detail.ayahNumberInSurah);
                    if (sInfo) sajdahNum = sInfo.sajdahNumber;
                } catch {
                    // ignore
                }
            }
            if (!isMounted) return;
            setSymbolModalState({
                isOpen: true,
                initialType: detail.type || 'sajdah',
                initialSajdahNumber: sajdahNum,
                initialHizbNumber: detail.hizbNumber,
                initialQuarterNumber: detail.quarterNumber,
                initialJuzNumber: detail.juzNumber,
            });
        };
        window.addEventListener('open-quran-symbol-modal', handleOpenSymbolModal);
        return () => {
            isMounted = false;
            window.removeEventListener('open-quran-symbol-modal', handleOpenSymbolModal);
        };
    }, []);
    
    // --- UI Effects ---

    useEffect(() => {
        if (!isInitialLoading) {
            const loader = document.querySelector('.static-loader') as HTMLElement | null;
            if (loader) {
                loader.style.pointerEvents = 'none';
                loader.style.opacity = '0';
                setTimeout(() => loader.remove(), 180);
            }
        }
    }, [isInitialLoading]);

    // --- Search Handlers ---
    const handleSearch = (query: string, sourceEdition?: string, position?: { surah: number; ayah: number; wordIndex: number; }, isRootSearch?: boolean, targetSurahNumber?: number, exactMatchOverride?: boolean) => {
        if (settings.fontStyle === 'mushaf') {
            settings.setFontStyle('uthmani');
        }
        // 1. Natural Arabic search phrases (without requiring special symbols)
        const naturalIntent = !position && !isRootSearch && !targetSurahNumber ? parseNaturalSearchQuery(query) : null;
        if (naturalIntent) {
            if (naturalIntent.kind === 'navigate_ayah') {
                window.location.hash = `#/surah/${naturalIntent.surah}?ayah=${naturalIntent.ayah}`;
                return;
            }
            if (naturalIntent.kind === 'navigate_juz') {
                const bounds = getJuzBounds(naturalIntent.juzNumber);
                if (bounds) {
                    window.location.hash = `#/surah/${bounds.startSurah}?ayah=${bounds.startAyah}&navOnly=true`;
                    return;
                }
            }
            if (naturalIntent.kind === 'letter_count') {
                setIsSearching(true);
                if (!allQuranData?.['quran-uthmani-quran-academy']) {
                    fetchCustomEditionData('quran-uthmani-quran-academy');
                }
                const params = new URLSearchParams();
                params.set('letter', naturalIntent.letter);
                params.set('search_edition', 'quran-uthmani-quran-academy');
                if (naturalIntent.targetSurahNumber) params.set('ts', String(naturalIntent.targetSurahNumber));
                if (naturalIntent.targetJuzNumber) params.set('juz', String(naturalIntent.targetJuzNumber));
                if (naturalIntent.targetAyahNumber) params.set('an', String(naturalIntent.targetAyahNumber));
                window.location.hash = `#/search/?${params.toString()}`;
                return;
            }
            if (naturalIntent.kind === 'root') {
                setIsSearching(true);
                const params = new URLSearchParams();
                params.set('search_edition', sourceEdition || 'quran-simple-clean');
                params.set('mode', 'root');
                if (naturalIntent.targetSurahNumber) params.set('ts', String(naturalIntent.targetSurahNumber));
                if (naturalIntent.targetJuzNumber) params.set('juz', String(naturalIntent.targetJuzNumber));
                window.location.hash = `#/search/${encodeURIComponent(naturalIntent.query)}?${params.toString()}`;
                return;
            }
            if (naturalIntent.kind === 'text') {
                setIsSearching(true);
                const params = new URLSearchParams();
                params.set('search_edition', sourceEdition || 'quran-simple-clean');
                if (naturalIntent.targetSurahNumber) params.set('ts', String(naturalIntent.targetSurahNumber));
                if (naturalIntent.targetJuzNumber) params.set('juz', String(naturalIntent.targetJuzNumber));
                if (exactMatchOverride) params.set('exact', '1');
                window.location.hash = `#/search/${encodeURIComponent(naturalIntent.query)}?${params.toString()}`;
                return;
            }
        }

        const ayahRef = tryParseAyahReference(query);
        if (ayahRef && !position) {
            window.location.hash = `#/surah/${ayahRef.surah}?ayah=${ayahRef.ayah}`;
            return;
        }

        // If the query is numeric (e.g. "5", "786", "66 جمل شرقي", "7 كلمات", "5 حروف"), route to numeric search
        const numericIntent = !position && !isRootSearch && !targetSurahNumber ? parseNumericSearchIntent(query) : null;
        if (numericIntent) {
            if (numericIntent.mode === 'jummal_eastern') {
                handleSearchByAyahNumber(numericIntent.number, { jummal: 'eastern', jscope: numericIntent.jummalScope });
            } else if (numericIntent.mode === 'jummal_western') {
                handleSearchByAyahNumber(numericIntent.number, { jummal: 'western', jscope: numericIntent.jummalScope });
            } else if (numericIntent.mode === 'jummal_zaytouna') {
                handleSearchByAyahNumber(numericIntent.number, {
                    jummal: 'zaytouna',
                    jscope: numericIntent.jummalScope,
                    zw: numericIntent.westernNumber,
                });
            } else if (numericIntent.mode === 'word_count') {
                handleSearchByAyahNumber(numericIntent.number, {
                    stat: 'words',
                    max: numericIntent.rangeEnd,
                });
            } else if (numericIntent.mode === 'letter_count') {
                handleSearchByAyahNumber(numericIntent.number, {
                    stat: 'letters',
                    jscope: numericIntent.jummalScope,
                    max: numericIntent.rangeEnd,
                });
            } else if (numericIntent.mode === 'digit_sum') {
                handleSearchByAyahNumber(numericIntent.number, { digitsum: true });
            } else {
                handleSearchByAyahNumber(numericIntent.number);
            }
            return;
        }

        setIsSearching(true);
        const { query: queryWithoutWildcard, positionMode } = isRootSearch
            ? { query, positionMode: 'any' as const }
            : parseWordPositionQuery(query);
        const cleanedQuery = cleanAyahSearchQuery(queryWithoutWildcard);
        const isDaggerQuery = !isRootSearch && containsDaggerAlifPattern(cleanedQuery || queryWithoutWildcard);
        if (isDaggerQuery && !allQuranData?.['quran-uthmani-quran-academy']) {
            fetchCustomEditionData('quran-uthmani-quran-academy');
        }
        const effectiveEdition = sourceEdition || (isDaggerQuery ? 'quran-uthmani-quran-academy' : 'quran-simple-clean');
        let url = `#/search/${encodeURIComponent(cleanedQuery || queryWithoutWildcard)}?search_edition=${effectiveEdition}`;
        if (isRootSearch) url += `&mode=root`;
        if (targetSurahNumber) url += `&ts=${targetSurahNumber}`;
        if (position) url += `&s=${position.surah}&a=${position.ayah}&w=${position.wordIndex}`;
        if (exactMatchOverride) url += `&exact=1`;
        if (positionMode !== 'any' && !exactMatchOverride) url += `&pos=${positionMode}`;
        window.location.hash = url;
    };

    const handleSearchByAyahNumber = (
        ayahNumber: number | string,
        options?: { jummal?: JummalMethod; jscope?: 'word' | 'ayah'; digitsum?: boolean; zw?: number; stat?: 'words' | 'letters'; max?: number }
    ) => {
        if (settings.fontStyle === 'mushaf') {
            settings.setFontStyle('uthmani');
        }
        const num = typeof ayahNumber === 'number' ? ayahNumber : parseInt(normalizeDigits(String(ayahNumber)), 10);
        if (!isNaN(num) && num > 0) {
            setIsSearching(true);
            const params = new URLSearchParams();
            if (options?.jummal) params.set('jummal', options.jummal);
            if (options?.stat) params.set('stat', options.stat);
            if (options?.jscope) params.set('jscope', options.jscope);
            if (options?.max && options.max > num) params.set('max', String(options.max));
            if (options?.zw && options.zw > 0 && options.zw !== num) params.set('zw', String(options.zw));
            if (options?.digitsum) params.set('digitsum', '1');
            const qs = params.toString();
            window.location.hash = qs ? `#/search/number/${num}?${qs}` : `#/search/number/${num}`;
        }
    };

    // --- Multi-Provider Open-Source AI Search (Failover Cascade -> Deterministic Local Execution) ---
    const [aiSearchState, setAiSearchState] = useState<AiSearchState>({
        status: 'idle',
        rawQuery: '',
        result: null,
    });
    const [isAiProvidersModalOpen, setIsAiProvidersModalOpen] = useState<boolean>(false);
    const [pendingAiQuery, setPendingAiQuery] = useState<string>('');
    const aiRequestIdRef = useRef<number>(0);

    const executeAiSearchInternal = useCallback(async (rawQuery: string) => {
        const trimmed = (rawQuery || '').trim();
        if (!trimmed) {
            showAppToast({
                message: 'اكتب سؤالك أو طلبك في خانة البحث أولاً ثم اضغط زر «ذكي ✨»',
                type: 'info',
            });
            document.getElementById('search-quran-input')?.focus();
            return;
        }

        const requestId = ++aiRequestIdRef.current;
        setIsSearching(true);
        setAiSearchState({
            status: 'loading',
            rawQuery: trimmed,
            result: null,
            activeProviderLabel: 'جاري تجهيز سلسلة الخوادم المفتوحة...',
        });

        const targetHash = `#/search/ai/${encodeURIComponent(trimmed)}`;
        if (window.location.hash !== targetHash) {
            window.location.hash = targetHash;
        }

        try {
            const [{ translateQueryWithAiCascade, AiSearchError }, { executeQuranQueryPlan }] = await Promise.all([
                import('./services/aiSearchService'),
                import('./utils/aiQueryEngine'),
            ]);
            if (requestId !== aiRequestIdRef.current) return;

            let translation;
            try {
                translation = await translateQueryWithAiCascade(trimmed, {
                    onAttempt: ({ provider, index, total }) => {
                        if (requestId !== aiRequestIdRef.current) return;
                        setAiSearchState((prev) => ({
                            ...prev,
                            activeProviderLabel:
                                index === 0
                                    ? `الاتصال بـ ${provider.name} (${index + 1}/${total})...`
                                    : `تحويل تلقائي إلى ${provider.name} (${index + 1}/${total})...`,
                        }));
                    },
                });
            } catch (err: any) {
                if (requestId !== aiRequestIdRef.current) return;
                setIsSearching(false);
                if (err instanceof AiSearchError && err.code === 'NO_PROVIDERS') {
                    setPendingAiQuery(trimmed);
                    setIsAiProvidersModalOpen(true);
                    setAiSearchState({
                        status: 'error',
                        rawQuery: trimmed,
                        result: null,
                        errorMessage: err.message,
                        needsProviderSetup: true,
                    });
                    return;
                }
                setAiSearchState({
                    status: 'error',
                    rawQuery: trimmed,
                    result: null,
                    errorMessage: err?.message || 'حدث خطأ أثناء تنفيذ البحث الذكي.',
                    needsProviderSetup: err instanceof AiSearchError && err.code === 'ALL_FAILED',
                });
                return;
            }
            if (requestId !== aiRequestIdRef.current) return;

            const plan = translation.plan;
            const providerMeta = {
                providerName: translation.providerName,
                model: translation.model,
                latencyMs: translation.latencyMs,
                fellBack: translation.fellBack,
                attemptsCount: translation.attempts.length,
            };

            if (plan.mode === 'navigate' && plan.navigate) {
                setIsSearching(false);
                setAiSearchState({ status: 'idle', rawQuery: trimmed, result: null, providerMeta });
                const nav = plan.navigate;
                showAppToast({ message: plan.explanation, type: 'success' });
                if (nav.type === 'ayah' && nav.surah && nav.ayah) {
                    window.location.hash = `#/surah/${nav.surah}?ayah=${nav.ayah}`;
                } else if (nav.type === 'surah' && nav.surah) {
                    window.location.hash = `#/surah/${nav.surah}`;
                } else if (nav.type === 'page' && nav.page) {
                    window.location.hash = `#/page/${nav.page}`;
                } else if (nav.type === 'juz' && nav.juz) {
                    const bounds = getJuzBounds(nav.juz);
                    window.location.hash = bounds ? `#/surah/${bounds.startSurah}?ayah=${bounds.startAyah}` : '#/';
                } else if (nav.type === 'hizb' && nav.hizb) {
                    const h = HIZB_INDEX.find((item) => item.number === nav.hizb);
                    window.location.hash = h ? `#/surah/${h.startSurah}?ayah=${h.startAyah}` : '#/';
                }
                return;
            }

            if (plan.mode === 'unsupported') {
                setIsSearching(false);
                setAiSearchState({
                    status: 'unsupported',
                    rawQuery: trimmed,
                    result: null,
                    providerMeta,
                    errorMessage: plan.unsupportedReason || plan.explanation,
                });
                return;
            }

            const simpleData = allQuranData?.['quran-simple-clean'] || [];
            let uthmaniEditionData = allQuranData?.['quran-uthmani-quran-academy'];
            if (!uthmaniEditionData || uthmaniEditionData.length === 0) {
                const fetched = await fetchCustomEditionData('quran-uthmani-quran-academy');
                if (requestId !== aiRequestIdRef.current) return;
                uthmaniEditionData = fetched || simpleData;
            }

            const execResult = await executeQuranQueryPlan(plan, {
                simpleCleanData: simpleData,
                uthmaniData: uthmaniEditionData,
            });
            if (requestId !== aiRequestIdRef.current) return;

            setAiSearchState({
                status: 'ready',
                rawQuery: trimmed,
                result: execResult,
                providerMeta,
            });
            setIsSearching(false);
        } catch (err: any) {
            if (requestId !== aiRequestIdRef.current) return;
            setIsSearching(false);
            setAiSearchState({
                status: 'error',
                rawQuery: trimmed,
                result: null,
                errorMessage: err?.message || 'حدث خطأ أثناء تنفيذ البحث الذكي.',
            });
        }
    }, [allQuranData, fetchCustomEditionData, showAppToast]);

    const handleAiSearch = useCallback((rawQuery: string) => {
        void executeAiSearchInternal((rawQuery || '').trim());
    }, [executeAiSearchInternal]);

    useEffect(() => {
        const onTriggerAiSearch = (e: Event) => {
            const detail = (e as CustomEvent<{ query?: string }>).detail;
            if (detail?.query) {
                handleAiSearch(detail.query);
            }
        };
        window.addEventListener('trigger-ai-search', onTriggerAiSearch);
        return () => window.removeEventListener('trigger-ai-search', onTriggerAiSearch);
    }, [handleAiSearch]);


    // --- Data Derivations for Views ---
    const quranData = useMemo(() => allQuranData?.[selectedEdition], [allQuranData, selectedEdition]);
    
    const hizbQuarterStartMap = useMemo(() => {
        if (!simpleSearchableAyahs) return new Map<number, number>();
        const map = new Map<number, number>();
        simpleSearchableAyahs.forEach(ayah => {
            if (ayah.hizbQuarter && !map.has(ayah.hizbQuarter)) {
                map.set(ayah.hizbQuarter, ayah.number);
            }
        });
        return map;
    }, [simpleSearchableAyahs]);
    
    const isPageWithToolbox = useMemo(() => 
        currentPath.startsWith('#/surah/') || currentPath.startsWith('#/search/') || currentPath.startsWith('#/page/'), 
    [currentPath]);

    const isSearchDataReady = simpleSearchableAyahs.length > 0;

    // Brief 4-second flash toast when offline (once on offline boot after data is ready, or on disconnect)
    useEffect(() => {
        const wasOnline = prevIsOnlineRef.current;
        prevIsOnlineRef.current = isOnline;

        if (!isOnline) {
            if (!hasShownBootOfflineFlashRef.current && isSearchDataReady) {
                hasShownBootOfflineFlashRef.current = true;
                showAppToast({
                    message: 'لا يوجد اتصال بالإنترنت — يمكنك المتابعة في القراءة والبحث دون إنترنت',
                    type: 'offline',
                    duration: 4000,
                });
            } else if (wasOnline && isSearchDataReady) {
                showAppToast({
                    message: 'انقطع الاتصال بالإنترنت — يمكنك المتابعة في القراءة والبحث دون إنترنت',
                    type: 'offline',
                    duration: 4000,
                });
            }
        } else {
            hasShownBootOfflineFlashRef.current = true;
            setAppToast(prev => (prev?.type === 'offline' ? null : prev));
        }
    }, [isOnline, isSearchDataReady, showAppToast]);

    // --- Retry Handler ---
    const handleRetryLoading = () => {
        window.location.reload();
    };

    // --- Intercept Back Button for Active Overlays or Error State ---
    useEffect(() => {
        const handlePopState = () => {
            if (dataError && !isSearchDataReady) {
                // If on error screen and user presses back, return to home and reset error
                clearError();
                window.location.hash = '#/';
            } else if (settings.isDownloadMushafModalOpen) {
                settings.closeDownloadMushafModal();
            } else if (isSidePanelOpen) {
                setIsSidePanelOpen(false);
            } else if (externalLinkUrl) {
                setExternalLinkUrl(null);
            }
        };

        window.addEventListener('popstate', handlePopState);
        return () => window.removeEventListener('popstate', handlePopState);
    }, [dataError, isSearchDataReady, clearError, isSidePanelOpen, externalLinkUrl, settings.isDownloadMushafModalOpen, settings.closeDownloadMushafModal]);

    const handleReturnToHome = () => {
        clearError();
        window.location.hash = '#/';
    };

    if (dataError && !isSearchDataReady) {
        return (
            <div className="flex items-center justify-center min-h-screen bg-background text-text-primary p-4 text-center animate-fade-in" dir="rtl">
                <div className="max-w-sm w-full mx-auto p-6 rounded-2xl border border-border-default bg-surface shadow-xl flex flex-col items-center">
                    <div className="p-4 rounded-full bg-accent/12 text-accent-text mb-4">
                        <WifiOffIcon className="w-12 h-12" />
                    </div>
                    <h2 className="text-xl font-bold mb-2 text-text-primary">تعذر تحميل البيانات الأساسية</h2>
                    <p className="text-sm text-text-secondary mb-6 leading-relaxed">
                        يبدو أن هناك مشكلة في الاتصال بالإنترنت. يحتاج التطبيق للاتصال بالشبكة عند الفتح لأول مرة لتحميل البيانات.
                    </p>
                    <div className="w-full flex flex-col gap-2.5">
                        <button 
                            onClick={handleRetryLoading}
                            className="w-full flex items-center justify-center gap-2 px-5 py-2.5 bg-primary text-white font-semibold rounded-xl hover:bg-primary-hover transition-colors shadow-md text-sm cursor-pointer active:scale-95"
                        >
                            <RefreshIcon className="w-4 h-4" />
                            <span>إعادة المحاولة</span>
                        </button>
                        <button 
                            onClick={handleReturnToHome}
                            className="w-full flex items-center justify-center gap-2 px-5 py-2.5 bg-surface-subtle text-text-primary hover:text-primary font-semibold rounded-xl hover:bg-surface-hover transition-colors border border-border-default text-sm cursor-pointer active:scale-95"
                        >
                            <ArrowRightIcon className="w-4 h-4" />
                            <span>العودة إلى الفهرس</span>
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <SettingsProvider value={settings}>
            <div className="bg-background text-text-primary min-h-screen transition-colors duration-300">
                <TopProgressBar isSearching={isSearching || isBackgroundLoading || loadingEditions.length > 0 || settings.isDownloadingFonts} />
                    {(hasOpenedSidePanel || isSidePanelOpen) && (
                        <React.Suspense fallback={null}>
                            <SidePanel 
                                isOpen={isSidePanelOpen}
                                onClose={() => setIsSidePanelOpen(false)}
                                currentPath={currentPath}
                                onNavigate={(path) => {
                                    navigateWithViewTransition(path);
                                    setIsSidePanelOpen(false);
                                }}
                            />
                        </React.Suspense>
                    )}
                    <Header
                        setIsSidePanelOpen={handleSetSidePanelOpen}
                        currentPath={currentPath}
                        dataSourceStatus={dataSourceStatus}
                        onSearch={handleSearch}
                        onAiSearch={handleAiSearch}
                        isAiSearching={aiSearchState.status === 'loading'}
                        searchDisabled={isInitialLoading || !isSearchDataReady}
                        loadingEditions={loadingEditions}
                        onStartPlayback={handleStartPlayback}
                        isPlaybackLoading={!!playbackInfo?.trigger}
                        uthmaniData={allQuranData?.['quran-uthmani-quran-academy']}
                        simpleCleanData={allQuranData?.['quran-simple-clean']}
                    />
                    <main className="pt-2 sm:pt-6 pb-24">
                        <AppRouter
                            pathParts={pathParts}
                            queryParams={queryParams}
                            isInitialLoading={isInitialLoading}
                            quranData={quranData}
                            simpleSearchableAyahs={simpleSearchableAyahs}
                            collections={collections}
                            allQuranData={allQuranData}
                            fetchCustomEditionData={fetchCustomEditionData}
                            handleDeleteCollection={handleDeleteCollection}
                            handleDeleteSavedItem={handleDeleteSavedItem}
                            updateItemNotes={updateItemNotes}
                            updateSavedItem={updateSavedItem}
                            handleReorderItems={handleReorderItems}
                            handleMoveItem={handleMoveItem}
                            handleClearAll={handleClearAll}
                            handleExportNotebook={handleExportNotebook}
                            handleImportNotebook={handleImportNotebook}
                            handleSearch={handleSearch}
                            handleAiSearch={handleAiSearch}
                            aiSearchState={aiSearchState}
                            onOpenAiProvidersModal={(q) => {
                                setPendingAiQuery(q || '');
                                setIsAiProvidersModalOpen(true);
                            }}
                            handleSaveItem={handleSaveItem as (item: SavedItem) => void}
                            handleSearchByAyahNumber={handleSearchByAyahNumber}
                            currentlyPlayingAyahGlobalNumber={currentlyPlayingAyahGlobalNumber}
                            playbackInfo={playbackInfo}
                            handleStartPlayback={handleStartPlayback as (ayahs: Ayah[], audioEditionIdentifier: string, startIndex?: number, options?: any) => void}
                            handlePlayPause={handlePlayPause}
                            hizbQuarterStartMap={hizbQuarterStartMap}
                            setIsSearching={setIsSearching}
                            performSearchByAyahNumberAsync={performSearchByAyahNumberAsync}
                            performSearchByJummalAsync={performSearchByJummalAsync}
                            performSearchByUthmaniStatAsync={performSearchByUthmaniStatAsync}
                            performSearchAsync={performSearchAsync}
                            setIsSidePanelOpen={handleSetSidePanelOpen}
                        />
                    </main>

                    {/* Global Floating Toast for 1-Click Saving & Actions */}
                    {appToast && (
                        <div className="fixed bottom-20 sm:bottom-8 right-4 sm:right-8 z-50 animate-fade-in max-w-md pointer-events-none">
                            <div className="pointer-events-auto flex items-center gap-3 px-4 py-3 bg-surface/98 text-text-primary rounded-2xl shadow-2xl border border-border-default backdrop-blur-md">
                                <div className={`p-1.5 rounded-full flex-shrink-0 ${
                                    appToast.type === 'offline'
                                        ? 'bg-danger/15 text-danger-text'
                                        : 'bg-primary/15 text-primary-text'
                                }`}>
                                    {appToast.type === 'offline' ? (
                                        <WifiOffIcon className="w-4 h-4" />
                                    ) : (
                                        <CheckIcon className="w-4 h-4" />
                                    )}
                                </div>
                                <div className="text-xs sm:text-sm font-medium flex-grow">
                                    {appToast.message}
                                </div>
                                {appToast.link && (
                                    <a
                                        href={appToast.link}
                                        onClick={() => setAppToast(null)}
                                        className="px-2.5 py-1 bg-primary text-white text-xs font-bold rounded-lg hover:bg-primary-hover transition-colors flex-shrink-0"
                                    >
                                        {appToast.linkText || 'عرض'}
                                    </a>
                                )}
                            </div>
                        </div>
                    )}

                    <React.Suspense fallback={null}>
                        {isPageWithToolbox && !playbackInfo && <Toolbox
                            isAudioPlayerVisible={false}
                            onStartPlayback={handleStartPlayback as (ayahs: Ayah[], audioEditionIdentifier: string, startIndex?: number) => void}
                            isPlaybackLoading={false}
                            currentPath={currentPath}
                        />}
                        {externalLinkUrl && <ExternalLinkModal url={externalLinkUrl} onClose={() => setExternalLinkUrl(null)} />}
                        {isAiProvidersModalOpen && (
                            <AiProvidersModal
                                isOpen={isAiProvidersModalOpen}
                                pendingQuery={pendingAiQuery}
                                onClose={() => setIsAiProvidersModalOpen(false)}
                                onReady={() => {
                                    setIsAiProvidersModalOpen(false);
                                    const q = pendingAiQuery.trim();
                                    setPendingAiQuery('');
                                    if (q) {
                                        showAppToast({
                                            message: 'تم تجهيز خوادم البحث الذكي — جاري تنفيذ طلبك الآن...',
                                            type: 'success',
                                        });
                                        void executeAiSearchInternal(q);
                                    } else {
                                        showAppToast({
                                            message: 'تم تحديث إعدادات خوادم البحث الذكي بنجاح',
                                            type: 'success',
                                        });
                                    }
                                }}
                            />
                        )}
                        {settings.isDownloadMushafModalOpen && (
                            <DownloadMushafModal 
                                isOpen={settings.isDownloadMushafModalOpen} 
                                onClose={settings.closeDownloadMushafModal} 
                            />
                        )}
                        {symbolModalState.isOpen && (
                            <QuranSymbolInfoModal
                                isOpen={symbolModalState.isOpen}
                                onClose={() => setSymbolModalState(prev => ({ ...prev, isOpen: false }))}
                                initialType={symbolModalState.initialType}
                                initialSajdahNumber={symbolModalState.initialSajdahNumber}
                                initialHizbNumber={symbolModalState.initialHizbNumber}
                                initialQuarterNumber={symbolModalState.initialQuarterNumber}
                                initialJuzNumber={symbolModalState.initialJuzNumber}
                                onNavigateToAyah={(surah, ayah) => {
                                    setSymbolModalState(prev => ({ ...prev, isOpen: false }));
                                    window.location.hash = `#/surah/${surah}?ayah=${ayah}`;
                                }}
                                onNavigateToPage={(page) => {
                                    setSymbolModalState(prev => ({ ...prev, isOpen: false }));
                                    window.location.hash = `#/page/${page}`;
                                }}
                            />
                        )}
                        {playbackInfo && <AudioPlayerBar 
                            playlist={playbackInfo.playlist} 
                            currentIndex={playbackInfo.currentIndex}
                            isPlaying={playbackInfo.isPlaying} 
                            isLoading={!!playbackInfo?.trigger}
                            onPlayPause={handlePlayPause} 
                            onPlay={handlePlay} 
                            onPause={handlePause} 
                            onNext={handleNext} 
                            onPrev={handlePrev}
                            onEnded={handleNext} 
                            onAyahEnded={handleAyahEnded}
                            onClose={handleClosePlayback}
                            audioEdition={selectedAudioEditionDetails}
                            repeatAyahTarget={repeatAyahTarget}
                            setRepeatAyahTarget={setRepeatAyahTarget}
                            currentAyahRepeatCount={currentAyahRepeatCount}
                            repeatPlaylistTarget={repeatPlaylistTarget}
                            setRepeatPlaylistTarget={setRepeatPlaylistTarget}
                            currentPlaylistCycle={currentPlaylistCycle}
                            delaySeconds={delaySeconds}
                            setDelaySeconds={setDelaySeconds}
                            playbackSpeed={playbackSpeed}
                            setPlaybackSpeed={setPlaybackSpeed}
                            onSeekToIndex={handleSeekToIndex}
                            onFallbackToSecondaryReciter={handleFallbackToSecondaryReciter}
                            onSelectReciter={(newId) => {
                                if (!playbackInfo) return;
                                if (playbackInfo.isExplicitPlaylist) {
                                    handleStartPlayback(playbackInfo.playlist, newId, playbackInfo.currentIndex, { isExplicitPlaylist: true });
                                } else if (playbackInfo.activeJuzNumber || playbackInfo.activeHizbNumber) {
                                    const currentItem = playbackInfo.playlist[playbackInfo.currentIndex];
                                    handleStartPlayback([], newId, 0, {
                                        targetJuzNumber: playbackInfo.activeJuzNumber,
                                        targetHizbNumber: playbackInfo.activeHizbNumber,
                                        targetSurahNumber: currentItem?.surah?.number,
                                        targetAyahInSurah: currentItem?.numberInSurah,
                                    });
                                } else {
                                    const currentItem = playbackInfo.playlist[playbackInfo.currentIndex];
                                    const startIdx = currentItem && currentItem.numberInSurah > 0 ? Math.max(0, currentItem.numberInSurah - 1) : 0;
                                    handleStartPlayback(currentItem?.surah?.number ? [currentItem] : [], newId, startIdx);
                                }
                            }}
                        />}
                    </React.Suspense>
            </div>
        </SettingsProvider>
    );
};

export default App;