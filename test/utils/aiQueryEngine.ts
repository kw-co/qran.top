/**
 * Extensive, strictly-validated local Quran Query DSL Engine.
 *
 * AI (Gemini) ONLY emits a structured JSON QuranQueryPlan — NEVER executable code
 * and NEVER unverified verse text. Every single result is filtered, sorted, counted,
 * and verified deterministically against the real local Quran datasets.
 */

import type { Ayah, SurahData, JummalMethod } from '../types';
import { QURAN_INDEX } from '../quranIndex';
import { HIZB_INDEX } from '../quranPartitions';
import { SURAH_MUQATTAAT_MAP } from '../data/quranConstants';
import { ALL_15_SAJDAHS } from '../data/quranSymbolsData';
import {
    normalizeArabicText,
    normalizeForDaggerAlifSearch,
    matchesWordByPosition,
    parseWordPositionQuery,
    type WordPositionMode,
} from './text';
import { findWordsByRoot } from './roots';
import { matchesDigitSum } from './digitSum';
import { loadJummalEngine } from './jummalLoader';
import {
    BASE_ARABIC_LETTER_SET,
    countLetterInUthmaniText,
    getArabicLetterLabel,
    getJuzDisplayName,
    getSurahDisplayName,
    isAyahInJuz,
    normalizeUthmaniLetter,
    resolveArabicLetterName,
    stripForUthmaniLetterCount,
} from './naturalSearch';

export interface TextTermConstraint {
    term: string;
    exact?: boolean;
    position?: WordPositionMode;
}

export interface LetterOccurrenceConstraint {
    letter: string;
    min?: number;
    max?: number;
}

export interface NumericRange {
    min?: number;
    max?: number;
}

export interface QuranQueryPlan {
    mode: 'filter' | 'semantic' | 'hybrid' | 'navigate' | 'unsupported';
    explanation: string;
    unsupportedReason?: string;
    navigate?: {
        type: 'ayah' | 'surah' | 'juz' | 'hizb' | 'page';
        surah?: number;
        ayah?: number;
        juz?: number;
        hizb?: number;
        page?: number;
    };
    scope?: {
        surahs?: number[];
        excludeSurahs?: number[];
        revelationType?: 'Meccan' | 'Medinan';
        juzs?: number[];
        hizbs?: number[];
        pageRange?: NumericRange;
        muqattaatOnly?: boolean;
        muqattaatFormulas?: string[];
        sajdahOnly?: boolean;
        surahAyahCountRange?: NumericRange;
    };
    text?: {
        mustInclude?: TextTermConstraint[];
        anyOf?: TextTermConstraint[];
        mustExclude?: TextTermConstraint[];
        roots?: string[];
        rootsMatchMode?: 'any' | 'all';
        excludeRoots?: string[];
        daggerAlifPatterns?: string[];
        ayahStartsWith?: string[];
        ayahEndsWith?: string[];
        ayahStartsWithLetters?: string[];
        ayahEndsWithLetters?: string[];
        repeatedWordInAyah?: boolean;
    };
    numeric?: {
        ayahNumbers?: number[];
        ayahNumberRange?: NumericRange;
        isFirstAyah?: boolean;
        isLastAyahInSurah?: boolean;
        wordCount?: NumericRange;
        letterCount?: NumericRange;
        letterOccurrences?: LetterOccurrenceConstraint[];
        absentLetters?: string[];
        mustContainLetters?: string[];
        containsAllAlphabet?: boolean;
        digitSum?: number;
        jummal?: {
            target: number;
            method?: 'eastern' | 'western';
            scope?: 'word' | 'ayah';
        };
    };
    semantic?: {
        topicTitle?: string;
        ayahRefs?: string[];
        combineWithFilters?: 'union' | 'intersect';
    };
    sort?:
        | 'mushaf'
        | 'longest_words'
        | 'shortest_words'
        | 'longest_letters'
        | 'shortest_letters'
        | 'most_target_letter'
        | 'ayah_number_asc'
        | 'ayah_number_desc';
    limit?: number;
    highlightTerms?: string[];
    highlightLetter?: string;
}

export interface AiQueryExecutionResult {
    plan: QuranQueryPlan;
    results: Ayah[];
    highlightTerms: string[];
    highlightLetter?: string;
    highlightLetters?: string[];
    letterCountsByAyah?: Map<number, number>;
    totalLetterOccurrences?: number;
    letterTotals?: Array<{ letter: string; total: number }>;
    isSemantic: boolean;
    verifiedSemanticRefsCount: number;
    filterChips: string[];
    searchEdition: string;
}

// --- Static lookup maps for O(1) filtering ---

const SURAH_META_BY_NUM = new Map(QURAN_INDEX.map((s) => [s.number, s]));
const SAJDAH_KEY_SET = new Set(ALL_15_SAJDAHS.map((s) => `${s.surahNumber}:${s.ayahNumber}`));

function getHizbBounds(hizbNumber: number): {
    startSurah: number;
    startAyah: number;
    endSurah: number;
    endAyah: number;
} | null {
    const idx = HIZB_INDEX.findIndex((h) => h.number === hizbNumber);
    if (idx === -1) return null;
    const current = HIZB_INDEX[idx];
    const next = HIZB_INDEX[idx + 1];
    if (!next) {
        return { startSurah: current.startSurah, startAyah: current.startAyah, endSurah: 114, endAyah: 6 };
    }
    let endSurah = next.startSurah;
    let endAyah = next.startAyah - 1;
    if (endAyah < 1) {
        endSurah = Math.max(1, endSurah - 1);
        endAyah = SURAH_META_BY_NUM.get(endSurah)?.numberOfAyahs || 1;
    }
    return { startSurah: current.startSurah, startAyah: current.startAyah, endSurah, endAyah };
}

function isAyahInHizb(surahNumber: number, ayahNumber: number, hizbNumber: number): boolean {
    const b = getHizbBounds(hizbNumber);
    if (!b) return false;
    const pos = surahNumber * 1000 + ayahNumber;
    return pos >= b.startSurah * 1000 + b.startAyah && pos <= b.endSurah * 1000 + b.endAyah;
}

// --- Strict Sanitization & Validation (Zero-Trust on AI JSON) ---

const clampInt = (v: unknown, min: number, max: number): number | undefined => {
    const n = typeof v === 'number' ? Math.trunc(v) : typeof v === 'string' ? parseInt(v, 10) : NaN;
    if (!Number.isFinite(n) || n < min || n > max) return undefined;
    return n;
};

const clampIntArray = (arr: unknown, min: number, max: number, maxLen = 114): number[] | undefined => {
    const list = Array.isArray(arr) ? arr : arr !== undefined && arr !== null ? [arr] : [];
    const seen = new Set<number>();
    const out: number[] = [];
    for (const item of list) {
        const n = clampInt(item, min, max);
        if (n !== undefined && !seen.has(n)) {
            seen.add(n);
            out.push(n);
            if (out.length >= maxLen) break;
        }
    }
    return out.length > 0 ? out : undefined;
};

const clampRange = (obj: unknown, min: number, max: number): NumericRange | undefined => {
    // Allow plain number or numeric string (e.g. "wordCount": 11 -> { min: 11, max: 11 })
    if (typeof obj === 'number' || typeof obj === 'string') {
        const exact = clampInt(obj, min, max);
        return exact !== undefined ? { min: exact, max: exact } : undefined;
    }
    if (!obj || typeof obj !== 'object') return undefined;
    const r = obj as Record<string, unknown>;
    const exact = clampInt(r.exact ?? r.equals ?? r.equal ?? r.value ?? r.count, min, max);
    if (exact !== undefined) {
        return { min: exact, max: exact };
    }
    const lo = clampInt(r.min ?? r.gte ?? r.from, min, max);
    const hi = clampInt(r.max ?? r.lte ?? r.to, min, max);
    if (lo === undefined && hi === undefined) return undefined;
    if (lo !== undefined && hi !== undefined && lo > hi) {
        return { min: hi, max: lo };
    }
    return { ...(lo !== undefined ? { min: lo } : {}), ...(hi !== undefined ? { max: hi } : {}) };
};

const isFullRangeNoOp = (range: NumericRange | undefined, fullMin: number, fullMax: number): boolean => {
    if (!range) return false;
    const lo = range.min ?? fullMin;
    const hi = range.max ?? fullMax;
    return lo <= fullMin && hi >= fullMax;
};

