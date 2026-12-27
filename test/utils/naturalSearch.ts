import { QURAN_INDEX } from '../quranIndex';
import { JUZ_INDEX } from '../quranPartitions';
import type { Ayah, SurahData } from '../types';
import { normalizeArabicText, normalizeDigits } from './text';

export interface LetterDefinition {
    char: string;
    label: string;
    aliases: string[];
}

export const ARABIC_LETTERS_LIST: LetterDefinition[] = [
    { char: 'ا', label: 'الألف', aliases: ['ا', 'أ', 'إ', 'آ', 'ٱ', 'ء', 'الف', 'ألف', 'إلف', 'همزه', 'همزة'] },
    { char: 'ب', label: 'الباء', aliases: ['ب', 'باء', 'با'] },
    { char: 'ت', label: 'التاء', aliases: ['ت', 'تاء', 'تا'] },
    { char: 'ث', label: 'الثاء', aliases: ['ث', 'ثاء', 'ثا'] },
    { char: 'ج', label: 'الجيم', aliases: ['ج', 'جيم'] },
    { char: 'ح', label: 'الحاء', aliases: ['ح', 'حاء', 'حا'] },
    { char: 'خ', label: 'الخاء', aliases: ['خ', 'خاء', 'خا'] },
    { char: 'د', label: 'الدال', aliases: ['د', 'دال'] },
    { char: 'ذ', label: 'الذال', aliases: ['ذ', 'ذال'] },
    { char: 'ر', label: 'الراء', aliases: ['ر', 'راء', 'را'] },
    { char: 'ز', label: 'الزاي', aliases: ['ز', 'زاي', 'زين', 'زا'] },
    { char: 'س', label: 'السين', aliases: ['س', 'سين'] },
    { char: 'ش', label: 'الشين', aliases: ['ش', 'شين'] },
    { char: 'ص', label: 'الصاد', aliases: ['ص', 'صاد'] },
    { char: 'ض', label: 'الضاد', aliases: ['ض', 'ضاد'] },
    { char: 'ط', label: 'الطاء', aliases: ['ط', 'طاء', 'طا'] },
    { char: 'ظ', label: 'الظاء', aliases: ['ظ', 'ظاء', 'ظا'] },
    { char: 'ع', label: 'العين', aliases: ['ع', 'عين'] },
    { char: 'غ', label: 'الغين', aliases: ['غ', 'غين'] },
    { char: 'ف', label: 'الفاء', aliases: ['ف', 'فاء', 'فا'] },
    { char: 'ق', label: 'القاف', aliases: ['ق', 'قاف'] },
    { char: 'ك', label: 'الكاف', aliases: ['ك', 'ک', 'كاف'] },
    { char: 'ل', label: 'اللام', aliases: ['ل', 'لام'] },
    { char: 'م', label: 'الميم', aliases: ['م', 'ميم'] },
    { char: 'ن', label: 'النون', aliases: ['ن', 'نون'] },
    { char: 'ه', label: 'الهاء', aliases: ['ه', 'ة', 'هاء', 'ها', 'تاء مربوطه', 'تاء مربوطة'] },
    { char: 'و', label: 'الواو', aliases: ['و', 'ؤ', 'واو'] },
    { char: 'ي', label: 'الياء', aliases: ['ي', 'ى', 'ئ', 'ی', 'ياء', 'يا', 'الف مقصوره', 'الف مقصورة'] },
];

const LETTER_ALIAS_MAP = new Map<string, { char: string; label: string }>();
const LETTER_LABEL_MAP = new Map<string, string>();

