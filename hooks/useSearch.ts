import { useMemo, useCallback, useRef, useEffect } from 'react';
import type { Ayah, SurahData, JummalMethod } from '../types';
import { QURAN_INDEX } from '../quranIndex';
const SURAH_MUQATTAAT_MAP: Record<number, string> = {
    2: "الم", 3: "الم", 7: "المص", 10: "الر", 11: "الر", 12: "الر", 13: "المر", 14: "الر", 15: "الر",
    19: "كهيعص", 20: "طه", 26: "طسم", 27: "طس", 28: "طسم", 29: "الم", 30: "الم", 31: "الم", 32: "الم",
    36: "يس", 38: "ص", 40: "حم", 41: "حم", 42: "حم عسق", 43: "حم", 44: "حم", 45: "حم", 46: "حم",
    50: "ق", 68: "ن"
};
import { normalizeArabicText, normalizeDigits, cleanAyahSearchQuery } from '../utils/text';
import { levenshtein } from '../utils/levenshtein';
import { findWordsByRoot } from '../utils/roots';
import { matchesDigitSum } from '../utils/digitSum';
import {
    calculateWordJummal,
    countUthmaniWordLetters,
    stripForUthmaniJummal,
    ZAYTOUNA_PIVOT_SURAH,
    ZAYTOUNA_PIVOT_AYAH,
    findZaytounaPivotTokenIndex,
    resolveJummalDirection,
    registerUthmaniWordLookup
} from '../utils/jummalEngine';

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

// Universal helper to get pre-normalized or lazily cached normalized text
const getNormalizedText = (ayah: any): string => {
    if (ayah.normalizedText !== undefined) return ayah.normalizedText;
    if (ayah._normalizedText === undefined) {
        ayah._normalizedText = normalizeArabicText(ayah.text);
    }
    return ayah._normalizedText;
};

export const HAWAMEEM_SURAH_NUMBERS = [40, 41, 42, 43, 44, 45, 46];

