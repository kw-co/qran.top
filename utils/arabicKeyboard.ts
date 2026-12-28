/**
 * Live English (QWERTY) -> Standard Arabic (Arabic 101) keyboard auto-converter.
 *
 * Designed specifically for Quran search inputs:
 * - Converts Latin QWERTY keystrokes to their standard Arabic 101 equivalents as you type.
 * - Preserves Quran search syntax: digits (0-9), dagger-alif (^), word-position (*),
 *   surah:ayah colon (:), range hyphen (-), and dual-number Zaytouna slash after digits (e.g. 160/190).
 * - Handles multi-character mappings ('b' -> 'لا', 'G' -> 'لأ', 'T' -> 'لإ', 'B' -> 'لآ')
 *   while returning the exact updated caret offset so mid-word editing never jumps.
 */

const LOWERCASE_ARABIC_101_MAP: Record<string, string> = {
    q: 'ض',
    w: 'ص',
    e: 'ث',
    r: 'ق',
    t: 'ف',
    y: 'غ',
    u: 'ع',
    i: 'ه',
    o: 'خ',
    p: 'ح',
    '[': 'ج',
    ']': 'د',
    a: 'ش',
    s: 'س',
    d: 'ي',
    f: 'ب',
    g: 'ل',
    h: 'ا',
    j: 'ت',
    k: 'ن',
    l: 'م',
    ';': 'ك',
    "'": 'ط',
    z: 'ئ',
    x: 'ء',
    c: 'ؤ',
    v: 'ر',
    b: 'لا',
    n: 'ى',
    m: 'ة',
    ',': 'و',
    '.': 'ز',
    '`': 'ذ',
};

// Shifted Arabic 101 keys that produce distinct Arabic letters (hamza & lam-alif forms)
const SHIFTED_ARABIC_LETTER_MAP: Record<string, string> = {
    H: 'أ',
    Y: 'إ',
    N: 'آ',
    G: 'لأ',
    T: 'لإ',
    B: 'لآ',
};

const DIGIT_REGEX = /[0-9٠-٩۰-۹]/;

function convertChunk(
    text: string,
    prevCharBeforeChunk: string,
    treatUpperAsLower: boolean
): { out: string; changed: boolean } {
    if (!text) return { out: '', changed: false };

    let out = '';
    let changed = false;
    let prevChar = prevCharBeforeChunk;

    for (let i = 0; i < text.length; i++) {
        const ch = text[i];

        // Context-aware slash '/': keep as '/' right after a digit (e.g. "160/190"),
        // otherwise map to Arabic 'ظ' (standard Arabic 101 layout).
        if (ch === '/') {
            if (DIGIT_REGEX.test(prevChar)) {
                out += ch;
                prevChar = ch;
            } else {
                out += 'ظ';
                prevChar = 'ظ';
                changed = true;
            }
            continue;
        }

        // Preserve special search operators & punctuation not in the letter map:
        // digits, ^, *, :, -, ?, !, spaces, Arabic chars, etc.
        if (!treatUpperAsLower && SHIFTED_ARABIC_LETTER_MAP[ch]) {
            const mapped = SHIFTED_ARABIC_LETTER_MAP[ch];
            out += mapped;
            prevChar = mapped[mapped.length - 1];
            changed = true;
            continue;
        }

        const lower = ch.toLowerCase();
        if (LOWERCASE_ARABIC_101_MAP[lower] && (ch === lower || (ch >= 'A' && ch <= 'Z'))) {
            const mapped = LOWERCASE_ARABIC_101_MAP[lower];
            out += mapped;
            prevChar = mapped[mapped.length - 1];
            changed = true;
            continue;
        }

        out += ch;
        prevChar = ch;
    }

    return { out, changed };
}

export interface ArabicKeyboardConvertResult {
    value: string;
    changed: boolean;
    selectionStart: number | null;
}

/**
 * Converts an input string from English QWERTY layout to Arabic 101 while preserving caret position.
 *
 * @param rawValue The current input value from the change event.
 * @param selectionStart Current input.selectionStart (or null if unavailable).
 * @param options Optional flags (e.g. capsLockActive to avoid turning ALL-CAPS into hamzas).
 */
export function convertQwertyToArabicInput(
    rawValue: string,
    selectionStart: number | null,
    options?: { capsLockActive?: boolean }
): ArabicKeyboardConvertResult {
    if (!rawValue) {
        return { value: rawValue, changed: false, selectionStart };
    }

    // If CapsLock is active or user pasted an ALL-CAPS Latin string (>= 2 uppercase letters and 0 lowercase),
    // map uppercase letters as normal lowercase Arabic letters (e.g. "HGGI" -> "الله").
    const latinLetters = rawValue.match(/[A-Za-z]/g);
    const isAllCapsPaste =
        Boolean(latinLetters && latinLetters.length >= 2) &&
        !/[a-z]/.test(rawValue);
    const treatUpperAsLower = Boolean(options?.capsLockActive || isAllCapsPaste);

    const safeCaret =
        typeof selectionStart === 'number' && selectionStart >= 0 && selectionStart <= rawValue.length
            ? selectionStart
            : rawValue.length;

    const prefix = rawValue.slice(0, safeCaret);
    const suffix = rawValue.slice(safeCaret);

    const prefixRes = convertChunk(prefix, '', treatUpperAsLower);
    const lastPrefixChar = prefixRes.out.length > 0 ? prefixRes.out[prefixRes.out.length - 1] : '';
    const suffixRes = convertChunk(suffix, lastPrefixChar, treatUpperAsLower);

    const changed = prefixRes.changed || suffixRes.changed;
    if (!changed) {
        return { value: rawValue, changed: false, selectionStart };
    }

    return {
        value: prefixRes.out + suffixRes.out,
        changed: true,
        selectionStart: typeof selectionStart === 'number' ? prefixRes.out.length : null,
    };
}
