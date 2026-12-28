import { useState, useEffect, useCallback, useRef } from 'react';
import type { SurahData, QuranEdition } from '../types';
import { normalizeArabicText } from '../utils/text';
import { idbGetCompressed, idbSetCompressed } from '../utils/idb';
import { reportNetworkDegraded } from './useNetworkStatus';

const DATA_VERSION_STORAGE_KEY = 'qran_offline_data_version';
const CURRENT_FALLBACK_VERSION = '1.2.0';

const CORE_EDITIONS: QuranEdition[] = [
    { identifier: "quran-simple-clean", language: "ar", name: "المصحف المبسط", englishName: "Simple Clean", format: "text", type: "quran", direction: "rtl", sourceApi: "alquran.cloud" },
    { identifier: "quran-simple", language: "ar", name: "الرسم الإملائي (مُشكل)", englishName: "Simple", format: "text", type: "quran", direction: "rtl", sourceApi: "alquran.cloud" },
    { identifier: "quran-uthmani-quran-academy", language: "ar", name: "الرسم العثماني", englishName: "Uthmani (Quran Academy)", format: "text", type: "quran", direction: "rtl", sourceApi: "alquran.cloud" }
];

const isLowBandwidthConnection = (): boolean => {
    if (typeof navigator === 'undefined') return false;
    const conn = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
    if (!conn) return false;
    if (conn.saveData) return true;
    const effectiveType = typeof conn.effectiveType === 'string' ? conn.effectiveType.toLowerCase() : '';
    if (effectiveType === 'slow-2g' || effectiveType === '2g' || effectiveType === '3g') {
        return true;
    }
    if (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink < 1.2) {
        return true;
    }
    return false;
};

const getAdaptiveTimeoutMs = (): number => {
    if (typeof navigator === 'undefined') return 25000;
    const conn = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
    if (!conn) return 25000;
    const effectiveType = typeof conn.effectiveType === 'string' ? conn.effectiveType.toLowerCase() : '';
    if (conn.saveData || effectiveType === 'slow-2g' || effectiveType === '2g') {
        return 45000;
    }
    if (effectiveType === '3g') {
        return 32000;
    }
    return 25000;
};

