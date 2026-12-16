import type { JummalMethod, SurahData } from '../types';
import { normalizeArabicText, normalizeDigits, cleanAyahSearchQuery, getUthmaniToImlaeiMap } from './text';

/**
 * جدول حساب الجُمَّل الكبير المشرقي (الشرقي):
 * أبجد هوز حطي كلمن سعفص قرشت ثخذ ضظغ
 */
export const EASTERN_JUMMAL_MAP: Record<string, number> = {
    'ا': 1,
    'ب': 2,
    'ج': 3,
    'د': 4,
    'ه': 5,
    'و': 6,
    'ز': 7,
    'ح': 8,
    'ط': 9,
    'ي': 10,
    'ك': 20,
    'ل': 30,
    'م': 40,
    'ن': 50,
    'س': 60,
    'ع': 70,
    'ف': 80,
    'ص': 90,
    'ق': 100,
    'ر': 200,
    'ش': 300,
    'ت': 400,
    'ث': 500,
    'خ': 600,
    'ذ': 700,
    'ض': 800,
    'ظ': 900,
    'غ': 1000,
};

/**
 * جدول حساب الجُمَّل الكبير المغربي (الغربي):
 * أبجد هوز حطي كلمن صعفض قرست ثخذ ظغش
 * الاختلاف في 6 أحرف: (ص=60، ض=90، س=300، ظ=800، غ=900، ش=1000)
 */
export const WESTERN_JUMMAL_MAP: Record<string, number> = {
    'ا': 1,
    'ب': 2,
    'ج': 3,
    'د': 4,
    'ه': 5,
    'و': 6,
    'ز': 7,
    'ح': 8,
    'ط': 9,
    'ي': 10,
    'ك': 20,
    'ل': 30,
    'م': 40,
    'ن': 50,
    'ص': 60,
    'ع': 70,
    'ف': 80,
    'ض': 90,
    'ق': 100,
    'ر': 200,
    'س': 300,
    'ت': 400,
    'ث': 500,
    'خ': 600,
    'ذ': 700,
    'ظ': 800,
    'غ': 900,
    'ش': 1000,
};

export interface LetterJummalDetail {
    originalChar: string;
    normalizedChar: string;
    value: number;
}

export interface WordJummalAnalysis {
    word: string;
    cleanWord: string;
    total: number;
    letterCount: number;
    letters: LetterJummalDetail[];
    digitalRoot: number;
    effectiveMethod?: 'eastern' | 'western';
}

export interface AyahJummalAnalysis {
    total: number;
    wordCount: number;
    letterCount: number;
    digitalRoot: number;
    words: WordJummalAnalysis[];
}

export interface JummalPositionContext {
    surahNumber?: number;
    ayahNumberInSurah?: number;
    wordIndex?: number;
    zaytounaWordIndex?: number;
}

export const ZAYTOUNA_PIVOT_SURAH = 24;
export const ZAYTOUNA_PIVOT_AYAH = 35;

/**
 * يتحقق مما إذا كانت الكلمة هي كلمة الفصل "زَيْتُونَةٍ" في سورة النور (24:35)
 */
export function isZaytounaPivotWord(rawOrCleanWord: string): boolean {
    if (!rawOrCleanWord) return false;
    const stripped = stripForUthmaniJummal(rawOrCleanWord)
        .replace(/[ةۀۃ]/g, 'ه')
        .replace(/[أإآٱ]/g, 'ا')
        .trim();
    return stripped === 'زيتونه';
}

/**
 * يحدد فهرس كلمة "زَيْتُونَةٍ" ضمن كلمات الآية (يُستخدم في الآية 24:35)
 */
export function findZaytounaPivotTokenIndex(tokens: string[]): number {
    for (let i = 0; i < tokens.length; i++) {
        if (isZaytounaPivotWord(tokens[i])) {
            return i;
        }
    }
    return -1;
}

/**
 * يحدد اتجاه الجُمَّل الفعلي (شرقي أو غربي) للنظام المختار وموقع الكلمة/الآية
 * في نظام "زيتونة": ما قبل "زَيْتُونَةٍ" (سورة النور 24:35) شرقي، ومن عندها فما بعدها غربي.
 */
