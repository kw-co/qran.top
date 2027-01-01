import type { CopyTextFormat, CopyCitationFormat, CopyMultiFormat, NumericSearchMode } from '../types';

// Normalizes Arabic-Indic digits (٠-٩) and Eastern Arabic-Indic digits (۰-۹) to standard ASCII digits (0-9)
export const normalizeDigits = (str: string | undefined | null | number): string => {
    if (str === undefined || str === null) return '';
    return String(str)
        .replace(/[٠۰]/g, '0')
        .replace(/[١۱]/g, '1')
        .replace(/[٢۲]/g, '2')
        .replace(/[٣۳]/g, '3')
        .replace(/[٤۴]/g, '4')
        .replace(/[٥۵]/g, '5')
        .replace(/[٦۶]/g, '6')
        .replace(/[٧۷]/g, '7')
        .replace(/[٨۸]/g, '8')
        .replace(/[٩۹]/g, '9');
};

// Converts ASCII digits (0-9) to Eastern Arabic numerals (٠-٩)
export const toEasternArabicDigits = (num: number | string | undefined | null): string => {
    if (num === undefined || num === null) return '';
    const easternDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
    return String(num).replace(/[0-9]/g, (d) => easternDigits[+d]);
};

// Escapes special characters for safely creating dynamic Regular Expressions
export const escapeRegExp = (string: string): string => {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

// Safely decodes URI components without throwing URIError on malformed characters
export const safeDecodeURIComponent = (str: string | undefined | null): string => {
    if (!str) return '';
    try {
        return decodeURIComponent(str);
    } catch {
        try {
            return decodeURI(str);
        } catch {
            return String(str);
        }
    }
};

// Cleans search queries containing Quranic ayah stars (نجمة الآية), brackets, and appended ayah numbers
export const cleanAyahSearchQuery = (query: string | undefined | null): string => {
    if (!query) return '';
    let cleaned = String(query).trim();

    // Remove wrapping or inner ornate Quranic brackets, double quotes, and standard parentheses
    // Note: Keep apostrophes (', ’, ‘), caret (^), and U+0670 (ٰ) intact for Uthmani Dagger-Alif pattern search
    cleaned = cleaned.replace(/[«»﴿﴾\(\)\[\]"]/g, ' ');

    // Strip trailing or leading ayah markers with optional numbers (e.g., ۝١, ۝ 1, *1*, (1), ﴿١﴾)
    cleaned = cleaned.replace(/[۝۞۩*٭★☆✪✦✧𖣔܍֍]?\s*[0-9٠-٩۰-۹]+\s*[۝۞۩*٭★☆✪✦✧𖣔܍֍]?\s*$/, ' ');
    cleaned = cleaned.replace(/^\s*[۝۞۩*٭★☆✪✦✧𖣔܍֍]?\s*[0-9٠-٩۰-۹]+\s*[۝۞۩*٭★☆✪✦✧𖣔܍֍]?/, ' ');

    // Strip any standalone ayah star / rosette / decoration characters
    cleaned = cleaned.replace(/[۝۞۩*٭★☆✪✦✧𖣔܍֍]/g, ' ');

    return cleaned.replace(/\s+/g, ' ').trim();
};

// Checks if a search query is asking for an ayah number across all surahs (e.g. 5, ٥, آية 5, الآية ٥, رقم 5, رقم ٥, #5)
export const tryParseSingleAyahNumber = (rawQuery: string | undefined | null): number | null => {
    if (!rawQuery) return null;
    let q = String(rawQuery).trim();
    q = q.replace(/^[«"'\(\[﴿]\s*/, '').replace(/\s*[»"'\)\]﴾]$/, '').trim();
    if (!q) return null;

    // Convert Arabic-Indic and Eastern Arabic-Indic numerals to ASCII digits
    const norm = normalizeDigits(q);

    // 1. Pure number: "5", " 255 "
    if (/^\d+$/.test(norm)) {
        const val = parseInt(norm, 10);
        if (val >= 1 && val <= 286) return val;
    }

    // 2. Prefix variations: آية 5, الآية 5, اية 5, الاية 5, رقم 5, الرقم 5, آية رقم 5, #5
    const match = norm.match(/^(?:(?:ال)?[آاأإ]ية(?:\s*(?:ال)?رقم)?|(?:ال)?رقم|[#№]|ayah|aya)\s*[:#-]?\s*(\d+)$/i);
    if (match) {
        const val = parseInt(match[1], 10);
        if (val >= 1 && val <= 286) return val;
    }

    // 3. Postfix variations: 5 آية, 5 الآية
    const postfixMatch = norm.match(/^(\d+)\s*(?:ال)?[آاأإ]ية$/i);
    if (postfixMatch) {
        const val = parseInt(postfixMatch[1], 10);
        if (val >= 1 && val <= 286) return val;
    }

    return null;
};

export interface NumericSearchIntent {
    number: number;
    rangeEnd?: number;
    westernNumber?: number;
    mode: NumericSearchMode;
    jummalScope?: 'word' | 'ayah';
}

// Extracts a positive integer OR integer range (e.g. "7", "5-10", "5 إلى 10") for search dropdown suggestions
export const extractNumericSearchInput = (
    rawQuery: string | undefined | null
): { number: number; rangeEnd?: number } | null => {
    if (!rawQuery) return null;
    let q = String(rawQuery).trim();
    q = q.replace(/^[«"'\(\[﴿]\s*/, '').replace(/\s*[»"'\)\]﴾]$/, '').trim();
    if (!q) return null;

    const norm = normalizeDigits(q)
        .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
        .replace(/[أإآٱ]/g, 'ا')
        .trim();

    if (/^\d+$/.test(norm)) {
        const val = parseInt(norm, 10);
        if (val >= 1 && val <= 1000000) return { number: val };
    }

    const rangeMatch = norm.match(/^(\d+)\s*(?:-|–|—|\.\.|الي)\s*(\d+)$/);
    if (rangeMatch) {
        const a = parseInt(rangeMatch[1], 10);
        const b = parseInt(rangeMatch[2], 10);
        if (a >= 1 && b >= 1 && a <= 1000000 && b <= 1000000) {
            const min = Math.min(a, b);
            const max = Math.max(a, b);
            return min === max ? { number: min } : { number: min, rangeEnd: max };
        }
    }

    const ayahNum = tryParseSingleAyahNumber(rawQuery);
    if (ayahNum !== null) return { number: ayahNum };

    return null;
};

// Extracts any positive integer from bare number or explicit numeric/jummal prefixes for search suggestions
export const extractBarePositiveInteger = (rawQuery: string | undefined | null): number | null => {
    const parsed = extractNumericSearchInput(rawQuery);
    return parsed && !parsed.rangeEnd ? parsed.number : null;
};

// Parses explicit numeric search queries including Ayah number, Digit Sum, Uthmani Jummal, Word Count, and Letter Count
export const parseNumericSearchIntent = (rawQuery: string | undefined | null): NumericSearchIntent | null => {
    if (!rawQuery) return null;
    let q = String(rawQuery).trim();
    q = q.replace(/^[«"'\(\[﴿]\s*/, '').replace(/\s*[»"'\)\]﴾]$/, '').trim();
    if (!q) return null;

    const ayahNum = tryParseSingleAyahNumber(q);
    if (ayahNum !== null) {
        return { number: ayahNum, mode: 'ayah_number' };
    }

    const norm = normalizeDigits(q)
        .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/\s+/g, ' ')
        .trim();

    // Pure integer > 286 (no ayah has number > 286, so default directly to Eastern Jummal)
    if (/^\d+$/.test(norm)) {
        const val = parseInt(norm, 10);
        if (val >= 1 && val <= 1000000) {
            return val > 286
                ? { number: val, mode: 'jummal_eastern', jummalScope: 'word' }
                : { number: val, mode: 'ayah_number' };
        }
    }

    // Bare integer range (e.g. "5-10" or "5 إلى 10") defaults to ayah word_count range
    const bareRangeMatch = norm.match(/^(\d+)\s*(?:-|–|—|\.\.|الي)\s*(\d+)$/);
    if (bareRangeMatch) {
        const a = parseInt(bareRangeMatch[1], 10);
        const b = parseInt(bareRangeMatch[2], 10);
        if (a >= 1 && b >= 1 && a <= 1000000 && b <= 1000000) {
            const min = Math.min(a, b);
            const max = Math.max(a, b);
            return {
                number: min,
                rangeEnd: max !== min ? max : undefined,
                mode: 'word_count',
                jummalScope: 'ayah',
            };
        }
    }

    // Check dual-number Zaytouna syntax: e.g. "160/190 زيتونة", "160-190 آية زيتونة", "160 190 زيتونة"
    const dualMatch = norm.match(/\b(\d+)\s*(?:[\/\-]|و|,|\s)\s*(\d+)\b/);
    if (dualMatch) {
        const n1 = parseInt(dualMatch[1], 10);
        const n2 = parseInt(dualMatch[2], 10);
        const dualRemainder = norm.replace(dualMatch[0], ' ').replace(/\s+/g, ' ').trim();
        const dualTokens = dualRemainder ? dualRemainder.split(' ') : [];
        const allowedZaytounaDual = new Set([
            'زيتونه', 'الزيتونه', 'zaytouna', 'جمل', 'الجمل', 'حساب',
            'كلمه', 'كلمات', 'ايه', 'الايه', 'ايات', 'الايات', 'كامله'
        ]);
        if (
            !isNaN(n1) && !isNaN(n2) &&
            n1 > 0 && n1 <= 1000000 &&
            n2 > 0 && n2 <= 1000000 &&
            dualTokens.length > 0 &&
            dualTokens.every(t => allowedZaytounaDual.has(t)) &&
            dualTokens.some(t => ['زيتونه', 'الزيتونه', 'zaytouna'].includes(t))
        ) {
            const isAyahScope = dualTokens.some(t => ['ايه', 'الايه', 'ايات', 'الايات', 'كامله'].includes(t));
            return {
                number: n1,
                westernNumber: n2 !== n1 ? n2 : undefined,
                mode: 'jummal_zaytouna',
                jummalScope: isAyahScope ? 'ayah' : 'word',
            };
        }
    }

    // Check range syntax with stat keywords: e.g. "5-10 كلمات", "3-7 حروف", "20-30 حرف آية"
    const statRangeMatch = norm.match(/\b(\d+)\s*(?:-|–|—|\.\.|الي)\s*(\d+)\b/);
    if (statRangeMatch) {
        const a = parseInt(statRangeMatch[1], 10);
        const b = parseInt(statRangeMatch[2], 10);
        const rangeRemainder = norm.replace(statRangeMatch[0], ' ').replace(/\s+/g, ' ').trim();
        const rangeTokens = rangeRemainder ? rangeRemainder.split(' ') : [];
        if (!isNaN(a) && !isNaN(b) && a > 0 && b > 0 && a <= 1000000 && b <= 1000000 && rangeTokens.length > 0) {
            const min = Math.min(a, b);
            const max = Math.max(a, b);
            const wordKeywords = new Set(['كلمه', 'الكلمه', 'كلمات', 'الكلمات', 'عدد', 'ايه', 'الايه', 'ايات', 'الايات', 'عثماني']);
            const letterKeywords = new Set(['حرف', 'الحرف', 'حروف', 'الحروف', 'احرف', 'الاحرف', 'عدد', 'كلمه', 'الكلمه', 'كلمات', 'الكلمات', 'ايه', 'الايه', 'ايات', 'الايات', 'عثماني']);

            const hasLetterKeyword = rangeTokens.some(t => ['حرف', 'الحرف', 'حروف', 'الحروف', 'احرف', 'الاحرف'].includes(t));
            const hasWordKeyword = rangeTokens.some(t => ['كلمه', 'الكلمه', 'كلمات', 'الكلمات'].includes(t));

            if (hasLetterKeyword && rangeTokens.every(t => letterKeywords.has(t))) {
                const isAyahScope = rangeTokens.some(t => ['ايه', 'الايه', 'ايات', 'الايات'].includes(t));
                return {
                    number: min,
                    rangeEnd: max !== min ? max : undefined,
                    mode: 'letter_count',
                    jummalScope: isAyahScope ? 'ayah' : 'word',
                };
            }
            if (hasWordKeyword && rangeTokens.every(t => wordKeywords.has(t))) {
                return {
                    number: min,
                    rangeEnd: max !== min ? max : undefined,
                    mode: 'word_count',
                    jummalScope: 'ayah',
                };
            }
        }
    }

    // Check single-number explicit syntax: Jummal, Word Count, Letter Count, Digit Sum
    const numMatch = norm.match(/\b(\d+)\b/);
    if (!numMatch) return null;

    const numVal = parseInt(numMatch[1], 10);
    if (isNaN(numVal) || numVal <= 0 || numVal > 1000000) return null;

    const remainder = norm
        .replace(numMatch[0], ' ')
        .replace(/\s+/g, ' ')
        .trim();

    if (!remainder) return null;

    const tokens = remainder.split(' ');
    const allowedJummalKeywords = new Set([
        'جمل', 'الجمل', 'حساب', 'شرقي', 'الشرقي', 'مشرقي', 'المشرقي',
        'غربي', 'الغربي', 'مغربي', 'المغربي', 'زيتونه', 'الزيتونه', 'zaytouna',
        'كلمه', 'كلمات', 'ايه', 'الايه', 'ايات', 'الايات', 'كامله'
    ]);

    if (tokens.every(t => allowedJummalKeywords.has(t))) {
        const hasJummalOrDirection = tokens.some(t =>
            ['جمل', 'الجمل', 'شرقي', 'الشرقي', 'مشرقي', 'المشرقي', 'غربي', 'الغربي', 'مغربي', 'المغربي', 'زيتونه', 'الزيتونه', 'zaytouna'].includes(t)
        );
        if (hasJummalOrDirection) {
            const isZaytouna = tokens.some(t => ['زيتونه', 'الزيتونه', 'zaytouna'].includes(t));
            const isWestern = tokens.some(t => ['غربي', 'الغربي', 'مغربي', 'المغربي'].includes(t));
            const isAyahScope = tokens.some(t => ['ايه', 'الايه', 'ايات', 'الايات', 'كامله'].includes(t));
            return {
                number: numVal,
                mode: isZaytouna ? 'jummal_zaytouna' : (isWestern ? 'jummal_western' : 'jummal_eastern'),
                jummalScope: isAyahScope ? 'ayah' : 'word',
            };
        }
    }

    // Check Letter Count syntax: e.g. "5 حروف", "5 حرف", "20 حرف آية", "5 حروف كلمة"
    const allowedLetterKeywords = new Set([
        'حرف', 'الحرف', 'حروف', 'الحروف', 'احرف', 'الاحرف',
        'عدد', 'كلمه', 'الكلمه', 'كلمات', 'الكلمات',
        'ايه', 'الايه', 'ايات', 'الايات', 'عثماني'
    ]);
    if (
        tokens.every(t => allowedLetterKeywords.has(t)) &&
        tokens.some(t => ['حرف', 'الحرف', 'حروف', 'الحروف', 'احرف', 'الاحرف'].includes(t))
    ) {
        const isAyahScope = tokens.some(t => ['ايه', 'الايه', 'ايات', 'الايات'].includes(t));
        return {
            number: numVal,
            mode: 'letter_count',
            jummalScope: isAyahScope ? 'ayah' : 'word',
        };
    }

    // Check Word Count syntax: e.g. "7 كلمات", "7 كلمة", "عدد الكلمات 7", "7 كلمات آية"
    const allowedWordCountKeywords = new Set([
        'كلمه', 'الكلمه', 'كلمات', 'الكلمات', 'عدد',
        'ايه', 'الايه', 'ايات', 'الايات', 'عثماني'
    ]);
    if (
        tokens.every(t => allowedWordCountKeywords.has(t)) &&
        tokens.some(t => ['كلمه', 'الكلمه', 'كلمات', 'الكلمات'].includes(t))
    ) {
        return {
            number: numVal,
            mode: 'word_count',
            jummalScope: 'ayah',
        };
    }

    const allowedDigitSumKeywords = new Set(['مجموع', 'المجموع', 'خانات', 'الخانات', 'ارقام', 'الارقام', 'ايه', 'الايه', 'ايات', 'الايات']);
    if (tokens.every(t => allowedDigitSumKeywords.has(t)) && tokens.some(t => t === 'مجموع' || t === 'المجموع')) {
        return {
            number: numVal,
            mode: 'digit_sum',
        };
    }

    return null;
};

// This helper is used to normalize both user input and source text for consistent searching.
export const normalizeArabicText = (word: string | undefined | null | number): string => {
    if (!word) return '';
    
    let cleaned = String(word);

    // Normalize variations of Alif (أ, إ, آ, ٱ) to a plain Alif (ا).
    cleaned = cleaned.replace(/[أإآٱ]/g, 'ا');

    // Normalize Persian/Urdu Yeh (ی) and Alef Maksura (ى) to standard Arabic Yeh (ي).
    cleaned = cleaned.replace(/[یى]/g, 'ي');
    
    // Normalize Persian/Urdu Keheh (ک) to standard Arabic Kaf (ك).
    cleaned = cleaned.replace(/ک/g, 'ك');

    // Normalize Teh Marbuta (ة) to Heh (ه) since users often interchange them and text indexes might differ.
    cleaned = cleaned.replace(/ة/g, 'ه');

    // Remove dagger alif and other non-letter marks that can affect matching.
    // U+0670 is Dagger Alif.
    cleaned = cleaned.replace(/[\u0670ٰ]/g, '');

    // Remove Quranic stars, symbols, ornamental brackets, and pause signs (including ۛ U+06DB)
    cleaned = cleaned.replace(/[۝۞۩*٭★☆✪✦✧𖣔܍֍«»﴿﴾\(\)\[\]"'ـۛ]/g, '');

    // Remove diacritics (Tashkeel), Quranic annotation marks (U+0610-U+061A, U+06D6-U+06ED, U+08D3-U+08FF), and zero-width kerning marks (U+200A, U+2060, U+200B)
    cleaned = cleaned.replace(/[\u0610-\u061A\u064B-\u065F\u06D6-\u06ED\u08D3-\u08FF\u200A\u2060\u200B]/g, '');

    // Remove Tatweel (Kashida), which is used to stretch characters.
    cleaned = cleaned.replace(/ـ/g, '');

    return cleaned.trim();
};

// Unicode Superscript Alef (الألف الخنجرية) and easy-to-type shorthand triggers (', ’, ‘, ^)
export const DAGGER_ALIF_CHAR = '\u0670';
const DAGGER_ALIF_TRIGGER_REGEX = /[\u0670'’‘^]/;
const DAGGER_ALIF_SHORTHAND_REGEX = /['’‘^]/g;

// Detects whether a user search query requests an Uthmani Dagger-Alif (الألف الخنجرية) pattern search
export const containsDaggerAlifPattern = (query: string | undefined | null): boolean => {
    if (!query) return false;
    return DAGGER_ALIF_TRIGGER_REGEX.test(String(query));
};

// Converts user-typed dagger-alif shorthands (', ’, ‘, ^) into canonical U+0670 (ٰ) for display/matching
export const canonicalizeDaggerAlifQuery = (query: string | undefined | null): string => {
    if (!query) return '';
    return String(query)
        .replace(DAGGER_ALIF_SHORTHAND_REGEX, DAGGER_ALIF_CHAR)
        .replace(/\u0670{2,}/g, DAGGER_ALIF_CHAR);
};

// Formats a dagger-alif query for readable UI display (adds tatweel carrier before a word-initial ٰ so it doesn't render a dotted circle)
export const formatDaggerAlifPatternForDisplay = (query: string | undefined | null): string => {
    if (!query) return '';
    const canonical = canonicalizeDaggerAlifQuery(String(query).trim());
    return canonical.replace(/(^|\s)\u0670/g, '$1ـ\u0670');
};

/**
 * Normalizes Arabic text for Uthmani Dagger-Alif (الألف الخنجرية) pattern matching:
 * - Preserves U+0670 (ٰ) in exact position (converting shorthands ', ’, ‘, ^ to U+0670)
 * - Removes invisible kerning characters (Hair Space U+200A, Word Joiner U+2060, ZWSP U+200B) FIRST
 *   so Uthmani words like عِمۡرَ ٰ⁠نَ and عُدۡوَ ٰ⁠نِ stay intact as single words
 * - Strips tatweel (ـ), harakat, and Quranic pause/annotation marks so all dagger-alif forms
 *   (ـٰ,  ٰ⁠, وٰ, ىٰ) normalize uniformly (e.g. الرحمٰن, عمرٰن, عدوٰن, الصلوٰه, موسيٰ)
 */
export const normalizeForDaggerAlifSearch = (text: string | undefined | null | number): string => {
    if (!text) return '';
    let cleaned = String(text);

    // Strip invisible Uthmani kerning/joiner chars first so Hair Space (U+200A) never splits a word
    cleaned = cleaned.replace(/[\u200A\u2060\u200B]/g, '');

    // Convert shorthand symbols (', ’, ‘, ^) to canonical Dagger Alif (U+0670)
    cleaned = cleaned.replace(DAGGER_ALIF_SHORTHAND_REGEX, DAGGER_ALIF_CHAR);

    // Normalize base Arabic letter variations identically to normalizeArabicText
    cleaned = cleaned.replace(/[أإآٱ]/g, 'ا');
    cleaned = cleaned.replace(/[یى]/g, 'ي');
    cleaned = cleaned.replace(/ک/g, 'ك');
    cleaned = cleaned.replace(/ة/g, 'ه');

    // Remove Quranic decorative symbols, brackets, double quotes, and pause signs (keep U+0670)
    cleaned = cleaned.replace(/[۝۞۩*٭★☆✪✦✧𖣔܍֍«»﴿﴾\(\)\[\]"ۛ]/g, '');

    // Remove Tashkeel and Quranic annotation marks while preserving U+0670 (Dagger Alif)
    cleaned = cleaned.replace(/[\u0610-\u061A\u064B-\u065F\u06D6-\u06ED\u08D3-\u08FF]/g, '');

    // Remove Tatweel (Kashida) so مَـٰنِ and مَٰنِ normalize identically to مٰن
    cleaned = cleaned.replace(/ـ/g, '');

    // Collapse repeated adjacent dagger alifs and normalize ASCII whitespace
    cleaned = cleaned.replace(/\u0670{2,}/g, DAGGER_ALIF_CHAR);
    cleaned = cleaned.replace(/[ \t\r\n]+/g, ' ');

    return cleaned.trim();
};

/**
 * Cleans vocalized Arabic/Uthmani text for Hudhud ("شيفرة الهدهد") word extraction & matching
 * while keeping Uthmani intra-word marks (U+0670 dagger alif, U+06E1 sukun, U+06E4 maddah, ـٰ)
 * intact and never splitting words on Hair Space (U+200A).
 */
export const cleanVoweledText = (text: string | undefined | null): string => {
    if (!text) return '';
    return String(text)
        .replace(/[\u200A\u2060\u200B]/g, '')
        .replace(/[\u0610-\u061A\u06D6-\u06DC\u06DE\u06E9۝۞۩*٭★☆✪✦✧𖣔܍֍«»﴿﴾\(\)\[\]"']/g, '')
        .replace(/ـ(?!\u0670)/g, '')
        .replace(/[ \t\r\n]+/g, ' ')
        .trim();
};

export type WordPositionMode = 'any' | 'start' | 'middle' | 'end';

const ARABIC_OR_DAGGER_CHAR_REGEX = /[\u0621-\u064A\u0670-\u0671'’‘^]/;

/**
 * Parses leading/trailing wildcard `*` in a single-word search query into a positional anchor:
 * - `*pattern`  -> 'end'    (word ends with pattern, e.g. *^ن -> عمرٰن، عدوٰن، الرحمـٰن)
 * - `pattern*`  -> 'start'  (word starts with pattern, e.g. رحم* -> رحمن، رحيم)
 * - `*pattern*` -> 'middle' (pattern strictly inside the word, neither start nor end)
 * Also preserves optional surah filter suffix (`@ البقرة` / `في سورة البقرة`).
 */
export const parseWordPositionQuery = (
    rawQuery: string | undefined | null
): { query: string; positionMode: WordPositionMode } => {
    if (!rawQuery) return { query: '', positionMode: 'any' };
    const trimmed = String(rawQuery).trim();
    if (!trimmed || (trimmed.startsWith('"') && trimmed.endsWith('"'))) {
        return { query: trimmed, positionMode: 'any' };
    }

    // Preserve optional surah suffix (`@ ...` or `في سورة ...`)
    let core = trimmed;
    let suffix = '';
    const surahSuffixMatch = trimmed.match(/^(.*?)(\s*(?:@\s*.+|\s+في سورة\s+.+|\s+في سوره\s+.+))$/);
    if (surahSuffixMatch) {
        core = surahSuffixMatch[1].trim();
        suffix = surahSuffixMatch[2];
    }

    // Only apply wildcard anchoring to single-token queries
    if (!core || /\s/.test(core)) {
        return { query: trimmed, positionMode: 'any' };
    }

    const hasLeadingStar = core.startsWith('*');
    const hasTrailingStar = core.endsWith('*');
    if (!hasLeadingStar && !hasTrailingStar) {
        return { query: trimmed, positionMode: 'any' };
    }

    const stripped = core.replace(/^\*+/, '').replace(/\*+$/, '').trim();
    if (!stripped || !ARABIC_OR_DAGGER_CHAR_REGEX.test(stripped)) {
        return { query: trimmed, positionMode: 'any' };
    }

    const positionMode: WordPositionMode =
        hasLeadingStar && hasTrailingStar ? 'middle' : hasLeadingStar ? 'end' : 'start';

    return {
        query: suffix ? `${stripped}${suffix}` : stripped,
        positionMode,
    };
};

/**
 * Checks whether a normalized word matches a normalized single-word query pattern
 * under the requested positional constraint (any / start / middle / end) or exact match.
 */
export const matchesWordByPosition = (
    word: string,
    pattern: string,
    positionMode: WordPositionMode = 'any',
    exactMatch = false
): boolean => {
    if (!word || !pattern) return false;
    if (exactMatch) return word === pattern;
    if (positionMode === 'start') return word.startsWith(pattern);
    if (positionMode === 'end') return word.endsWith(pattern);
    if (positionMode === 'middle') {
        return word.length > pattern.length + 1 && word.slice(1, -1).includes(pattern);
    }
    return word.includes(pattern);
};

// This helper strips all diacritics, harakat, tanween, pause marks, and Quranic signs for clean plain text.
export const stripDiacritics = (text: string | undefined | null | number): string => {
    if (!text) return '';
    return String(text)
        // Remove Quranic annotation signs, pause marks (U+06D6 to U+06ED, U+0610 to U+061A, U+08D3 to U+08FF), dagger alif, and kerning marks
        .replace(/[\u0610-\u061A\u06D6-\u06ED\u08D3-\u08FF\u0670\u200A\u2060\u200B]/g, '')
        // Remove Tashkeel: Fatha, Damma, Kasra, Tanween, Shadda, Sukun, Superscript marks
        .replace(/[\u064B-\u065F]/g, '')
        // Remove Tatweel / Kashida
        .replace(/ـ/g, '')
        // Replace multiple spaces with a single space
        .replace(/\s+/g, ' ')
        .trim();
};

// This helper cleans a surah name for clean display (e.g., for copying or UI titles).
export const formatSurahNameForDisplay = (name: string | undefined | null | number): string => {
    if (!name) return '';
    
    // Preserve Alif + combining Maddah (e.g. آلِ -> آل) before stripping diacritics
    const normalizedMadda = String(name).replace(/ا\u0653/g, 'آ');

    // Remove all common Arabic diacritics (tashkeel), Shadda, and Quranic annotation marks
    const diacriticsRegex = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF\u200A\u2060\u200B]/g;
    let cleaned = normalizedMadda.replace(diacriticsRegex, '').replace(/ـ/g, '').trim();

    // Replace Alif Wasla (ٱ) with plain Alif (ا)
    cleaned = cleaned.replace(/ٱ/g, 'ا');

    // Remove any leading "سورة" or "سوره" prefix
    cleaned = cleaned.replace(/^(سورة|سوره)\s*/i, '');

    return cleaned.trim();
};

/**
 * Formats the raw text of an ayah according to the chosen CopyTextFormat.
 */
export const formatAyahText = (rawText: string | undefined | null | number, textFormat: CopyTextFormat = 'clean', fontStyle?: string): string => {
    if (!rawText) return '';
    let text = String(rawText);

    if (textFormat === 'clean') {
        // Strip all diacritics, harakat, and recitation pause marks for raw plain text
        return stripDiacritics(text);
    }

    if (textFormat === 'tashkeel' || textFormat === 'imlaei') {
        // Remove Quranic recitation pause marks (U+06D6 to U+06ED) while keeping standard Arabic diacritics
        const pauseMarksRegex = /[\u06D6-\u06ED]/g;
        return text.replace(/[\u200A\u2060\u200B]/g, '').replace(pauseMarksRegex, '').replace(/ـ/g, '').replace(/[ \t]+/g, ' ').trim();
    }

    if (textFormat === 'current_view') {
        return text.trim();
    }

    return stripDiacritics(text);
};

/**
 * Formats a single ayah for copying to clipboard according to user settings.
 */
export const formatAyahForCopy = ({
    ayahText,
    surahName,
    surahNumber,
    ayahNumber,
    textFormat = 'clean',
    citationFormat = 'none',
    fontStyle
}: {
    ayahText: string;
    surahName?: string;
    surahNumber?: number;
    ayahNumber: number;
    textFormat?: CopyTextFormat;
    citationFormat?: CopyCitationFormat;
    fontStyle?: string;
}): string => {
    const formattedText = formatAyahText(ayahText, textFormat, fontStyle);
    const cleanSurahName = formatSurahNameForDisplay(surahName || (surahNumber ? `سورة ${surahNumber}` : ''));

    switch (citationFormat) {
        case 'none':
            return formattedText;
        case 'number_only':
            return `${formattedText} (${ayahNumber})`;
        case 'short':
            return cleanSurahName ? `${formattedText} (${cleanSurahName}: ${ayahNumber})` : `${formattedText} (${ayahNumber})`;
        case 'long':
            return cleanSurahName 
                ? `"${formattedText}" (سورة ${cleanSurahName} - الآية ${ayahNumber})`
                : `"${formattedText}" (الآية ${ayahNumber})`;
        case 'quran_brackets':
            return `﴿${formattedText}﴾`;
        case 'quran_brackets_with_ref':
            return cleanSurahName
                ? `﴿${formattedText}﴾ (${cleanSurahName}: ${ayahNumber})`
                : `﴿${formattedText}﴾ (${ayahNumber})`;
        default:
            return formattedText;
    }
};

/**
 * Formats multiple ayahs for copying to clipboard according to user settings.
 */
export const formatMultipleAyahsForCopy = (
    ayahs: { text: string; surahName?: string; surahNumber?: number; ayahNumber: number }[],
    {
        textFormat = 'clean',
        citationFormat = 'none',
        multiFormat = 'numbers_as_separators',
        fontStyle
    }: {
        textFormat?: CopyTextFormat;
        citationFormat?: CopyCitationFormat;
        multiFormat?: CopyMultiFormat;
        fontStyle?: string;
    }
): string => {
    if (!ayahs || ayahs.length === 0) return '';

    const sortedAyahs = [...ayahs].sort((a, b) => {
        if (a.surahNumber && b.surahNumber && a.surahNumber !== b.surahNumber) {
            return a.surahNumber - b.surahNumber;
        }
        return a.ayahNumber - b.ayahNumber;
    });

    if (multiFormat === 'numbers_as_separators') {
        // If only 1 ayah is passed in multiple selection with default 'none' citation, return just the plain ayah text
        if (sortedAyahs.length === 1 && citationFormat === 'none') {
            return formatAyahText(sortedAyahs[0].text, textFormat, fontStyle);
        }
        // Puts ayah numbers as separators between multiple ayahs with NO surah name
        // e.g. "نص الآية الأولى (1) نص الآية الثانية (2)"
        return sortedAyahs.map(a => {
            const formatted = formatAyahText(a.text, textFormat, fontStyle);
            return `${formatted} (${a.ayahNumber})`;
        }).join(' ');
    }

    if (multiFormat === 'consecutive_with_surah' || multiFormat === 'consecutive') {
        // Group by Surah, put ayah numbers, and append Surah name at the end
        const grouped = sortedAyahs.reduce((acc, curr) => {
            const sName = formatSurahNameForDisplay(curr.surahName || (curr.surahNumber ? `سورة ${curr.surahNumber}` : ''));
            if (!acc[sName]) acc[sName] = [];
            acc[sName].push(curr);
            return acc;
        }, {} as Record<string, typeof sortedAyahs>);

        const sections: string[] = [];
        for (const [surahName, sAyahs] of Object.entries(grouped)) {
            const joined = sAyahs.map(a => {
                const formatted = formatAyahText(a.text, textFormat, fontStyle);
                return `${formatted} (${a.ayahNumber})`;
            }).join(' ');

            if (surahName) {
                sections.push(`${joined}\n[سورة ${surahName}]`);
            } else {
                sections.push(joined);
            }
        }
        return sections.join('\n\n---\n\n');
    }

    if (multiFormat === 'plain_continuous') {
        // Continuous text without any numbers or separators
        return sortedAyahs.map(a => formatAyahText(a.text, textFormat, fontStyle)).join(' ');
    }

    if (multiFormat === 'separated') {
        // Each ayah formatted individually using the selected single-ayah citation format
        return sortedAyahs.map(a => formatAyahForCopy({
            ayahText: a.text,
            surahName: a.surahName,
            surahNumber: a.surahNumber,
            ayahNumber: a.ayahNumber,
            textFormat,
            citationFormat,
            fontStyle
        })).join('\n\n');
    }

    // Fallback
    return sortedAyahs.map(a => {
        const formatted = formatAyahText(a.text, textFormat, fontStyle);
        return `${formatted} (${a.ayahNumber})`;
    }).join(' ');
};

export const copyToClipboard = async (text: string): Promise<boolean> => {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        return false;
    }
};


export function calculateTextSimilarity(w1: string, w2: string): number {
    if (!w1 && !w2) return 1;
    if (!w1 || !w2) return 0;
    if (String(w1).includes(String(w2)) || String(w2).includes(String(w1))) return 1;
    const s1 = String(w1).replace(/[اويىءأإآؤئهة]/g, "");
    const s2 = String(w2).replace(/[اويىءأإآؤئهة]/g, "");
    if (s1 === s2 && s1.length > 0) return 0.5;
    return 0;
}

export function alignUthmaniToImlaei(uthmaniRawWords: string[], imlaeiText: string, queryWords: string[]) {
    const imlaeiWords = imlaeiText.split(/\s+/).filter(Boolean);
    const imlaeiNorm = imlaeiWords.map(normalizeArabicText);
    const uthmaniNorm = uthmaniRawWords.map(normalizeArabicText);
    
    const matchedImlaei = new Set<number>();
    for (let i = 0; i < imlaeiNorm.length; i++) {
        for (const q of queryWords) {
            const nq = normalizeArabicText(q);
            if (imlaeiNorm[i].includes(nq)) matchedImlaei.add(i);
        }
    }
    
    const dp: number[][] = Array(uthmaniNorm.length + 1).fill(null).map(() => Array(imlaeiNorm.length + 1).fill(0));
    
    for (let i = 1; i <= uthmaniNorm.length; i++) {
        for (let j = 1; j <= imlaeiNorm.length; j++) {
            const uW = uthmaniNorm[i-1];
            const iW = imlaeiNorm[j-1];
            if (uW === "") {
                dp[i][j] = dp[i-1][j];
            } else {
                const match = dp[i-1][j-1] + (calculateTextSimilarity(uW, iW) > 0 ? 1 : 0);
                dp[i][j] = Math.max(match, dp[i-1][j], dp[i][j-1]);
            }
        }
    }
    
    const result = Array(uthmaniRawWords.length).fill(null).map(() => ({ highlight: false, imlaeiWord: "", imlaeiIndex: -1 }));
    let i = uthmaniNorm.length, j = imlaeiNorm.length;
    while (i > 0 && j > 0) {
        if (uthmaniNorm[i-1] === "") {
            i--; continue;
        }
        const uW = uthmaniNorm[i-1];
        const iW = imlaeiNorm[j-1];
        
        if (calculateTextSimilarity(uW, iW) > 0 && dp[i][j] === dp[i-1][j-1] + 1) {
            result[i-1] = {
                highlight: matchedImlaei.has(j-1),
                imlaeiWord: imlaeiWords[j-1],
                imlaeiIndex: j-1
            };
            i--; j--;
        } else if (dp[i-1][j] >= dp[i][j-1]) {
            i--;
        } else {
            j--;
        }
    }
    return result;
}

export function getUthmaniToImlaeiMap(uthmaniRawWords: string[], imlaeiText: string) {
    // Filter out standalone punctuation / pause symbols (like ۛ) from imlaei words while preserving their exact original positions
    const allImlaeiWords = imlaeiText.split(/\s+/).filter(Boolean);
    const imlaeiEntries: { word: string; originalIndex: number; norm: string }[] = [];
    allImlaeiWords.forEach((w, idx) => {
        const norm = normalizeArabicText(w);
        if (norm.length > 0) {
            imlaeiEntries.push({ word: w, originalIndex: idx, norm });
        }
    });

    const uthmaniNorm = uthmaniRawWords.map(normalizeArabicText);
    const imlaeiNorm = imlaeiEntries.map(e => e.norm);
    
    // A full match outranks a partial one, so لهم never takes the place of أعمالهم.
    const matchScore = (uW: string, iW: string) => uW === iW ? 2
        : uW.length >= 3 && iW.length >= 3 && (uW.includes(iW) || iW.includes(uW)) ? 1 : 0;

    const dp: number[][] = Array(uthmaniNorm.length + 1).fill(null).map(() => Array(imlaeiNorm.length + 1).fill(0));
    
    for (let i = 1; i <= uthmaniNorm.length; i++) {
        for (let j = 1; j <= imlaeiNorm.length; j++) {
            const uW = uthmaniNorm[i-1];
            const iW = imlaeiNorm[j-1];
            if (uW === "") {
                dp[i][j] = dp[i-1][j];
            } else {
                const score = matchScore(uW, iW);
                const match = dp[i-1][j-1] + score;
                dp[i][j] = Math.max(match, dp[i-1][j], dp[i][j-1]);
            }
        }
    }
    
    const result = Array(uthmaniRawWords.length).fill(null).map(() => ({ imlaeiWord: "", imlaeiIndex: -1 }));
    let i = uthmaniNorm.length, j = imlaeiNorm.length;
    while (i > 0 && j > 0) {
        if (uthmaniNorm[i-1] === "") {
            i--; continue;
        }
        const uW = uthmaniNorm[i-1];
        const iW = imlaeiNorm[j-1];
        const score = matchScore(uW, iW);
        
        if (score > 0 && dp[i][j] === dp[i-1][j-1] + score) {
            result[i-1] = {
                imlaeiWord: imlaeiEntries[j-1].word,
                imlaeiIndex: imlaeiEntries[j-1].originalIndex
            };
            i--; j--;
        } else if (dp[i-1][j] >= dp[i][j-1]) {
            i--;
        } else {
            j--;
        }
    }

    // Words spelled differently in the two scripts (السموت / السماوات) never match by letters:
    // pair them in order wherever both texts have the same number of words between two matched words.
    let gap: number[] = [];
    let nextEntry = 0;
    for (let u = 0; u <= uthmaniNorm.length; u++) {
        if (uthmaniNorm[u] === "") continue;
        const atEnd = u === uthmaniNorm.length;
        if (!atEnd && result[u].imlaeiIndex === -1) {
            gap.push(u);
            continue;
        }
        const entry = atEnd ? imlaeiEntries.length : imlaeiEntries.findIndex(e => e.originalIndex === result[u].imlaeiIndex);
        if (gap.length === entry - nextEntry) {
            gap.forEach((g, k) => {
                const { word, originalIndex } = imlaeiEntries[nextEntry + k];
                result[g] = { imlaeiWord: word, imlaeiIndex: originalIndex };
            });
        }
        gap = [];
        nextEntry = entry + 1;
    }
    return result;
}