const normalizeKey = (s: string): string =>
    normalizeArabicText(normalizeDigits(s))
        .replace(/[^\u0600-\u06FF0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

for (const def of ARABIC_LETTERS_LIST) {
    LETTER_LABEL_MAP.set(def.char, def.label);
    LETTER_ALIAS_MAP.set(def.char, { char: def.char, label: def.label });
    LETTER_ALIAS_MAP.set(normalizeKey(def.label), { char: def.char, label: def.label });
    for (const alias of def.aliases) {
        const cleanAlias = normalizeKey(alias);
        if (cleanAlias) {
            LETTER_ALIAS_MAP.set(cleanAlias, { char: def.char, label: def.label });
            if (!cleanAlias.startsWith('ال') && cleanAlias.length >= 2) {
                LETTER_ALIAS_MAP.set(`ال${cleanAlias}`, { char: def.char, label: def.label });
            }
        }
    }
}

export const BASE_ARABIC_LETTER_SET = new Set(ARABIC_LETTERS_LIST.map((l) => l.char));

export function getArabicLetterLabel(normalizedChar: string): string {
    return LETTER_LABEL_MAP.get(normalizedChar) || normalizedChar;
}

export function resolveArabicLetterName(input: string): { char: string; label: string } | null {
    const raw = (input || '').trim();
    if (!raw) return null;
    const direct = LETTER_ALIAS_MAP.get(raw);
    if (direct) return direct;
    const key = normalizeKey(raw);
    if (!key) return null;
    const matched = LETTER_ALIAS_MAP.get(key);
    if (matched) return matched;
    const withoutAl = key.replace(/^ال/, '');
    if (withoutAl && LETTER_ALIAS_MAP.has(withoutAl)) {
        return LETTER_ALIAS_MAP.get(withoutAl)!;
    }
    return null;
}

/**
 * Mirrors utils/jummalEngine.ts normalizeCharForJummal 1:1
 */
export function normalizeUthmaniLetter(ch: string): string | null {
    if (!ch) return null;
    if ('اأإآٱءٲٳٵ'.includes(ch)) return 'ا';
    if (ch === 'ؤ') return 'و';
    if (ch === 'ئ' || ch === 'ی' || ch === 'ى') return 'ي';
    if (ch === 'ة' || ch === 'ۃ' || ch === 'ۀ') return 'ه';
    if (ch === 'ک') return 'ك';
    if (BASE_ARABIC_LETTER_SET.has(ch)) return ch;
    return null;
}

/**
 * Mirrors utils/jummalEngine.ts stripForUthmaniJummal 1:1
 */
export function stripForUthmaniLetterCount(rawText: string): string {
    if (!rawText) return '';
    return String(rawText)
        .replace(/<[^>]*>/g, '')
        .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF\u200A\u2060\u200B\u0640]/g, '')
        .replace(/[۝۞۩*٭★☆✪✦✧𖣔܍֍«»﴿﴾\(\)\[\]"'0-9٠-٩۰-۹]/g, '')
        .trim();
}

export function countLetterInUthmaniText(rawText: string, targetNormalizedLetter: string): number {
    const clean = stripForUthmaniLetterCount(rawText);
    if (!clean || !targetNormalizedLetter) return 0;
    let count = 0;
    for (let i = 0; i < clean.length; i++) {
        if (normalizeUthmaniLetter(clean[i]) === targetNormalizedLetter) {
            count += 1;
        }
    }
    return count;
}

// --- Juz mapping & boundaries ---

const JUZ_DISPLAY_NAMES: Record<number, string> = {
    1: 'الم',
    2: 'سيقول',
    3: 'تلك الرسل',
    4: 'لن تنالوا',
    5: 'والمحصنات',
    6: 'لا يحب الله',
    7: 'وإذا سمعوا',
    8: 'ولو أننا',
    9: 'قال الملأ',
    10: 'واعلموا',
    11: 'يعتذرون',
    12: 'وما من دابة',
    13: 'وما أبرئ',
    14: 'ربما',
    15: 'سبحان الذي',
    16: 'قال ألم',
    17: 'اقترب للناس',
    18: 'قد أفلح',
    19: 'وقال الذين',
    20: 'أمن خلق',
    21: 'اتل ما أوحي',
    22: 'ومن يقنت',
    23: 'وما لي',
    24: 'فمن أظلم',
    25: 'إليه يرد',
    26: 'حم',
    27: 'قال فما خطبكم',
    28: 'قد سمع',
    29: 'تبارك',
    30: 'عم',
};

const JUZ_ALIAS_ENTRIES: Array<[string, number]> = [
    ['الم', 1], ['الاول', 1], ['اول', 1], ['واحد', 1],
    ['سيقول', 2], ['الثاني', 2], ['ثاني', 2],
    ['تلك الرسل', 3], ['الثالث', 3], ['ثالث', 3],
    ['لن تنالوا', 4], ['الرابع', 4], ['رابع', 4],
    ['والمحصنات', 5], ['المحصنات', 5], ['الخامس', 5], ['خامس', 5],
    ['لا يحب الله', 6], ['السادس', 6], ['سادس', 6],
    ['واذا سمعوا', 7], ['السابع', 7], ['سابع', 7],
    ['ولو اننا', 8], ['الثامن', 8], ['ثامن', 8],
    ['قال الملا', 9], ['التاسع', 9], ['تاسع', 9],
    ['واعلموا', 10], ['العاشر', 10], ['عاشر', 10],
    ['يعتذرون', 11], ['الحادي عشر', 11],
    ['وما من دابه', 12], ['الثاني عشر', 12],
    ['وما ابرئ', 13], ['الثالث عشر', 13],
    ['ربما', 14], ['الرابع عشر', 14],
    ['سبحان الذي', 15], ['سبحان', 15], ['الخامس عشر', 15],
    ['قال الم', 16], ['السادس عشر', 16],
    ['اقترب للناس', 17], ['اقترب', 17], ['السابع عشر', 17],
    ['قد افلح', 18], ['الثامن عشر', 18],
    ['وقال الذين', 19], ['التاسع عشر', 19],
    ['امن خلق', 20], ['العشرون', 20], ['العشرين', 20],
    ['اتل ما اوحي', 21], ['الحادي والعشرون', 21], ['الحادي والعشرين', 21],
    ['ومن يقنت', 22], ['الثاني والعشرون', 22], ['الثاني والعشرين', 22],
    ['وما لي', 23], ['ومالي', 23], ['الثالث والعشرون', 23], ['الثالث والعشرين', 23],
    ['فمن اظلم', 24], ['الرابع والعشرون', 24], ['الرابع والعشرين', 24],
    ['اليه يرد', 25], ['الخامس والعشرون', 25], ['الخامس والعشرين', 25],
    ['الاحقاف', 26], ['حم', 26], ['السادس والعشرون', 26], ['السادس والعشرين', 26],
    ['الذاريات', 27], ['قال فما خطبكم', 27], ['السابع والعشرون', 27], ['السابع والعشرين', 27],
    ['قد سمع', 28], ['المجادله', 28], ['الثامن والعشرون', 28], ['الثامن والعشرين', 28],
    ['تبارك', 29], ['الملك', 29], ['التاسع والعشرون', 29], ['التاسع والعشرين', 29],
    ['عم', 30], ['الاخير', 30], ['النبا', 30], ['الثلاثون', 30], ['الثلاثين', 30],
];

const JUZ_ALIAS_MAP = new Map<string, number>();
for (const [alias, num] of JUZ_ALIAS_ENTRIES) {
    JUZ_ALIAS_MAP.set(normalizeKey(alias), num);
}

export function getJuzBounds(juzNumber: number): {
    startSurah: number;
    startAyah: number;
    endSurah: number;
    endAyah: number;
} | null {
    const idx = JUZ_INDEX.findIndex((j) => j.number === juzNumber);
    if (idx === -1) return null;
    const current = JUZ_INDEX[idx];
    const next = JUZ_INDEX[idx + 1];
    if (!next) {
        return {
            startSurah: current.startSurah,
            startAyah: current.startAyah,
            endSurah: 114,
            endAyah: 6,
        };
    }
    let endSurah = next.startSurah;
    let endAyah = next.startAyah - 1;
    if (endAyah < 1) {
        endSurah -= 1;
        const prevMeta = QURAN_INDEX.find((s) => s.number === endSurah);
        endAyah = prevMeta ? prevMeta.numberOfAyahs : 999;
    }
    return {
        startSurah: current.startSurah,
        startAyah: current.startAyah,
        endSurah,
        endAyah,
    };
}

export function isAyahInJuz(surahNumber: number, numberInSurah: number, juzNumber: number): boolean {
    const bounds = getJuzBounds(juzNumber);
    if (!bounds) return false;
    const pos = surahNumber * 1000 + numberInSurah;
    const startPos = bounds.startSurah * 1000 + bounds.startAyah;
    const endPos = bounds.endSurah * 1000 + bounds.endAyah;
    return pos >= startPos && pos <= endPos;
}

export function getJuzDisplayName(juzNumber: number): string {
    if (juzNumber === 30) return 'جزء عمّ (30)';
    if (juzNumber === 29) return 'جزء تبارك (29)';
    if (juzNumber === 28) return 'جزء قد سمع (28)';
    const hint = JUZ_DISPLAY_NAMES[juzNumber];
    return hint ? `الجزء ${juzNumber} (${hint})` : `الجزء ${juzNumber}`;
}

export function resolveJuzName(input: string): number | null {
    const key = normalizeKey(input);
    if (!key) return null;
    if (/^\d{1,2}$/.test(key)) {
        const n = parseInt(key, 10);
        return n >= 1 && n <= 30 ? n : null;
    }
    return JUZ_ALIAS_MAP.get(key) || null;
}

// --- Surah mapping ---

const SURAH_ALIAS_MAP = new Map<string, number>();
const SURAH_DISPLAY_MAP = new Map<number, string>();

for (const surah of QURAN_INDEX) {
    const cleanFull = String(surah.name).replace(/^سُورَةُ\s*/, '').trim();
    const displayNoDiacritics = cleanFull.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '');
    SURAH_DISPLAY_MAP.set(surah.number, `سورة ${displayNoDiacritics}`);

    const normWithAl = normalizeKey(cleanFull);
    if (normWithAl) SURAH_ALIAS_MAP.set(normWithAl, surah.number);
    const normWithoutAl = normWithAl.replace(/^ال/, '');
    if (normWithoutAl) SURAH_ALIAS_MAP.set(normWithoutAl, surah.number);
}

// Extra common surah aliases
const EXTRA_SURAH_ALIASES: Array<[string, number]> = [
    ['بني اسرائيل', 17],
    ['المومن', 40],
    ['غافر', 40],
    ['حم السجده', 41],
    ['القتال', 47],
    ['تبارك', 67],
    ['عم', 78],
    ['قل هو الله احد', 112],
    ['براءه', 9],
    ['ال عمران', 3],
    ['آل عمران', 3],
    ['المائده', 5],
    ['المايده', 5],
    ['الاسراء', 17],
    ['المؤمنون', 23],
    ['المومنون', 23],
];
for (const [alias, num] of EXTRA_SURAH_ALIASES) {
    const k = normalizeKey(alias);
    if (k && !SURAH_ALIAS_MAP.has(k)) SURAH_ALIAS_MAP.set(k, num);
}

export function getSurahDisplayName(surahNumber: number): string {
    return SURAH_DISPLAY_MAP.get(surahNumber) || `سورة ${surahNumber}`;
}

export function resolveSurahName(input: string, allowSingleCharSurah = false): number | null {
    const key = normalizeKey(input).replace(/^(سوره|سورة)\s+/, '').trim();
    if (!key) return null;
    if (!allowSingleCharSurah && key.length === 1) return null;
    const direct = SURAH_ALIAS_MAP.get(key);
    if (direct) return direct;
    const withoutAl = key.replace(/^ال/, '');
    if (withoutAl && (allowSingleCharSurah || withoutAl.length > 1) && SURAH_ALIAS_MAP.has(withoutAl)) {
        return SURAH_ALIAS_MAP.get(withoutAl)!;
    }
    return null;
}

// Longest alias matching helpers for natural Arabic phrases
const SORTED_JUZ_ALIASES = Array.from(JUZ_ALIAS_MAP.keys()).sort((a, b) => b.length - a.length);
const SORTED_SURAH_ALIASES = Array.from(SURAH_ALIAS_MAP.keys()).sort((a, b) => b.length - a.length);

function extractLeadingSurah(text: string): { surahNumber: number; rest: string } | null {
    const clean = normalizeKey(text);
    const hasPrefix = /^(سوره|سورة)\s+/.test(clean);
    const withoutPrefix = clean.replace(/^(سوره|سورة)\s+/, '').trim();
    if (!withoutPrefix) return null;

    // Numeric surah with explicit prefix: "سورة 12 حرف الجيم"
    if (hasPrefix) {
        const numMatch = withoutPrefix.match(/^(\d{1,3})(?:\s+(.*))?$/);
        if (numMatch) {
            const num = parseInt(numMatch[1], 10);
            if (num >= 1 && num <= 114) {
                return { surahNumber: num, rest: (numMatch[2] || '').trim() };
            }
        }
    }

    for (const alias of SORTED_SURAH_ALIASES) {
        if (!hasPrefix && alias.length < 2) continue;
        if (withoutPrefix === alias) {
            return { surahNumber: SURAH_ALIAS_MAP.get(alias)!, rest: '' };
        }
        if (withoutPrefix.startsWith(`${alias} `)) {
            return {
                surahNumber: SURAH_ALIAS_MAP.get(alias)!,
                rest: withoutPrefix.slice(alias.length).trim(),
            };
        }
    }
    return null;
}

function extractLeadingJuz(text: string): { juzNumber: number; rest: string } | null {
    const clean = normalizeKey(text);
    const match = clean.match(/^(?:ال)?جزء\s+(.+)$/);
    if (!match) return null;
    const afterJuz = match[1].trim();
    if (!afterJuz) return null;

    // Numeric juz: "جزء 30 ..." or "الجزء 30 ..."
    const numMatch = afterJuz.match(/^(\d{1,2})(?:\s+(.*))?$/);
    if (numMatch) {
        const n = parseInt(numMatch[1], 10);
        if (n >= 1 && n <= 30) {
            return { juzNumber: n, rest: (numMatch[2] || '').trim() };
        }
    }

    for (const alias of SORTED_JUZ_ALIASES) {
        if (afterJuz === alias) {
            return { juzNumber: JUZ_ALIAS_MAP.get(alias)!, rest: '' };
        }
        if (afterJuz.startsWith(`${alias} `)) {
            return {
                juzNumber: JUZ_ALIAS_MAP.get(alias)!,
                rest: afterJuz.slice(alias.length).trim(),
            };
        }
    }
    return null;
}

function extractLetterPhrase(text: string): { char: string; label: string; remainder: string } | null {
    const clean = normalizeKey(text);
    // Patterns like:
    // "كم عدد حرف الجيم", "كم حرف ج", "عدد حروف الميم", "تكرار حرف الراء", "حرف الجيم"
    const m = clean.match(
        /^(?:كم\s+(?:عدد\s+)?|عدد\s+|تكرار\s+|احسب\s+|احصاء\s+|مرات\s+)?(?:ال)?حرف\s+(الالف المقصوره|الف مقصوره|تاء مربوطه|التاء المربوطه|\S+)(?:\s+(.*))?$/
    );
    if (!m) return null;
    const candidate = m[1];
    const resolved = resolveArabicLetterName(candidate);
    if (!resolved) return null;
    return { ...resolved, remainder: (m[2] || '').trim() };
}

function extractTrailingScope(text: string): {
    body: string;
    targetSurahNumber?: number;
    targetJuzNumber?: number;
} | null {
    const clean = normalizeKey(text);
    // "... في سورة يوسف" / "... من سورة يوسف" / "... داخل سورة يوسف" / "... بسورة يوسف"
    const surahMatch = clean.match(/^(.*?)\s+(?:في|من|داخل|ب)\s*(?:سوره|سورة)\s+(.+)$/);
    if (surahMatch) {
        const numDirect = /^\d{1,3}$/.test(surahMatch[2].trim()) ? parseInt(surahMatch[2].trim(), 10) : NaN;
        const sNum =
            !isNaN(numDirect) && numDirect >= 1 && numDirect <= 114
                ? numDirect
                : resolveSurahName(surahMatch[2].trim(), true);
        if (sNum) {
            return { body: surahMatch[1].trim(), targetSurahNumber: sNum };
        }
    }

    // "... في جزء عم" / "... في الجزء 30" / "... داخل جزء تبارك"
    const juzMatch = clean.match(/^(.*?)\s+(?:في|من|داخل)\s+(?:ال)?جزء\s+(.+)$/);
    if (juzMatch) {
        const jNum = resolveJuzName(juzMatch[2].trim());
        if (jNum) {
            return { body: juzMatch[1].trim(), targetJuzNumber: jNum };
        }
    }

    // "... في البقرة" / "... في يوسف" (only when matching an exact known surah name)
    const bareInMatch = clean.match(/^(.*?)\s+(?:في|من|داخل)\s+(.+)$/);
    if (bareInMatch) {
        const possibleScope = bareInMatch[2].trim();
        if (possibleScope !== 'القران' && possibleScope !== 'قران' && possibleScope !== 'المصحف') {
            const sNum = resolveSurahName(possibleScope, false);
            if (sNum) {
                return { body: bareInMatch[1].trim(), targetSurahNumber: sNum };
            }
        }
    }

    return null;
}

function stripQuranWholeScope(text: string): string {
    return normalizeKey(text)
        .replace(/\s+(?:في|من|داخل)\s+(?:القران(?:\s+الكريم)?|المصحف(?:\s+الشريف)?)$/, '')
        .trim();
}

export type NaturalSearchIntent =
    | {
          kind: 'letter_count';
          letter: string;
          letterLabel: string;
          targetSurahNumber?: number;
          targetJuzNumber?: number;
          targetAyahNumber?: number;
          rawQuery: string;
      }
    | {
          kind: 'navigate_ayah';
          surah: number;
          ayah: number;
      }
    | {
          kind: 'navigate_juz';
          juzNumber: number;
      }
    | {
          kind: 'root';
          query: string;
          targetSurahNumber?: number;
          targetJuzNumber?: number;
      }
    | {
          kind: 'text';
          query: string;
          targetSurahNumber?: number;
          targetJuzNumber?: number;
      };

/**
 * Parses natural Arabic Quran search expressions (without requiring special symbols).
 * Returns null if the query should fall back to standard or legacy numeric search.
 */
export function parseNaturalSearchQuery(rawQuery: string): NaturalSearchIntent | null {
    const trimmed = (rawQuery || '').trim();
    if (!trimmed) return null;

    // Leave explicit symbol-based legacy queries untouched
    if (trimmed.includes('@') || trimmed.includes("'") || trimmed.includes('^') || trimmed.includes('*')) {
        return null;
    }

    const norm = normalizeKey(trimmed);
    if (!norm) return null;

    // 1. Direct well-known ayah alias
    if (norm === 'ايه الكرسي' || norm === 'الكرسي') {
        return { kind: 'navigate_ayah', surah: 2, ayah: 255 };
    }

    // 2. Colon shortcut: "2:255" / "٢:٢٥٥"
    const colonMatch = normalizeDigits(trimmed).match(/^(\d{1,3})\s*[:：]\s*(\d{1,3})$/);
    if (colonMatch) {
        const s = parseInt(colonMatch[1], 10);
        const a = parseInt(colonMatch[2], 10);
        const meta = QURAN_INDEX.find((x) => x.number === s);
        if (meta && a >= 1 && a <= meta.numberOfAyahs) {
            return { kind: 'navigate_ayah', surah: s, ayah: a };
        }
    }

    // 3. "آية 255 من سورة البقرة" / "الآية 4 من يوسف"
    const ayahFirst = norm.match(/^(?:ال)?ايه\s+(\d{1,3})\s+(?:من|في)\s+(?:(?:سوره|سورة)\s+)?(.+)$/);
    if (ayahFirst) {
        const a = parseInt(ayahFirst[1], 10);
        const s = resolveSurahName(ayahFirst[2], true);
        if (s) {
            const meta = QURAN_INDEX.find((x) => x.number === s);
            if (meta && a >= 1 && a <= meta.numberOfAyahs) {
                return { kind: 'navigate_ayah', surah: s, ayah: a };
            }
        }
    }

    // 3b. Combined ayah number + letter count (e.g. "آية 11 حرف الجيم", "الآيات اللي رقمها 11 وفيها حرف الجيم", "حرف الجيم في الآيات رقم 11")
    const parseAyahNumberLetter = (input: string, extraJuz?: number, extraSurah?: number): NaturalSearchIntent | null => {
        // Order A: Ayah number first -> "الآيات اللي رقمها 11 وفيها حرف الجيم" / "آية 11 حرف الجيم" / "رقم 11 حرف ج"
        const ayahFirstLetter = input.match(
            /^(?:(?:كل|جميع)\s+)?(?:(?:ال)?(?:ايه|ايات)\s+(?:(?:اللي|التي)\s+)?(?:رقمها\s+|رقم\s+)?|رقم\s+(?:(?:ال)?(?:ايه|ايات)\s+)?)(\d{1,3})\s+(?:(?:و?(?:فيها|بها|تحتوي(?:\s+علي)?|تتضمن|تحوي|يوجد\s+(?:فيها|بها))|مع)\s+)?(.+)$/
        );
        if (ayahFirstLetter) {
            const ayahNum = parseInt(ayahFirstLetter[1], 10);
            const letterInfo = extractLetterPhrase(ayahFirstLetter[2]);
            if (ayahNum >= 1 && ayahNum <= 286 && letterInfo && !letterInfo.remainder) {
                return {
                    kind: 'letter_count',
                    letter: letterInfo.char,
                    letterLabel: letterInfo.label,
                    targetAyahNumber: ayahNum,
                    targetJuzNumber: extraJuz,
                    targetSurahNumber: extraSurah,
                    rawQuery: trimmed,
                };
            }
        }

        // Order B: Letter first -> "حرف الجيم في آية 11" / "كم حرف ج في الآيات اللي رقمها 11"
        const letterFirstAyah = input.match(
            /^(.*?)\s+(?:في|من|داخل)\s+(?:(?:كل|جميع)\s+)?(?:(?:ال)?(?:ايه|ايات)\s+(?:(?:اللي|التي)\s+)?(?:رقمها\s+|رقم\s+)?|رقم\s+(?:(?:ال)?(?:ايه|ايات)\s+)?)(\d{1,3})$/
        );
        if (letterFirstAyah) {
            const ayahNum = parseInt(letterFirstAyah[2], 10);
            const letterInfo = extractLetterPhrase(letterFirstAyah[1]);
            if (ayahNum >= 1 && ayahNum <= 286 && letterInfo && !letterInfo.remainder) {
                return {
                    kind: 'letter_count',
                    letter: letterInfo.char,
                    letterLabel: letterInfo.label,
                    targetAyahNumber: ayahNum,
                    targetJuzNumber: extraJuz,
                    targetSurahNumber: extraSurah,
                    rawQuery: trimmed,
                };
            }
        }

        return null;
    };

    const directAyahLetter = parseAyahNumberLetter(stripQuranWholeScope(norm));
    if (directAyahLetter) return directAyahLetter;

    // 4. Letter count with trailing scope: "حرف الجيم في سورة يوسف" / "كم حرف ج في يوسف" / "حرف الميم في جزء عم"
    const trailing = extractTrailingScope(norm);
    if (trailing) {
        const scopedAyahLetter = parseAyahNumberLetter(
            trailing.body,
            trailing.targetJuzNumber,
            trailing.targetSurahNumber
        );
        if (scopedAyahLetter) return scopedAyahLetter;

        const letterInfo = extractLetterPhrase(trailing.body);
        if (letterInfo && !letterInfo.remainder) {
            return {
                kind: 'letter_count',
                letter: letterInfo.char,
                letterLabel: letterInfo.label,
                targetSurahNumber: trailing.targetSurahNumber,
                targetJuzNumber: trailing.targetJuzNumber,
                rawQuery: trimmed,
            };
        }

        // Root search with trailing scope: "جذر رحم في سورة البقرة" / "جذر علم في جزء عم"
        const rootMatch = trailing.body.match(/^(?:من\s+)?(?:ال)?جذر\s+(.+)$/);
        if (rootMatch && rootMatch[1].trim()) {
            return {
                kind: 'root',
                query: rootMatch[1].trim(),
                targetSurahNumber: trailing.targetSurahNumber,
                targetJuzNumber: trailing.targetJuzNumber,
            };
        }

        // Scoped text search: "الصبر في سورة البقرة" / "الرحمة في جزء عم"
        if (trailing.body) {
            return {
                kind: 'text',
                query: trailing.body,
                targetSurahNumber: trailing.targetSurahNumber,
                targetJuzNumber: trailing.targetJuzNumber,
            };
        }
    }

    // 5. Whole-Quran letter count: "حرف الجيم" / "كم حرف ضاد في القرآن"
    const wholeScopeClean = stripQuranWholeScope(norm);
    const wholeLetter = extractLetterPhrase(wholeScopeClean);
    if (wholeLetter && !wholeLetter.remainder) {
        return {
            kind: 'letter_count',
            letter: wholeLetter.char,
            letterLabel: wholeLetter.label,
            rawQuery: trimmed,
        };
    }

    // 6. Leading Surah patterns:
    //    - "سورة يوسف حرف الجيم"
    //    - "سورة البقرة آية 255" / "البقرة آية 255" / "سورة يوسف 4"
    //    - "سورة البقرة جذر رحم"
    //    - "سورة الكهف موسى" (only with explicit "سورة" prefix so bare words like "محمد" stay normal searches!)
    const hasExplicitSurahPrefix = /^(سوره|سورة)\s+/.test(norm);
    const leadingSurah = extractLeadingSurah(norm);
    if (leadingSurah) {
        const { surahNumber, rest } = leadingSurah;

        // "سورة يوسف حرف الجيم" OR "يوسف حرف الجيم"
        if (rest) {
            const letterInSurah = extractLetterPhrase(rest);
            if (letterInSurah && !letterInSurah.remainder) {
                return {
                    kind: 'letter_count',
                    letter: letterInSurah.char,
                    letterLabel: letterInSurah.label,
                    targetSurahNumber: surahNumber,
                    rawQuery: trimmed,
                };
            }

            // "البقرة آية 255" / "سورة البقرة الآية 255"
            const ayahExplicit = rest.match(/^(?:ال)?ايه\s+(\d{1,3})$/);
            if (ayahExplicit) {
                const a = parseInt(ayahExplicit[1], 10);
                const meta = QURAN_INDEX.find((x) => x.number === surahNumber);
                if (meta && a >= 1 && a <= meta.numberOfAyahs) {
                    return { kind: 'navigate_ayah', surah: surahNumber, ayah: a };
                }
            }

            // "سورة يوسف 4" (explicit surah prefix or single trailing number)
            const ayahBare = rest.match(/^(\d{1,3})$/);
            if (ayahBare && hasExplicitSurahPrefix) {
                const a = parseInt(ayahBare[1], 10);
                const meta = QURAN_INDEX.find((x) => x.number === surahNumber);
                if (meta && a >= 1 && a <= meta.numberOfAyahs) {
                    return { kind: 'navigate_ayah', surah: surahNumber, ayah: a };
                }
            }

            // "سورة البقرة جذر رحم"
            const rootInSurah = rest.match(/^(?:من\s+)?(?:ال)?جذر\s+(.+)$/);
            if (rootInSurah && rootInSurah[1].trim()) {
                return {
                    kind: 'root',
                    query: rootInSurah[1].trim(),
                    targetSurahNumber: surahNumber,
                };
            }

            // "سورة الكهف موسى" (require explicit "سورة" prefix to avoid hijack of phrases like "يوسف الصديق" or "نور السماوات")
            if (hasExplicitSurahPrefix) {
                return {
                    kind: 'text',
                    query: rest,
                    targetSurahNumber: surahNumber,
                };
            }
        }
    }

    // 7. Leading Juz patterns:
    //    - "جزء عم" / "الجزء 30" -> navigate_juz
    //    - "جزء عم حرف الراء" -> letter_count in juz
    //    - "جزء عم جذر رحم" -> root in juz
    //    - "جزء تبارك الملك" -> text in juz
    const leadingJuz = extractLeadingJuz(norm);
    if (leadingJuz) {
        const { juzNumber, rest } = leadingJuz;
        if (!rest) {
            return { kind: 'navigate_juz', juzNumber };
        }
        const letterInJuz = extractLetterPhrase(rest);
        if (letterInJuz && !letterInJuz.remainder) {
            return {
                kind: 'letter_count',
                letter: letterInJuz.char,
                letterLabel: letterInJuz.label,
                targetJuzNumber: juzNumber,
                rawQuery: trimmed,
            };
        }
        const rootInJuz = rest.match(/^(?:من\s+)?(?:ال)?جذر\s+(.+)$/);
        if (rootInJuz && rootInJuz[1].trim()) {
            return {
                kind: 'root',
                query: rootInJuz[1].trim(),
                targetJuzNumber: juzNumber,
            };
        }
        return {
            kind: 'text',
            query: rest,
            targetJuzNumber: juzNumber,
        };
    }

    // 8. Standalone root search: "جذر رحم"
    const bareRoot = norm.match(/^(?:من\s+)?(?:ال)?جذر\s+(.+)$/);
    if (bareRoot && bareRoot[1].trim()) {
        return {
            kind: 'root',
            query: bareRoot[1].trim(),
        };
    }

    return null;
}

// --- Uthmani Letter Count computation ---

export interface LetterCountStats {
    letter: string;
    letterLabel: string;
    totalOccurrences: number;
    matchingAyahCount: number;
    totalScopeAyahs: number;
    scopeLabel: string;
    targetSurahNumber?: number;
    targetJuzNumber?: number;
    targetAyahNumber?: number;
    matchingAyahs: Ayah[];
    ayahOccurrences: Map<number, number>;
}

export function computeLetterCountStats(
    editionData: SurahData[] | undefined,
    targetLetter: string,
    scope?: { targetSurahNumber?: number; targetJuzNumber?: number; targetAyahNumber?: number }
): LetterCountStats {
    const normalizedTarget = normalizeUthmaniLetter(targetLetter) || targetLetter;
    const letterLabel = getArabicLetterLabel(normalizedTarget);
    const targetSurahNumber = scope?.targetSurahNumber;
    const targetJuzNumber = scope?.targetJuzNumber;
    const targetAyahNumber = scope?.targetAyahNumber;

    const scopeParts: string[] = [];
    if (targetAyahNumber) scopeParts.push(`الآيات رقم ${targetAyahNumber}`);
    if (targetSurahNumber) scopeParts.push(getSurahDisplayName(targetSurahNumber));
    if (targetJuzNumber) scopeParts.push(getJuzDisplayName(targetJuzNumber));
    const scopeLabel = scopeParts.length > 0 ? scopeParts.join(' · ') : 'القرآن الكريم كاملاً';

    const matchingAyahs: Ayah[] = [];
    const ayahOccurrences = new Map<number, number>();
    let totalOccurrences = 0;
    let totalScopeAyahs = 0;

    if (editionData && editionData.length > 0) {
        for (let sIdx = 0; sIdx < editionData.length; sIdx++) {
            const surah = editionData[sIdx];
            if (targetSurahNumber && surah.number !== targetSurahNumber) continue;
            const ayahs = surah.ayahs;
            for (let aIdx = 0; aIdx < ayahs.length; aIdx++) {
                const a = ayahs[aIdx];
                if (targetAyahNumber && a.numberInSurah !== targetAyahNumber) continue;
                if (targetJuzNumber && !isAyahInJuz(surah.number, a.numberInSurah, targetJuzNumber)) {
                    continue;
                }
                totalScopeAyahs += 1;
                const occ = countLetterInUthmaniText(a.text || '', normalizedTarget);
                if (occ > 0) {
                    totalOccurrences += occ;
                    ayahOccurrences.set(a.number, occ);
                    matchingAyahs.push({
                        ...a,
                        surah: a.surah || {
                            number: surah.number,
                            name: surah.name,
                            englishName: surah.englishName,
                            englishNameTranslation: surah.englishNameTranslation,
                            revelationType: surah.revelationType,
                            numberOfAyahs: surah.ayahs.length,
                        },
                    });
                }
            }
        }
    }

    return {
        letter: normalizedTarget,
        letterLabel,
        totalOccurrences,
        matchingAyahCount: matchingAyahs.length,
        totalScopeAyahs,
        scopeLabel,
        targetSurahNumber,
        targetJuzNumber,
        targetAyahNumber,
        matchingAyahs,
        ayahOccurrences,
    };
}

// --- Shared Hints & Categorized Natural Examples (Zero special symbols) ---

export const ROTATING_SEARCH_HINTS: string[] = [
    'جرّب: سورة يوسف حرف الجيم',
    'جرّب: الرحمة في جزء عم',
    'جرّب: الصبر في سورة البقرة',
    'جرّب: البقرة آية 255',
    'جرّب: جذر رحم',
    'جرّب: 7 كلمات',
];

export interface SearchExampleItem {
    query: string;
    description: string;
}

export interface SearchExampleCategory {
    id: string;
    title: string;
    summary: string;
    examples: SearchExampleItem[];
}

export const NATURAL_SEARCH_CATEGORIES: SearchExampleCategory[] = [
    {
        id: 'letter-count',
        title: 'عدّ حرف حسب الرسم العثماني',
        summary: 'احسب تكرار أي حرف داخل سورة أو جزء أو في القرآن كاملاً مع إبراز مواضعه.',
        examples: [
            { query: 'سورة يوسف حرف الجيم', description: 'عدّ حرف الجيم في سورة يوسف كاملة' },
            { query: 'آية 11 حرف الجيم', description: 'كل الآيات رقم 11 التي تحتوي على حرف الجيم' },
            { query: 'حرف الميم في جزء عم', description: 'عدّ حرف الميم في آيات جزء عمّ' },
            { query: 'كم حرف ق في سورة ق', description: 'يعمل باسم الحرف أو بالحرف المفرد' },
            { query: 'حرف الضاد', description: 'إحصاء حرف الضاد في القرآن كاملاً' },
        ],
    },
    {
        id: 'surah-scope',
        title: 'البحث داخل سورة محددة',
        summary: 'اكتب الكلمة ثم اسم السورة أو ابدأ باسم السورة مباشرة.',
        examples: [
            { query: 'الصبر في سورة البقرة', description: 'كل آيات الصبر داخل سورة البقرة' },
            { query: 'سورة الكهف موسى', description: 'نفس النتيجة بصياغة مختصرة تبدأ بالسورة' },
            { query: 'الاستغفار في سورة نوح', description: 'تصفية سريعة داخل سورة واحدة' },
        ],
    },
    {
        id: 'juz-scope',
        title: 'البحث داخل جزء محدد',
        summary: 'ابحث باسم الجزء المشهور أو برقمه من 1 إلى 30.',
        examples: [
            { query: 'الرحمة في جزء عم', description: 'آيات الرحمة داخل الجزء الثلاثين' },
            { query: 'التقوى في الجزء 2', description: 'تصفية الآيات داخل الجزء الثاني' },
            { query: 'جزء تبارك الملك', description: 'بحث مختصر يبدأ باسم الجزء' },
        ],
    },
    {
        id: 'root',
        title: 'البحث بالجذر اللغوي',
        summary: 'اكتشف جميع الكلمات المشتقة من نفس الجذر الثلاثي.',
        examples: [
            { query: 'جذر رحم', description: 'الرحمن، الرحيم، رحمة، ارحمنا...' },
            { query: 'جذر علم في سورة البقرة', description: 'مشتقات الجذر داخل سورة محددة' },
            { query: 'جذر صبر في جزء عم', description: 'دمج الجذر مع نطاق الجزء' },
        ],
    },
    {
        id: 'navigate',
        title: 'الانتقال المباشر للسور والآيات والأجزاء',
        summary: 'انتقل فوراً إلى آية أو بداية جزء بدون خطوات إضافية.',
        examples: [
            { query: 'البقرة آية 255', description: 'الانتقال مباشرة إلى آية الكرسي' },
            { query: 'سورة يوسف 4', description: 'فتح الآية الرابعة من سورة يوسف' },
            { query: 'جزء عم', description: 'فتح بداية الجزء الثلاثين مباشرة' },
        ],
    },
    {
        id: 'numeric',
        title: 'البحث الرقمي والإحصائي',
        summary: 'ابحث بعدد الكلمات أو الحروف أو رقم الآية أو قيمة الجمّل.',
        examples: [
            { query: '7 كلمات', description: 'الآيات المكوّنة من 7 كلمات عثمانية' },
            { query: 'آية 114', description: 'كل الآيات التي تحمل الرقم 114' },
            { query: 'جمل 66', description: 'كلمات وآيات بقيمة الجُمّل 66' },
        ],
    },
];
