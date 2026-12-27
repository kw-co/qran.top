import { useMemo, useCallback, useRef, useEffect } from 'react';
import type { Ayah, SurahData, JummalMethod } from '../types';
import { QURAN_INDEX } from '../quranIndex';
import { normalizeArabicText, normalizeDigits, containsDaggerAlifPattern } from '../utils/text';
import { loadJummalEngine } from '../utils/jummalLoader';
import type { CompactWorkerAyah, SearchWorkerRequest, SearchWorkerResponse } from '../workers/searchWorker';
import { HAWAMEEM_SURAH_NUMBERS } from '../data/quranConstants';

export { HAWAMEEM_SURAH_NUMBERS };

export interface JummalMatchedWordVariant {
    word: string;       // Most frequent vocalized Uthmani form for display
    cleanWord: string;  // Unvoweled clean Uthmani letters (matching key)
    count: number;      // Number of matching ayahs containing this word
    occurrences: number;
}

export interface JummalSearchResponse {
    wordResults: Ayah[];
    ayahResults: Ayah[];
    matchedWordVariants: JummalMatchedWordVariant[];
}

export interface UthmaniStatSearchResponse {
    wordResults: Ayah[];
    ayahResults: Ayah[];
    matchedWordVariants: JummalMatchedWordVariant[];
}

export interface TextSearchResponse {
    results: Ayah[];
    finalSearchEdition: string;
    correctedQuery?: string;
    targetSurahNumber?: number;
    targetJuzNumber?: number;
    targetMuqattaat?: string;
    parsedQuery?: string;
}

let cachedFallbackModulePromise: Promise<typeof import('../utils/searchFallback')> | null = null;
const loadSearchFallback = () => {
    if (!cachedFallbackModulePromise) {
        cachedFallbackModulePromise = import('../utils/searchFallback');
    }
    return cachedFallbackModulePromise;
};