const sanitizeStringArray = (arr: unknown, maxLen = 20, maxChars = 120): string[] | undefined => {
    const list = Array.isArray(arr) ? arr : typeof arr === 'string' ? [arr] : [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of list) {
        if (typeof item !== 'string') continue;
        const clean = item.trim().slice(0, maxChars);
        if (clean && !seen.has(clean)) {
            seen.add(clean);
            out.push(clean);
            if (out.length >= maxLen) break;
        }
    }
    return out.length > 0 ? out : undefined;
};

const sanitizeLetter = (input: unknown): string | undefined => {
    if (typeof input !== 'string') return undefined;
    const trimmed = input.trim();
    if (!trimmed) return undefined;
    const resolved = resolveArabicLetterName(trimmed);
    if (resolved) return resolved.char;
    const single = normalizeUthmaniLetter(trimmed[0]);
    return single || undefined;
};

const sanitizeLetterArray = (arr: unknown, maxLen = 28): string[] | undefined => {
    const list = Array.isArray(arr) ? arr : typeof arr === 'string' ? [arr] : [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of list) {
        const ch = sanitizeLetter(item);
        if (ch && !seen.has(ch)) {
            seen.add(ch);
            out.push(ch);
            if (out.length >= maxLen) break;
        }
    }
    return out.length > 0 ? out : undefined;
};

const sanitizeTextTerms = (arr: unknown, maxLen = 20): TextTermConstraint[] | undefined => {
    const list = Array.isArray(arr) ? arr : arr && (typeof arr === 'string' || typeof arr === 'object') ? [arr] : [];
    const out: TextTermConstraint[] = [];
    const seen = new Set<string>();
    for (const item of list) {
        let term = '';
        let exact = false;
        let position: WordPositionMode = 'any';

        if (typeof item === 'string') {
            term = item.trim().slice(0, 120);
        } else if (item && typeof item === 'object') {
            const obj = item as Record<string, unknown>;
            const rawTerm = obj.term ?? obj.word ?? obj.text ?? obj.value;
            if (typeof rawTerm === 'string') term = rawTerm.trim().slice(0, 120);
            exact = obj.exact === true;
            if (obj.position === 'start' || obj.position === 'middle' || obj.position === 'end') {
                position = obj.position;
            }
        }
        if (!term) continue;
        const key = `${term}|${exact}|${position}`;
        if (!seen.has(key)) {
            seen.add(key);
            out.push({ term, exact, position });
            if (out.length >= maxLen) break;
        }
    }
    return out.length > 0 ? out : undefined;
};

const sanitizeAyahRefs = (arr: unknown, maxLen = 150): string[] | undefined => {
    if (!Array.isArray(arr)) return undefined;
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of arr) {
        let s = NaN;
        let a = NaN;
        if (typeof item === 'string') {
            const m = item.trim().match(/^(\d{1,3})\s*[:：]\s*(\d{1,3})$/);
            if (m) {
                s = parseInt(m[1], 10);
                a = parseInt(m[2], 10);
            }
        } else if (item && typeof item === 'object') {
            const obj = item as Record<string, unknown>;
            s = clampInt(obj.surah ?? obj.s, 1, 114) ?? NaN;
            a = clampInt(obj.ayah ?? obj.a ?? obj.verse, 1, 286) ?? NaN;
        }
        if (!Number.isFinite(s) || !Number.isFinite(a)) continue;
        const meta = SURAH_META_BY_NUM.get(s);
        if (!meta || a < 1 || a > meta.numberOfAyahs) continue;
        const key = `${s}:${a}`;
        if (!seen.has(key)) {
            seen.add(key);
            out.push(key);
            if (out.length >= maxLen) break;
        }
    }
    return out.length > 0 ? out : undefined;
};

export function hasAnyActiveFilter(plan: QuranQueryPlan): boolean {
    const s = plan.scope;
    if (
        s &&
        (s.surahs ||
            s.excludeSurahs ||
            s.revelationType ||
            s.juzs ||
            s.hizbs ||
            s.pageRange ||
            s.muqattaatOnly ||
            s.muqattaatFormulas ||
            s.sajdahOnly ||
            s.surahAyahCountRange)
    ) {
        return true;
    }
    const t = plan.text;
    if (
        t &&
        (t.mustInclude ||
            t.anyOf ||
            t.mustExclude ||
            t.roots ||
            t.excludeRoots ||
            t.daggerAlifPatterns ||
            t.ayahStartsWith ||
            t.ayahEndsWith ||
            t.ayahStartsWithLetters ||
            t.ayahEndsWithLetters ||
            t.repeatedWordInAyah)
    ) {
        return true;
    }
    const n = plan.numeric;
    if (
        n &&
        (n.ayahNumbers ||
            n.ayahNumberRange ||
            n.isFirstAyah ||
            n.isLastAyahInSurah ||
            n.wordCount ||
            n.letterCount ||
            n.letterOccurrences ||
            n.absentLetters ||
            n.mustContainLetters ||
            n.containsAllAlphabet ||
            n.digitSum !== undefined ||
            n.jummal)
    ) {
        return true;
    }
    if (plan.sort && plan.sort !== 'mushaf' && plan.limit) {
        return true;
    }
    return false;
}

function userQueryRequestsLimit(rawUserQuery: string | undefined, limitVal: number, sortMode: QuranQueryPlan['sort']): boolean {
    if (!rawUserQuery) return true;
    // Always keep limit for explicit top-N ranking sorts (e.g. longest_words, shortest_words)
    if (sortMode && sortMode !== 'mushaf') return true;
    const q = normalizeArabicText(rawUserQuery);
    // Explicit Arabic / English limit cues
    if (/(اول|اوائل|فقط|اقصى|بحد|حد اقصى|اعرض|اعطني|هات|اشهر|اهم|ابرز|اطول|اقصر|اكثر|اقل|top|first|limit|only)/i.test(q)) {
        return true;
    }
    // Or user literally wrote that exact number in their query with a count noun (like "10 ايات")
    const limitRegex = new RegExp(`(^|\\s)${limitVal}(\\s|$)`);
    if (limitRegex.test(q) && !new RegExp(`${limitVal}\\s*(كلمة|كلمه|كلمات|حرف|حرفا|حروف|سورة|سوره|جزء|حزب|صفحة|صفحه)`).test(q)) {
        return true;
    }
    return false;
}