export function resolveJummalDirection(
    method: JummalMethod = 'eastern',
    context?: JummalPositionContext
): 'eastern' | 'western' {
    if (method === 'western') return 'western';
    if (method === 'eastern') return 'eastern';

    // method === 'zaytouna'
    if (context?.surahNumber !== undefined && context?.ayahNumberInSurah !== undefined) {
        if (
            context.surahNumber < ZAYTOUNA_PIVOT_SURAH ||
            (context.surahNumber === ZAYTOUNA_PIVOT_SURAH && context.ayahNumberInSurah < ZAYTOUNA_PIVOT_AYAH)
        ) {
            return 'eastern';
        }
        if (
            context.surahNumber > ZAYTOUNA_PIVOT_SURAH ||
            (context.surahNumber === ZAYTOUNA_PIVOT_SURAH && context.ayahNumberInSurah > ZAYTOUNA_PIVOT_AYAH)
        ) {
            return 'western';
        }
        // Inside Surah 24 Ayah 35 itself:
        if (
            context.wordIndex !== undefined &&
            context.zaytounaWordIndex !== undefined &&
            context.zaytounaWordIndex >= 0
        ) {
            return context.wordIndex < context.zaytounaWordIndex ? 'eastern' : 'western';
        }
        return 'western';
    }

    return 'eastern';
}

/**
 * يحسب الجذر الرقمي (الميزان الرقمي المختزل من 1 إلى 9)
 */
export function computeDigitalRoot(n: number): number {
    if (n <= 0) return 0;
    const mod = n % 9;
    return mod === 0 ? 9 : mod;
}

/**
 * تطبيع الحرف القرآني المفرد لأصله الأبجدي في حساب الجُمَّل وفق الرسم العثماني
 */
export function normalizeCharForJummal(ch: string): string | null {
    if (!ch) return null;
    // الألفات والهمزات المستقلة أو على ألف
    if ('اأإآٱءٲٳٵ'.includes(ch)) return 'ا';
    // الهمزة على واو تحسب واواً في الرسم أو همزة؛ في الجُمَّل القرآني القياسي الهمزة تحسب ألفاً (1) أو حسب كرسيها
    if (ch === 'ؤ') return 'و';
    // الهمزة على نبرة/ياء والياء الفارسية والألف المقصورة
    if (ch === 'ئ' || ch === 'ی' || ch === 'ى') return 'ي';
    // التاء المربوطة تحسب هاءً (5) في حساب الجُمَّل القياسي
    if (ch === 'ة' || ch === 'ۃ' || ch === 'ۀ') return 'ه';
    // الكاف الفارسية
    if (ch === 'ک') return 'ك';

    if (EASTERN_JUMMAL_MAP[ch] !== undefined) {
        return ch;
    }
    return null;
}

/**
 * تنظيف الكلمة القرآنية من التشكيل وعلامات الوقف والألف الخنجرية والرموز قبل حساب الجُمَّل
 */
