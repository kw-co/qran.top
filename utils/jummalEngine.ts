import type { JummalMethod } from '../types';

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
}

export interface AyahJummalAnalysis {
    total: number;
    wordCount: number;
    letterCount: number;
    digitalRoot: number;
    words: WordJummalAnalysis[];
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
    method: JummalMethod = 'eastern'
): WordJummalAnalysis {
    const cleanWord = stripForUthmaniJummal(rawWord);
    const map = method === 'western' ? WESTERN_JUMMAL_MAP : EASTERN_JUMMAL_MAP;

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
    };
}

/**
 * يحسب الجُمَّل الكامل للآية مع قائمة تحليل كل كلمة فيها
 */
export function calculateAyahJummal(
    cleanedAyahText: string,
    method: JummalMethod = 'eastern'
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

    const words: WordJummalAnalysis[] = [];
    let total = 0;
    let letterCount = 0;

    for (const token of rawTokens) {
        if (token.includes('۞') || token.includes('۩') || token === '*') {
            continue;
        }
        const wAnalysis = calculateWordJummal(token, method);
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