function extractExplicitListedLetters(rawUserQuery?: string): {
    letters: string[];
    isAbsent: boolean;
    strippedTrailingWaw: boolean;
} | null {
    if (!rawUserQuery) return null;
    const cleaned = rawUserQuery.trim();
    if (!cleaned) return null;

    const match = cleaned.match(
        /(بدون|دون|تخلو\s+من|خالي[ةه]\s+من|لا\s+تحتوي(?:\s+على)?|ليس\s+فيها|ما\s+فيها|غير\s+محتوي[ةه]\s+على)?\s*(?:ال)?(?:أحرف|احرف|حروف)(?:\s+(?:التال(?:ي[ةه]|ي)|الآتي[ةه]|الاتي[ةه]|هذه|هذي|التي\s+هي))?\s*[:،,\-\s]+(.+)$/u
    );
    if (!match) return null;

    const isAbsent = Boolean(match[1]);
    const tail = (match[2] || '').trim();
    if (!tail) return null;

    if (/^(?:المقطع[ةه]|مقطع[ةه]|الهجاء|النوراني[ةه]|الأبجدي[ةه]|الابجدي[ةه])(?:\s|$)/.test(tail)) {
        return null;
    }

    const tokens = tail
        .replace(/[،,;؛/|\\()\[\]«»"'.!؟?]/g, ' ')
        .split(/\s+/)
        .filter(Boolean);
    if (tokens.length < 2) return null;

    const rawRun: string[] = [];
    let stopToken: string | undefined;
    for (let i = 0; i < tokens.length; i++) {
        const strippedTok = tokens[i].replace(/[\u064B-\u065F\u0670\u0640]/g, '');
        if (strippedTok.length === 1 && sanitizeLetter(strippedTok)) {
            rawRun.push(strippedTok);
        } else {
            stopToken = strippedTok;
            break;
        }
    }

    if (rawRun.length < 2) return null;

    let strippedTrailingWaw = false;
    // Trailing standalone 'و' right before a multi-letter Arabic word or number (e.g. "ك ه ي ع ص و رتب النتائج")
    // is the Arabic conjunction "and", NOT the letter الواو
    if (
        rawRun[rawRun.length - 1] === 'و' &&
        stopToken &&
        /^([\u0621-\u064A]{2,}|[0-9٠-٩]+)/.test(stopToken)
    ) {
        rawRun.pop();
        strippedTrailingWaw = true;
    }

    // Handle alternating conjunction lists with >= 3 letters: "ن و ج و م"
    let filteredRun = rawRun;
    if (
        rawRun.length >= 5 &&
        rawRun.length % 2 === 1 &&
        rawRun.every((ch, idx) => (idx % 2 === 1 ? ch === 'و' : ch !== 'و'))
    ) {
        filteredRun = rawRun.filter((_, idx) => idx % 2 === 0);
        strippedTrailingWaw = true;
    }

    const letters: string[] = [];
    for (const ch of filteredRun) {
        const norm = sanitizeLetter(ch);
        if (norm && !letters.includes(norm)) {
            letters.push(norm);
        }
    }

    if (letters.length < 2) return null;
    return { letters, isAbsent, strippedTrailingWaw };
}

export function validateAndSanitizeQueryPlan(raw: unknown, rawUserQuery?: string): QuranQueryPlan {
    if (!raw || typeof raw !== 'object') {
        throw new Error('استجابة غير صالحة من الذكاء الاصطناعي.');
    }
    const obj = raw as Record<string, unknown>;

    const rawMode = obj.mode;
    const mode: QuranQueryPlan['mode'] =
        rawMode === 'filter' ||
        rawMode === 'semantic' ||
        rawMode === 'hybrid' ||
        rawMode === 'navigate' ||
        rawMode === 'unsupported'
            ? rawMode
            : 'filter';

    let explanation =
        typeof obj.explanation === 'string' && obj.explanation.trim().length > 0
            ? obj.explanation.trim().slice(0, 320)
            : 'نتائج البحث الذكي في المصحف الشريف';

    const unsupportedReason =
        typeof obj.unsupportedReason === 'string' && obj.unsupportedReason.trim().length > 0
            ? obj.unsupportedReason.trim().slice(0, 320)
            : undefined;

    // 1. Navigate
    let navigate: QuranQueryPlan['navigate'];
    if (obj.navigate && typeof obj.navigate === 'object') {
        const nav = obj.navigate as Record<string, unknown>;
        const navType = nav.type;
        if (navType === 'ayah' || navType === 'surah' || navType === 'juz' || navType === 'hizb' || navType === 'page') {
            const surah = clampInt(nav.surah, 1, 114);
            const maxAyah = surah ? SURAH_META_BY_NUM.get(surah)?.numberOfAyahs || 286 : 286;
            const ayah = clampInt(nav.ayah, 1, maxAyah);
            const juz = clampInt(nav.juz, 1, 30);
            const hizb = clampInt(nav.hizb, 1, 60);
            const page = clampInt(nav.page, 1, 604);
            navigate = { type: navType, surah, ayah, juz, hizb, page };
        }
    }

    // 2. Scope (also fallback to accidental top-level fields)
    let scope: QuranQueryPlan['scope'];
    const sc: Record<string, unknown> =
        obj.scope && typeof obj.scope === 'object' ? (obj.scope as Record<string, unknown>) : {};
    {
        const rawSurahs = clampIntArray(sc.surahs ?? obj.surahs, 1, 114, 114);
        const rawJuzs = clampIntArray(sc.juzs ?? obj.juzs, 1, 30, 30);
        const rawHizbs = clampIntArray(sc.hizbs ?? obj.hizbs, 1, 60, 60);
        const rawPageRange = clampRange(sc.pageRange ?? obj.pageRange, 1, 604);
        const rawSurahAyahCountRange = clampRange(sc.surahAyahCountRange, 3, 286);
        const revRaw = sc.revelationType ?? obj.revelationType;
        const rev = revRaw === 'Meccan' || revRaw === 'Medinan' ? revRaw : undefined;

        const parsed: NonNullable<QuranQueryPlan['scope']> = {
            surahs: rawSurahs && rawSurahs.length < 114 ? rawSurahs : undefined,
            excludeSurahs: clampIntArray(sc.excludeSurahs ?? obj.excludeSurahs, 1, 114, 113),
            revelationType: rev,
            juzs: rawJuzs && rawJuzs.length < 30 ? rawJuzs : undefined,
            hizbs: rawHizbs && rawHizbs.length < 60 ? rawHizbs : undefined,
            pageRange: isFullRangeNoOp(rawPageRange, 1, 604) ? undefined : rawPageRange,
            muqattaatOnly: (sc.muqattaatOnly ?? obj.muqattaatOnly) === true ? true : undefined,
            muqattaatFormulas: sanitizeStringArray(sc.muqattaatFormulas ?? obj.muqattaatFormulas, 14, 16),
            sajdahOnly: (sc.sajdahOnly ?? obj.sajdahOnly) === true ? true : undefined,
            surahAyahCountRange: isFullRangeNoOp(rawSurahAyahCountRange, 3, 286) ? undefined : rawSurahAyahCountRange,
        };
        if (Object.values(parsed).some((v) => v !== undefined)) {
            scope = parsed;
        }
    }

    // 3. Text (also fallback to accidental top-level fields)
    let text: QuranQueryPlan['text'];
    const tx: Record<string, unknown> =
        obj.text && typeof obj.text === 'object' ? (obj.text as Record<string, unknown>) : {};
    {
        const parsed: NonNullable<QuranQueryPlan['text']> = {
            mustInclude: sanitizeTextTerms(tx.mustInclude ?? obj.mustInclude, 15),
            anyOf: sanitizeTextTerms(tx.anyOf ?? obj.anyOf, 25),
            mustExclude: sanitizeTextTerms(tx.mustExclude ?? obj.mustExclude, 15),
            roots: sanitizeStringArray(tx.roots ?? obj.roots, 12, 24),
            rootsMatchMode: tx.rootsMatchMode === 'all' ? 'all' : tx.rootsMatchMode === 'any' ? 'any' : undefined,
            excludeRoots: sanitizeStringArray(tx.excludeRoots ?? obj.excludeRoots, 10, 24),
            daggerAlifPatterns: sanitizeStringArray(tx.daggerAlifPatterns ?? obj.daggerAlifPatterns, 10, 32),
            ayahStartsWith: sanitizeStringArray(tx.ayahStartsWith ?? obj.ayahStartsWith, 10, 120),
            ayahEndsWith: sanitizeStringArray(tx.ayahEndsWith ?? obj.ayahEndsWith, 10, 120),
            ayahStartsWithLetters: sanitizeLetterArray(tx.ayahStartsWithLetters ?? obj.ayahStartsWithLetters, 10),
            ayahEndsWithLetters: sanitizeLetterArray(tx.ayahEndsWithLetters ?? obj.ayahEndsWithLetters, 10),
            repeatedWordInAyah: (tx.repeatedWordInAyah ?? obj.repeatedWordInAyah) === true ? true : undefined,
        };
        if (Object.values(parsed).some((v) => v !== undefined)) {
            text = parsed;
        }
    }

    // 4. Numeric (also fallback to accidental top-level aliases)
    let numeric: QuranQueryPlan['numeric'];
    const nm: Record<string, unknown> =
        obj.numeric && typeof obj.numeric === 'object' ? (obj.numeric as Record<string, unknown>) : {};
    {
        let letterOccurrences: LetterOccurrenceConstraint[] | undefined;
        const rawLO = nm.letterOccurrences ?? obj.letterOccurrences;
        const loList = Array.isArray(rawLO) ? rawLO : rawLO ? [rawLO] : [];
        if (loList.length > 0) {
            const list: LetterOccurrenceConstraint[] = [];
            for (const item of loList) {
                if (typeof item === 'string') {
                    const letter = sanitizeLetter(item);
                    if (letter) list.push({ letter, min: 1 });
                } else if (item && typeof item === 'object') {
                    const li = item as Record<string, unknown>;
                    const letter = sanitizeLetter(li.letter ?? li.char);
                    if (!letter) continue;
                    const exactCnt = clampInt(li.exact ?? li.count ?? li.equals ?? li.value, 0, 500);
                    if (exactCnt !== undefined) {
                        list.push({ letter, min: exactCnt, max: exactCnt });
                    } else {
                        const min = clampInt(li.min ?? li.gte, 0, 500);
                        const max = clampInt(li.max ?? li.lte, 0, 500);
                        // Default to min: 1 when neither min nor max was provided
                        list.push({
                            letter,
                            ...(min !== undefined ? { min } : max === undefined ? { min: 1 } : {}),
                            ...(max !== undefined ? { max } : {}),
                        });
                    }
                }
                if (list.length >= 10) break;
            }
            if (list.length > 0) letterOccurrences = list;
        }

        let jummal: NonNullable<QuranQueryPlan['numeric']>['jummal'];
        const rawJummal = nm.jummal ?? obj.jummal;
        if (rawJummal && typeof rawJummal === 'object') {
            const jm = rawJummal as Record<string, unknown>;
            const target = clampInt(jm.target ?? jm.value, 1, 1000000);
            if (target !== undefined) {
                jummal = {
                    target,
                    method: jm.method === 'western' ? 'western' : 'eastern',
                    scope: jm.scope === 'ayah' ? 'ayah' : 'word',
                };
            }
        }

        const rawAyahRange = clampRange(nm.ayahNumberRange ?? obj.ayahNumberRange, 1, 286);
        const rawWordCount = clampRange(nm.wordCount ?? nm.word_count ?? nm.words ?? obj.wordCount ?? obj.word_count, 1, 200);
        const rawLetterCount = clampRange(nm.letterCount ?? nm.letter_count ?? nm.letters ?? obj.letterCount ?? obj.letter_count, 1, 1000);

        const parsed: NonNullable<QuranQueryPlan['numeric']> = {
            ayahNumbers: clampIntArray(nm.ayahNumbers ?? obj.ayahNumbers, 1, 286, 50),
            ayahNumberRange: isFullRangeNoOp(rawAyahRange, 1, 286) ? undefined : rawAyahRange,
            isFirstAyah: (nm.isFirstAyah ?? obj.isFirstAyah) === true ? true : undefined,
            isLastAyahInSurah: (nm.isLastAyahInSurah ?? obj.isLastAyahInSurah) === true ? true : undefined,
            wordCount: isFullRangeNoOp(rawWordCount, 1, 150) ? undefined : rawWordCount,
            letterCount: isFullRangeNoOp(rawLetterCount, 1, 600) ? undefined : rawLetterCount,
            letterOccurrences,
            absentLetters: sanitizeLetterArray(nm.absentLetters ?? nm.excludeLetters ?? obj.absentLetters, 28),
            mustContainLetters: sanitizeLetterArray(
                nm.mustContainLetters ?? nm.containsLetters ?? nm.containsLetter ?? obj.mustContainLetters,
                28
            ),
            containsAllAlphabet: (nm.containsAllAlphabet ?? obj.containsAllAlphabet) === true ? true : undefined,
            digitSum: clampInt(nm.digitSum ?? obj.digitSum, 1, 30),
            jummal,
        };
        if (Object.values(parsed).some((v) => v !== undefined)) {
            numeric = parsed;
        }
    }

    // 5. Semantic
    let semantic: QuranQueryPlan['semantic'];
    if (obj.semantic && typeof obj.semantic === 'object') {
        const sm = obj.semantic as Record<string, unknown>;
        const ayahRefs = sanitizeAyahRefs(sm.ayahRefs, 150);
        const topicTitle = typeof sm.topicTitle === 'string' ? sm.topicTitle.trim().slice(0, 120) : undefined;
        const combineWithFilters = sm.combineWithFilters === 'intersect' ? 'intersect' : 'union';
        if (ayahRefs || topicTitle) {
            semantic = { topicTitle, ayahRefs, combineWithFilters };
        }
    }

    const validSorts = new Set([
        'mushaf',
        'longest_words',
        'shortest_words',
        'longest_letters',
        'shortest_letters',
        'most_target_letter',
        'ayah_number_asc',
        'ayah_number_desc',
    ]);
    let sort: QuranQueryPlan['sort'] = typeof obj.sort === 'string' && validSorts.has(obj.sort)
        ? (obj.sort as QuranQueryPlan['sort'])
        : 'mushaf';

    // Deterministic fallback if user explicitly asked to sort shortest/longest and LLM left sort='mushaf'
    if (sort === 'mushaf' && rawUserQuery) {
        const normQ = normalizeArabicText(rawUserQuery);
        if (/(من الاقصر|الاقصر اولا|رتب.*الاقصر|مرتبه.*الاقصر|ترتيب.*الاقصر)/.test(normQ)) {
            sort = /(كلمه|كلمات)/.test(normQ) ? 'shortest_words' : 'shortest_letters';
        } else if (/(من الاطول|الاطول اولا|رتب.*الاطول|مرتبه.*الاطول|ترتيب.*الاطول)/.test(normQ)) {
            sort = /(كلمه|كلمات)/.test(normQ) ? 'longest_words' : 'longest_letters';
        }
    }

    const rawLimit = clampInt(obj.limit, 1, 6236);
    const limit = rawLimit !== undefined && userQueryRequestsLimit(rawUserQuery, rawLimit, sort) ? rawLimit : undefined;
    let highlightTerms = sanitizeStringArray(obj.highlightTerms, 20, 80);
    let highlightLetter = sanitizeLetter(obj.highlightLetter);

    // Promote single Arabic letter items placed accidentally in text.mustInclude (e.g. ["ن","ج","م"])
    // into numeric.mustContainLetters so all requested letters are counted & highlighted properly
    if (mode === 'filter' && text?.mustInclude && text.mustInclude.length > 0) {
        const promotedLetters: string[] = [];
        const remainingTerms: TextTermConstraint[] = [];
        for (const item of text.mustInclude) {
            const clean = item.term.trim();
            const normSingle = !item.exact && clean.length === 1 ? sanitizeLetter(clean) : undefined;
            if (normSingle) {
                if (!promotedLetters.includes(normSingle)) promotedLetters.push(normSingle);
            } else {
                remainingTerms.push(item);
            }
        }
        if (promotedLetters.length > 0) {
            const mergedMustContain = Array.from(
                new Set([...(numeric?.mustContainLetters || []), ...promotedLetters])
            );
            numeric = { ...(numeric || {}), mustContainLetters: mergedMustContain };
            if (remainingTerms.length > 0) {
                text = { ...text, mustInclude: remainingTerms };
            } else {
                const { mustInclude: _removed, ...restText } = text;
                text = Object.values(restText).some((v) => v !== undefined) ? restText : undefined;
            }
            if (highlightTerms) {
                const promotedSet = new Set(promotedLetters);
                const filteredTerms = highlightTerms.filter((t) => !(t.trim().length === 1 && promotedSet.has(sanitizeLetter(t) || '')));
                highlightTerms = filteredTerms.length > 0 ? filteredTerms : undefined;
            }
        }
    }

    // Deterministically reconcile explicit multi-letter lists in the user query (e.g. "الأحرف التالية ك ه ي ع ص و رتب النتائج")
    // so small LLMs never drop a letter in the middle or swallow a trailing Arabic conjunction 'و' as الواو
    if (mode === 'filter' && rawUserQuery) {
        const explicitList = extractExplicitListedLetters(rawUserQuery);
        if (explicitList && explicitList.letters.length >= 2) {
            const expectedKey = explicitList.letters.join(',');
            if (explicitList.isAbsent) {
                const currentAbsent = numeric?.absentLetters || [];
                if (currentAbsent.join(',') !== expectedKey) {
                    numeric = { ...(numeric || {}), absentLetters: explicitList.letters };
                    const labels = explicitList.letters.map(getArabicLetterLabel).join('، ');
                    explanation = `الآيات التي تخلو من حروف: ${labels}`;
                }
            } else {
                const currentSimpleLetters = [
                    ...(numeric?.mustContainLetters || []),
                    ...(numeric?.letterOccurrences || [])
                        .filter((lo) => (lo.min === undefined || lo.min === 1) && lo.max === undefined)
                        .map((lo) => lo.letter),
                ];
                const dedupCurrent = Array.from(new Set(currentSimpleLetters));
                const hadMismatch = dedupCurrent.join(',') !== expectedKey;

                // Keep any strict occurrence constraints (min >= 2 or max defined) that aren't simple presence checks
                const strictOccurrences = (numeric?.letterOccurrences || []).filter(
                    (lo) => !((lo.min === undefined || lo.min === 1) && lo.max === undefined)
                );

                if (hadMismatch || (numeric?.letterOccurrences?.length && !numeric?.mustContainLetters?.length)) {
                    numeric = {
                        ...(numeric || {}),
                        mustContainLetters: explicitList.letters,
                        letterOccurrences: strictOccurrences.length > 0 ? strictOccurrences : undefined,
                    };
                    highlightLetter = undefined;
                    if (hadMismatch) {
                        const labels = explicitList.letters.map(getArabicLetterLabel).join('، ');
                        const sortSuffix =
                            sort === 'shortest_letters' || sort === 'shortest_words'
                                ? ' مرتبة من الأقصر إلى الأطول'
                                : sort === 'longest_letters' || sort === 'longest_words'
                                ? ' مرتبة من الأطول إلى الأقصر'
                                : '';
                        explanation = `الآيات التي تحتوي على حروف: ${labels}${sortSuffix}`;
                    }
                }
            }
        }
    }

    // Deduplicate redundant letterOccurrences ({ letter: X, min: 1, max: undefined }) already covered by mustContainLetters
    if (numeric?.mustContainLetters?.length && numeric.letterOccurrences?.length) {
        const mustSet = new Set(numeric.mustContainLetters);
        const filteredLO = numeric.letterOccurrences.filter(
            (lo) => !(mustSet.has(lo.letter) && (lo.min === undefined || lo.min === 1) && lo.max === undefined)
        );
        numeric = {
            ...numeric,
            letterOccurrences: filteredLO.length > 0 ? filteredLO : undefined,
        };
    }

    // Sync highlightLetter -> letterOccurrences when LLM set highlightLetter in filter mode but forgot the filter itself
    if (mode === 'filter' && highlightLetter) {
        const alreadyConstrained = Boolean(
            numeric?.letterOccurrences?.some((lo) => lo.letter === highlightLetter) ||
                numeric?.mustContainLetters?.includes(highlightLetter) ||
                numeric?.absentLetters?.includes(highlightLetter) ||
                text?.ayahStartsWithLetters?.includes(highlightLetter) ||
                text?.ayahEndsWithLetters?.includes(highlightLetter)
        );
        if (!alreadyConstrained) {
            numeric = {
                ...(numeric || {}),
                letterOccurrences: [...(numeric?.letterOccurrences || []), { letter: highlightLetter, min: 1 }],
            };
        }
        // If multiple letters are in mustContainLetters, don't narrow UI to only 1 highlightLetter
        if (numeric?.mustContainLetters && numeric.mustContainLetters.length > 1) {
            highlightLetter = undefined;
        }
    }

    const plan: QuranQueryPlan = {
        mode,
        explanation,
        unsupportedReason,
        navigate,
        scope,
        text,
        numeric,
        semantic,
        sort,
        limit,
        highlightTerms,
        highlightLetter,
    };

    // Guardrail: reject empty filter-only plans so we never blindly dump all 6,236 ayahs
    if (plan.mode === 'filter' && !hasAnyActiveFilter(plan)) {
        return {
            ...plan,
            mode: 'unsupported',
            unsupportedReason:
                plan.unsupportedReason ||
                'لم أتمكن من استخراج شرط بحث واضح من هذه العبارة — جرّب صياغة الطلب بشكل أوضح مع ذكر كلمة أو سورة أو صفة للآيات.',
        };
    }

    if (plan.mode === 'semantic' && !plan.semantic?.ayahRefs?.length && !hasAnyActiveFilter(plan)) {
        return {
            ...plan,
            mode: 'unsupported',
            unsupportedReason:
                plan.unsupportedReason ||
                'لم يتم العثور على آيات مطابقة موثّقة لهذا الموضوع — جرّب توضيح الموضوع أو إضافة كلمات مفتاحية.',
        };
    }

    return plan;
}

// --- Matching Helpers ---

const cachedWordListByEdition = new WeakMap<SurahData[], Set<string>>();

function getEditionWordSet(editionData: SurahData[]): Set<string> {
    const existing = cachedWordListByEdition.get(editionData);
    if (existing) return existing;
    const set = new Set<string>();
    for (const surah of editionData) {
        for (const ayah of surah.ayahs) {
            const words = normalizeArabicText(ayah.text).split(/\s+/);
            for (const w of words) {
                if (w) set.add(w);
            }
        }
    }
    cachedWordListByEdition.set(editionData, set);
    return set;
}

function matchesTermInAyah(
    normText: string,
    normWords: string[],
    constraint: TextTermConstraint
): boolean {
    const normTerm = normalizeArabicText(constraint.term);
    if (!normTerm) return true;

    const isMultiWord = normTerm.includes(' ');
    if (isMultiWord) {
        if (constraint.exact) {
            const padded = ` ${normText} `;
            return padded.includes(` ${normTerm} `);
        }
        return normText.includes(normTerm);
    }

    const pos: WordPositionMode = constraint.position || 'any';
    for (let i = 0; i < normWords.length; i++) {
        const w = normWords[i];
        if (constraint.exact) {
            if (w === normTerm) return true;
        } else if (pos !== 'any') {
            if (matchesWordByPosition(w, normTerm, pos)) return true;
        } else {
            if (w.includes(normTerm)) return true;
        }
    }
    return false;
}

function getUthmaniCleanWords(uthmaniText: string): string[] {
    const clean = stripForUthmaniLetterCount(uthmaniText);
    return clean ? clean.split(/\s+/).filter(Boolean) : [];
}

function getUthmaniLetterCount(uthmaniText: string): number {
    const clean = stripForUthmaniLetterCount(uthmaniText);
    let count = 0;
    for (let i = 0; i < clean.length; i++) {
        if (normalizeUthmaniLetter(clean[i]) !== null) count += 1;
    }
    return count;
}

function containsAllArabicAlphabet(uthmaniText: string): boolean {
    const clean = stripForUthmaniLetterCount(uthmaniText);
    const seen = new Set<string>();
    for (let i = 0; i < clean.length; i++) {
        const norm = normalizeUthmaniLetter(clean[i]);
        if (norm) {
            seen.add(norm);
            if (seen.size >= BASE_ARABIC_LETTER_SET.size) return true;
        }
    }
    return seen.size >= BASE_ARABIC_LETTER_SET.size;
}

function hasRepeatedWord(normWords: string[]): boolean {
    const seen = new Set<string>();
    for (const w of normWords) {
        if (w.length < 2) continue;
        if (seen.has(w)) return true;
        seen.add(w);
    }
    return false;
}

// --- Human-readable Filter Chips (for UI transparency banner) ---

export function describeQueryPlanFilters(plan: QuranQueryPlan): string[] {
    const chips: string[] = [];

    if (plan.semantic?.topicTitle) {
        chips.push(`موضوع: ${plan.semantic.topicTitle}`);
    }
    if (plan.scope?.revelationType === 'Meccan') chips.push('السور المكية');
    if (plan.scope?.revelationType === 'Medinan') chips.push('السور المدنية');
    if (plan.scope?.muqattaatOnly) chips.push('السور المقطّعة');
    if (plan.scope?.muqattaatFormulas?.length) {
        chips.push(`فواتح: ${plan.scope.muqattaatFormulas.join('، ')}`);
    }
    if (plan.scope?.sajdahOnly) chips.push('آيات السجدة');
    if (plan.scope?.surahs?.length) {
        const names = plan.scope.surahs.slice(0, 3).map((n) => getSurahDisplayName(n));
        const suffix = plan.scope.surahs.length > 3 ? ` +${plan.scope.surahs.length - 3}` : '';
        chips.push(names.join('، ') + suffix);
    }
    if (plan.scope?.excludeSurahs?.length) {
        chips.push(`استبعاد ${plan.scope.excludeSurahs.length} سورة`);
    }
    if (plan.scope?.juzs?.length) {
        const labels = plan.scope.juzs.slice(0, 2).map((j) => getJuzDisplayName(j));
        chips.push(labels.join('، ') + (plan.scope.juzs.length > 2 ? ` +${plan.scope.juzs.length - 2}` : ''));
    }
    if (plan.scope?.hizbs?.length) {
        chips.push(`الحزب ${plan.scope.hizbs.join('، ')}`);
    }
    if (plan.scope?.pageRange) {
        const { min, max } = plan.scope.pageRange;
        chips.push(`الصفحات ${min ?? 1}–${max ?? 604}`);
    }
    if (plan.scope?.surahAyahCountRange) {
        const { min, max } = plan.scope.surahAyahCountRange;
        chips.push(`سور آياتها ${min ?? 3}–${max ?? 286}`);
    }

    if (plan.text?.mustInclude?.length) {
        chips.push(`يحتوي: ${plan.text.mustInclude.map((t) => t.term).join(' + ')}`);
    }
    if (plan.text?.anyOf?.length) {
        const sample = plan.text.anyOf.slice(0, 4).map((t) => t.term).join(' أو ');
        chips.push(`أي من: ${sample}${plan.text.anyOf.length > 4 ? '...' : ''}`);
    }
    if (plan.text?.mustExclude?.length) {
        chips.push(`يستبعد: ${plan.text.mustExclude.map((t) => t.term).join('، ')}`);
    }
    if (plan.text?.roots?.length) {
        chips.push(`جذر: ${plan.text.roots.join('، ')}`);
    }
    if (plan.text?.daggerAlifPatterns?.length) {
        chips.push(`ألف خنجرية: ${plan.text.daggerAlifPatterns.join('، ')}`);
    }
    if (plan.text?.ayahStartsWith?.length) {
        chips.push(`تبدأ بـ: ${plan.text.ayahStartsWith.join(' / ')}`);
    }
    if (plan.text?.ayahEndsWith?.length) {
        chips.push(`تنتهي بـ: ${plan.text.ayahEndsWith.join(' / ')}`);
    }
    if (plan.text?.ayahStartsWithLetters?.length) {
        chips.push(`تبدأ بحرف: ${plan.text.ayahStartsWithLetters.map(getArabicLetterLabel).join('، ')}`);
    }
    if (plan.text?.ayahEndsWithLetters?.length) {
        chips.push(`فاصلتها حرف: ${plan.text.ayahEndsWithLetters.map(getArabicLetterLabel).join('، ')}`);
    }
    if (plan.text?.repeatedWordInAyah) chips.push('كلمة متكررة في الآية');

    if (plan.numeric?.ayahNumbers?.length) {
        chips.push(`آية رقم: ${plan.numeric.ayahNumbers.join('، ')}`);
    }
    if (plan.numeric?.ayahNumberRange) {
        const { min, max } = plan.numeric.ayahNumberRange;
        chips.push(`أرقام الآيات ${min ?? 1}–${max ?? 286}`);
    }
    if (plan.numeric?.isFirstAyah) chips.push('أول آية في السورة');
    if (plan.numeric?.isLastAyahInSurah) chips.push('آخر آية في السورة');
    if (plan.numeric?.wordCount) {
        const { min, max } = plan.numeric.wordCount;
        chips.push(min === max ? `${min} كلمات` : `كلمات: ${min ?? 1}–${max ?? '∞'}`);
    }
    if (plan.numeric?.letterCount) {
        const { min, max } = plan.numeric.letterCount;
        chips.push(min === max ? `${min} حرفاً` : `حروف: ${min ?? 1}–${max ?? '∞'}`);
    }
    if (plan.numeric?.letterOccurrences?.length) {
        for (const lo of plan.numeric.letterOccurrences) {
            const label = getArabicLetterLabel(lo.letter);
            if (lo.min !== undefined && lo.max !== undefined && lo.min === lo.max) {
                chips.push(`حرف ${label} = ${lo.min}`);
            } else if (lo.min !== undefined && lo.max !== undefined) {
                chips.push(`حرف ${label}: ${lo.min}–${lo.max}`);
            } else if (lo.min !== undefined) {
                chips.push(`حرف ${label} ≥ ${lo.min}`);
            } else if (lo.max !== undefined) {
                chips.push(`حرف ${label} ≤ ${lo.max}`);
            }
        }
    }
    if (plan.numeric?.mustContainLetters?.length) {
        chips.push(`يحتوي حرف: ${plan.numeric.mustContainLetters.map(getArabicLetterLabel).join('، ')}`);
    }
    if (plan.numeric?.absentLetters?.length) {
        chips.push(`بدون حرف: ${plan.numeric.absentLetters.map(getArabicLetterLabel).join('، ')}`);
    }
    if (plan.numeric?.containsAllAlphabet) chips.push('تجمع كل حروف الهجاء');
    if (plan.numeric?.digitSum !== undefined) chips.push(`مجموع رقم الآية = ${plan.numeric.digitSum}`);
    if (plan.numeric?.jummal) {
        chips.push(`جُمّل ${plan.numeric.jummal.method === 'western' ? 'مغربي' : 'مشرقي'}: ${plan.numeric.jummal.target}`);
    }

    if (plan.sort === 'longest_words' || plan.sort === 'longest_letters') {
        chips.push(plan.limit ? `أطول ${plan.limit} آيات` : 'الأطول أولاً');
    } else if (plan.sort === 'shortest_words' || plan.sort === 'shortest_letters') {
        chips.push(plan.limit ? `أقصر ${plan.limit} آيات` : 'الأقصر أولاً');
    } else if (plan.limit) {
        chips.push(`أول ${plan.limit} نتيجة`);
    }

    return chips;
}

// --- Deterministic Executor over Local Quran Datasets ---

export async function executeQuranQueryPlan(
    plan: QuranQueryPlan,
    datasets: {
        simpleCleanData: SurahData[];
        uthmaniData?: SurahData[];
    }
): Promise<AiQueryExecutionResult> {
    const simpleSurahs = datasets.simpleCleanData || [];
    const uthmaniSurahs = datasets.uthmaniData && datasets.uthmaniData.length > 0 ? datasets.uthmaniData : simpleSurahs;

    // Build quick lookup from (surah:ayah) -> Uthmani Ayah text + Simple Ayah enriched with surah metadata
    const uthmaniByKey = new Map<string, Ayah>();
    for (const s of uthmaniSurahs) {
        const meta = SURAH_META_BY_NUM.get(s.number);
        const surahRef = {
            number: s.number,
            name: s.name,
            englishName: s.englishName,
            englishNameTranslation: s.englishNameTranslation || meta?.englishNameTranslation || '',
            revelationType: s.revelationType,
            numberOfAyahs: s.ayahs.length,
        };
        for (const a of s.ayahs) {
            uthmaniByKey.set(`${s.number}:${a.numberInSurah}`, {
                ...a,
                surah: surahRef,
            });
        }
    }

    const simpleAllAyahs: Ayah[] = [];
    const simpleByKey = new Map<string, Ayah>();
    for (const s of simpleSurahs) {
        const meta = SURAH_META_BY_NUM.get(s.number);
        const surahMeta = {
            number: s.number,
            name: s.name,
            englishName: s.englishName,
            englishNameTranslation: s.englishNameTranslation || meta?.englishNameTranslation || '',
            revelationType: s.revelationType,
            numberOfAyahs: s.ayahs.length,
        };
        for (const a of s.ayahs) {
            const enriched: Ayah = { ...a, surah: surahMeta };
            simpleAllAyahs.push(enriched);
            simpleByKey.set(`${s.number}:${a.numberInSurah}`, enriched);
        }
    }

    // Pre-resolve root word sets if root filters are present
    const wordSet = (plan.text?.roots?.length || plan.text?.excludeRoots?.length)
        ? getEditionWordSet(simpleSurahs)
        : null;

    const rootWordSets: Set<string>[] = [];
    if (plan.text?.roots?.length && wordSet) {
        for (const r of plan.text.roots) {
            const matched = findWordsByRoot(r, wordSet);
            rootWordSets.push(new Set(matched));
        }
    }

    const excludeRootWordSet = new Set<string>();
    if (plan.text?.excludeRoots?.length && wordSet) {
        for (const r of plan.text.excludeRoots) {
            for (const w of findWordsByRoot(r, wordSet)) {
                excludeRootWordSet.add(w);
            }
        }
    }

    // Pre-load Jummal engine only if jummal filter is requested
    const jummalEngine = plan.numeric?.jummal ? await loadJummalEngine() : null;

    // Pre-build scope sets
    const includeSurahSet = plan.scope?.surahs ? new Set(plan.scope.surahs) : null;
    const excludeSurahSet = plan.scope?.excludeSurahs ? new Set(plan.scope.excludeSurahs) : null;
    const muqattaatFormulaSet = plan.scope?.muqattaatFormulas
        ? new Set(plan.scope.muqattaatFormulas.map((f) => normalizeArabicText(f)))
        : null;
    const ayahNumberSet = plan.numeric?.ayahNumbers ? new Set(plan.numeric.ayahNumbers) : null;

    // Pre-parse dagger-alif patterns
    const daggerPatterns = (plan.text?.daggerAlifPatterns || [])
        .map((raw) => {
            const { query, positionMode } = parseWordPositionQuery(raw);
            return {
                norm: normalizeForDaggerAlifSearch(query),
                pos: positionMode,
            };
        })
        .filter((p) => p.norm.length > 0);

    // Pre-normalize ayahStartsWith / ayahEndsWith
    const startsWithNorms = (plan.text?.ayahStartsWith || []).map(normalizeArabicText).filter(Boolean);
    const endsWithNorms = (plan.text?.ayahEndsWith || []).map(normalizeArabicText).filter(Boolean);

    // Determine highlight letters (single or multiple)
    const highlightLetterSet = new Set<string>();
    for (const ch of plan.numeric?.mustContainLetters || []) highlightLetterSet.add(ch);
    for (const lo of plan.numeric?.letterOccurrences || []) {
        if (lo.min === undefined || lo.min >= 1) highlightLetterSet.add(lo.letter);
    }
    if (plan.highlightLetter) highlightLetterSet.add(plan.highlightLetter);
    const highlightLetters = Array.from(highlightLetterSet);
    const primaryHighlightLetter = highlightLetters.length === 1 ? highlightLetters[0] : plan.highlightLetter;

    const needsUthmaniScoring = Boolean(
        plan.numeric?.wordCount ||
            plan.numeric?.letterCount ||
            plan.numeric?.letterOccurrences?.length ||
            plan.numeric?.absentLetters?.length ||
            plan.numeric?.mustContainLetters?.length ||
            plan.numeric?.containsAllAlphabet ||
            plan.numeric?.jummal ||
            daggerPatterns.length > 0 ||
            plan.text?.ayahStartsWithLetters?.length ||
            plan.text?.ayahEndsWithLetters?.length ||
            plan.sort === 'longest_words' ||
            plan.sort === 'shortest_words' ||
            plan.sort === 'longest_letters' ||
            plan.sort === 'shortest_letters' ||
            plan.sort === 'most_target_letter' ||
            highlightLetters.length > 0
    );

    const passesScope = (ayah: Ayah): boolean => {
        const sNum = ayah.surah?.number || 0;
        const aNum = ayah.numberInSurah;
        const meta = SURAH_META_BY_NUM.get(sNum);
        const sc = plan.scope;
        if (!sc) return true;

        if (includeSurahSet && !includeSurahSet.has(sNum)) return false;
        if (excludeSurahSet && excludeSurahSet.has(sNum)) return false;
        if (sc.revelationType && meta?.revelationType !== sc.revelationType) return false;
        if (sc.muqattaatOnly && !SURAH_MUQATTAAT_MAP[sNum]) return false;
        if (muqattaatFormulaSet) {
            const f = SURAH_MUQATTAAT_MAP[sNum];
            if (!f || !muqattaatFormulaSet.has(normalizeArabicText(f))) return false;
        }
        if (sc.sajdahOnly && !SAJDAH_KEY_SET.has(`${sNum}:${aNum}`)) return false;
        if (sc.juzs && !sc.juzs.some((j) => isAyahInJuz(sNum, aNum, j))) return false;
        if (sc.hizbs && !sc.hizbs.some((h) => isAyahInHizb(sNum, aNum, h))) return false;
        if (sc.pageRange) {
            const p = ayah.page || 0;
            if (sc.pageRange.min !== undefined && p < sc.pageRange.min) return false;
            if (sc.pageRange.max !== undefined && p > sc.pageRange.max) return false;
        }
        if (sc.surahAyahCountRange && meta) {
            if (sc.surahAyahCountRange.min !== undefined && meta.numberOfAyahs < sc.surahAyahCountRange.min) return false;
            if (sc.surahAyahCountRange.max !== undefined && meta.numberOfAyahs > sc.surahAyahCountRange.max) return false;
        }
        return true;
    };

    const passesFilters = (ayah: Ayah): boolean => {
        if (!passesScope(ayah)) return false;

        const sNum = ayah.surah?.number || 0;
        const aNum = ayah.numberInSurah;
        const meta = SURAH_META_BY_NUM.get(sNum);
        const key = `${sNum}:${aNum}`;
        const uthmaniText = uthmaniByKey.get(key)?.text || ayah.text;

        // Numeric constraints (fast checks first)
        const nm = plan.numeric;
        if (nm) {
            if (ayahNumberSet && !ayahNumberSet.has(aNum)) return false;
            if (nm.ayahNumberRange) {
                if (nm.ayahNumberRange.min !== undefined && aNum < nm.ayahNumberRange.min) return false;
                if (nm.ayahNumberRange.max !== undefined && aNum > nm.ayahNumberRange.max) return false;
            }
            if (nm.isFirstAyah && aNum !== 1) return false;
            if (nm.isLastAyahInSurah && meta && aNum !== meta.numberOfAyahs) return false;
            if (nm.digitSum !== undefined && !matchesDigitSum(aNum, nm.digitSum)) return false;

            if (nm.wordCount) {
                const wc = getUthmaniCleanWords(uthmaniText).length;
                if (nm.wordCount.min !== undefined && wc < nm.wordCount.min) return false;
                if (nm.wordCount.max !== undefined && wc > nm.wordCount.max) return false;
            }
            if (nm.letterCount) {
                const lc = getUthmaniLetterCount(uthmaniText);
                if (nm.letterCount.min !== undefined && lc < nm.letterCount.min) return false;
                if (nm.letterCount.max !== undefined && lc > nm.letterCount.max) return false;
            }
            if (nm.letterOccurrences) {
                for (const lo of nm.letterOccurrences) {
                    const cnt = countLetterInUthmaniText(uthmaniText, lo.letter);
                    if (lo.min !== undefined && cnt < lo.min) return false;
                    if (lo.max !== undefined && cnt > lo.max) return false;
                }
            }
            if (nm.mustContainLetters) {
                for (const ch of nm.mustContainLetters) {
                    if (countLetterInUthmaniText(uthmaniText, ch) < 1) return false;
                }
            }
            if (nm.absentLetters) {
                for (const ch of nm.absentLetters) {
                    if (countLetterInUthmaniText(uthmaniText, ch) > 0) return false;
                }
            }
            if (nm.containsAllAlphabet && !containsAllArabicAlphabet(uthmaniText)) return false;

            if (nm.jummal && jummalEngine) {
                const method: JummalMethod = nm.jummal.method === 'western' ? 'western' : 'eastern';
                if (nm.jummal.scope === 'ayah') {
                    const val = jummalEngine.calculateAyahJummal(uthmaniText, method).total;
                    if (val !== nm.jummal.target) return false;
                } else {
                    const words = getUthmaniCleanWords(uthmaniText);
                    const matched = words.some((w) => jummalEngine.calculateWordJummal(w, method).total === nm.jummal!.target);
                    if (!matched) return false;
                }
            }
        }

        // Text constraints
        const tx = plan.text;
        if (tx) {
            const normText = normalizeArabicText(ayah.text);
            const normWords = normText.split(/\s+/).filter(Boolean);

            if (tx.mustInclude) {
                for (const c of tx.mustInclude) {
                    if (!matchesTermInAyah(normText, normWords, c)) return false;
                }
            }
            if (tx.anyOf && tx.anyOf.length > 0) {
                const matchedAny = tx.anyOf.some((c) => matchesTermInAyah(normText, normWords, c));
                if (!matchedAny) return false;
            }
            if (tx.mustExclude) {
                for (const c of tx.mustExclude) {
                    if (matchesTermInAyah(normText, normWords, c)) return false;
                }
            }
            if (rootWordSets.length > 0) {
                const mode = tx.rootsMatchMode === 'all' ? 'all' : 'any';
                if (mode === 'all') {
                    for (const rSet of rootWordSets) {
                        if (!normWords.some((w) => rSet.has(w))) return false;
                    }
                } else {
                    const anyRootMatched = rootWordSets.some((rSet) => normWords.some((w) => rSet.has(w)));
                    if (!anyRootMatched) return false;
                }
            }
            if (excludeRootWordSet.size > 0) {
                if (normWords.some((w) => excludeRootWordSet.has(w))) return false;
            }
            if (startsWithNorms.length > 0) {
                if (!startsWithNorms.some((prefix) => normText.startsWith(prefix))) return false;
            }
            if (endsWithNorms.length > 0) {
                if (!endsWithNorms.some((suffix) => normText.endsWith(suffix))) return false;
            }
            if (tx.ayahStartsWithLetters?.length) {
                const cleanUth = stripForUthmaniLetterCount(uthmaniText).replace(/\s+/g, '');
                const firstChar = cleanUth ? normalizeUthmaniLetter(cleanUth[0]) : null;
                if (!firstChar || !tx.ayahStartsWithLetters.includes(firstChar)) return false;
            }
            if (tx.ayahEndsWithLetters?.length) {
                const cleanUth = stripForUthmaniLetterCount(uthmaniText).replace(/\s+/g, '');
                const lastChar = cleanUth ? normalizeUthmaniLetter(cleanUth[cleanUth.length - 1]) : null;
                if (!lastChar || !tx.ayahEndsWithLetters.includes(lastChar)) return false;
            }
            if (tx.repeatedWordInAyah && !hasRepeatedWord(normWords)) {
                return false;
            }
            if (daggerPatterns.length > 0) {
                const uthDaggerWords = normalizeForDaggerAlifSearch(uthmaniText).split(/\s+/).filter(Boolean);
                for (const pat of daggerPatterns) {
                    const found = uthDaggerWords.some((w) => matchesWordByPosition(w, pat.norm, pat.pos));
                    if (!found) return false;
                }
            }
        }

        return true;
    };

    // Execute according to mode (filter / semantic / hybrid)
    const verifiedSemanticKeys = new Set<string>();
    const semanticAyahs: Ayah[] = [];
    if ((plan.mode === 'semantic' || plan.mode === 'hybrid') && plan.semantic?.ayahRefs?.length) {
        for (const ref of plan.semantic.ayahRefs) {
            const found = simpleByKey.get(ref);
            if (found && passesScope(found)) {
                verifiedSemanticKeys.add(ref);
                semanticAyahs.push(found);
            }
        }
    }

    let matchedAyahs: Ayah[] = [];
    const hasFilterCriteria = hasAnyActiveFilter(plan);

    if (plan.mode === 'semantic') {
        matchedAyahs = semanticAyahs;
    } else if (plan.mode === 'hybrid') {
        const filterMatches = hasFilterCriteria ? simpleAllAyahs.filter(passesFilters) : [];
        if (plan.semantic?.combineWithFilters === 'intersect' && semanticAyahs.length > 0 && filterMatches.length > 0) {
            matchedAyahs = filterMatches.filter((a) => verifiedSemanticKeys.has(`${a.surah?.number}:${a.numberInSurah}`));
        } else {
            // Union: put verified semantic picks first (preserving relevance order) then remaining filter matches
            const seenNums = new Set<number>();
            for (const a of semanticAyahs) {
                if (!seenNums.has(a.number)) {
                    seenNums.add(a.number);
                    matchedAyahs.push(a);
                }
            }
            for (const a of filterMatches) {
                if (!seenNums.has(a.number)) {
                    seenNums.add(a.number);
                    matchedAyahs.push(a);
                }
            }
        }
    } else if (plan.mode === 'filter') {
        matchedAyahs = simpleAllAyahs.filter(passesFilters);
    }

    // Compute per-ayah target letter counts if highlighting or sorting by letter
    let letterCountsByAyah: Map<number, number> | undefined;
    let totalLetterOccurrences: number | undefined;
    let letterTotals: Array<{ letter: string; total: number }> | undefined;
    if (highlightLetters.length > 0) {
        letterCountsByAyah = new Map<number, number>();
        totalLetterOccurrences = 0;
        const perLetterSums = new Map<string, number>();
        for (const ch of highlightLetters) perLetterSums.set(ch, 0);

        for (const a of matchedAyahs) {
            const key = `${a.surah?.number}:${a.numberInSurah}`;
            const uthText = uthmaniByKey.get(key)?.text || a.text;
            let ayahTotal = 0;
            for (const ch of highlightLetters) {
                const cnt = countLetterInUthmaniText(uthText, ch);
                ayahTotal += cnt;
                perLetterSums.set(ch, (perLetterSums.get(ch) || 0) + cnt);
            }
            letterCountsByAyah.set(a.number, ayahTotal);
            totalLetterOccurrences += ayahTotal;
        }
        letterTotals = highlightLetters.map((ch) => ({ letter: ch, total: perLetterSums.get(ch) || 0 }));
    }

    // Sorting
    const sortMode = plan.sort || 'mushaf';
    if (sortMode !== 'mushaf' && matchedAyahs.length > 1) {
        const metricCache = new Map<number, number>();
        const getMetric = (a: Ayah): number => {
            const cached = metricCache.get(a.number);
            if (cached !== undefined) return cached;
            const key = `${a.surah?.number}:${a.numberInSurah}`;
            const uthText = uthmaniByKey.get(key)?.text || a.text;
            let val = a.number;
            if (sortMode === 'longest_words' || sortMode === 'shortest_words') {
                val = getUthmaniCleanWords(uthText).length;
            } else if (sortMode === 'longest_letters' || sortMode === 'shortest_letters') {
                val = getUthmaniLetterCount(uthText);
            } else if (sortMode === 'most_target_letter' && (primaryHighlightLetter || highlightLetters.length > 0)) {
                val =
                    letterCountsByAyah?.get(a.number) ??
                    countLetterInUthmaniText(uthText, primaryHighlightLetter || highlightLetters[0]);
            } else if (sortMode === 'ayah_number_asc' || sortMode === 'ayah_number_desc') {
                val = a.numberInSurah;
            }
            metricCache.set(a.number, val);
            return val;
        };

        matchedAyahs = [...matchedAyahs].sort((a, b) => {
            const ma = getMetric(a);
            const mb = getMetric(b);
            if (ma !== mb) {
                if (
                    sortMode === 'longest_words' ||
                    sortMode === 'longest_letters' ||
                    sortMode === 'most_target_letter' ||
                    sortMode === 'ayah_number_desc'
                ) {
                    return mb - ma;
                }
                return ma - mb;
            }
            return a.number - b.number;
        });
    }

    // Apply limit
    if (plan.limit && matchedAyahs.length > plan.limit) {
        matchedAyahs = matchedAyahs.slice(0, plan.limit);
        if (highlightLetters.length > 0) {
            const perLetterSums = new Map<string, number>();
            for (const ch of highlightLetters) perLetterSums.set(ch, 0);
            let recomputedTotal = 0;
            for (const a of matchedAyahs) {
                const key = `${a.surah?.number}:${a.numberInSurah}`;
                const uthText = uthmaniByKey.get(key)?.text || a.text;
                for (const ch of highlightLetters) {
                    const cnt = countLetterInUthmaniText(uthText, ch);
                    perLetterSums.set(ch, (perLetterSums.get(ch) || 0) + cnt);
                    recomputedTotal += cnt;
                }
            }
            totalLetterOccurrences = recomputedTotal;
            letterTotals = highlightLetters.map((ch) => ({ letter: ch, total: perLetterSums.get(ch) || 0 }));
        }
    }

    // Derive highlight terms for SearchResultItem
    const derivedHighlights = new Set<string>();
    for (const t of plan.highlightTerms || []) derivedHighlights.add(t);
    for (const c of plan.text?.mustInclude || []) derivedHighlights.add(c.term);
    for (const c of plan.text?.anyOf || []) derivedHighlights.add(c.term);
    for (const s of plan.text?.ayahStartsWith || []) derivedHighlights.add(s);
    for (const e of plan.text?.ayahEndsWith || []) derivedHighlights.add(e);
    for (const d of plan.text?.daggerAlifPatterns || []) derivedHighlights.add(d);

    return {
        plan,
        results: matchedAyahs,
        highlightTerms: Array.from(derivedHighlights).slice(0, 15),
        highlightLetter: primaryHighlightLetter,
        highlightLetters: highlightLetters.length > 0 ? highlightLetters : undefined,
        letterCountsByAyah,
        totalLetterOccurrences,
        letterTotals,
        isSemantic: plan.mode === 'semantic' || plan.mode === 'hybrid',
        verifiedSemanticRefsCount: verifiedSemanticKeys.size,
        filterChips: describeQueryPlanFilters(plan),
        searchEdition: needsUthmaniScoring ? 'quran-uthmani-quran-academy' : 'quran-simple-clean',
    };
}
