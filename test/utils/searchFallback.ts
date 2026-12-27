import { QURAN_INDEX } from '../quranIndex';
import type { Ayah, SurahData, JummalMethod } from '../types';
import {
    normalizeArabicText,
    normalizeDigits,
    cleanAyahSearchQuery,
    containsDaggerAlifPattern,
    normalizeForDaggerAlifSearch,
} from './text';
import { levenshtein } from './levenshtein';
import { findWordsByRoot } from './roots';
import { matchesDigitSum } from './digitSum';
import { HAWAMEEM_SET } from '../data/quranConstants';
import { isAyahInJuz } from './naturalSearch';

export interface JummalMatchedWordVariant {
    word: string;
    cleanWord: string;
    count: number;
    occurrences: number;
}

export interface TextSearchFallbackResponse {
    results: Ayah[];
    finalSearchEdition: string;
    correctedQuery?: string;
    targetSurahNumber?: number;
    targetJuzNumber?: number;
    targetMuqattaat?: string;
    parsedQuery?: string;
}

export interface JummalSearchFallbackResponse {
    wordResults: Ayah[];
    ayahResults: Ayah[];
    matchedWordVariants: JummalMatchedWordVariant[];
}

export interface UthmaniStatSearchFallbackResponse {
    wordResults: Ayah[];
    ayahResults: Ayah[];
    matchedWordVariants: JummalMatchedWordVariant[];
}

const surahNameMap = new Map<string, number>();
for (let i = 0; i < QURAN_INDEX.length; i++) {
    const surah = QURAN_INDEX[i];
    surahNameMap.set(normalizeArabicText(String(surah.name).replace(/^سُورَةُ\s*/, '')), surah.number);
    surahNameMap.set(normalizeArabicText(String(surah.name).replace(/^سُورَةُ\s*ال/, '')), surah.number);
}

const jummalWordCacheEastern = new Map<string, number>();
const jummalWordCacheWestern = new Map<string, number>();

const normalizedTextCache = new WeakMap<Ayah, string>();
const daggerTextCache = new WeakMap<Ayah, string>();

const getNormalizedAyahText = (ayah: Ayah): string => {
    const withNorm = ayah as Ayah & { normalizedText?: string };
    if (withNorm.normalizedText !== undefined) return withNorm.normalizedText;
    let cached = normalizedTextCache.get(ayah);
    if (cached !== undefined) return cached;
    cached = normalizeArabicText(ayah.text || '');
    normalizedTextCache.set(ayah, cached);
    return cached;
};

const getDaggerNormalizedText = (ayah: Ayah): string => {
    let cached = daggerTextCache.get(ayah);
    if (cached !== undefined) return cached;
    cached = normalizeForDaggerAlifSearch(ayah.text || '');
    daggerTextCache.set(ayah, cached);
    return cached;
};

const collectFlattenedAyahs = (
    editionData: SurahData[] | undefined
): { ayah: Ayah; surahNumber: number; numberInSurah: number }[] => {
    if (!editionData || editionData.length === 0) return [];
    const list: { ayah: Ayah; surahNumber: number; numberInSurah: number }[] = [];
    for (let sIdx = 0; sIdx < editionData.length; sIdx++) {
        const surah = editionData[sIdx];
        const ayahs = surah.ayahs;
        for (let aIdx = 0; aIdx < ayahs.length; aIdx++) {
            const a = ayahs[aIdx];
            list.push({ ayah: a, surahNumber: surah.number, numberInSurah: a.numberInSurah });
        }
    }
    return list;
};

const buildWordList = (simpleSearchableAyahs: Ayah[]): Set<string> => {
    const words = new Set<string>();
    for (let i = 0; i < simpleSearchableAyahs.length; i++) {
        const parts = getNormalizedAyahText(simpleSearchableAyahs[i]).split(' ');
        for (let j = 0; j < parts.length; j++) {
            if (parts[j]) words.add(parts[j]);
        }
    }
    return words;
};

const mapAyahNumbers = (ayahNumbers: number[], simpleAyahByNumber: Map<number, Ayah>): Ayah[] => {
    const out: Ayah[] = [];
    for (let i = 0; i < ayahNumbers.length; i++) {
        const found = simpleAyahByNumber.get(ayahNumbers[i]);
        if (found) out.push(found);
    }
    return out;
};

