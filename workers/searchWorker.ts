/// <reference lib="webworker" />
import { QURAN_INDEX } from '../quranIndex';
import type { JummalMethod } from '../types';
import { normalizeArabicText, normalizeDigits, cleanAyahSearchQuery, containsDaggerAlifPattern, normalizeForDaggerAlifSearch } from '../utils/text';
import { levenshtein } from '../utils/levenshtein';
import { findWordsByRoot } from '../utils/roots';
import { matchesDigitSum } from '../utils/digitSum';
import { HAWAMEEM_SET } from '../data/quranConstants';
import { isAyahInJuz } from '../utils/naturalSearch';

export interface CompactWorkerAyah {
    number: number;
    surahNumber: number;
    numberInSurah: number;
    text: string;
    normalizedText?: string;
}

export interface JummalMatchedWordVariant {
    word: string;
    cleanWord: string;
    count: number;
    occurrences: number;
}

export type SearchWorkerRequest =
    | { type: 'INIT_SIMPLE'; datasetVersion: number; ayahs: CompactWorkerAyah[] }
    | { type: 'INIT_UTHMANI'; datasetVersion: number; ayahs: CompactWorkerAyah[] }
    | {
          type: 'SEARCH_TEXT';
          requestId: number;
          query: string;
          isRootSearch?: boolean;
          overrideTargetSurah?: number;
          overrideTargetJuz?: number;
          targetMuqattaat?: string;
          hawameemOnly?: boolean;
      }
    | {
          type: 'SEARCH_NUMBER';
          requestId: number;
          ayahNumber: number | string;
          hawameemOnly?: boolean;
          includeDigitSum?: boolean;
      }
    | {
          type: 'SEARCH_JUMMAL';
          requestId: number;
          targetNumber: number | string;
          method?: JummalMethod;
          hawameemOnly?: boolean;
          westernTargetNumber?: number | string;
      }
    | {
          type: 'SEARCH_STAT';
          requestId: number;
          stat: 'words' | 'letters';
          targetMin: number | string;
          targetMax?: number | string;
          hawameemOnly?: boolean;
      };

export type SearchWorkerResponse =
    | {
          type: 'SEARCH_TEXT_RESULT';
          requestId: number;
          ayahNumbers: number[];
          finalSearchEdition: string;
          correctedQuery?: string;
          targetSurahNumber?: number;
          targetJuzNumber?: number;
          targetMuqattaat?: string;
          parsedQuery?: string;
      }
    | {
          type: 'SEARCH_NUMBER_RESULT';
          requestId: number;
          ayahNumbers: number[];
      }
    | {
          type: 'SEARCH_JUMMAL_RESULT';
          requestId: number;
          wordAyahNumbers: number[];
          ayahNumbers: number[];
          matchedWordVariants: JummalMatchedWordVariant[];
      }
    | {
          type: 'SEARCH_STAT_RESULT';
          requestId: number;
          wordAyahNumbers: number[];
          ayahNumbers: number[];
          matchedWordVariants: JummalMatchedWordVariant[];
      }
    | {
          type: 'WORKER_ERROR';
          requestId: number;
          error: string;
      };

const surahNameMap = new Map<string, number>();
for (let i = 0; i < QURAN_INDEX.length; i++) {
    const surah = QURAN_INDEX[i];
    surahNameMap.set(normalizeArabicText(String(surah.name).replace(/^سُورَةُ\s*/, '')), surah.number);
    surahNameMap.set(normalizeArabicText(String(surah.name).replace(/^سُورَةُ\s*ال/, '')), surah.number);
}

let simpleDatasetVersion = 0;
let uthmaniDatasetVersion = 0;
let simpleAyahs: CompactWorkerAyah[] = [];
let uthmaniAyahs: CompactWorkerAyah[] = [];
let normalizedSimple: (string | undefined)[] = [];
let normalizedUthmani: (string | undefined)[] = [];
let normalizedUthmaniDagger: (string | undefined)[] = [];
let wordListCache: { version: number; words: Set<string> } = { version: -1, words: new Set() };