export const useQuranData = () => {
    const [allQuranData, setAllQuranData] = useState<{ [key: string]: SurahData[] } | null>(null);
    const [isInitialLoading, setIsInitialLoading] = useState(false);
    const [isBackgroundLoading, setIsBackgroundLoading] = useState(false);
    const [loadingEditions, setLoadingEditions] = useState<string[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [dataSourceStatus, setDataSourceStatus] = useState<'primary' | 'fallback'>('primary');
    const [availableEditions] = useState<QuranEdition[]>(CORE_EDITIONS);

    const loadedEditionsRef = useRef<Set<string>>(new Set());
    const inFlightRef = useRef<Map<string, Promise<SurahData[] | null>>>(new Map());

    const getEditionUrl = useCallback((edition: QuranEdition): string => {
        const { identifier } = edition;
        return `./data/editions/${identifier}.json`;
    }, []);

    const getEditionUrlsOrdered = useCallback((edition: QuranEdition): string[] => {
        const { identifier } = edition;
        return [
            `./data/editions/${identifier}.json`,
            `https://api.alquran.cloud/v1/quran/${identifier}`,
        ];
    }, []);

    const processApiData = (apiData: any): SurahData[] => {
        if (apiData && apiData.code === 200 && apiData.data && apiData.data.surahs) {
            const surahs: SurahData[] = apiData.data.surahs;

            const fatiha = surahs.find(s => s.number === 1);
            const definitiveBismillahText = fatiha?.ayahs[0]?.text || 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ';
            const normalizedBismillahFingerprint = normalizeArabicText(definitiveBismillahText).replace(/\s/g, '');
            const bismillahWordCount = definitiveBismillahText.split(' ').length;

            const cleanedSurahs = surahs.map(surah => {
                if (surah.number === 1 || surah.number === 9 || surah.ayahs.length === 0) {
                    return surah;
                }

                const firstAyah = surah.ayahs[0];
                if (!firstAyah.text) return surah;

                const normalizedFirstAyahFingerprint = normalizeArabicText(firstAyah.text).replace(/\s/g, '');

                if (normalizedFirstAyahFingerprint.startsWith(normalizedBismillahFingerprint)) {
                    const words = firstAyah.text.split(' ');
                    const newText = words.length > bismillahWordCount ? words.slice(bismillahWordCount).join(' ') : '';
                    
                    const newFirstAyah = { ...firstAyah, text: newText.trim() };
                    const newAyahs = [newFirstAyah, ...surah.ayahs.slice(1)];
                    
                    return { ...surah, ayahs: newAyahs };
                }

                return surah;
            });

            return cleanedSurahs;
        }
        throw new Error('Invalid or unexpected API data structure');
    };

    // Helper: Try reading from CacheStorage if IndexedDB was cleared but SW cache still has it
    const tryReadFromCacheStorage = useCallback(async (editionIdentifier: string): Promise<SurahData[] | null> => {
        if (typeof window === 'undefined' || !('caches' in window)) return null;
        try {
            const urls = [
                `./data/editions/${editionIdentifier}.json`,
                `https://api.alquran.cloud/v1/quran/${editionIdentifier}`,
                `https://cdn.islamic.network/quran/api/v1/quran/${editionIdentifier}`,
            ];
            for (const url of urls) {
                const match = await caches.match(url);
                if (match && match.ok) {
                    const json = await match.json();
                    const surahs = processApiData(json);
                    if (surahs && surahs.length > 0) {
                        idbSetCompressed(`edition_${editionIdentifier}`, surahs).catch(() => {});
                        return surahs;
                    }
                }
            }
        } catch {}
        return null;
    }, []);

    const fetchCustomEditionData = useCallback(async (editionIdentifier: string, forceRefresh = false): Promise<SurahData[] | null> => {
        if (!forceRefresh && loadedEditionsRef.current.has(editionIdentifier)) {
            return null;
        }

        const existingInFlight = inFlightRef.current.get(editionIdentifier);
        if (existingInFlight && !forceRefresh) {
            return existingInFlight;
        }

        const task = (async (): Promise<SurahData[] | null> => {
            // Step 1: Instant Offline-First check in IndexedDB (supports both gzip-compressed & legacy entries)
            if (!forceRefresh) {
                try {
                    const cachedFromDb = await idbGetCompressed<SurahData[]>(`edition_${editionIdentifier}`);
                    if (cachedFromDb && Array.isArray(cachedFromDb) && cachedFromDb.length > 0) {
                        loadedEditionsRef.current.add(editionIdentifier);
                        setAllQuranData(prev => ({ ...(prev || {}), [editionIdentifier]: cachedFromDb }));
                        return cachedFromDb;
                    }
                } catch {}

                // Step 2: Check CacheStorage backup before touching the network
                const cachedFromSw = await tryReadFromCacheStorage(editionIdentifier);
                if (cachedFromSw && cachedFromSw.length > 0) {
                    loadedEditionsRef.current.add(editionIdentifier);
                    setAllQuranData(prev => ({ ...(prev || {}), [editionIdentifier]: cachedFromSw }));
                    return cachedFromSw;
                }
            }

            // Step 3: If device is offline and no local copy exists yet
            if (typeof navigator !== 'undefined' && !navigator.onLine) {
                setDataSourceStatus('fallback');
                return null;
            }

            const editionToFetch = availableEditions.find(e => e.identifier === editionIdentifier);
            if (!editionToFetch) {
                return null;
            }

            setLoadingEditions(prev => (prev.includes(editionIdentifier) ? prev : [...prev, editionIdentifier]));
            setError(null);

            const urls = getEditionUrlsOrdered(editionToFetch);
            const timeoutMs = getAdaptiveTimeoutMs();
            let successSurahs: SurahData[] | null = null;
            let lastError: any = null;

            // Sequential resilient fetch with adaptive timeout & single gentle retry (zero wasted bandwidth)
            for (const url of urls) {
                for (let attempt = 0; attempt < 2; attempt++) {
                    if (typeof navigator !== 'undefined' && !navigator.onLine) break;
                    const controller = new AbortController();
                    const timer = setTimeout(() => controller.abort(), timeoutMs);
                    try {
                        const response = await fetch(url, { signal: controller.signal });
                        if (!response.ok) throw new Error(`Network error ${response.status}`);
                        const apiData = await response.json();
                        const surahs = processApiData(apiData);
                        if (surahs && surahs.length > 0) {
                            successSurahs = surahs;
                            break;
                        }
                        throw new Error('Invalid data');
                    } catch (err) {
                        lastError = err;
                        if (attempt === 0) {
                            await new Promise(resolve => setTimeout(resolve, 900));
                        }
                    } finally {
                        clearTimeout(timer);
                    }
                }
                if (successSurahs) break;
            }

            if (successSurahs) {
                reportNetworkDegraded(false);
                loadedEditionsRef.current.add(editionIdentifier);
                setAllQuranData(prev => {
                    const next = { ...(prev || {}), [editionIdentifier]: successSurahs! };
                    // Immediately provide instant readable fallback if Uthmani hasn't arrived yet
                    if (editionIdentifier === 'quran-simple-clean' && !next['quran-uthmani-quran-academy']) {
                        next['quran-uthmani-quran-academy'] = successSurahs!;
                    }
                    if (editionIdentifier === 'quran-uthmani-quran-academy' && !next['quran-simple-clean']) {
                        next['quran-simple-clean'] = successSurahs!;
                    }
                    return next;
                });
                setDataSourceStatus('primary');
                idbSetCompressed(`edition_${editionIdentifier}`, successSurahs).catch(() => {});
            } else {
                if (typeof navigator !== 'undefined' && navigator.onLine) {
                    reportNetworkDegraded(true);
                }
                setDataSourceStatus('fallback');
                // Only show error if we have NO editions loaded at all
                setAllQuranData(current => {
                    if (!current || Object.keys(current).length === 0) {
                        setError(`تعذر الاتصال بالشبكة لتحميل البيانات لأول مرة. يُرجى التحقق من الاتصال بالإنترنت.`);
                    }
                    return current;
                });
                console.warn(`Failed to fetch edition ${editionIdentifier}:`, lastError);
            }

            setLoadingEditions(prev => prev.filter(id => id !== editionIdentifier));
            return successSurahs;
        })();

        inFlightRef.current.set(editionIdentifier, task);
        try {
            return await task;
        } finally {
            inFlightRef.current.delete(editionIdentifier);
        }
    }, [availableEditions, getEditionUrlsOrdered, tryReadFromCacheStorage]);

    const fetchCustomEditionDataRef = useRef(fetchCustomEditionData);
    useEffect(() => {
        fetchCustomEditionDataRef.current = fetchCustomEditionData;
    }, [fetchCustomEditionData]);

    useEffect(() => {
        let isMounted = true;
        let idleSimpleTimer: ReturnType<typeof setTimeout> | null = null;

        const initializeOfflineFirst = async () => {
            setIsInitialLoading(false);

            const loadEditionFromLocal = async (id: string): Promise<{ id: string; data: SurahData[] | null }> => {
                try {
                    const fromDb = await idbGetCompressed<SurahData[]>(`edition_${id}`);
                    if (fromDb && Array.isArray(fromDb) && fromDb.length > 0) {
                        return { id, data: fromDb };
                    }
                    const fromCache = await tryReadFromCacheStorage(id);
                    if (fromCache && fromCache.length > 0) {
                        return { id, data: fromCache };
                    }
                } catch {}
                return { id, data: null };
            };

            // 1. Instant Local Hydration from IndexedDB / CacheStorage (all 3 checked locally, zero network)
            const localResults = await Promise.all([
                loadEditionFromLocal('quran-simple-clean'),
                loadEditionFromLocal('quran-uthmani-quran-academy'),
                loadEditionFromLocal('quran-simple'),
            ]);

            if (!isMounted) return;

            const [simpleCleanLocal, uthmaniLocal, simpleTashkeelLocal] = localResults;
            const initialMap: { [key: string]: SurahData[] } = {};

            if (simpleCleanLocal.data) {
                initialMap['quran-simple-clean'] = simpleCleanLocal.data;
                loadedEditionsRef.current.add('quran-simple-clean');
            }
            if (uthmaniLocal.data) {
                initialMap['quran-uthmani-quran-academy'] = uthmaniLocal.data;
                loadedEditionsRef.current.add('quran-uthmani-quran-academy');
            }
            if (simpleTashkeelLocal.data) {
                initialMap['quran-simple'] = simpleTashkeelLocal.data;
                loadedEditionsRef.current.add('quran-simple');
            }

            if (Object.keys(initialMap).length > 0) {
                if (!initialMap['quran-uthmani-quran-academy'] && initialMap['quran-simple-clean']) {
                    initialMap['quran-uthmani-quran-academy'] = initialMap['quran-simple-clean'];
                }
                if (!initialMap['quran-simple-clean'] && initialMap['quran-uthmani-quran-academy']) {
                    initialMap['quran-simple-clean'] = initialMap['quran-uthmani-quran-academy'];
                }
                setAllQuranData(prev => ({ ...(prev || {}), ...initialMap }));
            }

            // 2. If offline, stop right here — 100% instant offline operation!
            if (typeof navigator !== 'undefined' && !navigator.onLine) {
                setDataSourceStatus('fallback');
                return;
            }

            // 3. Text-First Sequential Download on Missing Core Editions:
            // Download quran-simple-clean FIRST (~180KB gzip) so Search & fallback reading unlock immediately,
            // then download quran-uthmani-quran-academy (~320KB gzip) without choking weak 2G/3G links!
            const needsSimpleClean = !simpleCleanLocal.data;
            const needsUthmani = !uthmaniLocal.data;

            if (needsSimpleClean || needsUthmani) {
                setIsBackgroundLoading(true);
                if (needsSimpleClean) {
                    await fetchCustomEditionDataRef.current('quran-simple-clean');
                }
                if (isMounted && needsUthmani) {
                    await fetchCustomEditionDataRef.current('quran-uthmani-quran-academy');
                }
                if (isMounted) {
                    setIsBackgroundLoading(false);
                }
            }

            // 4. Optional Secondary Edition (quran-simple, ~1.7MB):
            // Skip eager background download on slow/metered connections (it will still load on-demand if selected).
            // On fast Wi-Fi/4G, quietly warm it in idle time after text & search are already ready.
            if (isMounted && !simpleTashkeelLocal.data && !isLowBandwidthConnection()) {
                idleSimpleTimer = setTimeout(() => {
                    if (!isMounted || isLowBandwidthConnection()) return;
                    const runWarm = () => {
                        if (isMounted && !loadedEditionsRef.current.has('quran-simple')) {
                            fetchCustomEditionDataRef.current('quran-simple').catch(() => {});
                        }
                    };
                    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
                        (window as any).requestIdleCallback(runWarm, { timeout: 5000 });
                    } else {
                        runWarm();
                    }
                }, 4000);
            }

            if (isMounted) {
                try {
                    const buildVer = (window as any).__QRN_APP_BUILD_VER__ || CURRENT_FALLBACK_VERSION;
                    const storedVer = localStorage.getItem(DATA_VERSION_STORAGE_KEY);
                    if (!storedVer || storedVer !== buildVer) {
                        localStorage.setItem(DATA_VERSION_STORAGE_KEY, buildVer);
                    }
                } catch {}
            }
        };

        initializeOfflineFirst();

        // Automatically recover if user opens app offline for the first time and then connects
        const handleOnline = () => {
            setDataSourceStatus('primary');
            setError(null);
            initializeOfflineFirst();
        };
        window.addEventListener('online', handleOnline);

        return () => {
            isMounted = false;
            if (idleSimpleTimer) clearTimeout(idleSimpleTimer);
            window.removeEventListener('online', handleOnline);
        };
    }, [tryReadFromCacheStorage]);

    return {
        allQuranData, isInitialLoading, isBackgroundLoading, loadingEditions, error,
        clearError: () => setError(null),
        dataSourceStatus, availableEditions,
        fetchCustomEditionData, getEditionUrl,
    };
};