const finalizeVariants = (
    variantMap: Map<string, {
        cleanWord: string;
        ayahCount: number;
        occurrences: number;
        displayForms: Map<string, number>;
    }>
): JummalMatchedWordVariant[] => {
    return Array.from(variantMap.values())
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
};

export const performTextSearchFallback = (
    allQuranData: { [key: string]: SurahData[] },
    simpleSearchableAyahs: Ayah[],
    query: string,
    isRootSearch?: boolean,
    overrideTargetSurah?: number,
    targetMuqattaat?: string,
    hawameemOnly?: boolean,
    overrideTargetJuz?: number
): TextSearchFallbackResponse => {
    if (simpleSearchableAyahs.length === 0) {
        return {
            results: [],
            finalSearchEdition: 'quran-simple-clean',
            targetSurahNumber: undefined,
            targetMuqattaat: undefined,
            parsedQuery: undefined,
        };
    }

    const simpleAyahByNumber = new Map<number, Ayah>();
    for (let i = 0; i < simpleSearchableAyahs.length; i++) {
        const a = simpleSearchableAyahs[i];
        simpleAyahByNumber.set(a.number, a);
    }

    const uthmaniSource =
        allQuranData['quran-uthmani-quran-academy'] ||
        allQuranData['quran-uthmani'] ||
        [];
    const uthmaniAyahs = collectFlattenedAyahs(uthmaniSource);

    let finalQuery = cleanAyahSearchQuery(query);
    let targetSurahNumber: number | null = overrideTargetSurah || null;
    const targetJuzNumber: number | null = overrideTargetJuz || null;

    let syntaxMatch = query.match(/^(.*?)\s*@\s*(.+)$/);
    if (!syntaxMatch) {
        syntaxMatch = query.match(/^(.*?)\s+في سورة\s+(.+)$/);
    }
    if (!syntaxMatch) {
        syntaxMatch = query.match(/^(.*?)\s+في سوره\s+(.+)$/);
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

    if (isRootSearch) {
        const quranicWordList = buildWordList(simpleSearchableAyahs);
        let matchingWords = findWordsByRoot(finalQuery, quranicWordList);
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
            }
        }

        if (matchingWords.length === 0) {
            return {
                results: [],
                finalSearchEdition: 'quran-simple-clean',
                targetSurahNumber: undefined,
                targetMuqattaat: undefined,
                parsedQuery: undefined,
            };
        }

        const matchingWordSet = new Set(matchingWords.map(normalizeArabicText));
        const results: Ayah[] = [];
        for (let i = 0; i < simpleSearchableAyahs.length; i++) {
            const ayah = simpleSearchableAyahs[i];
            const sNum = ayah.surah?.number;
            if (targetSurahNumber && sNum !== targetSurahNumber) continue;
            if (targetJuzNumber && (!sNum || !isAyahInJuz(sNum, ayah.numberInSurah, targetJuzNumber))) continue;
            if (hawameemOnly && (!sNum || !HAWAMEEM_SET.has(sNum))) continue;

            const wordsInAyah = getNormalizedAyahText(ayah).split(/\s+/);
            for (let w = 0; w < wordsInAyah.length; w++) {
                if (matchingWordSet.has(wordsInAyah[w])) {
                    results.push(ayah);
                    break;
                }
            }
        }

        return {
            results,
            finalSearchEdition: 'quran-simple-clean',
            correctedQuery: matchingWords.join(' '),
            targetSurahNumber: targetSurahNumber || undefined,
            targetJuzNumber: targetJuzNumber || undefined,
            targetMuqattaat: targetMuqattaat || undefined,
            parsedQuery: finalQuery,
        };
    }

    const executeSearch = (searchQuery: string): { ayahNumbers: number[]; finalSearchEdition: string; correctedQuery?: string } => {
        const isExactPhrase = searchQuery.startsWith('"') && searchQuery.endsWith('"');
        const rawContent = isExactPhrase ? searchQuery.substring(1, searchQuery.length - 1) : searchQuery;
        const content = cleanAyahSearchQuery(rawContent);
        if (!content) return { ayahNumbers: [], finalSearchEdition: 'quran-simple-clean' };

        if (containsDaggerAlifPattern(content)) {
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
                const ayahText = getDaggerNormalizedText(uthmaniAyahs[i].ayah);
                if (isExactPhrase) {
                    if (ayahText.includes(searchPhrase)) matches.push(uthmaniAyahs[i].ayah.number);
                } else {
                    let allMatch = true;
                    for (let w = 0; w < daggerSearchWords.length; w++) {
                        if (!ayahText.includes(daggerSearchWords[w])) {
                            allMatch = false;
                            break;
                        }
                    }
                    if (allMatch) matches.push(uthmaniAyahs[i].ayah.number);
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
            const matches: number[] = [];
            const searchPhrase = searchWords.join(' ');
            if (useUthmani) {
                for (let i = 0; i < uthmaniAyahs.length; i++) {
                    const entry = uthmaniAyahs[i];
                    const ayahText = getNormalizedAyahText(entry.ayah);
                    if (isExactPhrase) {
                        if (ayahText.includes(searchPhrase)) matches.push(entry.ayah.number);
                    } else {
                        let allMatch = true;
                        for (let w = 0; w < searchWords.length; w++) {
                            if (!ayahText.includes(searchWords[w])) {
                                allMatch = false;
                                break;
                            }
                        }
                        if (allMatch) matches.push(entry.ayah.number);
                    }
                }
            } else {
                for (let i = 0; i < simpleSearchableAyahs.length; i++) {
                    const ayah = simpleSearchableAyahs[i];
                    const ayahText = getNormalizedAyahText(ayah);
                    if (isExactPhrase) {
                        if (ayahText.includes(searchPhrase)) matches.push(ayah.number);
                    } else {
                        let allMatch = true;
                        for (let w = 0; w < searchWords.length; w++) {
                            if (!ayahText.includes(searchWords[w])) {
                                allMatch = false;
                                break;
                            }
                        }
                        if (allMatch) matches.push(ayah.number);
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
            for (let i = 0; i < simpleSearchableAyahs.length; i++) {
                if (simpleSearchableAyahs[i].surah?.number === targetSurahNumber) nums.push(simpleSearchableAyahs[i].number);
            }
            resultObj = { ayahNumbers: nums, finalSearchEdition: 'quran-simple-clean' };
        } else if (targetJuzNumber) {
            const nums: number[] = [];
            for (let i = 0; i < simpleSearchableAyahs.length; i++) {
                const a = simpleSearchableAyahs[i];
                const sNum = a.surah?.number;
                if (sNum && isAyahInJuz(sNum, a.numberInSurah, targetJuzNumber)) nums.push(a.number);
            }
            resultObj = { ayahNumbers: nums, finalSearchEdition: 'quran-simple-clean' };
        } else if (hawameemOnly) {
            const nums: number[] = [];
            for (let i = 0; i < simpleSearchableAyahs.length; i++) {
                const sNum = simpleSearchableAyahs[i].surah?.number;
                if (sNum && HAWAMEEM_SET.has(sNum)) nums.push(simpleSearchableAyahs[i].number);
            }
            resultObj = { ayahNumbers: nums, finalSearchEdition: 'quran-simple-clean' };
        }
    } else {
        resultObj = executeSearch(finalQuery);
        const isDaggerQuery = containsDaggerAlifPattern(finalQuery);
        const normalizedQuery = normalizeArabicText(finalQuery);
        const queryLen = normalizedQuery.length;
        if (!isDaggerQuery && resultObj.ayahNumbers.length === 0 && !finalQuery.includes(' ') && !finalQuery.startsWith('"') && queryLen >= 3) {
            const quranicWordList = buildWordList(simpleSearchableAyahs);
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

    if (targetSurahNumber || targetJuzNumber || hawameemOnly) {
        const allowedSet = new Set(resultObj.ayahNumbers);
        const filtered: number[] = [];
        for (let i = 0; i < simpleSearchableAyahs.length; i++) {
            const a = simpleSearchableAyahs[i];
            if (!allowedSet.has(a.number)) continue;
            const sNum = a.surah?.number;
            if (targetSurahNumber && sNum !== targetSurahNumber) continue;
            if (targetJuzNumber && (!sNum || !isAyahInJuz(sNum, a.numberInSurah, targetJuzNumber))) continue;
            if (hawameemOnly && (!sNum || !HAWAMEEM_SET.has(sNum))) continue;
            filtered.push(a.number);
        }
        resultObj.ayahNumbers = filtered;
    }

    return {
        results: mapAyahNumbers(resultObj.ayahNumbers, simpleAyahByNumber),
        finalSearchEdition: resultObj.finalSearchEdition,
        correctedQuery: resultObj.correctedQuery,
        targetSurahNumber: targetSurahNumber || undefined,
        targetJuzNumber: targetJuzNumber || undefined,
        targetMuqattaat: targetMuqattaat || undefined,
        parsedQuery: finalQuery,
    };
};

export const performNumberSearchFallback = (
    simpleSearchableAyahs: Ayah[],
    ayahNumber: number | string,
    hawameemOnly?: boolean,
    includeDigitSum?: boolean
): Ayah[] => {
    if (simpleSearchableAyahs.length === 0) return [];
    const num = typeof ayahNumber === 'number' ? ayahNumber : parseInt(normalizeDigits(String(ayahNumber)), 10);
    if (isNaN(num) || num <= 0) return [];

    const out: Ayah[] = [];
    for (let i = 0; i < simpleSearchableAyahs.length; i++) {
        const ayah = simpleSearchableAyahs[i];
        const sNum = ayah.surah?.number;
        if (hawameemOnly && (!sNum || !HAWAMEEM_SET.has(sNum))) continue;
        if (ayah.numberInSurah === num || (includeDigitSum && matchesDigitSum(ayah.numberInSurah, num))) {
            out.push(ayah);
        }
    }
    return out;
};

export const performJummalSearchFallback = async (
    allQuranData: { [key: string]: SurahData[] },
    simpleAyahByNumber: Map<number, Ayah>,
    targetNumber: number | string,
    method: JummalMethod = 'eastern',
    hawameemOnly?: boolean,
    westernTargetNumber?: number | string
): Promise<JummalSearchFallbackResponse> => {
    const empty: JummalSearchFallbackResponse = { wordResults: [], ayahResults: [], matchedWordVariants: [] };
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

    const sourceEdition =
        allQuranData['quran-uthmani-quran-academy'] ||
        allQuranData['quran-uthmani'] ||
        allQuranData['quran-simple-clean'];
    const sourceAyahs = collectFlattenedAyahs(sourceEdition);
    if (sourceAyahs.length === 0) return empty;

    const engine = await import('./jummalEngine');
    const wordAyahNumbers: number[] = [];
    const ayahNumbers: number[] = [];
    const variantMap = new Map<string, {
        cleanWord: string;
        ayahCount: number;
        occurrences: number;
        displayForms: Map<string, number>;
    }>();

    for (let i = 0; i < sourceAyahs.length; i++) {
        const entry = sourceAyahs[i];
        const uAyah = entry.ayah;
        if (hawameemOnly && !HAWAMEEM_SET.has(entry.surahNumber)) continue;

        const rawTokens = String(uAyah.text || '')
            .replace(/<[^>]*>/g, '')
            .replace(/([۞۩])/g, ' $1 ')
            .split(/\s+/)
            .filter(Boolean);

        const isZaytounaPivotAyah =
            method === 'zaytouna' &&
            entry.surahNumber === engine.ZAYTOUNA_PIVOT_SURAH &&
            entry.numberInSurah === engine.ZAYTOUNA_PIVOT_AYAH;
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
                surahNumber: entry.surahNumber,
                ayahNumberInSurah: entry.numberInSurah,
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

                let vEntry = variantMap.get(cleanWord);
                if (!vEntry) {
                    vEntry = {
                        cleanWord,
                        ayahCount: 0,
                        occurrences: 0,
                        displayForms: new Map(),
                    };
                    variantMap.set(cleanWord, vEntry);
                }
                vEntry.occurrences += 1;
                vEntry.displayForms.set(cleanVocalized, (vEntry.displayForms.get(cleanVocalized) || 0) + 1);
                if (!matchedCleanInAyah.has(cleanWord)) {
                    matchedCleanInAyah.add(cleanWord);
                    vEntry.ayahCount += 1;
                }
            }
        }

        if (hasWordMatch) {
            wordAyahNumbers.push(uAyah.number);
        }

        const isAyahMatch =
            method === 'zaytouna'
                ? (entry.surahNumber < engine.ZAYTOUNA_PIVOT_SURAH ||
                  (entry.surahNumber === engine.ZAYTOUNA_PIVOT_SURAH && entry.numberInSurah < engine.ZAYTOUNA_PIVOT_AYAH)
                      ? ayahTotal === easternTarget
                      : entry.surahNumber > engine.ZAYTOUNA_PIVOT_SURAH ||
                        (entry.surahNumber === engine.ZAYTOUNA_PIVOT_SURAH && entry.numberInSurah > engine.ZAYTOUNA_PIVOT_AYAH)
                      ? ayahTotal === westernTarget
                      : ayahTotal === easternTarget || ayahTotal === westernTarget)
                : ayahTotal === easternTarget;

        if (isAyahMatch) {
            ayahNumbers.push(uAyah.number);
        }
    }

    return {
        wordResults: mapAyahNumbers(wordAyahNumbers, simpleAyahByNumber),
        ayahResults: mapAyahNumbers(ayahNumbers, simpleAyahByNumber),
        matchedWordVariants: finalizeVariants(variantMap),
    };
};

export const performUthmaniStatSearchFallback = async (
    allQuranData: { [key: string]: SurahData[] },
    simpleAyahByNumber: Map<number, Ayah>,
    stat: 'words' | 'letters',
    targetMin: number | string,
    targetMax?: number | string,
    hawameemOnly?: boolean
): Promise<UthmaniStatSearchFallbackResponse> => {
    const empty: UthmaniStatSearchFallbackResponse = { wordResults: [], ayahResults: [], matchedWordVariants: [] };
    const minRaw = typeof targetMin === 'number' ? targetMin : parseInt(normalizeDigits(String(targetMin)), 10);
    if (isNaN(minRaw) || minRaw <= 0) return empty;

    const maxRaw = targetMax !== undefined
        ? (typeof targetMax === 'number' ? targetMax : parseInt(normalizeDigits(String(targetMax)), 10))
        : minRaw;
    const minVal = !isNaN(maxRaw) && maxRaw > 0 ? Math.min(minRaw, maxRaw) : minRaw;
    const maxVal = !isNaN(maxRaw) && maxRaw > 0 ? Math.max(minRaw, maxRaw) : minRaw;

    const sourceEdition =
        allQuranData['quran-uthmani-quran-academy'] ||
        allQuranData['quran-uthmani'] ||
        allQuranData['quran-simple-clean'];
    const sourceAyahs = collectFlattenedAyahs(sourceEdition);
    if (sourceAyahs.length === 0) return empty;

    const engine = await import('./jummalEngine');
    const wordAyahNumbers: number[] = [];
    const ayahNumbers: number[] = [];
    const variantMap = new Map<string, {
        cleanWord: string;
        ayahCount: number;
        occurrences: number;
        displayForms: Map<string, number>;
    }>();

    for (let i = 0; i < sourceAyahs.length; i++) {
        const entry = sourceAyahs[i];
        const uAyah = entry.ayah;
        if (hawameemOnly && !HAWAMEEM_SET.has(entry.surahNumber)) continue;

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

            if (stat === 'letters' && wLetters >= minVal && wLetters <= maxVal) {
                hasWordMatch = true;
                const cleanVocalized = token
                    .replace(/[\u0610-\u061A\u06D6-\u06ED۝۞۩*٭★☆✪✦✧𖣔܍֍«»﴿﴾\(\)\[\]"'ـ]/g, '')
                    .trim() || cleanWord;

                let vEntry = variantMap.get(cleanWord);
                if (!vEntry) {
                    vEntry = {
                        cleanWord,
                        ayahCount: 0,
                        occurrences: 0,
                        displayForms: new Map(),
                    };
                    variantMap.set(cleanWord, vEntry);
                }
                vEntry.occurrences += 1;
                vEntry.displayForms.set(cleanVocalized, (vEntry.displayForms.get(cleanVocalized) || 0) + 1);
                if (!matchedCleanInAyah.has(cleanWord)) {
                    matchedCleanInAyah.add(cleanWord);
                    vEntry.ayahCount += 1;
                }
            }
        }

        if (stat === 'letters' && hasWordMatch) {
            wordAyahNumbers.push(uAyah.number);
        }

        const metricVal = stat === 'words' ? ayahWordCount : ayahLetterCount;
        if (metricVal >= minVal && metricVal <= maxVal) {
            ayahNumbers.push(uAyah.number);
        }
    }

    return {
        wordResults: mapAyahNumbers(wordAyahNumbers, simpleAyahByNumber),
        ayahResults: mapAyahNumbers(ayahNumbers, simpleAyahByNumber),
        matchedWordVariants: finalizeVariants(variantMap),
    };
};