const lruCache = new Map<string, any>();
const MAX_LRU_ENTRIES = 40;

const getFromLru = <T>(key: string): T | undefined => {
    const val = lruCache.get(key);
    if (val !== undefined) {
        lruCache.delete(key);
        lruCache.set(key, val);
    }
    return val;
};

const setInLru = (key: string, val: any) => {
    if (lruCache.has(key)) {
        lruCache.delete(key);
    } else if (lruCache.size >= MAX_LRU_ENTRIES) {
        const oldestKey = lruCache.keys().next().value;
        if (oldestKey !== undefined) lruCache.delete(oldestKey);
    }
    lruCache.set(key, val);
};

const getSimpleNormalized = (idx: number): string => {
    let val = normalizedSimple[idx];
    if (val !== undefined) return val;
    const item = simpleAyahs[idx];
    val = item.normalizedText !== undefined ? item.normalizedText : normalizeArabicText(item.text);
    normalizedSimple[idx] = val;
    return val;
};

const getUthmaniNormalized = (idx: number): string => {
    let val = normalizedUthmani[idx];
    if (val !== undefined) return val;
    const item = uthmaniAyahs[idx];
    val = item.normalizedText !== undefined ? item.normalizedText : normalizeArabicText(item.text);
    normalizedUthmani[idx] = val;
    return val;
};

const getUthmaniDaggerNormalized = (idx: number): string => {
    let val = normalizedUthmaniDagger[idx];
    if (val !== undefined) return val;
    val = normalizeForDaggerAlifSearch(uthmaniAyahs[idx].text);
    normalizedUthmaniDagger[idx] = val;
    return val;
};

const getQuranicWordList = (): Set<string> => {
    if (wordListCache.version === simpleDatasetVersion && wordListCache.words.size > 0) {
        return wordListCache.words;
    }
    const words = new Set<string>();
    for (let i = 0; i < simpleAyahs.length; i++) {
        const text = getSimpleNormalized(i);
        const parts = text.split(' ');
        for (let j = 0; j < parts.length; j++) {
            const w = parts[j];
            if (w) words.add(w);
        }
    }
    wordListCache = { version: simpleDatasetVersion, words };
    return words;
};

const jummalWordCacheEastern = new Map<string, number>();
const jummalWordCacheWestern = new Map<string, number>();