export const useSearch = (
    allQuranData: { [key: string]: SurahData[] } | null,
    enableJummal: boolean = false,
    enableWorker: boolean = false
) => {
    const uthmaniAcademyData = allQuranData?.['quran-uthmani-quran-academy'];
    const simpleCleanEditionData = allQuranData?.['quran-simple-clean'];

    // Strictly gate Uthmani word lookup registration behind enableJummal (Lite Mode by default)
    useEffect(() => {
        if (!enableJummal || !uthmaniAcademyData || uthmaniAcademyData.length === 0) return;
        let cancelled = false;
        let idleId: any = null;
        let timerId: any = null;
        const runLookup = () => {
            loadJummalEngine()
                .then((engine) => {
                    if (!cancelled) {
                        engine.registerUthmaniWordLookup(uthmaniAcademyData, simpleCleanEditionData);
                    }
                })
                .catch(() => {});
        };
        if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
            idleId = (window as any).requestIdleCallback(runLookup, { timeout: 2500 });
        } else {
            timerId = setTimeout(runLookup, 1500);
        }
        return () => {
            cancelled = true;
            if (idleId !== null && typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
                (window as any).cancelIdleCallback(idleId);
            }
            if (timerId !== null) clearTimeout(timerId);
        };
    }, [enableJummal, uthmaniAcademyData, simpleCleanEditionData]);

    const surahNameMap = useMemo(() => {
        const map = new Map<string, number>();
        QURAN_INDEX.forEach(surah => {
            map.set(normalizeArabicText(String(surah.name).replace(/^سُورَةُ\s*/, '')), surah.number);
            map.set(normalizeArabicText(String(surah.name).replace(/^سُورَةُ\s*ال/, '')), surah.number);
        });
        return map;
    }, []);

    // Deduplicate surah metadata: 1 shared object per Surah (114 total instead of 6,236 clones)
    const simpleSearchableAyahs = useMemo(() => {
        const simpleData = allQuranData?.['quran-simple-clean'];
        if (!simpleData) return [];
        const result: Ayah[] = [];
        for (let i = 0; i < simpleData.length; i++) {
            const surah = simpleData[i];
            const sharedSurahMeta = {
                number: surah.number,
                name: surah.name,
                englishName: surah.englishName,
                englishNameTranslation: surah.englishNameTranslation,
                revelationType: surah.revelationType,
            };
            const ayahs = surah.ayahs;
            for (let j = 0; j < ayahs.length; j++) {
                result.push({ ...ayahs[j], surah: sharedSurahMeta });
            }
        }
        return result;
    }, [allQuranData?.['quran-simple-clean']]);

    const simpleAyahByNumber = useMemo(() => {
        const map = new Map<number, Ayah>();
        for (let i = 0; i < simpleSearchableAyahs.length; i++) {
            const a = simpleSearchableAyahs[i];
            map.set(a.number, a);
        }
        return map;
    }, [simpleSearchableAyahs]);

    const mapAyahNumbers = useCallback((ayahNumbers: number[]): Ayah[] => {
        const out: Ayah[] = [];
        for (let i = 0; i < ayahNumbers.length; i++) {
            const found = simpleAyahByNumber.get(ayahNumbers[i]);
            if (found) out.push(found);
        }
        return out;
    }, [simpleAyahByNumber]);

    const tryParseAyahReference = useCallback((query: string): { surah: number; ayah: number } | null => {
        const cleanedQuery = normalizeDigits(String(query).trim().replace(/[أإآ]/g, 'ا').replace(/[آا]ية/g, '').replace(/سورة/g, ''));
        const nameMatch = cleanedQuery.match(/^\s*([^\d\s:]+(?:\s+[^\d\s:]+)*)\s*[:\s]\s*(\d+)\s*$/);
        if (nameMatch) {
            const surahName = normalizeArabicText(nameMatch[1].trim());
            const ayahNumber = parseInt(nameMatch[2], 10);
            if (surahNameMap.has(surahName)) return { surah: surahNameMap.get(surahName)!, ayah: ayahNumber };
        }
        const numberMatch = cleanedQuery.match(/^\s*(\d+)\s*[:\s]\s*(\d+)\s*$/);
        if (numberMatch) {
            const surahNumber = parseInt(numberMatch[1], 10);
            const ayahNumber = parseInt(numberMatch[2], 10);
            if (surahNumber > 0 && surahNumber <= 114 && ayahNumber > 0) return { surah: surahNumber, ayah: ayahNumber };
        }
        return null;
    }, [surahNameMap]);

    // --- Web Worker orchestration ---
    const workerRef = useRef<Worker | null>(null);
    const workerFailedRef = useRef<boolean>(false);
    const nextRequestIdRef = useRef<number>(1);
    const pendingRequestsRef = useRef<Map<number, { resolve: (val: any) => void; reject: (err: any) => void }>>(new Map());
    const syncedSimpleSourceRef = useRef<Ayah[] | null>(null);
    const syncedUthmaniSourceRef = useRef<SurahData[] | null>(null);
    const simpleVersionRef = useRef<number>(0);
    const uthmaniVersionRef = useRef<number>(0);

    const getOrCreateWorker = useCallback((): Worker | null => {
        if (workerFailedRef.current || typeof Worker === 'undefined') return null;
        if (workerRef.current) return workerRef.current;

        try {
            const w = new Worker(new URL('../workers/searchWorker.ts', import.meta.url), { type: 'module' });
            w.onmessage = (event: MessageEvent<SearchWorkerResponse>) => {
                const msg = event.data;
                if (!msg || !('requestId' in msg)) return;
                const pending = pendingRequestsRef.current.get(msg.requestId);
                if (!pending) return;
                pendingRequestsRef.current.delete(msg.requestId);
                if (msg.type === 'WORKER_ERROR') {
                    pending.reject(new Error(msg.error || 'Worker error'));
                } else {
                    pending.resolve(msg);
                }
            };
            w.onerror = () => {
                workerFailedRef.current = true;
                pendingRequestsRef.current.forEach(p => p.reject(new Error('Search worker failed')));
                pendingRequestsRef.current.clear();
                try { w.terminate(); } catch {}
                if (workerRef.current === w) workerRef.current = null;
            };
            workerRef.current = w;
            return w;
        } catch {
            workerFailedRef.current = true;
            return null;
        }
    }, []);

    useEffect(() => {
        return () => {
            pendingRequestsRef.current.forEach(p => p.reject(new Error('Unmounted')));
            pendingRequestsRef.current.clear();
            if (workerRef.current) {
                try { workerRef.current.terminate(); } catch {}
                workerRef.current = null;
            }
        };
    }, []);

    const syncSimpleDataToWorker = useCallback((w: Worker) => {
        if (simpleSearchableAyahs.length === 0) return;
        if (syncedSimpleSourceRef.current === simpleSearchableAyahs) return;

        simpleVersionRef.current += 1;
        syncedSimpleSourceRef.current = simpleSearchableAyahs;

        const compact: CompactWorkerAyah[] = new Array(simpleSearchableAyahs.length);
        for (let i = 0; i < simpleSearchableAyahs.length; i++) {
            const a = simpleSearchableAyahs[i] as Ayah & { normalizedText?: string };
            compact[i] = {
                number: a.number,
                surahNumber: a.surah!.number,
                numberInSurah: a.numberInSurah,
                text: a.text,
                ...(a.normalizedText !== undefined ? { normalizedText: a.normalizedText } : {}),
            };
        }
        w.postMessage({
            type: 'INIT_SIMPLE',
            datasetVersion: simpleVersionRef.current,
            ayahs: compact,
        } satisfies SearchWorkerRequest);
    }, [simpleSearchableAyahs]);

    const uthmaniSourceForWorker =
        allQuranData?.['quran-uthmani-quran-academy'] ||
        allQuranData?.['quran-uthmani'] ||
        allQuranData?.['quran-simple-clean'] ||
        null;

    const syncUthmaniDataToWorker = useCallback((w: Worker) => {
        if (!uthmaniSourceForWorker || uthmaniSourceForWorker.length === 0) return;
        if (syncedUthmaniSourceRef.current === uthmaniSourceForWorker) return;

        uthmaniVersionRef.current += 1;
        syncedUthmaniSourceRef.current = uthmaniSourceForWorker;

        const compact: CompactWorkerAyah[] = [];
        for (let sIdx = 0; sIdx < uthmaniSourceForWorker.length; sIdx++) {
            const surah = uthmaniSourceForWorker[sIdx];
            const ayahs = surah.ayahs;
            for (let aIdx = 0; aIdx < ayahs.length; aIdx++) {
                const a = ayahs[aIdx] as Ayah & { normalizedText?: string };
                compact.push({
                    number: a.number,
                    surahNumber: surah.number,
                    numberInSurah: a.numberInSurah,
                    text: a.text,
                    ...(a.normalizedText !== undefined ? { normalizedText: a.normalizedText } : {}),
                });
            }
        }
        w.postMessage({
            type: 'INIT_UTHMANI',
            datasetVersion: uthmaniVersionRef.current,
            ayahs: compact,
        } satisfies SearchWorkerRequest);
    }, [uthmaniSourceForWorker]);

    // Warm worker gently during browser idle so initial paint & scrolling stay unblocked
    // (If user triggers a search earlier, postWorkerRequest spawns & syncs on demand immediately.)
    useEffect(() => {
        if (!enableWorker || simpleSearchableAyahs.length === 0) return;
        let idleSimpleId: any = null;
        let timerSimpleId: any = null;
        let idleUthmaniId: any = null;
        let timerUthmaniId: any = null;

        const warmWorker = () => {
            const w = getOrCreateWorker();
            if (!w) return;
            syncSimpleDataToWorker(w);
            if (enableJummal && uthmaniSourceForWorker && uthmaniSourceForWorker.length > 0) {
                const runUthmaniSync = () => syncUthmaniDataToWorker(w);
                if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
                    idleUthmaniId = (window as any).requestIdleCallback(runUthmaniSync, { timeout: 2500 });
                } else {
                    timerUthmaniId = setTimeout(runUthmaniSync, 1500);
                }
            }
        };

        if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
            idleSimpleId = (window as any).requestIdleCallback(warmWorker, { timeout: 1200 });
        } else {
            timerSimpleId = setTimeout(warmWorker, 600);
        }

        return () => {
            if (idleSimpleId !== null && typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
                (window as any).cancelIdleCallback(idleSimpleId);
            }
            if (timerSimpleId !== null) clearTimeout(timerSimpleId);
            if (idleUthmaniId !== null && typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
                (window as any).cancelIdleCallback(idleUthmaniId);
            }
            if (timerUthmaniId !== null) clearTimeout(timerUthmaniId);
        };
    }, [enableWorker, enableJummal, simpleSearchableAyahs, uthmaniSourceForWorker, getOrCreateWorker, syncSimpleDataToWorker, syncUthmaniDataToWorker]);

    const postWorkerRequest = useCallback(<T extends SearchWorkerResponse>(
        buildRequest: (requestId: number) => SearchWorkerRequest,
        options?: { needUthmani?: boolean }
    ): Promise<T> | null => {
        const w = getOrCreateWorker();
        if (!w) return null;
        syncSimpleDataToWorker(w);
        if (options?.needUthmani) {
            syncUthmaniDataToWorker(w);
        }
        const requestId = nextRequestIdRef.current++;
        return new Promise<T>((resolve, reject) => {
            pendingRequestsRef.current.set(requestId, { resolve, reject });
            try {
                w.postMessage(buildRequest(requestId));
            } catch (err) {
                pendingRequestsRef.current.delete(requestId);
                reject(err);
            }
        });
    }, [getOrCreateWorker, syncSimpleDataToWorker, syncUthmaniDataToWorker]);

    const performSearchAsync = useCallback(async (
        query: string,
        isRootSearch?: boolean,
        overrideTargetSurah?: number,
        targetMuqattaat?: string,
        hawameemOnly?: boolean,
        overrideTargetJuz?: number
    ): Promise<TextSearchResponse> => {
        if (!allQuranData || simpleSearchableAyahs.length === 0) {
            return { results: [], finalSearchEdition: 'quran-simple-clean', targetSurahNumber: undefined, targetJuzNumber: undefined, targetMuqattaat: undefined, parsedQuery: undefined };
        }
        const needsUthmani = /[\u064B-\u065F]/.test(query) || containsDaggerAlifPattern(query);
        const promise = postWorkerRequest<Extract<SearchWorkerResponse, { type: 'SEARCH_TEXT_RESULT' }>>(
            (requestId) => ({
                type: 'SEARCH_TEXT',
                requestId,
                query,
                isRootSearch,
                overrideTargetSurah,
                overrideTargetJuz,
                targetMuqattaat,
                hawameemOnly,
            }),
            { needUthmani: needsUthmani }
        );
        if (promise) {
            try {
                const msg = await promise;
                return {
                    results: mapAyahNumbers(msg.ayahNumbers),
                    finalSearchEdition: msg.finalSearchEdition,
                    correctedQuery: msg.correctedQuery,
                    targetSurahNumber: msg.targetSurahNumber,
                    targetJuzNumber: msg.targetJuzNumber,
                    targetMuqattaat: msg.targetMuqattaat,
                    parsedQuery: msg.parsedQuery,
                };
            } catch {
                // fallback below
            }
        }
        const fallback = await loadSearchFallback();
        return fallback.performTextSearchFallback(allQuranData, simpleSearchableAyahs, query, isRootSearch, overrideTargetSurah, targetMuqattaat, hawameemOnly, overrideTargetJuz);
    }, [allQuranData, simpleSearchableAyahs, postWorkerRequest, mapAyahNumbers]);

    const performSearchByAyahNumberAsync = useCallback(async (
        ayahNumber: number | string,
        hawameemOnly?: boolean,
        includeDigitSum?: boolean
    ): Promise<Ayah[]> => {
        if (simpleSearchableAyahs.length === 0) return [];
        const promise = postWorkerRequest<Extract<SearchWorkerResponse, { type: 'SEARCH_NUMBER_RESULT' }>>(
            (requestId) => ({
                type: 'SEARCH_NUMBER',
                requestId,
                ayahNumber,
                hawameemOnly,
                includeDigitSum,
            })
        );
        if (promise) {
            try {
                const msg = await promise;
                return mapAyahNumbers(msg.ayahNumbers);
            } catch {
                // fallback below
            }
        }
        const fallback = await loadSearchFallback();
        return fallback.performNumberSearchFallback(simpleSearchableAyahs, ayahNumber, hawameemOnly, includeDigitSum);
    }, [simpleSearchableAyahs, postWorkerRequest, mapAyahNumbers]);

    const performSearchByJummalAsync = useCallback(async (
        targetNumber: number | string,
        method: JummalMethod = 'eastern',
        hawameemOnly?: boolean,
        westernTargetNumber?: number | string
    ): Promise<JummalSearchResponse> => {
        if (!allQuranData || simpleSearchableAyahs.length === 0) {
            return { wordResults: [], ayahResults: [], matchedWordVariants: [] };
        }
        const promise = postWorkerRequest<Extract<SearchWorkerResponse, { type: 'SEARCH_JUMMAL_RESULT' }>>(
            (requestId) => ({
                type: 'SEARCH_JUMMAL',
                requestId,
                targetNumber,
                method,
                hawameemOnly,
                westernTargetNumber,
            }),
            { needUthmani: true }
        );
        if (promise) {
            try {
                const msg = await promise;
                return {
                    wordResults: mapAyahNumbers(msg.wordAyahNumbers),
                    ayahResults: mapAyahNumbers(msg.ayahNumbers),
                    matchedWordVariants: msg.matchedWordVariants,
                };
            } catch {
                // fallback below
            }
        }
        const fallback = await loadSearchFallback();
        return fallback.performJummalSearchFallback(allQuranData, simpleAyahByNumber, targetNumber, method, hawameemOnly, westernTargetNumber);
    }, [allQuranData, simpleSearchableAyahs.length, simpleAyahByNumber, postWorkerRequest, mapAyahNumbers]);

    const performSearchByUthmaniStatAsync = useCallback(async (
        stat: 'words' | 'letters',
        targetMin: number | string,
        targetMax?: number | string,
        hawameemOnly?: boolean
    ): Promise<UthmaniStatSearchResponse> => {
        if (!allQuranData || simpleSearchableAyahs.length === 0) {
            return { wordResults: [], ayahResults: [], matchedWordVariants: [] };
        }
        const promise = postWorkerRequest<Extract<SearchWorkerResponse, { type: 'SEARCH_STAT_RESULT' }>>(
            (requestId) => ({
                type: 'SEARCH_STAT',
                requestId,
                stat,
                targetMin,
                targetMax,
                hawameemOnly,
            }),
            { needUthmani: true }
        );
        if (promise) {
            try {
                const msg = await promise;
                return {
                    wordResults: mapAyahNumbers(msg.wordAyahNumbers),
                    ayahResults: mapAyahNumbers(msg.ayahNumbers),
                    matchedWordVariants: msg.matchedWordVariants,
                };
            } catch {
                // fallback below
            }
        }
        const fallback = await loadSearchFallback();
        return fallback.performUthmaniStatSearchFallback(allQuranData, simpleAyahByNumber, stat, targetMin, targetMax, hawameemOnly);
    }, [allQuranData, simpleSearchableAyahs.length, simpleAyahByNumber, postWorkerRequest, mapAyahNumbers]);

    return {
        simpleSearchableAyahs,
        tryParseAyahReference,
        performSearchAsync,
        performSearchByAyahNumberAsync,
        performSearchByJummalAsync,
        performSearchByUthmaniStatAsync,
    };
};