export const useSearch = (allQuranData: { [key: string]: SurahData[] } | null) => {
    const uthmaniAcademyData = allQuranData?.['quran-uthmani-quran-academy'];
    const simpleCleanEditionData = allQuranData?.['quran-simple-clean'];

    useEffect(() => {
        if (!uthmaniAcademyData || uthmaniAcademyData.length === 0) return;
        let idleId: any = null;
        let timerId: any = null;
        const runLookup = () => {
            registerUthmaniWordLookup(uthmaniAcademyData, simpleCleanEditionData);
        };
        if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
            idleId = (window as any).requestIdleCallback(runLookup, { timeout: 2500 });
        } else {
            timerId = setTimeout(runLookup, 1500);
        }
        return () => {
            if (idleId !== null && typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
                (window as any).cancelIdleCallback(idleId);
            }
            if (timerId !== null) clearTimeout(timerId);
        };
    }, [uthmaniAcademyData, simpleCleanEditionData]);
    
    const surahNameMap = useMemo(() => {
        const map = new Map<string, number>();
        QURAN_INDEX.forEach(surah => {
            map.set(normalizeArabicText(String(surah.name).replace(/^سُورَةُ\s*/, '')), surah.number);
            map.set(normalizeArabicText(String(surah.name).replace(/^سُورَةُ\s*ال/, '')), surah.number);
        });
        return map;
    }, []);
    
    const simpleSearchableAyahs = useMemo(() => {
        const simpleData = allQuranData?.['quran-simple-clean'];
        if (!simpleData) return [];
        return simpleData.flatMap(surah =>
            surah.ayahs.map(ayah => ({
                ...ayah,
                surah: {
                    number: surah.number, name: surah.name, englishName: surah.englishName,
                    englishNameTranslation: surah.englishNameTranslation, revelationType: surah.revelationType,
                }
            }))
        );
    }, [allQuranData?.['quran-simple-clean']]);

    const wordListCacheRef = useRef<{ source: Ayah[] | null; words: Set<string> }>({
        source: null,
        words: new Set<string>(),
    });

    const getQuranicWordList = useCallback(() => {
        if (wordListCacheRef.current.source === simpleSearchableAyahs) {
            return wordListCacheRef.current.words;
        }
        const words = new Set<string>();
        for (let i = 0; i < simpleSearchableAyahs.length; i++) {
            const text = getNormalizedText(simpleSearchableAyahs[i]);
            const parts = text.split(' ');
            for (let j = 0; j < parts.length; j++) {
                const w = parts[j];
                if (w) words.add(w);
            }
        }
        wordListCacheRef.current = { source: simpleSearchableAyahs, words };
        return words;
    }, [simpleSearchableAyahs]);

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

    const performSearch = useCallback((query: string, isRootSearch?: boolean, overrideTargetSurah?: number, targetMuqattaat?: string, hawameemOnly?: boolean): { results: Ayah[], finalSearchEdition: string, correctedQuery?: string, targetSurahNumber?: number, targetMuqattaat?: string, parsedQuery?: string } => {
        if (!allQuranData) return { results: [], finalSearchEdition: 'quran-simple-clean', targetSurahNumber: undefined, targetMuqattaat: undefined, parsedQuery: undefined };
        
        let finalQuery = cleanAyahSearchQuery(query);
        let targetSurahNumber: number | null = overrideTargetSurah || null;

        let syntaxMatch = query.match(/^(.*?)\s*@\s*(.+)$/);
        if (!syntaxMatch) {
            syntaxMatch = query.match(/^(.*?)\s+في سورة\s+(.+)$/);
        }
        if (!syntaxMatch) {
            syntaxMatch = query.match(/^(.*?)\s+في سوره\s+(.+)$/);
        }

        if (syntaxMatch) {
            const potentialQuery = syntaxMatch[1].trim();
            let targetSurahName = normalizeArabicText(syntaxMatch[2].trim()).replace(/^سوره\s+/, '');
            targetSurahNumber = surahNameMap.get(targetSurahName) || null;
            
            if (!targetSurahNumber) {
                for (const [key, num] of surahNameMap.entries()) {
                    if (key === targetSurahName || key.includes(targetSurahName)) {
                        targetSurahNumber = num;
                        break;
                    }
                }
            }
            
            if (targetSurahNumber) {
                finalQuery = potentialQuery;
            }
        }

        if (isRootSearch) {
            const quranicWordList = getQuranicWordList();
            let matchingWords = findWordsByRoot(finalQuery, quranicWordList);
            let correctedFromTypo: string | undefined = undefined;
            if (matchingWords.length === 0 && quranicWordList.size > 0) {
                // Find closest word in the Quran using Levenshtein distance
                let minDistance = 3; 
                let bestMatch = '';
                const normalizedQuery = normalizeArabicText(finalQuery);
                const queryLen = normalizedQuery.length;
                if (queryLen >= 3) {
                    for (const dictWord of quranicWordList) {
                        if (Math.abs(dictWord.length - queryLen) >= minDistance) continue;
                        const distance = levenshtein(normalizedQuery, dictWord);
                        if (distance < minDistance) { 
                            minDistance = distance; 
                            bestMatch = dictWord; 
                        }
                        if (minDistance === 1) break;
                    }
                }
                if (bestMatch) {
                    matchingWords = findWordsByRoot(bestMatch, quranicWordList);
                    if (matchingWords.length > 0) {
                        correctedFromTypo = bestMatch;
                    }
                }
            }
            if (matchingWords.length === 0) {
                return { results: [], finalSearchEdition: 'quran-simple-clean', targetSurahNumber: undefined, targetMuqattaat: undefined, parsedQuery: undefined };
            }
            
            const matchingWordSet = new Set(matchingWords.map(normalizeArabicText));
            const matchingAyahNumbers: number[] = [];
            
            simpleSearchableAyahs.forEach(ayah => {
                const wordsInAyah = getNormalizedText(ayah).split(/\s+/);
                const hasMatch = wordsInAyah.some(w => matchingWordSet.has(w));
                if (hasMatch) {
                    matchingAyahNumbers.push(ayah.number);
                }
            });
            
            const matchingSet = new Set(matchingAyahNumbers);
            let results = simpleSearchableAyahs.filter(ayah => matchingSet.has(ayah.number));
            if (targetSurahNumber) {
                results = results.filter(ayah => ayah.surah.number === targetSurahNumber);
            }
            if (hawameemOnly) {
                results = results.filter(ayah => HAWAMEEM_SURAH_NUMBERS.includes(ayah.surah.number));
            }
            return {
                results,
                finalSearchEdition: 'quran-simple-clean',
                correctedQuery: correctedFromTypo ? matchingWords.join(' ') : matchingWords.join(' '),
                targetSurahNumber: targetSurahNumber || undefined,
                targetMuqattaat: targetMuqattaat || undefined,
                parsedQuery: finalQuery
            };
        }
        
        const executeSearch = (searchQuery: string) => {
            const isExactPhrase = searchQuery.startsWith('"') && searchQuery.endsWith('"');
            const rawContent = isExactPhrase ? searchQuery.substring(1, searchQuery.length - 1) : searchQuery;
            const content = cleanAyahSearchQuery(rawContent);
            if (!content) return { results: [], finalSearchEdition: 'quran-simple-clean' };

            const searchWords = content
                .split(/\s+/)
                .map(normalizeArabicText)
                .filter(w => w.length > 0);
            if (searchWords.length === 0) return { results: [], finalSearchEdition: 'quran-simple-clean' };
            const hasDiacritics = /[\u064B-\u065F]/.test(content);
            
            const doSearch = (editionId: string): number[] => {
                if (editionId === 'quran-simple-clean') {
                    const searchPhrase = searchWords.join(' ');
                    const matchingAyahNumbers: number[] = [];
                    const length = simpleSearchableAyahs.length;
                    for (let i = 0; i < length; i++) {
                        const ayah = simpleSearchableAyahs[i];
                        const ayahText = getNormalizedText(ayah);
                        if (isExactPhrase) {
                            if (ayahText.includes(searchPhrase)) {
                                matchingAyahNumbers.push(ayah.number);
                            }
                        } else {
                            let allMatch = true;
                            for (let w = 0; w < searchWords.length; w++) {
                                if (!ayahText.includes(searchWords[w])) {
                                    allMatch = false;
                                    break;
                                }
                            }
                            if (allMatch) {
                                matchingAyahNumbers.push(ayah.number);
                            }
                        }
                    }
                    return matchingAyahNumbers;
                }

                const dataSource = allQuranData[editionId];
                if (!dataSource) return [];
                const matchingAyahNumbers: number[] = [];
                const searchPhrase = searchWords.join(' ');
                dataSource.forEach(surah => surah.ayahs.forEach(ayah => {
                    const ayahText = getNormalizedText(ayah);
                    if (isExactPhrase) {
                        if (ayahText.includes(searchPhrase)) {
                            matchingAyahNumbers.push(ayah.number);
                        }
                    } else {
                        let allMatch = true;
                        for (let w = 0; w < searchWords.length; w++) {
                            if (!ayahText.includes(searchWords[w])) {
                                allMatch = false;
                                break;
                            }
                        }
                        if (allMatch) {
                            matchingAyahNumbers.push(ayah.number);
                        }
                    }
                }));
                return matchingAyahNumbers;
            };

            let matchingIdentifiers: number[] = [];
            let finalSearchEdition = 'quran-simple-clean';
            if (hasDiacritics && allQuranData['quran-uthmani-quran-academy']) {
                matchingIdentifiers = doSearch('quran-uthmani-quran-academy');
                if (matchingIdentifiers.length > 0) finalSearchEdition = 'quran-uthmani-quran-academy';
                else matchingIdentifiers = doSearch('quran-simple-clean');
            } else {
                matchingIdentifiers = doSearch('quran-simple-clean');
            }
            const matchingSet = new Set(matchingIdentifiers);
            return { results: simpleSearchableAyahs.filter(ayah => matchingSet.has(ayah.number)), finalSearchEdition };
        };

        let resultObj: { results: Ayah[], finalSearchEdition: string, correctedQuery?: string } = { results: [], finalSearchEdition: 'quran-simple-clean' };
        
        if (!finalQuery.trim()) {
            if (targetSurahNumber) {
                resultObj = {
                    results: simpleSearchableAyahs.filter(ayah => ayah.surah.number === targetSurahNumber),
                    finalSearchEdition: 'quran-simple-clean'
                };
            } else if (hawameemOnly) {
                resultObj = {
                    results: simpleSearchableAyahs.filter(ayah => HAWAMEEM_SURAH_NUMBERS.includes(ayah.surah.number)),
                    finalSearchEdition: 'quran-simple-clean'
                };
            }
        } else {
            resultObj = executeSearch(finalQuery);
            const normalizedQuery = normalizeArabicText(finalQuery);
            const queryLen = normalizedQuery.length;
            if (resultObj.results.length === 0 && !finalQuery.includes(' ') && !finalQuery.startsWith('"') && queryLen >= 3) {
                const quranicWordList = getQuranicWordList();
                if (quranicWordList.size > 0) {
                    let minDistance = 3; let bestMatch = '';
                    for (const dictWord of quranicWordList) {
                        if (Math.abs(dictWord.length - queryLen) >= minDistance) continue;
                        const distance = levenshtein(normalizedQuery, dictWord);
                        if (distance < minDistance) { minDistance = distance; bestMatch = dictWord; }
                        if (minDistance === 1) break;
                    }
                    if (bestMatch) {
                        const correctedResult = executeSearch(bestMatch);
                        if (correctedResult.results.length > 0) resultObj = { ...correctedResult, correctedQuery: bestMatch };
                    }
                }
            }
        }
        
        if (targetSurahNumber) {
            resultObj.results = resultObj.results.filter(ayah => ayah.surah.number === targetSurahNumber);
        }
        if (hawameemOnly) {
            resultObj.results = resultObj.results.filter(ayah => HAWAMEEM_SURAH_NUMBERS.includes(ayah.surah.number));
        }
        if (targetSurahNumber || targetMuqattaat) {
            return { ...resultObj, targetSurahNumber: targetSurahNumber || undefined, targetMuqattaat: targetMuqattaat || undefined, parsedQuery: finalQuery };
        }

        return { ...resultObj, targetSurahNumber: undefined, targetMuqattaat: undefined, parsedQuery: finalQuery };
    }, [allQuranData, simpleSearchableAyahs, getQuranicWordList]);

    const simpleAyahByNumber = useMemo(() => {
        const map = new Map<number, Ayah>();
        for (let i = 0; i < simpleSearchableAyahs.length; i++) {
            const a = simpleSearchableAyahs[i];
            map.set(a.number, a);
        }
        return map;
    }, [simpleSearchableAyahs]);

    const jummalSearchCacheRef = useRef<{
        sourceRef: SurahData[] | null;
        results: Map<string, JummalSearchResponse>;
        wordValueCache: {
            eastern: Map<string, number>;
            western: Map<string, number>;
        };
    }>({
        sourceRef: null,
        results: new Map(),
        wordValueCache: {
            eastern: new Map(),
            western: new Map(),
        },
    });

    const performSearchByAyahNumber = useCallback((ayahNumber: number | string, hawameemOnly?: boolean, includeDigitSum?: boolean): Ayah[] => {
        if (!simpleSearchableAyahs) return [];
        const num = typeof ayahNumber === 'number' ? ayahNumber : parseInt(normalizeDigits(String(ayahNumber)), 10);
        if (isNaN(num) || num <= 0) return [];
        return simpleSearchableAyahs.filter(ayah => {
            if (hawameemOnly && !HAWAMEEM_SURAH_NUMBERS.includes(ayah.surah.number)) {
                return false;
            }
            if (ayah.numberInSurah === num) return true;
            if (includeDigitSum) {
                return matchesDigitSum(ayah.numberInSurah, num);
            }
            return false;
        });
    }, [simpleSearchableAyahs]);

    const performSearchByJummal = useCallback((
        targetNumber: number | string,
        method: JummalMethod = 'eastern',
        hawameemOnly?: boolean,
        westernTargetNumber?: number | string
    ): JummalSearchResponse => {
        const empty: JummalSearchResponse = { wordResults: [], ayahResults: [], matchedWordVariants: [] };
        const num = typeof targetNumber === 'number' ? targetNumber : parseInt(normalizeDigits(String(targetNumber)), 10);
        if (isNaN(num) || num <= 0) return empty;

        const easternTarget = num;
        const rawWestern = westernTargetNumber !== undefined
            ? (typeof westernTargetNumber === 'number'
                ? westernTargetNumber
                : parseInt(normalizeDigits(String(westernTargetNumber)), 10))
            : NaN;
        const westernTarget = method === 'zaytouna' && !isNaN(rawWestern) && rawWestern > 0
            ? rawWestern
            : easternTarget;

        const uthmaniSurahs =
            allQuranData?.['quran-uthmani-quran-academy'] ||
            allQuranData?.['quran-uthmani'] ||
            allQuranData?.['quran-simple-clean'] ||
            null;

        if (!uthmaniSurahs || uthmaniSurahs.length === 0) return empty;

        if (jummalSearchCacheRef.current.sourceRef !== uthmaniSurahs) {
            jummalSearchCacheRef.current = {
                sourceRef: uthmaniSurahs,
                results: new Map(),
                wordValueCache: {
                    eastern: new Map(),
                    western: new Map(),
                },
            };
        }

        const cacheKey = `${method}:${easternTarget}:${westernTarget}:${hawameemOnly ? 'hm' : 'all'}`;
        const cached = jummalSearchCacheRef.current.results.get(cacheKey);
        if (cached) return cached;

        const easternCache = jummalSearchCacheRef.current.wordValueCache.eastern;
        const westernCache = jummalSearchCacheRef.current.wordValueCache.western;
        const wordResults: Ayah[] = [];
        const ayahResults: Ayah[] = [];

        const variantMap = new Map<string, {
            cleanWord: string;
            ayahCount: number;
            occurrences: number;
            displayForms: Map<string, number>;
        }>();

        for (let sIdx = 0; sIdx < uthmaniSurahs.length; sIdx++) {
            const surah = uthmaniSurahs[sIdx];
            if (hawameemOnly && !HAWAMEEM_SURAH_NUMBERS.includes(surah.number)) {
                continue;
            }

            const ayahs = surah.ayahs;
            for (let aIdx = 0; aIdx < ayahs.length; aIdx++) {
                const uAyah = ayahs[aIdx];
                const rawTokens = String(uAyah.text || '')
                    .replace(/<[^>]*>/g, '')
                    .replace(/([۞۩])/g, ' $1 ')
                    .split(/\s+/)
                    .filter(Boolean);

                const isZaytounaPivotAyah =
                    method === 'zaytouna' &&
                    surah.number === ZAYTOUNA_PIVOT_SURAH &&
                    uAyah.numberInSurah === ZAYTOUNA_PIVOT_AYAH;
                const zaytounaPivotIdx = isZaytounaPivotAyah ? findZaytounaPivotTokenIndex(rawTokens) : -1;

                let ayahTotal = 0;
                let hasWordMatch = false;
                const matchedCleanInAyah = new Set<string>();

                for (let tIdx = 0; tIdx < rawTokens.length; tIdx++) {
                    const token = rawTokens[tIdx];
                    if (token.includes('۞') || token.includes('۩') || token === '*') {
                        continue;
                    }
                    const cleanWord = stripForUthmaniJummal(token);
                    if (!cleanWord) continue;

                    const effectiveDir = resolveJummalDirection(method, {
                        surahNumber: surah.number,
                        ayahNumberInSurah: uAyah.numberInSurah,
                        wordIndex: tIdx,
                        zaytounaWordIndex: zaytounaPivotIdx,
                    });
                    const targetWordCache = effectiveDir === 'western' ? westernCache : easternCache;

                    let val = targetWordCache.get(cleanWord);
                    if (val === undefined) {
                        const analysis = calculateWordJummal(cleanWord, effectiveDir);
                        val = analysis.letterCount > 0 ? analysis.total : 0;
                        targetWordCache.set(cleanWord, val);
                    }

                    if (val <= 0) continue;
                    ayahTotal += val;

                    const effectiveTarget = effectiveDir === 'western' ? westernTarget : easternTarget;

                    if (val === effectiveTarget) {
                        hasWordMatch = true;
                        const cleanVocalized = token
                            .replace(/[\u0610-\u061A\u06D6-\u06ED۝۞۩*٭★☆✪✦✧𖣔܍֍«»﴿﴾\(\)\[\]"'ـ]/g, '')
                            .trim() || cleanWord;

                        let entry = variantMap.get(cleanWord);
                        if (!entry) {
                            entry = {
                                cleanWord,
                                ayahCount: 0,
                                occurrences: 0,
                                displayForms: new Map(),
                            };
                            variantMap.set(cleanWord, entry);
                        }
                        entry.occurrences += 1;
                        entry.displayForms.set(cleanVocalized, (entry.displayForms.get(cleanVocalized) || 0) + 1);
                        if (!matchedCleanInAyah.has(cleanWord)) {
                            matchedCleanInAyah.add(cleanWord);
                            entry.ayahCount += 1;
                        }
                    }
                }

                const baseAyah = simpleAyahByNumber.get(uAyah.number) || {
                    ...uAyah,
                    surah: {
                        number: surah.number,
                        name: surah.name,
                        englishName: surah.englishName,
                        englishNameTranslation: surah.englishNameTranslation,
                        revelationType: surah.revelationType,
                    },
                };

                if (hasWordMatch) {
                    wordResults.push(baseAyah);
                }

                const isAyahMatch =
                    method === 'zaytouna'
                        ? (surah.number < ZAYTOUNA_PIVOT_SURAH ||
                          (surah.number === ZAYTOUNA_PIVOT_SURAH && uAyah.numberInSurah < ZAYTOUNA_PIVOT_AYAH)
                              ? ayahTotal === easternTarget
                              : surah.number > ZAYTOUNA_PIVOT_SURAH ||
                                (surah.number === ZAYTOUNA_PIVOT_SURAH && uAyah.numberInSurah > ZAYTOUNA_PIVOT_AYAH)
                              ? ayahTotal === westernTarget
                              : ayahTotal === easternTarget || ayahTotal === westernTarget)
                        : ayahTotal === easternTarget;

                if (isAyahMatch) {
                    ayahResults.push(baseAyah);
                }
            }
        }

        const matchedWordVariants: JummalMatchedWordVariant[] = Array.from(variantMap.values())
            .map((entry) => {
                let bestDisplay = entry.cleanWord;
                let bestFreq = -1;
                entry.displayForms.forEach((freq, form) => {
                    if (freq > bestFreq) {
                        bestFreq = freq;
                        bestDisplay = form;
                    }
                });
                return {
                    word: bestDisplay,
                    cleanWord: entry.cleanWord,
                    count: entry.ayahCount,
                    occurrences: entry.occurrences,
                };
            })
            .sort((a, b) => b.count - a.count || b.occurrences - a.occurrences || a.cleanWord.localeCompare(b.cleanWord, 'ar'));

        const response: JummalSearchResponse = {
            wordResults,
            ayahResults,
            matchedWordVariants,
        };
        jummalSearchCacheRef.current.results.set(cacheKey, response);
        return response;
    }, [allQuranData, simpleAyahByNumber]);

    const statSearchCacheRef = useRef<{
        sourceRef: SurahData[] | null;
        results: Map<string, UthmaniStatSearchResponse>;
    }>({
        sourceRef: null,
        results: new Map(),
    });

    const performSearchByUthmaniStat = useCallback((
        stat: 'words' | 'letters',
        targetMin: number | string,
        targetMax?: number | string,
        hawameemOnly?: boolean
    ): UthmaniStatSearchResponse => {
        const empty: UthmaniStatSearchResponse = { wordResults: [], ayahResults: [], matchedWordVariants: [] };
        const minRaw = typeof targetMin === 'number' ? targetMin : parseInt(normalizeDigits(String(targetMin)), 10);
        if (isNaN(minRaw) || minRaw <= 0) return empty;
        const maxRaw = targetMax !== undefined
            ? (typeof targetMax === 'number' ? targetMax : parseInt(normalizeDigits(String(targetMax)), 10))
            : minRaw;
        const minVal = !isNaN(maxRaw) && maxRaw > 0 ? Math.min(minRaw, maxRaw) : minRaw;
        const maxVal = !isNaN(maxRaw) && maxRaw > 0 ? Math.max(minRaw, maxRaw) : minRaw;

        const uthmaniSurahs =
            allQuranData?.['quran-uthmani-quran-academy'] ||
            allQuranData?.['quran-uthmani'] ||
            allQuranData?.['quran-simple-clean'] ||
            null;

        if (!uthmaniSurahs || uthmaniSurahs.length === 0) return empty;

        if (statSearchCacheRef.current.sourceRef !== uthmaniSurahs) {
            statSearchCacheRef.current = {
                sourceRef: uthmaniSurahs,
                results: new Map(),
            };
        }

        const cacheKey = `${stat}:${minVal}:${maxVal}:${hawameemOnly ? 'hm' : 'all'}`;
        const cached = statSearchCacheRef.current.results.get(cacheKey);
        if (cached) return cached;

        const wordResults: Ayah[] = [];
        const ayahResults: Ayah[] = [];
        const variantMap = new Map<string, {
            cleanWord: string;
            ayahCount: number;
            occurrences: number;
            displayForms: Map<string, number>;
        }>();

        for (let sIdx = 0; sIdx < uthmaniSurahs.length; sIdx++) {
            const surah = uthmaniSurahs[sIdx];
            if (hawameemOnly && !HAWAMEEM_SURAH_NUMBERS.includes(surah.number)) {
                continue;
            }

            const ayahs = surah.ayahs;
            for (let aIdx = 0; aIdx < ayahs.length; aIdx++) {
                const uAyah = ayahs[aIdx];
                const rawTokens = String(uAyah.text || '')
                    .replace(/<[^>]*>/g, '')
                    .replace(/[\s\u0660-\u0669\u06F0-\u06F9\u06DD\uFD3E\uFD3F]+$/, '')
                    .replace(/([۞۩])/g, ' $1 ')
                    .split(/\s+/)
                    .filter(Boolean);

                let ayahWordCount = 0;
                let ayahLetterCount = 0;
                let hasWordMatch = false;
                const matchedCleanInAyah = new Set<string>();

                for (let tIdx = 0; tIdx < rawTokens.length; tIdx++) {
                    const token = rawTokens[tIdx];
                    if (token.includes('۞') || token.includes('۩') || token === '*') {
                        continue;
                    }
                    const cleanWord = stripForUthmaniJummal(token);
                    if (!cleanWord) continue;
                    const wLetters = countUthmaniWordLetters(cleanWord);
                    if (wLetters <= 0) continue;

                    ayahWordCount += 1;
                    ayahLetterCount += wLetters;

                    if (stat === 'letters' && wLetters >= minVal && wLetters <= maxVal) {
                        hasWordMatch = true;
                        const cleanVocalized = token
                            .replace(/[\u0610-\u061A\u06D6-\u06ED۝۞۩*٭★☆✪✦✧𖣔܍֍«»﴿﴾\(\)\[\]"'ـ]/g, '')
                            .trim() || cleanWord;

                        let entry = variantMap.get(cleanWord);
                        if (!entry) {
                            entry = {
                                cleanWord,
                                ayahCount: 0,
                                occurrences: 0,
                                displayForms: new Map(),
                            };
                            variantMap.set(cleanWord, entry);
                        }
                        entry.occurrences += 1;
                        entry.displayForms.set(cleanVocalized, (entry.displayForms.get(cleanVocalized) || 0) + 1);
                        if (!matchedCleanInAyah.has(cleanWord)) {
                            matchedCleanInAyah.add(cleanWord);
                            entry.ayahCount += 1;
                        }
                    }
                }

                const baseAyah = simpleAyahByNumber.get(uAyah.number) || {
                    ...uAyah,
                    surah: {
                        number: surah.number,
                        name: surah.name,
                        englishName: surah.englishName,
                        englishNameTranslation: surah.englishNameTranslation,
                        revelationType: surah.revelationType,
                    },
                };

                if (stat === 'letters' && hasWordMatch) {
                    wordResults.push(baseAyah);
                }

                const metricVal = stat === 'words' ? ayahWordCount : ayahLetterCount;
                if (metricVal >= minVal && metricVal <= maxVal) {
                    ayahResults.push(baseAyah);
                }
            }
        }

        const matchedWordVariants: JummalMatchedWordVariant[] = Array.from(variantMap.values())
            .map((entry) => {
                let bestDisplay = entry.cleanWord;
                let bestFreq = -1;
                entry.displayForms.forEach((freq, form) => {
                    if (freq > bestFreq) {
                        bestFreq = freq;
                        bestDisplay = form;
                    }
                });
                return {
                    word: bestDisplay,
                    cleanWord: entry.cleanWord,
                    count: entry.ayahCount,
                    occurrences: entry.occurrences,
                };
            })
            .sort((a, b) => b.count - a.count || b.occurrences - a.occurrences || a.cleanWord.localeCompare(b.cleanWord, 'ar'));

        const response: UthmaniStatSearchResponse = {
            wordResults,
            ayahResults,
            matchedWordVariants,
        };
        statSearchCacheRef.current.results.set(cacheKey, response);
        return response;
    }, [allQuranData, simpleAyahByNumber]);

    return {
        simpleSearchableAyahs,
        tryParseAyahReference,
        performSearch,
        performSearchByAyahNumber,
        performSearchByJummal,
        performSearchByUthmaniStat,
    };
};