export function stripForUthmaniJummal(rawWord: string): string {
    if (!rawWord) return '';
    return String(rawWord)
        .replace(/<[^>]*>/g, '') // إزالة أي وسوم HTML مثل التجويد
        // إزالة الحركات وعلامات الضبط والألف الخنجرية (U+0670) وعلامات الوقف (U+06D6-U+06ED) والرموز
        .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF\u200A\u2060\u200B\u0640]/g, '')
        .replace(/[۝۞۩*٭★☆✪✦✧𖣔܍֍«»﴿﴾\(\)\[\]"'0-9٠-٩۰-۹]/g, '')
        .trim();
}

/**
 * يحسب قيمة الجُمَّل لكلمة قرآنية واحدة مع تفكيك حروفها
 */
export function calculateWordJummal(
    rawWord: string,
    method: JummalMethod = 'eastern',
    context?: JummalPositionContext
): WordJummalAnalysis {
    const cleanWord = stripForUthmaniJummal(rawWord);
    const effectiveMethod = resolveJummalDirection(method, context);
    const map = effectiveMethod === 'western' ? WESTERN_JUMMAL_MAP : EASTERN_JUMMAL_MAP;

    const letters: LetterJummalDetail[] = [];
    let total = 0;

    for (const ch of cleanWord) {
        const norm = normalizeCharForJummal(ch);
        if (norm && map[norm] !== undefined) {
            const val = map[norm];
            total += val;
            letters.push({
                originalChar: ch,
                normalizedChar: norm,
                value: val,
            });
        }
    }

    return {
        word: rawWord,
        cleanWord,
        total,
        letterCount: letters.length,
        letters,
        digitalRoot: computeDigitalRoot(total),
        effectiveMethod,
    };
}

/**
 * يحسب الجُمَّل الكامل للآية مع قائمة تحليل كل كلمة فيها
 */
export function calculateAyahJummal(
    cleanedAyahText: string,
    method: JummalMethod = 'eastern',
    context?: JummalPositionContext
): AyahJummalAnalysis {
    if (!cleanedAyahText) {
        return {
            total: 0,
            wordCount: 0,
            letterCount: 0,
            digitalRoot: 0,
            words: [],
        };
    }

    const rawTokens = cleanedAyahText
        .replace(/<[^>]*>/g, '')
        .replace(/[\s\u0660-\u0669\u06F0-\u06F9\u06DD\uFD3E\uFD3F]+$/, '')
        .replace(/([۞۩])/g, ' $1 ')
        .split(/\s+/)
        .filter(Boolean);

    const isZaytounaPivotAyah =
        method === 'zaytouna' &&
        context?.surahNumber === ZAYTOUNA_PIVOT_SURAH &&
        context?.ayahNumberInSurah === ZAYTOUNA_PIVOT_AYAH;

    const zaytounaWordIndex = isZaytounaPivotAyah
        ? findZaytounaPivotTokenIndex(rawTokens)
        : -1;

    const words: WordJummalAnalysis[] = [];
    let total = 0;
    let letterCount = 0;

    for (let tIdx = 0; tIdx < rawTokens.length; tIdx++) {
        const token = rawTokens[tIdx];
        if (token.includes('۞') || token.includes('۩') || token === '*') {
            continue;
        }
        const wordContext: JummalPositionContext | undefined = context
            ? {
                  ...context,
                  wordIndex: tIdx,
                  zaytounaWordIndex: isZaytounaPivotAyah ? zaytounaWordIndex : context.zaytounaWordIndex,
              }
            : undefined;
        const wAnalysis = calculateWordJummal(token, method, wordContext);
        if (wAnalysis.letterCount > 0) {
            words.push(wAnalysis);
            total += wAnalysis.total;
            letterCount += wAnalysis.letterCount;
        }
    }

    return {
        total,
        wordCount: words.length,
        letterCount,
        digitalRoot: computeDigitalRoot(total),
        words,
    };
}

/**
 * يحسب عدد الحروف الهجائية المرسومة لكلمة واحدة وفق قواعد الرسم العثماني (نفس قاعدة الجُمَّل)
 */
export function countUthmaniWordLetters(rawWord: string): number {
    const clean = stripForUthmaniJummal(rawWord);
    if (!clean) return 0;
    let count = 0;
    for (const ch of clean) {
        if (normalizeCharForJummal(ch) !== null) {
            count += 1;
        }
    }
    return count;
}

/**
 * يحسب عدد الكلمات وعدد الحروف المرسومة للآية في آنٍ واحد وفق الرسم العثماني
 */
export function countUthmaniAyahStats(ayahText: string): { wordCount: number; letterCount: number } {
    if (!ayahText) return { wordCount: 0, letterCount: 0 };

    const rawTokens = String(ayahText)
        .replace(/<[^>]*>/g, '')
        .replace(/[\s\u0660-\u0669\u06F0-\u06F9\u06DD\uFD3E\uFD3F]+$/, '')
        .replace(/([۞۩])/g, ' $1 ')
        .split(/\s+/)
        .filter(Boolean);

    let wordCount = 0;
    let letterCount = 0;
    for (let i = 0; i < rawTokens.length; i++) {
        const token = rawTokens[i];
        if (token.includes('۞') || token.includes('۩') || token === '*') {
            continue;
        }
        const letters = countUthmaniWordLetters(token);
        if (letters > 0) {
            wordCount += 1;
            letterCount += letters;
        }
    }
    return { wordCount, letterCount };
}

/**
 * يحسب عدد كلمات الآية وفق الرسم العثماني (مستثنياً علامات الحزب ۞ والسجدة ۩ والوقف ونهاية الآية)
 */
export function countUthmaniAyahWords(ayahText: string): number {
    return countUthmaniAyahStats(ayahText).wordCount;
}

/**
 * يحسب عدد حروف الآية المرسومة وفق الرسم العثماني (نفس قاعدة الجُمَّل)
 */
export function countUthmaniAyahLetters(ayahText: string): number {
    return countUthmaniAyahStats(ayahText).letterCount;
}

export interface UthmaniWordResolution {
    cleanUthmani: string;
    vocalizedUthmani: string;
    easternTotal: number;
    westernTotal: number;
    letterCount: number;
}

export interface QueryUthmaniJummalResult {
    cleanedQuery: string;
    uthmaniDisplay: string;
    cleanUthmaniText: string;
    easternTotal: number;
    westernTotal: number;
    wordCount: number;
    letterCount: number;
    matchedInQuranCount: number;
    isExactQuranUthmani: boolean;
}

const uthmaniLookupWeakCache = new WeakMap<SurahData[], Map<string, UthmaniWordResolution>>();
let latestUthmaniWordLookup: Map<string, UthmaniWordResolution> | null = null;

function cleanVocalizedForDisplay(token: string): string {
    return token
        .replace(/[\u0610-\u061A\u06D6-\u06ED۝۞۩*٭★☆✪✦✧𖣔܍֍«»﴿﴾\(\)\[\]"'ـ]/g, '')
        .trim();
}

/**
 * يبني فهرساً مخزناً مؤقتاً يربط الكلمات الإملائية برسمها العثماني القرآني الدقيق
 */
export function buildUthmaniWordLookup(
    uthmaniSurahs?: SurahData[] | null,
    simpleCleanSurahs?: SurahData[] | null
): Map<string, UthmaniWordResolution> | null {
    if (!uthmaniSurahs || uthmaniSurahs.length === 0) {
        return latestUthmaniWordLookup;
    }

    const cached = uthmaniLookupWeakCache.get(uthmaniSurahs);
    if (cached) {
        latestUthmaniWordLookup = cached;
        return cached;
    }

    const stats = new Map<
        string,
        Map<string, { count: number; vocalizedForms: Map<string, number> }>
    >();

    const recordMapping = (keyNorm: string, cleanUthmani: string, vocalized: string) => {
        if (!keyNorm || !cleanUthmani) return;
        let byUthmani = stats.get(keyNorm);
        if (!byUthmani) {
            byUthmani = new Map();
            stats.set(keyNorm, byUthmani);
        }
        let entry = byUthmani.get(cleanUthmani);
        if (!entry) {
            entry = { count: 0, vocalizedForms: new Map() };
            byUthmani.set(cleanUthmani, entry);
        }
        entry.count += 1;
        if (vocalized) {
            entry.vocalizedForms.set(vocalized, (entry.vocalizedForms.get(vocalized) || 0) + 1);
        }
    };

    for (let sIdx = 0; sIdx < uthmaniSurahs.length; sIdx++) {
        const uSurah = uthmaniSurahs[sIdx];
        const sSurah = simpleCleanSurahs?.[sIdx]?.number === uSurah.number ? simpleCleanSurahs[sIdx] : undefined;

        for (let aIdx = 0; aIdx < uSurah.ayahs.length; aIdx++) {
            const uAyah = uSurah.ayahs[aIdx];
            const rawTokens = String(uAyah.text || '')
                .replace(/<[^>]*>/g, '')
                .replace(/([۞۩])/g, ' $1 ')
                .split(/\s+/)
                .filter(Boolean);

            const uTokens: { clean: string; vocalized: string; norm: string }[] = [];
            for (let t = 0; t < rawTokens.length; t++) {
                const tok = rawTokens[t];
                if (tok.includes('۞') || tok.includes('۩') || tok === '*') continue;
                const cleanU = stripForUthmaniJummal(tok);
                if (!cleanU) continue;
                const vocalized = cleanVocalizedForDisplay(tok) || cleanU;
                const normU = normalizeArabicText(cleanU);
                uTokens.push({ clean: cleanU, vocalized, norm: normU });
                if (normU) {
                    recordMapping(normU, cleanU, vocalized);
                }
            }

            if (sSurah && sSurah.ayahs[aIdx]?.numberInSurah === uAyah.numberInSurah) {
                const sText = sSurah.ayahs[aIdx].text || '';
                const sTokens = sText
                    .split(/\s+/)
                    .map((w) => normalizeArabicText(w))
                    .filter((w) => w.length > 0);

                if (sTokens.length === uTokens.length) {
                    for (let i = 0; i < uTokens.length; i++) {
                        if (sTokens[i] !== uTokens[i].norm) {
                            recordMapping(sTokens[i], uTokens[i].clean, uTokens[i].vocalized);
                        }
                    }
                } else if (sTokens.length > 0 && uTokens.length > 0) {
                    const aligned = getUthmaniToImlaeiMap(
                        uTokens.map((u) => u.clean),
                        sText
                    );
                    for (let i = 0; i < aligned.length; i++) {
                        const iNorm = normalizeArabicText(aligned[i]?.imlaeiWord);
                        if (iNorm && iNorm !== uTokens[i].norm) {
                            recordMapping(iNorm, uTokens[i].clean, uTokens[i].vocalized);
                        }
                    }
                }
            }
        }
    }

    const resultMap = new Map<string, UthmaniWordResolution>();
    stats.forEach((byUthmani, keyNorm) => {
        let bestClean = '';
        let bestCount = -1;
        let bestVocalized = '';

        byUthmani.forEach((info, cleanU) => {
            if (info.count > bestCount) {
                bestCount = info.count;
                bestClean = cleanU;
                let topVoc = cleanU;
                let topVocCount = -1;
                info.vocalizedForms.forEach((vc, vf) => {
                    if (vc > topVocCount) {
                        topVocCount = vc;
                        topVoc = vf;
                    }
                });
                bestVocalized = topVoc;
            }
        });

        if (bestClean) {
            const easternAnalysis = calculateWordJummal(bestClean, 'eastern');
            resultMap.set(keyNorm, {
                cleanUthmani: bestClean,
                vocalizedUthmani: bestVocalized || bestClean,
                easternTotal: easternAnalysis.total,
                westernTotal: calculateWordJummal(bestClean, 'western').total,
                letterCount: easternAnalysis.letterCount,
            });
        }
    });

    uthmaniLookupWeakCache.set(uthmaniSurahs, resultMap);
    latestUthmaniWordLookup = resultMap;
    return resultMap;
}

export function registerUthmaniWordLookup(
    uthmaniSurahs?: SurahData[] | null,
    simpleCleanSurahs?: SurahData[] | null
): void {
    buildUthmaniWordLookup(uthmaniSurahs, simpleCleanSurahs);
}

/**
 * يحسب قيمة الجُمَّل العثماني (شرقي وغربي) لنص أو كلمة بحث عربية
 */
export function calculateQueryUthmaniJummal(
    rawQuery: string | undefined | null,
    uthmaniSurahs?: SurahData[] | null,
    simpleCleanSurahs?: SurahData[] | null
): QueryUthmaniJummalResult | null {
    if (!rawQuery) return null;

    // إزالة لاحقة التصفية بالسورة (@سورة / في سورة ...) وعلامات الاقتباس
    let q = String(rawQuery).trim();
    const surahFilterMatch = q.match(/^(.*?)(?:\s*@\s*.+|\s+في سورة\s+.+|\s+في سوره\s+.+)$/);
    if (surahFilterMatch && surahFilterMatch[1].trim()) {
        q = surahFilterMatch[1].trim();
    }
    q = cleanAyahSearchQuery(q);
    if (!q) return null;

    // تجاهل الأرقام أو مراجع الآيات المحتوية على أرقام
    if (/\d/.test(normalizeDigits(q))) return null;
    if (!/[\u0621-\u064A\u0671]/.test(q)) return null;

    const rawTokens = q.split(/\s+/).filter(Boolean);
    if (rawTokens.length === 0) return null;

    const lookup = buildUthmaniWordLookup(uthmaniSurahs, simpleCleanSurahs);

    let easternTotal = 0;
    let westernTotal = 0;
    let letterCount = 0;
    let matchedInQuranCount = 0;
    const uthmaniDisplayParts: string[] = [];
    const cleanUthmaniParts: string[] = [];

    for (let i = 0; i < rawTokens.length; i++) {
        const tok = rawTokens[i];
        const normTok = normalizeArabicText(tok);
        const resolved = lookup && normTok ? lookup.get(normTok) : undefined;

        if (resolved) {
            easternTotal += resolved.easternTotal;
            westernTotal += resolved.westernTotal;
            letterCount += resolved.letterCount;
            matchedInQuranCount += 1;
            uthmaniDisplayParts.push(resolved.vocalizedUthmani);
            cleanUthmaniParts.push(resolved.cleanUthmani);
        } else {
            const eAnalysis = calculateWordJummal(tok, 'eastern');
            const wVal = calculateWordJummal(tok, 'western').total;
            easternTotal += eAnalysis.total;
            westernTotal += wVal;
            letterCount += eAnalysis.letterCount;
            const fallbackClean = stripForUthmaniJummal(tok) || tok;
            uthmaniDisplayParts.push(fallbackClean);
            cleanUthmaniParts.push(fallbackClean);
        }
    }

    if (easternTotal <= 0 && westernTotal <= 0) return null;

    return {
        cleanedQuery: q,
        uthmaniDisplay: uthmaniDisplayParts.join(' '),
        cleanUthmaniText: cleanUthmaniParts.join(' '),
        easternTotal,
        westernTotal,
        wordCount: rawTokens.length,
        letterCount,
        matchedInQuranCount,
        isExactQuranUthmani: matchedInQuranCount === rawTokens.length,
    };
}