const handleSearchText = (req: Extract<SearchWorkerRequest, { type: 'SEARCH_TEXT' }>): Omit<Extract<SearchWorkerResponse, { type: 'SEARCH_TEXT_RESULT' }>, 'type' | 'requestId'> => {
    if (simpleAyahs.length === 0) {
        return { ayahNumbers: [], finalSearchEdition: 'quran-simple-clean', targetSurahNumber: undefined, targetMuqattaat: undefined, parsedQuery: undefined };
    }

    const cacheKey = `T:${simpleDatasetVersion}:${uthmaniDatasetVersion}:${req.query}:${req.isRootSearch ? 1 : 0}:${req.overrideTargetSurah || ''}:${req.overrideTargetJuz || ''}:${req.targetMuqattaat || ''}:${req.hawameemOnly ? 1 : 0}`;
    const cached = getFromLru<Omit<Extract<SearchWorkerResponse, { type: 'SEARCH_TEXT_RESULT' }>, 'type' | 'requestId'>>(cacheKey);
    if (cached) return cached;

    let finalQuery = cleanAyahSearchQuery(req.query);
    let targetSurahNumber: number | null = req.overrideTargetSurah || null;
    const targetJuzNumber: number | null = req.overrideTargetJuz || null;

    let syntaxMatch = req.query.match(/^(.*?)\s*@\s*(.+)$/);
    if (!syntaxMatch) {
        syntaxMatch = req.query.match(/^(.*?)\s+في سورة\s+(.+)$/);
    }
    if (!syntaxMatch) {
        syntaxMatch = req.query.match(/^(.*?)\s+في سوره\s+(.+)$/);
    }

    if (syntaxMatch) {
        const potentialQuery = syntaxMatch[1].trim();
        const targetSurahName = normalizeArabicText(syntaxMatch[2].trim()).replace(/^سوره\s+/, '');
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

    if (req.isRootSearch) {
        const quranicWordList = getQuranicWordList();
        let matchingWords = findWordsByRoot(finalQuery, quranicWordList);
        let correctedFromTypo: string | undefined = undefined;
        if (matchingWords.length === 0 && quranicWordList.size > 0) {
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
            const emptyRes = { ayahNumbers: [], finalSearchEdition: 'quran-simple-clean', targetSurahNumber: undefined, targetMuqattaat: undefined, parsedQuery: undefined };
            setInLru(cacheKey, emptyRes);
            return emptyRes;
        }

        const matchingWordSet = new Set(matchingWords.map(normalizeArabicText));
        const ayahNumbers: number[] = [];

        for (let i = 0; i < simpleAyahs.length; i++) {
            const ayah = simpleAyahs[i];
            if (targetSurahNumber && ayah.surahNumber !== targetSurahNumber) continue;
            if (targetJuzNumber && !isAyahInJuz(ayah.surahNumber, ayah.numberInSurah, targetJuzNumber)) continue;
            if (req.hawameemOnly && !HAWAMEEM_SET.has(ayah.surahNumber)) continue;

            const wordsInAyah = getSimpleNormalized(i).split(/\s+/);
            for (let w = 0; w < wordsInAyah.length; w++) {
                if (matchingWordSet.has(wordsInAyah[w])) {
                    ayahNumbers.push(ayah.number);
                    break;
                }
            }
        }

        const rootRes = {
            ayahNumbers,
            finalSearchEdition: 'quran-simple-clean',
            correctedQuery: correctedFromTypo ? matchingWords.join(' ') : matchingWords.join(' '),
            targetSurahNumber: targetSurahNumber || undefined,
            targetJuzNumber: targetJuzNumber || undefined,
            targetMuqattaat: req.targetMuqattaat || undefined,
            parsedQuery: finalQuery,
        };
        setInLru(cacheKey, rootRes);
        return rootRes;
    }

    const executeSearch = (searchQuery: string): { ayahNumbers: number[]; finalSearchEdition: string; correctedQuery?: string } => {
        const isExactPhrase = searchQuery.startsWith('"') && searchQuery.endsWith('"');
        const rawContent = isExactPhrase ? searchQuery.substring(1, searchQuery.length - 1) : searchQuery;
        const content = cleanAyahSearchQuery(rawContent);
        if (!content) return { ayahNumbers: [], finalSearchEdition: 'quran-simple-clean' };

        const isDaggerAlifQuery = containsDaggerAlifPattern(content);
        if (isDaggerAlifQuery) {
            const daggerSearchWords = content
                .split(/\s+/)
                .map(normalizeForDaggerAlifSearch)
                .filter(w => w.length > 0);
            if (daggerSearchWords.length === 0 || uthmaniAyahs.length === 0) {
                return { ayahNumbers: [], finalSearchEdition: 'quran-uthmani-quran-academy' };
            }
            const searchPhrase = daggerSearchWords.join(' ');
            const matches: number[] = [];
            for (let i = 0; i < uthmaniAyahs.length; i++) {
                const ayahText = getUthmaniDaggerNormalized(i);
                if (isExactPhrase) {
                    if (ayahText.includes(searchPhrase)) {
                        matches.push(uthmaniAyahs[i].number);
                    }
                } else {
                    let allMatch = true;
                    for (let w = 0; w < daggerSearchWords.length; w++) {
                        if (!ayahText.includes(daggerSearchWords[w])) {
                            allMatch = false;
                            break;
                        }
                    }
                    if (allMatch) {
                        matches.push(uthmaniAyahs[i].number);
                    }
                }
            }
            return { ayahNumbers: matches, finalSearchEdition: 'quran-uthmani-quran-academy' };
        }

        const searchWords = content
            .split(/\s+/)
            .map(normalizeArabicText)
            .filter(w => w.length > 0);
        if (searchWords.length === 0) return { ayahNumbers: [], finalSearchEdition: 'quran-simple-clean' };
        const hasDiacritics = /[\u064B-\u065F]/.test(content);

        const doSearch = (useUthmani: boolean): number[] => {
            const source = useUthmani ? uthmaniAyahs : simpleAyahs;
            if (source.length === 0) return [];
            const searchPhrase = searchWords.join(' ');
            const matches: number[] = [];
            for (let i = 0; i < source.length; i++) {
                const ayahText = useUthmani ? getUthmaniNormalized(i) : getSimpleNormalized(i);
                if (isExactPhrase) {
                    if (ayahText.includes(searchPhrase)) {
                        matches.push(source[i].number);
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
                        matches.push(source[i].number);
                    }
                }
            }
            return matches;
        };

        let matchingIdentifiers: number[] = [];
        let finalSearchEdition = 'quran-simple-clean';
        if (hasDiacritics && uthmaniAyahs.length > 0) {
            matchingIdentifiers = doSearch(true);
            if (matchingIdentifiers.length > 0) finalSearchEdition = 'quran-uthmani-quran-academy';
            else matchingIdentifiers = doSearch(false);
        } else {
            matchingIdentifiers = doSearch(false);
        }
        return { ayahNumbers: matchingIdentifiers, finalSearchEdition };
    };

    let resultObj: { ayahNumbers: number[]; finalSearchEdition: string; correctedQuery?: string } = {
        ayahNumbers: [],
        finalSearchEdition: 'quran-simple-clean',
    };

    if (!finalQuery.trim()) {
        if (targetSurahNumber) {
            const nums: number[] = [];
            for (let i = 0; i < simpleAyahs.length; i++) {
                if (simpleAyahs[i].surahNumber === targetSurahNumber) nums.push(simpleAyahs[i].number);
            }
            resultObj = { ayahNumbers: nums, finalSearchEdition: 'quran-simple-clean' };
        } else if (targetJuzNumber) {
            const nums: number[] = [];
            for (let i = 0; i < simpleAyahs.length; i++) {
                const a = simpleAyahs[i];
                if (isAyahInJuz(a.surahNumber, a.numberInSurah, targetJuzNumber)) nums.push(a.number);
            }
            resultObj = { ayahNumbers: nums, finalSearchEdition: 'quran-simple-clean' };
        } else if (req.hawameemOnly) {
            const nums: number[] = [];
            for (let i = 0; i < simpleAyahs.length; i++) {
                if (HAWAMEEM_SET.has(simpleAyahs[i].surahNumber)) nums.push(simpleAyahs[i].number);
            }
            resultObj = { ayahNumbers: nums, finalSearchEdition: 'quran-simple-clean' };
        }
    } else {
        resultObj = executeSearch(finalQuery);
        const isDaggerQuery = containsDaggerAlifPattern(finalQuery);
        const normalizedQuery = normalizeArabicText(finalQuery);
        const queryLen = normalizedQuery.length;
        if (!isDaggerQuery && resultObj.ayahNumbers.length === 0 && !finalQuery.includes(' ') && !finalQuery.startsWith('"') && queryLen >= 3) {
            const quranicWordList = getQuranicWordList();
            if (quranicWordList.size > 0) {
                let minDistance = 3;
                let bestMatch = '';
                for (const dictWord of quranicWordList) {
                    if (Math.abs(dictWord.length - queryLen) >= minDistance) continue;
                    const distance = levenshtein(normalizedQuery, dictWord);
                    if (distance < minDistance) {
                        minDistance = distance;
                        bestMatch = dictWord;
                    }
                    if (minDistance === 1) break;
                }
                if (bestMatch) {
                    const correctedResult = executeSearch(bestMatch);
                    if (correctedResult.ayahNumbers.length > 0) {
                        resultObj = { ...correctedResult, correctedQuery: bestMatch };
                    }
                }
            }
        }
    }

    if (targetSurahNumber || targetJuzNumber || req.hawameemOnly) {
        const allowedSet = new Set(resultObj.ayahNumbers);
        const filtered: number[] = [];
        for (let i = 0; i < simpleAyahs.length; i++) {
            const a = simpleAyahs[i];
            if (!allowedSet.has(a.number)) continue;
            if (targetSurahNumber && a.surahNumber !== targetSurahNumber) continue;
            if (targetJuzNumber && !isAyahInJuz(a.surahNumber, a.numberInSurah, targetJuzNumber)) continue;
            if (req.hawameemOnly && !HAWAMEEM_SET.has(a.surahNumber)) continue;
            filtered.push(a.number);
        }
        resultObj.ayahNumbers = filtered;
    }

    const finalRes = {
        ...resultObj,
        targetSurahNumber: targetSurahNumber || undefined,
        targetJuzNumber: targetJuzNumber || undefined,
        targetMuqattaat: req.targetMuqattaat || undefined,
        parsedQuery: finalQuery,
    };
    setInLru(cacheKey, finalRes);
    return finalRes;
};

const handleSearchNumber = (req: Extract<SearchWorkerRequest, { type: 'SEARCH_NUMBER' }>): number[] => {
    if (simpleAyahs.length === 0) return [];
    const num = typeof req.ayahNumber === 'number' ? req.ayahNumber : parseInt(normalizeDigits(String(req.ayahNumber)), 10);
    if (isNaN(num) || num <= 0) return [];

    const out: number[] = [];
    for (let i = 0; i < simpleAyahs.length; i++) {
        const ayah = simpleAyahs[i];
        if (req.hawameemOnly && !HAWAMEEM_SET.has(ayah.surahNumber)) continue;
        if (ayah.numberInSurah === num || (req.includeDigitSum && matchesDigitSum(ayah.numberInSurah, num))) {
            out.push(ayah.number);
        }
    }
    return out;
};

const handleSearchJummal = async (
    req: Extract<SearchWorkerRequest, { type: 'SEARCH_JUMMAL' }>
): Promise<Omit<Extract<SearchWorkerResponse, { type: 'SEARCH_JUMMAL_RESULT' }>, 'type' | 'requestId'>> => {
    const empty = { wordAyahNumbers: [] as number[], ayahNumbers: [] as number[], matchedWordVariants: [] as JummalMatchedWordVariant[] };
    const num = typeof req.targetNumber === 'number' ? req.targetNumber : parseInt(normalizeDigits(String(req.targetNumber)), 10);
    if (isNaN(num) || num <= 0) return empty;

    const method: JummalMethod = req.method || 'eastern';
    const easternTarget = num;
    const rawWestern = req.westernTargetNumber !== undefined
        ? (typeof req.westernTargetNumber === 'number'
            ? req.westernTargetNumber
            : parseInt(normalizeDigits(String(req.westernTargetNumber)), 10))
        : NaN;
    const westernTarget = method === 'zaytouna' && !isNaN(rawWestern) && rawWestern > 0
        ? rawWestern
        : easternTarget;

    const sourceAyahs = uthmaniAyahs.length > 0 ? uthmaniAyahs : simpleAyahs;
    const sourceVersion = uthmaniAyahs.length > 0 ? uthmaniDatasetVersion : simpleDatasetVersion;
    if (sourceAyahs.length === 0) return empty;

    const cacheKey = `J:${sourceVersion}:${method}:${easternTarget}:${westernTarget}:${req.hawameemOnly ? 'hm' : 'all'}`;
    const cached = getFromLru<typeof empty>(cacheKey);
    if (cached) return cached;

    const engine = await import('../utils/jummalEngine');
    const wordAyahNumbers: number[] = [];
    const ayahNumbers: number[] = [];
    const variantMap = new Map<string, {
        cleanWord: string;
        ayahCount: number;
        occurrences: number;
        displayForms: Map<string, number>;
    }>();

    for (let i = 0; i < sourceAyahs.length; i++) {
        const uAyah = sourceAyahs[i];
        if (req.hawameemOnly && !HAWAMEEM_SET.has(uAyah.surahNumber)) continue;

        const rawTokens = String(uAyah.text || '')
            .replace(/<[^>]*>/g, '')
            .replace(/([۞۩])/g, ' $1 ')
            .split(/\s+/)
            .filter(Boolean);

        const isZaytounaPivotAyah =
            method === 'zaytouna' &&
            uAyah.surahNumber === engine.ZAYTOUNA_PIVOT_SURAH &&
            uAyah.numberInSurah === engine.ZAYTOUNA_PIVOT_AYAH;
        const zaytounaPivotIdx = isZaytounaPivotAyah ? engine.findZaytounaPivotTokenIndex(rawTokens) : -1;

        let ayahTotal = 0;
        let hasWordMatch = false;
        const matchedCleanInAyah = new Set<string>();

        for (let tIdx = 0; tIdx < rawTokens.length; tIdx++) {
            const token = rawTokens[tIdx];
            if (token.includes('۞') || token.includes('۩') || token === '*') continue;
            const cleanWord = engine.stripForUthmaniJummal(token);
            if (!cleanWord) continue;

            const effectiveDir = engine.resolveJummalDirection(method, {
                surahNumber: uAyah.surahNumber,
                ayahNumberInSurah: uAyah.numberInSurah,
                wordIndex: tIdx,
                zaytounaWordIndex: zaytounaPivotIdx,
            });
            const targetWordCache = effectiveDir === 'western' ? jummalWordCacheWestern : jummalWordCacheEastern;

            let val = targetWordCache.get(cleanWord);
            if (val === undefined) {
                const analysis = engine.calculateWordJummal(cleanWord, effectiveDir);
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

        if (hasWordMatch) {
            wordAyahNumbers.push(uAyah.number);
        }

        const isAyahMatch =
            method === 'zaytouna'
                ? (uAyah.surahNumber < engine.ZAYTOUNA_PIVOT_SURAH ||
                  (uAyah.surahNumber === engine.ZAYTOUNA_PIVOT_SURAH && uAyah.numberInSurah < engine.ZAYTOUNA_PIVOT_AYAH)
                      ? ayahTotal === easternTarget
                      : uAyah.surahNumber > engine.ZAYTOUNA_PIVOT_SURAH ||
                        (uAyah.surahNumber === engine.ZAYTOUNA_PIVOT_SURAH && uAyah.numberInSurah > engine.ZAYTOUNA_PIVOT_AYAH)
                      ? ayahTotal === westernTarget
                      : ayahTotal === easternTarget || ayahTotal === westernTarget)
                : ayahTotal === easternTarget;

        if (isAyahMatch) {
            ayahNumbers.push(uAyah.number);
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

    const res = { wordAyahNumbers, ayahNumbers, matchedWordVariants };
    setInLru(cacheKey, res);
    return res;
};

const handleSearchStat = async (
    req: Extract<SearchWorkerRequest, { type: 'SEARCH_STAT' }>
): Promise<Omit<Extract<SearchWorkerResponse, { type: 'SEARCH_STAT_RESULT' }>, 'type' | 'requestId'>> => {
    const empty = { wordAyahNumbers: [] as number[], ayahNumbers: [] as number[], matchedWordVariants: [] as JummalMatchedWordVariant[] };
    const minRaw = typeof req.targetMin === 'number' ? req.targetMin : parseInt(normalizeDigits(String(req.targetMin)), 10);
    if (isNaN(minRaw) || minRaw <= 0) return empty;

    const maxRaw = req.targetMax !== undefined
        ? (typeof req.targetMax === 'number' ? req.targetMax : parseInt(normalizeDigits(String(req.targetMax)), 10))
        : minRaw;
    const minVal = !isNaN(maxRaw) && maxRaw > 0 ? Math.min(minRaw, maxRaw) : minRaw;
    const maxVal = !isNaN(maxRaw) && maxRaw > 0 ? Math.max(minRaw, maxRaw) : minRaw;

    const sourceAyahs = uthmaniAyahs.length > 0 ? uthmaniAyahs : simpleAyahs;
    const sourceVersion = uthmaniAyahs.length > 0 ? uthmaniDatasetVersion : simpleDatasetVersion;
    if (sourceAyahs.length === 0) return empty;

    const cacheKey = `S:${sourceVersion}:${req.stat}:${minVal}:${maxVal}:${req.hawameemOnly ? 'hm' : 'all'}`;
    const cached = getFromLru<typeof empty>(cacheKey);
    if (cached) return cached;

    const engine = await import('../utils/jummalEngine');
    const wordAyahNumbers: number[] = [];
    const ayahNumbers: number[] = [];
    const variantMap = new Map<string, {
        cleanWord: string;
        ayahCount: number;
        occurrences: number;
        displayForms: Map<string, number>;
    }>();

    for (let i = 0; i < sourceAyahs.length; i++) {
        const uAyah = sourceAyahs[i];
        if (req.hawameemOnly && !HAWAMEEM_SET.has(uAyah.surahNumber)) continue;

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
            if (token.includes('۞') || token.includes('۩') || token === '*') continue;
            const cleanWord = engine.stripForUthmaniJummal(token);
            if (!cleanWord) continue;
            const wLetters = engine.countUthmaniWordLetters(cleanWord);
            if (wLetters <= 0) continue;

            ayahWordCount += 1;
            ayahLetterCount += wLetters;

            if (req.stat === 'letters' && wLetters >= minVal && wLetters <= maxVal) {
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

        if (req.stat === 'letters' && hasWordMatch) {
            wordAyahNumbers.push(uAyah.number);
        }

        const metricVal = req.stat === 'words' ? ayahWordCount : ayahLetterCount;
        if (metricVal >= minVal && metricVal <= maxVal) {
            ayahNumbers.push(uAyah.number);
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

    const res = { wordAyahNumbers, ayahNumbers, matchedWordVariants };
    setInLru(cacheKey, res);
    return res;
};

self.onmessage = async (event: MessageEvent<SearchWorkerRequest>) => {
    const req = event.data;
    try {
        if (req.type === 'INIT_SIMPLE') {
            simpleDatasetVersion = req.datasetVersion;
            simpleAyahs = req.ayahs;
            normalizedSimple = new Array(req.ayahs.length);
            wordListCache = { version: -1, words: new Set() };
            lruCache.clear();
            return;
        }
        if (req.type === 'INIT_UTHMANI') {
            uthmaniDatasetVersion = req.datasetVersion;
            uthmaniAyahs = req.ayahs;
            normalizedUthmani = new Array(req.ayahs.length);
            normalizedUthmaniDagger = new Array(req.ayahs.length);
            lruCache.clear();
            return;
        }
        if (req.type === 'SEARCH_TEXT') {
            const res = handleSearchText(req);
            self.postMessage({ type: 'SEARCH_TEXT_RESULT', requestId: req.requestId, ...res } satisfies SearchWorkerResponse);
            return;
        }
        if (req.type === 'SEARCH_NUMBER') {
            const ayahNumbers = handleSearchNumber(req);
            self.postMessage({ type: 'SEARCH_NUMBER_RESULT', requestId: req.requestId, ayahNumbers } satisfies SearchWorkerResponse);
            return;
        }
        if (req.type === 'SEARCH_JUMMAL') {
            const res = await handleSearchJummal(req);
            self.postMessage({ type: 'SEARCH_JUMMAL_RESULT', requestId: req.requestId, ...res } satisfies SearchWorkerResponse);
            return;
        }
        if (req.type === 'SEARCH_STAT') {
            const res = await handleSearchStat(req);
            self.postMessage({ type: 'SEARCH_STAT_RESULT', requestId: req.requestId, ...res } satisfies SearchWorkerResponse);
            return;
        }
    } catch (err) {
        const requestId = 'requestId' in req ? req.requestId : 0;
        self.postMessage({
            type: 'WORKER_ERROR',
            requestId,
            error: err instanceof Error ? err.message : String(err),
        } satisfies SearchWorkerResponse);
    }
};
