/**
 * utils/fawatihNumberEngine.ts
 * 
 * محرك رياضي قرآني لتحليل الأعداد (أولي/مركّب، قواسم، عوامل أولية)
 * وتمثيلها بفواتح السور والحروف النورانية الـ 14 وفق شروط صارمة:
 * 1. الترتيب المصحفي بدون تكرار (فواتح السور الفريدة).
 * 2. تكرار «حم» مع ما بعدها من الفواتح (عسق، ق، ن) بترتيب المصحف.
 * 3. الحروف النورانية الـ 14 مرتّبة بترتيب أول ظهورها في المصحف بدون تكرار.
 * 4. سلسلة سور الفواتح الـ 29 بترتيب المصحف.
 * بدعم الأنظمة الثلاثة: الزيتونة 🫒، المشرقي، والمغربي.
 */

export type JummalSystem = 'eastern' | 'western' | 'zaytouna';
import {
    stripForUthmaniJummal,
    calculateWordJummal,
    resolveJummalDirection,
    findZaytounaPivotTokenIndex,
    ZAYTOUNA_PIVOT_SURAH,
    ZAYTOUNA_PIVOT_AYAH
} from './jummalEngine';

export interface NooraniLetterInfo {
    char: string;
    name: string;
    mushafOrder: number; // 1..14 بترتيب أول ظهور في الفواتح
    firstSurahNumber: number;
    firstSurahName: string;
    valueEastern: number;
    valueWestern: number;
    valueZaytounaPositional: number;
    differs: boolean; // س، ص
    surahCount: number;
}

export interface QuranicFatihahInfo {
    id: string;
    text: string;
    letters: string[];
    mushafOrder: number; // 1..14 بترتيب أول ظهور في المصحف
    firstSurahNumber: number;
    surahCount: number;
    surahNumbers: number[];
    surahNames: string[];
    valueEastern: number;
    valueWestern: number;
    valueZaytouna: number;
    zaytounaBranch: 'eastern' | 'western' | 'dual';
    differs: boolean;
}

export interface OrderedBlock {
    kind: 'fatihah' | 'letter';
    text: string;
    value: number;
    repeatCount: number; // 1 غالباً، أو k >= 2 في حالة تكرار حم
    surahLabel: string; // رقم السورة أو السور
    mushafOrder: number;
    zaytounaBranch?: 'eastern' | 'western' | 'dual';
}

export interface StrictRepresentation {
    id: string;
    ruleType: 'unique_fawatih' | 'hameem_repeat' | 'unique_letters' | 'mushaf_29';
    isTailOnlyHaMeem?: boolean; // صحيح إذا كان فقط حم متكررة + ما بعدها (عسق، ق، ن)
    system: JummalSystem;
    targetNumber: number;
    blocks: OrderedBlock[];
    expression: string;
    compactLetters: string;
    blockCount: number;
    totalItemsCount: number;
}

export interface DivisorInfo {
    value: number;
    isPrime: boolean;
    directLetters: string[];
    directFawatih: string[];
    orderedNooraniExpr: string; // أقرب/أقصر تمثيل نوراني مرتب للقاسم
}

export interface PrimeFactorInfo {
    prime: number;
    power: number;
    directEquivalent: string;
}

export interface NumberMathAnalysis {
    number: number;
    classification: 'unity' | 'prime' | 'composite';
    isPrime: boolean;
    isEven: boolean;
    digitSum: number;
    digitalRoot: number;
    divisorsCount: number;
    divisorsSum: number;
    divisors: DivisorInfo[];
    primeFactors: PrimeFactorInfo[];
    directMatches: {
        text: string;
        kind: 'fatihah' | 'letter';
        detail: string;
    }[];
}

export interface StrictSolveResult {
    system: JummalSystem;
    targetNumber: number;
    uniqueOrderedFawatih: StrictRepresentation[];
    haMeemRepeatOrdered: StrictRepresentation[];
    uniqueOrderedNooraniLetters: StrictRepresentation[];
    mushaf29Ordered: StrictRepresentation[];
}

export interface ZaytounaRuleSummary {
    axis60: string;
    deltaSeen240: string;
    deltaSad30: string;
}

// ============================================================================
// 1. الحروف النورانية الـ 14 مرتّبة بترتيب أول ظهورها في المصحف الشريف
// ============================================================================
export const NOORANI_LETTERS_MUSHAF_ORDER: NooraniLetterInfo[] = [
    { char: 'ا', name: 'ألف', mushafOrder: 1, firstSurahNumber: 2, firstSurahName: 'البقرة (الم)', valueEastern: 1, valueWestern: 1, valueZaytounaPositional: 1, differs: false, surahCount: 13 },
    { char: 'ل', name: 'لام', mushafOrder: 2, firstSurahNumber: 2, firstSurahName: 'البقرة (الم)', valueEastern: 30, valueWestern: 30, valueZaytounaPositional: 30, differs: false, surahCount: 13 },
    { char: 'م', name: 'ميم', mushafOrder: 3, firstSurahNumber: 2, firstSurahName: 'البقرة (الم)', valueEastern: 40, valueWestern: 40, valueZaytounaPositional: 40, differs: false, surahCount: 17 },
    { char: 'ص', name: 'صاد', mushafOrder: 4, firstSurahNumber: 7, firstSurahName: 'الأعراف (المص)', valueEastern: 90, valueWestern: 60, valueZaytounaPositional: 90, differs: true, surahCount: 3 },
    { char: 'ر', name: 'راء', mushafOrder: 5, firstSurahNumber: 10, firstSurahName: 'يونس (الر)', valueEastern: 200, valueWestern: 200, valueZaytounaPositional: 200, differs: false, surahCount: 6 },
    { char: 'ك', name: 'كاف', mushafOrder: 6, firstSurahNumber: 19, firstSurahName: 'مريم (كهيعص)', valueEastern: 20, valueWestern: 20, valueZaytounaPositional: 20, differs: false, surahCount: 1 },
    { char: 'هـ', name: 'هاء', mushafOrder: 7, firstSurahNumber: 19, firstSurahName: 'مريم (كهيعص)', valueEastern: 5, valueWestern: 5, valueZaytounaPositional: 5, differs: false, surahCount: 2 },
    { char: 'ي', name: 'ياء', mushafOrder: 8, firstSurahNumber: 19, firstSurahName: 'مريم (كهيعص)', valueEastern: 10, valueWestern: 10, valueZaytounaPositional: 10, differs: false, surahCount: 2 },
    { char: 'ع', name: 'عين', mushafOrder: 9, firstSurahNumber: 19, firstSurahName: 'مريم (كهيعص)', valueEastern: 70, valueWestern: 70, valueZaytounaPositional: 70, differs: false, surahCount: 2 },
    { char: 'ط', name: 'طاء', mushafOrder: 10, firstSurahNumber: 20, firstSurahName: 'طه (طه)', valueEastern: 9, valueWestern: 9, valueZaytounaPositional: 9, differs: false, surahCount: 4 },
    { char: 'س', name: 'سين', mushafOrder: 11, firstSurahNumber: 26, firstSurahName: 'الشعراء (طسم)', valueEastern: 60, valueWestern: 300, valueZaytounaPositional: 300, differs: true, surahCount: 5 },
    { char: 'ح', name: 'حاء', mushafOrder: 12, firstSurahNumber: 40, firstSurahName: 'غافر (حم)', valueEastern: 8, valueWestern: 8, valueZaytounaPositional: 8, differs: false, surahCount: 7 },
    { char: 'ق', name: 'قاف', mushafOrder: 13, firstSurahNumber: 42, firstSurahName: 'الشورى (عسق)', valueEastern: 100, valueWestern: 100, valueZaytounaPositional: 100, differs: false, surahCount: 2 },
    { char: 'ن', name: 'نون', mushafOrder: 14, firstSurahNumber: 68, firstSurahName: 'القلم (ن)', valueEastern: 50, valueWestern: 50, valueZaytounaPositional: 50, differs: false, surahCount: 1 },
];

// ============================================================================
// 2. فواتح السور الـ 14 الفريدة مرتّبة بترتيب المصحف الشريف
// ============================================================================
export const QURANIC_FAWATIH_MUSHAF_ORDER: QuranicFatihahInfo[] = [
    { id: 'alm', text: 'الم', letters: ['ا', 'ل', 'م'], mushafOrder: 1, firstSurahNumber: 2, surahCount: 6, surahNumbers: [2, 3, 29, 30, 31, 32], surahNames: ['البقرة (2)', 'آل عمران (3)', 'العنكبوت (29)', 'الروم (30)', 'لقمان (31)', 'السجدة (32)'], valueEastern: 71, valueWestern: 71, valueZaytouna: 71, zaytounaBranch: 'dual', differs: false },
    { id: 'alms', text: 'المص', letters: ['ا', 'ل', 'م', 'ص'], mushafOrder: 2, firstSurahNumber: 7, surahCount: 1, surahNumbers: [7], surahNames: ['الأعراف (7)'], valueEastern: 161, valueWestern: 131, valueZaytouna: 161, zaytounaBranch: 'eastern', differs: true },
    { id: 'alr', text: 'الر', letters: ['ا', 'ل', 'ر'], mushafOrder: 3, firstSurahNumber: 10, surahCount: 5, surahNumbers: [10, 11, 12, 14, 15], surahNames: ['يونس (10)', 'هود (11)', 'يوسف (12)', 'إبراهيم (14)', 'الحجر (15)'], valueEastern: 231, valueWestern: 231, valueZaytouna: 231, zaytounaBranch: 'eastern', differs: false },
    { id: 'almr', text: 'المر', letters: ['ا', 'ل', 'م', 'ر'], mushafOrder: 4, firstSurahNumber: 13, surahCount: 1, surahNumbers: [13], surahNames: ['الرعد (13)'], valueEastern: 271, valueWestern: 271, valueZaytouna: 271, zaytounaBranch: 'eastern', differs: false },
    { id: 'khyas', text: 'كهيعص', letters: ['ك', 'هـ', 'ي', 'ع', 'ص'], mushafOrder: 5, firstSurahNumber: 19, surahCount: 1, surahNumbers: [19], surahNames: ['مريم (19)'], valueEastern: 195, valueWestern: 165, valueZaytouna: 195, zaytounaBranch: 'eastern', differs: true },
    { id: 'th', text: 'طه', letters: ['ط', 'هـ'], mushafOrder: 6, firstSurahNumber: 20, surahCount: 1, surahNumbers: [20], surahNames: ['طه (20)'], valueEastern: 14, valueWestern: 14, valueZaytouna: 14, zaytounaBranch: 'eastern', differs: false },
    { id: 'tsm', text: 'طسم', letters: ['ط', 'س', 'م'], mushafOrder: 7, firstSurahNumber: 26, surahCount: 2, surahNumbers: [26, 28], surahNames: ['الشعراء (26)', 'القصص (28)'], valueEastern: 109, valueWestern: 349, valueZaytouna: 349, zaytounaBranch: 'western', differs: true },
    { id: 'ts', text: 'طس', letters: ['ط', 'س'], mushafOrder: 8, firstSurahNumber: 27, surahCount: 1, surahNumbers: [27], surahNames: ['النمل (27)'], valueEastern: 69, valueWestern: 309, valueZaytouna: 309, zaytounaBranch: 'western', differs: true },
    { id: 'ys', text: 'يس', letters: ['ي', 'س'], mushafOrder: 9, firstSurahNumber: 36, surahCount: 1, surahNumbers: [36], surahNames: ['يس (36)'], valueEastern: 70, valueWestern: 310, valueZaytouna: 310, zaytounaBranch: 'western', differs: true },
    { id: 's', text: 'ص', letters: ['ص'], mushafOrder: 10, firstSurahNumber: 38, surahCount: 1, surahNumbers: [38], surahNames: ['ص (38)'], valueEastern: 90, valueWestern: 60, valueZaytouna: 60, zaytounaBranch: 'western', differs: true },
    { id: 'hm', text: 'حم', letters: ['ح', 'م'], mushafOrder: 11, firstSurahNumber: 40, surahCount: 7, surahNumbers: [40, 41, 42, 43, 44, 45, 46], surahNames: ['غافر (40)', 'فصلت (41)', 'الشورى (42)', 'الزخرف (43)', 'الدخان (44)', 'الجاثية (45)', 'الأحقاف (46)'], valueEastern: 48, valueWestern: 48, valueZaytouna: 48, zaytounaBranch: 'western', differs: false },
    { id: 'asq', text: 'عسق', letters: ['ع', 'س', 'ق'], mushafOrder: 12, firstSurahNumber: 42, surahCount: 1, surahNumbers: [42], surahNames: ['الشورى (42:2)'], valueEastern: 230, valueWestern: 470, valueZaytouna: 470, zaytounaBranch: 'western', differs: true },
    { id: 'q', text: 'ق', letters: ['ق'], mushafOrder: 13, firstSurahNumber: 50, surahCount: 1, surahNumbers: [50], surahNames: ['ق (50)'], valueEastern: 100, valueWestern: 100, valueZaytouna: 100, zaytounaBranch: 'western', differs: false },
    { id: 'n', text: 'ن', letters: ['ن'], mushafOrder: 14, firstSurahNumber: 68, surahCount: 1, surahNumbers: [68], surahNames: ['القلم (68)'], valueEastern: 50, valueWestern: 50, valueZaytouna: 50, zaytounaBranch: 'western', differs: false },
];

// الكتلة المركبة للشورى (حم عسق) عند عدم استخدام حم مفردة
export const HM_ASQ_COMBINED: QuranicFatihahInfo = {
    id: 'hm_asq',
    text: 'حم عسق',
    letters: ['ح', 'م', 'ع', 'س', 'ق'],
    mushafOrder: 12,
    firstSurahNumber: 42,
    surahCount: 1,
    surahNumbers: [42],
    surahNames: ['الشورى (42)'],
    valueEastern: 278,
    valueWestern: 518,
    valueZaytouna: 518,
    zaytounaBranch: 'western',
    differs: true,
};

// السور الـ 29 ذات الفواتح بترتيبها الكامل في المصحف الشريف
export interface Mushaf29Slot {
    slotIndex: number;
    surahNumbers: number[];
    surahLabel: string;
    fatihahId: string;
    text: string;
    maxCount: number;
    valueEastern: number;
    valueWestern: number;
    valueZaytouna: number;
    zaytounaBranch: 'eastern' | 'western' | 'dual';
}

export const MUSHAF_29_SLOTS: Mushaf29Slot[] = [
    { slotIndex: 1, surahNumbers: [2, 3], surahLabel: 'سورة 2–3', fatihahId: 'alm', text: 'الم', maxCount: 2, valueEastern: 71, valueWestern: 71, valueZaytouna: 71, zaytounaBranch: 'dual' },
    { slotIndex: 2, surahNumbers: [7], surahLabel: 'سورة 7', fatihahId: 'alms', text: 'المص', maxCount: 1, valueEastern: 161, valueWestern: 131, valueZaytouna: 161, zaytounaBranch: 'eastern' },
    { slotIndex: 3, surahNumbers: [10, 11, 12], surahLabel: 'سورة 10–12', fatihahId: 'alr', text: 'الر', maxCount: 3, valueEastern: 231, valueWestern: 231, valueZaytouna: 231, zaytounaBranch: 'eastern' },
    { slotIndex: 4, surahNumbers: [13], surahLabel: 'سورة 13', fatihahId: 'almr', text: 'المر', maxCount: 1, valueEastern: 271, valueWestern: 271, valueZaytouna: 271, zaytounaBranch: 'eastern' },
    { slotIndex: 5, surahNumbers: [14, 15], surahLabel: 'سورة 14–15', fatihahId: 'alr', text: 'الر', maxCount: 2, valueEastern: 231, valueWestern: 231, valueZaytouna: 231, zaytounaBranch: 'eastern' },
    { slotIndex: 6, surahNumbers: [19], surahLabel: 'سورة 19', fatihahId: 'khyas', text: 'كهيعص', maxCount: 1, valueEastern: 195, valueWestern: 165, valueZaytouna: 195, zaytounaBranch: 'eastern' },
    { slotIndex: 7, surahNumbers: [20], surahLabel: 'سورة 20', fatihahId: 'th', text: 'طه', maxCount: 1, valueEastern: 14, valueWestern: 14, valueZaytouna: 14, zaytounaBranch: 'eastern' },
    { slotIndex: 8, surahNumbers: [26], surahLabel: 'سورة 26', fatihahId: 'tsm', text: 'طسم', maxCount: 1, valueEastern: 109, valueWestern: 349, valueZaytouna: 349, zaytounaBranch: 'western' },
    { slotIndex: 9, surahNumbers: [27], surahLabel: 'سورة 27', fatihahId: 'ts', text: 'طس', maxCount: 1, valueEastern: 69, valueWestern: 309, valueZaytouna: 309, zaytounaBranch: 'western' },
    { slotIndex: 10, surahNumbers: [28], surahLabel: 'سورة 28', fatihahId: 'tsm', text: 'طسم', maxCount: 1, valueEastern: 109, valueWestern: 349, valueZaytouna: 349, zaytounaBranch: 'western' },
    { slotIndex: 11, surahNumbers: [29, 30, 31, 32], surahLabel: 'سورة 29–32', fatihahId: 'alm', text: 'الم', maxCount: 4, valueEastern: 71, valueWestern: 71, valueZaytouna: 71, zaytounaBranch: 'dual' },
    { slotIndex: 12, surahNumbers: [36], surahLabel: 'سورة 36', fatihahId: 'ys', text: 'يس', maxCount: 1, valueEastern: 70, valueWestern: 310, valueZaytouna: 310, zaytounaBranch: 'western' },
    { slotIndex: 13, surahNumbers: [38], surahLabel: 'سورة 38', fatihahId: 's', text: 'ص', maxCount: 1, valueEastern: 90, valueWestern: 60, valueZaytouna: 60, zaytounaBranch: 'western' },
    { slotIndex: 14, surahNumbers: [40, 41], surahLabel: 'سورة 40–41', fatihahId: 'hm', text: 'حم', maxCount: 2, valueEastern: 48, valueWestern: 48, valueZaytouna: 48, zaytounaBranch: 'western' },
    { slotIndex: 15, surahNumbers: [42], surahLabel: 'سورة 42 (حم)', fatihahId: 'hm', text: 'حم', maxCount: 1, valueEastern: 48, valueWestern: 48, valueZaytouna: 48, zaytounaBranch: 'western' },
    { slotIndex: 16, surahNumbers: [42], surahLabel: 'سورة 42 (عسق)', fatihahId: 'asq', text: 'عسق', maxCount: 1, valueEastern: 230, valueWestern: 470, valueZaytouna: 470, zaytounaBranch: 'western' },
    { slotIndex: 17, surahNumbers: [43, 44, 45, 46], surahLabel: 'سورة 43–46', fatihahId: 'hm', text: 'حم', maxCount: 4, valueEastern: 48, valueWestern: 48, valueZaytouna: 48, zaytounaBranch: 'western' },
    { slotIndex: 18, surahNumbers: [50], surahLabel: 'سورة 50', fatihahId: 'q', text: 'ق', maxCount: 1, valueEastern: 100, valueWestern: 100, valueZaytouna: 100, zaytounaBranch: 'western' },
    { slotIndex: 19, surahNumbers: [68], surahLabel: 'سورة 68', fatihahId: 'n', text: 'ن', maxCount: 1, valueEastern: 50, valueWestern: 50, valueZaytouna: 50, zaytounaBranch: 'western' },
];

export const QUICK_NUMBER_PRESETS = [
    114, 19, 7, 14, 24, 29, 30, 48, 60, 71, 109, 146, 195, 231, 240, 349, 604, 6236
];

// استخراج قيمة الحرف النوراني حسب النظام
export function getNooraniLetterVal(l: NooraniLetterInfo, system: JummalSystem): number {
    if (system === 'zaytouna') return l.valueZaytounaPositional;
    return system === 'western' ? l.valueWestern : l.valueEastern;
}

// استخراج قيمة الفاتحة حسب النظام
export function getFatihahVal(f: QuranicFatihahInfo, system: JummalSystem): number {
    if (system === 'zaytouna') return f.valueZaytouna;
    return system === 'western' ? f.valueWestern : f.valueEastern;
}

function getSlotVal(s: Mushaf29Slot, system: JummalSystem): number {
    if (system === 'zaytouna') return s.valueZaytouna;
    return system === 'western' ? s.valueWestern : s.valueEastern;
}

// ============================================================================
// أقنعة الحروف النورانية لمنع تداخل/تكرار الحرف الواحد بين فاتحتين مختلفتين
// ============================================================================
const NOORANI_CHAR_TO_BIT = new Map<string, number>(
    NOORANI_LETTERS_MUSHAF_ORDER.map((l, idx) => [l.char, 1 << idx])
);

export function computeNooraniLetterMask(letters: string[]): number {
    let mask = 0;
    for (const ch of letters) {
        const norm = ch === 'ه' ? 'هـ' : ch;
        mask |= NOORANI_CHAR_TO_BIT.get(norm) || 0;
    }
    return mask;
}

const FAWATIH_MASK_BY_ID = new Map<string, number>(
    [...QURANIC_FAWATIH_MUSHAF_ORDER, HM_ASQ_COMBINED].map(f => [f.id, computeNooraniLetterMask(f.letters)])
);

const FAWATIH_MASK_BY_TEXT = new Map<string, number>(
    [...QURANIC_FAWATIH_MUSHAF_ORDER, HM_ASQ_COMBINED].map(f => [f.text, computeNooraniLetterMask(f.letters)])
);

const FAWATIH_ID_BIT = new Map<string, number>(
    QURANIC_FAWATIH_MUSHAF_ORDER.map((f, idx) => [f.id, 1 << idx])
);

// لكل فاتحة (1..14)، ما هي الفواتح الأخرى التي تشترك معها في حرف نوراني واحد على الأقل؟
const FAWATIH_CONFLICT_MASK_BY_ID = new Map<string, number>(
    QURANIC_FAWATIH_MUSHAF_ORDER.map(f => {
        const myMask = FAWATIH_MASK_BY_ID.get(f.id) || 0;
        let conflict = 0;
        for (const other of QURANIC_FAWATIH_MUSHAF_ORDER) {
            if (other.id === f.id) continue;
            const otherMask = FAWATIH_MASK_BY_ID.get(other.id) || 0;
            if ((myMask & otherMask) !== 0) {
                conflict |= FAWATIH_ID_BIT.get(other.id) || 0;
            }
        }
        return [f.id, conflict];
    })
);

// ============================================================================
// 3. التحليل الرياضي الخالص + المقابلات النورانية
// ============================================================================
export function checkIsPrime(n: number): boolean {
    if (n < 2) return false;
    if (n === 2) return true;
    if (n % 2 === 0) return false;
    const limit = Math.floor(Math.sqrt(n));
    for (let i = 3; i <= limit; i += 2) {
        if (n % i === 0) return false;
    }
    return true;
}

function getCompactNooraniEquivalent(val: number, system: JummalSystem): string {
    if (val <= 0) return '—';

    // تطابق مباشر لحرف أو فاتحة؟
    const directF = QURANIC_FAWATIH_MUSHAF_ORDER.find(f => getFatihahVal(f, system) === val);
    const directL = NOORANI_LETTERS_MUSHAF_ORDER.find(l => getNooraniLetterVal(l, system) === val);
    if (directL && directF && directL.char !== directF.text) {
        return `${directL.char} / ${directF.text}`;
    }
    if (directF) return directF.text;
    if (directL) return directL.char;

    // محاولة تفكيك من الحروف النورانية الـ 14 المرتبة بدون تكرار (أقل عدد حروف)
    const uniqueLetterRes = solveOrderedUniqueNooraniLetters(val, system, 1);
    if (uniqueLetterRes.length > 0) {
        return uniqueLetterRes[0].blocks.map(b => b.text).join(' + ');
    }

    // محاولة من الفواتح مع تكرار حم
    const hmRes = solveHaMeemRepeatOrdered(val, system, 1);
    if (hmRes.length > 0) {
        return hmRes[0].blocks.map(b => b.repeatCount > 1 ? `${b.text}×${b.repeatCount}` : b.text).join(' + ');
    }

    // أو تمثيل موجز بالحروف النورانية (بأكبر قيم أولاً ثم ترتيبها)
    const letters = [...NOORANI_LETTERS_MUSHAF_ORDER]
        .map(l => ({ info: l, val: getNooraniLetterVal(l, system) }))
        .sort((a, b) => b.val - a.val);

    let rem = val;
    const counts = new Map<number, { info: NooraniLetterInfo; count: number }>();
    for (const item of letters) {
        if (item.val <= rem) {
            const c = Math.floor(rem / item.val);
            if (c > 0 && c <= 10) {
                counts.set(item.info.mushafOrder, { info: item.info, count: c });
                rem -= c * item.val;
            }
        }
        if (rem === 0) break;
    }

    if (rem === 0) {
        return Array.from(counts.values())
            .sort((a, b) => a.info.mushafOrder - b.info.mushafOrder)
            .map(x => (x.count > 1 ? `${x.info.char}×${x.count}` : x.info.char))
            .join(' + ');
    }

    return 'مركّب كبير';
}

export function analyzeNumberMath(n: number, system: JummalSystem): NumberMathAnalysis {
    const safeN = Math.max(1, Math.floor(n));
    const prime = checkIsPrime(safeN);
    const classification: NumberMathAnalysis['classification'] =
        safeN === 1 ? 'unity' : prime ? 'prime' : 'composite';

    // القواسم
    const smallDivs: number[] = [];
    const largeDivs: number[] = [];
    const root = Math.floor(Math.sqrt(safeN));
    for (let i = 1; i <= root; i++) {
        if (safeN % i === 0) {
            smallDivs.push(i);
            const pair = safeN / i;
            if (pair !== i) largeDivs.push(pair);
        }
    }
    const rawDivisors = [...smallDivs, ...largeDivs.reverse()];

    // العوامل الأولية
    const primeFactors: PrimeFactorInfo[] = [];
    let temp = safeN;
    for (let p = 2; p * p <= temp; p++) {
        if (temp % p === 0) {
            let power = 0;
            while (temp % p === 0) {
                temp /= p;
                power++;
            }
            primeFactors.push({
                prime: p,
                power,
                directEquivalent: getCompactNooraniEquivalent(p, system),
            });
        }
    }
    if (temp > 1) {
        primeFactors.push({
            prime: temp,
            power: 1,
            directEquivalent: getCompactNooraniEquivalent(temp, system),
        });
    }

    // مجموع الخانات والجذر الرقمي
    const digits = String(safeN).split('').map(Number);
    const digitSum = digits.reduce((a, b) => a + b, 0);
    const digitalRoot = 1 + ((safeN - 1) % 9);

    // تحليل كل قاسم مع مقابله النوراني
    const divisors: DivisorInfo[] = rawDivisors.slice(0, 64).map(d => {
        const directLetters = NOORANI_LETTERS_MUSHAF_ORDER
            .filter(l => getNooraniLetterVal(l, system) === d)
            .map(l => l.char);
        const directFawatih = QURANIC_FAWATIH_MUSHAF_ORDER
            .filter(f => getFatihahVal(f, system) === d)
            .map(f => f.text);

        return {
            value: d,
            isPrime: checkIsPrime(d),
            directLetters,
            directFawatih,
            orderedNooraniExpr: getCompactNooraniEquivalent(d, system),
        };
    });

    // تطابق مباشر للعدد نفسه
    const directMatches: NumberMathAnalysis['directMatches'] = [];
    for (const f of QURANIC_FAWATIH_MUSHAF_ORDER) {
        if (getFatihahVal(f, system) === safeN) {
            directMatches.push({
                text: f.text,
                kind: 'fatihah',
                detail: f.surahNames.join('، '),
            });
        }
    }
    if (getFatihahVal(HM_ASQ_COMBINED, system) === safeN) {
        directMatches.push({
            text: HM_ASQ_COMBINED.text,
            kind: 'fatihah',
            detail: HM_ASQ_COMBINED.surahNames.join('، '),
        });
    }
    for (const l of NOORANI_LETTERS_MUSHAF_ORDER) {
        if (getNooraniLetterVal(l, system) === safeN) {
            directMatches.push({
                text: l.char,
                kind: 'letter',
                detail: `${l.name} (${l.firstSurahName})`,
            });
        }
    }

    return {
        number: safeN,
        classification,
        isPrime: prime,
        isEven: safeN % 2 === 0,
        digitSum,
        digitalRoot,
        divisorsCount: rawDivisors.length,
        divisorsSum: rawDivisors.reduce((a, b) => a + b, 0),
        divisors,
        primeFactors,
        directMatches,
    };
}

// ============================================================================
// 4. محركات التمثيل وفق الشروط الصارمة
// ============================================================================

function formatExpression(blocks: OrderedBlock[]): string {
    return blocks
        .map(b => (b.repeatCount > 1 ? `${b.text}×${b.repeatCount} (${b.value * b.repeatCount})` : `${b.text} (${b.value})`))
        .join(' + ');
}

function formatCompactLetters(blocks: OrderedBlock[]): string {
    return blocks
        .map(b => (b.repeatCount > 1 ? `${b.text}×${b.repeatCount}` : b.text))
        .join(' ← ');
}

/**
 * الشرط 1: فواتح السور الفريدة مرتّبة بترتيب المصحف بدون تكرار
 * (مع منع تقاطع الحروف النورانية بين الفواتح عند تفعيل noSharedLetters)
 */
export function solveOrderedUniqueFawatih(
    target: number,
    system: JummalSystem,
    maxResults = 24,
    noSharedLetters = true
): StrictRepresentation[] {
    if (target <= 0 || target > 3000) return [];

    // 14 موقعاً بترتيب المصحف؛ الموقع 12 يمكن أن يكون عسق (إن اختيرت حم) أو حم عسق (إن لم تختر حم)
    const items = QURANIC_FAWATIH_MUSHAF_ORDER.map(f => ({
        info: f,
        val: getFatihahVal(f, system),
        mask: FAWATIH_MASK_BY_ID.get(f.id) || 0,
    }));
    const hmAsqVal = getFatihahVal(HM_ASQ_COMBINED, system);
    const hmAsqMask = FAWATIH_MASK_BY_ID.get('hm_asq') || 0;

    // حساب المجموع المتبقي الأقصى للتقليم
    const n = items.length;
    const suffixMax = new Array<number>(n + 1).fill(0);
    for (let i = n - 1; i >= 0; i--) {
        let stepMax = items[i].val;
        if (items[i].info.id === 'asq') stepMax = Math.max(stepMax, hmAsqVal);
        suffixMax[i] = suffixMax[i + 1] + stepMax;
    }

    const found: StrictRepresentation[] = [];
    const current: OrderedBlock[] = [];

    function dfs(idx: number, rem: number, pickedHm: boolean, usedLetterMask: number) {
        if (rem === 0) {
            const blocks = [...current];
            found.push({
                id: `uf_${blocks.map(b => b.text).join('_')}`,
                ruleType: 'unique_fawatih',
                system,
                targetNumber: target,
                blocks,
                expression: formatExpression(blocks),
                compactLetters: formatCompactLetters(blocks),
                blockCount: blocks.length,
                totalItemsCount: blocks.length,
            });
            return;
        }
        if (idx >= n || rem < 0 || rem > suffixMax[idx]) return;
        if (found.length >= 2000) return; // سقف البحث قبل الترتيب

        const item = items[idx];

        // في حالة عسق (index 11): إذا لم نختَر حم، يمكننا تجربة حم عسق أو عسق
        if (item.info.id === 'asq') {
            if (!pickedHm && hmAsqVal <= rem && (!noSharedLetters || (usedLetterMask & hmAsqMask) === 0)) {
                current.push({
                    kind: 'fatihah',
                    text: HM_ASQ_COMBINED.text,
                    value: hmAsqVal,
                    repeatCount: 1,
                    surahLabel: 'سورة 42',
                    mushafOrder: HM_ASQ_COMBINED.mushafOrder,
                    zaytounaBranch: HM_ASQ_COMBINED.zaytounaBranch,
                });
                dfs(idx + 1, rem - hmAsqVal, true, usedLetterMask | hmAsqMask);
                current.pop();
            }
            if (item.val <= rem && (!noSharedLetters || (usedLetterMask & item.mask) === 0)) {
                current.push({
                    kind: 'fatihah',
                    text: item.info.text,
                    value: item.val,
                    repeatCount: 1,
                    surahLabel: `سورة ${item.info.surahNumbers.join('،')}`,
                    mushafOrder: item.info.mushafOrder,
                    zaytounaBranch: item.info.zaytounaBranch,
                });
                dfs(idx + 1, rem - item.val, pickedHm, usedLetterMask | item.mask);
                current.pop();
            }
            dfs(idx + 1, rem, pickedHm, usedLetterMask);
            return;
        }

        // تضمين الفاتحة (مع التحقق من عدم تقاطع الحروف مع الفواتح المختارة سابقاً)
        if (item.val <= rem && (!noSharedLetters || (usedLetterMask & item.mask) === 0)) {
            const isHm = item.info.id === 'hm';
            current.push({
                kind: 'fatihah',
                text: item.info.text,
                value: item.val,
                repeatCount: 1,
                surahLabel: item.info.surahNumbers.length > 2
                    ? `سورة ${item.info.firstSurahNumber} (${item.info.surahCount} سور)`
                    : `سورة ${item.info.surahNumbers.join('،')}`,
                mushafOrder: item.info.mushafOrder,
                zaytounaBranch: item.info.zaytounaBranch,
            });
            dfs(idx + 1, rem - item.val, pickedHm || isHm, usedLetterMask | item.mask);
            current.pop();
        }

        // تخطي الفاتحة
        dfs(idx + 1, rem, pickedHm, usedLetterMask);
    }

    dfs(0, target, false, 0);

    return found
        .sort((a, b) => a.blockCount - b.blockCount || a.blocks[0].mushafOrder - b.blocks[0].mushafOrder)
        .slice(0, maxResults);
}

/**
 * الشرط 2: تكرار «حم» أكثر من مرة مع ما بعدها من الفواتح (عسق، ق، ن) بترتيب المصحف
 * + دعم تراكيب فواتح ما قبل «حم» (بدون تكرار وتقاطع حروف) + «حم × k» + ما بعدها!
 */
export function solveHaMeemRepeatOrdered(
    target: number,
    system: JummalSystem,
    maxResults = 24,
    noSharedLetters = true
): StrictRepresentation[] {
    if (target < 48) return [];

    const hmInfo = QURANIC_FAWATIH_MUSHAF_ORDER.find(f => f.id === 'hm')!;
    const hmVal = 48; // دائماً 48 في جميع الأنظمة (ح=8 + م=40)
    const hmLetterMask = FAWATIH_MASK_BY_ID.get('hm') || 0;

    const preFawatih = QURANIC_FAWATIH_MUSHAF_ORDER.filter(f => f.mushafOrder < hmInfo.mushafOrder);
    const postFawatih = QURANIC_FAWATIH_MUSHAF_ORDER.filter(f => f.mushafOrder > hmInfo.mushafOrder); // عسق، ق، ن

    const results: StrictRepresentation[] = [];
    const seenSigs = new Set<string>();

    // أولاً: حواميم + ما بعدها فقط (بدون سابق) -> أصفى تطبيق للقاعدة
    const postCount = postFawatih.length; // 3: عسق، ق، ن
    for (let postMask = 0; postMask < (1 << postCount); postMask++) {
        const postBlocks: OrderedBlock[] = [];
        let postSum = 0;
        let usedMask = noSharedLetters ? hmLetterMask : 0;
        let postValid = true;
        for (let b = 0; b < postCount; b++) {
            if ((postMask >> b) & 1) {
                const pf = postFawatih[b];
                const pfMask = FAWATIH_MASK_BY_ID.get(pf.id) || 0;
                if (noSharedLetters && (usedMask & pfMask) !== 0) {
                    postValid = false;
                    break;
                }
                usedMask |= pfMask;
                const pVal = getFatihahVal(pf, system);
                postSum += pVal;
                postBlocks.push({
                    kind: 'fatihah',
                    text: pf.text,
                    value: pVal,
                    repeatCount: 1,
                    surahLabel: `سورة ${pf.surahNumbers[0]}`,
                    mushafOrder: pf.mushafOrder,
                    zaytounaBranch: pf.zaytounaBranch,
                });
            }
        }
        if (!postValid) continue;

        const rem = target - postSum;
        if (rem >= hmVal * 2 && rem % hmVal === 0) {
            const k = rem / hmVal;
            const hmBlock: OrderedBlock = {
                kind: 'fatihah',
                text: 'حم',
                value: hmVal,
                repeatCount: k,
                surahLabel: k <= 7 ? `الحواميم (×${k})` : `تكرار حم (×${k})`,
                mushafOrder: hmInfo.mushafOrder,
                zaytounaBranch: 'western',
            };
            const blocks = [hmBlock, ...postBlocks];
            const sig = blocks.map(x => `${x.text}x${x.repeatCount}`).join('|');
            if (!seenSigs.has(sig)) {
                seenSigs.add(sig);
                results.push({
                    id: `hm_tail_${sig}`,
                    ruleType: 'hameem_repeat',
                    isTailOnlyHaMeem: true,
                    system,
                    targetNumber: target,
                    blocks,
                    expression: formatExpression(blocks),
                    compactLetters: formatCompactLetters(blocks),
                    blockCount: blocks.length,
                    totalItemsCount: k + postBlocks.length,
                });
            }
        }
    }

    // ثانياً: فواتح سابقة لـ حم (بترتيب المصحف وبدون تكرار أو تشابه حروف) + حم×k (k >= 2) + ما بعدها
    const preCount = preFawatih.length; // 10: الم..ص
    for (let postMask = 0; postMask < (1 << postCount); postMask++) {
        const postBlocks: OrderedBlock[] = [];
        let postSum = 0;
        let baseUsedMask = noSharedLetters ? hmLetterMask : 0;
        let postValid = true;
        for (let b = 0; b < postCount; b++) {
            if ((postMask >> b) & 1) {
                const pf = postFawatih[b];
                const pfMask = FAWATIH_MASK_BY_ID.get(pf.id) || 0;
                if (noSharedLetters && (baseUsedMask & pfMask) !== 0) {
                    postValid = false;
                    break;
                }
                baseUsedMask |= pfMask;
                const pVal = getFatihahVal(pf, system);
                postSum += pVal;
                postBlocks.push({
                    kind: 'fatihah',
                    text: pf.text,
                    value: pVal,
                    repeatCount: 1,
                    surahLabel: `سورة ${pf.surahNumbers[0]}`,
                    mushafOrder: pf.mushafOrder,
                    zaytounaBranch: pf.zaytounaBranch,
                });
            }
        }

        if (!postValid || postSum > target) continue;

        for (let preMask = 1; preMask < (1 << preCount); preMask++) {
            let preSum = 0;
            let preUsedMask = baseUsedMask;
            let preValid = true;
            for (let b = 0; b < preCount; b++) {
                if ((preMask >> b) & 1) {
                    const prMask = FAWATIH_MASK_BY_ID.get(preFawatih[b].id) || 0;
                    if (noSharedLetters && (preUsedMask & prMask) !== 0) {
                        preValid = false;
                        break;
                    }
                    preUsedMask |= prMask;
                    preSum += getFatihahVal(preFawatih[b], system);
                }
            }
            if (!preValid) continue;

            const rem = target - preSum - postSum;
            if (rem >= hmVal * 2 && rem % hmVal === 0) {
                const k = rem / hmVal;
                const preBlocks: OrderedBlock[] = [];
                for (let b = 0; b < preCount; b++) {
                    if ((preMask >> b) & 1) {
                        const pr = preFawatih[b];
                        preBlocks.push({
                            kind: 'fatihah',
                            text: pr.text,
                            value: getFatihahVal(pr, system),
                            repeatCount: 1,
                            surahLabel: `سورة ${pr.firstSurahNumber}`,
                            mushafOrder: pr.mushafOrder,
                            zaytounaBranch: pr.zaytounaBranch,
                        });
                    }
                }
                const hmBlock: OrderedBlock = {
                    kind: 'fatihah',
                    text: 'حم',
                    value: hmVal,
                    repeatCount: k,
                    surahLabel: k <= 7 ? `الحواميم (×${k})` : `تكرار حم (×${k})`,
                    mushafOrder: hmInfo.mushafOrder,
                    zaytounaBranch: 'western',
                };
                const blocks = [...preBlocks, hmBlock, ...postBlocks];
                const sig = blocks.map(x => `${x.text}x${x.repeatCount}`).join('|');
                if (!seenSigs.has(sig)) {
                    seenSigs.add(sig);
                    results.push({
                        id: `hm_full_${sig}`,
                        ruleType: 'hameem_repeat',
                        isTailOnlyHaMeem: false,
                        system,
                        targetNumber: target,
                        blocks,
                        expression: formatExpression(blocks),
                        compactLetters: formatCompactLetters(blocks),
                        blockCount: blocks.length,
                        totalItemsCount: preBlocks.length + k + postBlocks.length,
                    });
                }
            }
        }
    }

    // ترتيب النتائج: أولاً «حم + ما بعدها فقط» إن وجد، ثم الأقصر وأصغر تكرار <= 7 (المطابق لحواميم المصحف الـ 7)
    return results
        .sort((a, b) => {
            if (!!a.isTailOnlyHaMeem !== !!b.isTailOnlyHaMeem) return a.isTailOnlyHaMeem ? -1 : 1;
            const aHm = a.blocks.find(x => x.text === 'حم')?.repeatCount || 0;
            const bHm = b.blocks.find(x => x.text === 'حم')?.repeatCount || 0;
            const aInMushaf = aHm <= 7 ? 0 : 1;
            const bInMushaf = bHm <= 7 ? 0 : 1;
            if (aInMushaf !== bInMushaf) return aInMushaf - bInMushaf;
            if (a.blockCount !== b.blockCount) return a.blockCount - b.blockCount;
            return a.totalItemsCount - b.totalItemsCount;
        })
        .slice(0, maxResults);
}

/**
 * الشرط 3: الحروف النورانية الـ 14 مرتّبة بترتيب أول ظهورها في المصحف بدون تكرار
 */
export function solveOrderedUniqueNooraniLetters(
    target: number,
    system: JummalSystem,
    maxResults = 24
): StrictRepresentation[] {
    if (target <= 0 || target > 1000) return [];

    const items = NOORANI_LETTERS_MUSHAF_ORDER.map(l => ({
        info: l,
        val: getNooraniLetterVal(l, system),
    }));

    const n = items.length; // 14
    const suffixSum = new Array<number>(n + 1).fill(0);
    for (let i = n - 1; i >= 0; i--) {
        suffixSum[i] = suffixSum[i + 1] + items[i].val;
    }

    if (target > suffixSum[0]) return [];

    const found: StrictRepresentation[] = [];
    const current: OrderedBlock[] = [];

    function dfs(idx: number, rem: number) {
        if (rem === 0) {
            const blocks = [...current];
            found.push({
                id: `ul_${blocks.map(b => b.text).join('_')}`,
                ruleType: 'unique_letters',
                system,
                targetNumber: target,
                blocks,
                expression: formatExpression(blocks),
                compactLetters: blocks.map(b => b.text).join(' ← '),
                blockCount: blocks.length,
                totalItemsCount: blocks.length,
            });
            return;
        }
        if (idx >= n || rem < 0 || rem > suffixSum[idx]) return;
        if (found.length >= 2000) return;

        const item = items[idx];
        if (item.val <= rem) {
            current.push({
                kind: 'letter',
                text: item.info.char,
                value: item.val,
                repeatCount: 1,
                surahLabel: `سورة ${item.info.firstSurahNumber}`,
                mushafOrder: item.info.mushafOrder,
                zaytounaBranch: item.info.firstSurahNumber < 24 ? 'eastern' : 'western',
            });
            dfs(idx + 1, rem - item.val);
            current.pop();
        }
        dfs(idx + 1, rem);
    }

    dfs(0, target);

    return found
        .sort((a, b) => a.blockCount - b.blockCount || a.blocks[0].mushafOrder - b.blocks[0].mushafOrder)
        .slice(0, maxResults);
}

/**
 * الشرط 4: سلسلة سور الفواتح الـ 29 في المصحف الشريف (كل سورة حتى حدها الطبيعي في المصحف)
 * (يسمح بتكرار نفس الفاتحة عبر سورها، مع منع خلط فاتحتين مختلفتين تتشابهان في الحروف عند تفعيل noSharedLetters)
 */
export function solveMushaf29Ordered(
    target: number,
    system: JummalSystem,
    maxResults = 16,
    noSharedLetters = true
): StrictRepresentation[] {
    if (target <= 0 || target > 4500) return [];

    const slots = MUSHAF_29_SLOTS.map(s => ({
        slot: s,
        val: getSlotVal(s, system),
        idBit: FAWATIH_ID_BIT.get(s.fatihahId) || 0,
        conflictMask: FAWATIH_CONFLICT_MASK_BY_ID.get(s.fatihahId) || 0,
    }));

    const n = slots.length;
    const suffixMax = new Array<number>(n + 1).fill(0);
    for (let i = n - 1; i >= 0; i--) {
        suffixMax[i] = suffixMax[i + 1] + slots[i].val * slots[i].slot.maxCount;
    }

    if (target > suffixMax[0]) return [];

    const found: StrictRepresentation[] = [];
    const current: OrderedBlock[] = [];
    let steps = 0;

    function dfs(idx: number, rem: number, usedFawatihIdsMask: number) {
        if (++steps > 35000 || found.length >= 800) return;
        if (rem === 0) {
            const blocks = [...current];
            const totalItems = blocks.reduce((acc, b) => acc + b.repeatCount, 0);
            found.push({
                id: `m29_${system}_${blocks.map(b => `${b.mushafOrder}:${b.text}x${b.repeatCount}`).join('_')}`,
                ruleType: 'mushaf_29',
                system,
                targetNumber: target,
                blocks,
                expression: formatExpression(blocks),
                compactLetters: formatCompactLetters(blocks),
                blockCount: blocks.length,
                totalItemsCount: totalItems,
            });
            return;
        }
        if (idx >= n || rem < 0 || rem > suffixMax[idx]) return;

        const { slot, val, idBit, conflictMask } = slots[idx];
        const maxTake = Math.min(slot.maxCount, Math.floor(rem / val));
        const canUseSlot = !noSharedLetters || (usedFawatihIdsMask & conflictMask) === 0;

        // تخطي أو أخذ من 1 إلى maxTake
        dfs(idx + 1, rem, usedFawatihIdsMask);
        if (canUseSlot) {
            for (let cnt = 1; cnt <= maxTake; cnt++) {
                current.push({
                    kind: 'fatihah',
                    text: slot.text,
                    value: val,
                    repeatCount: cnt,
                    surahLabel: slot.surahLabel,
                    mushafOrder: slot.slotIndex,
                    zaytounaBranch: slot.zaytounaBranch,
                });
                dfs(idx + 1, rem - cnt * val, usedFawatihIdsMask | idBit);
                current.pop();
            }
        }
    }

    dfs(0, target, 0);

    return found
        .sort((a, b) => a.blockCount - b.blockCount || a.totalItemsCount - b.totalItemsCount)
        .slice(0, maxResults);
}

/**
 * المحرك الشامل لكل الشروط المطلوبة لنظام جُمَّل محدد
 */
export function solveStrictRepresentations(
    targetNumber: number,
    system: JummalSystem,
    noSharedLetters = true
): StrictSolveResult {
    return {
        system,
        targetNumber,
        uniqueOrderedFawatih: solveOrderedUniqueFawatih(targetNumber, system, 24, noSharedLetters),
        haMeemRepeatOrdered: solveHaMeemRepeatOrdered(targetNumber, system, 24, noSharedLetters),
        uniqueOrderedNooraniLetters: solveOrderedUniqueNooraniLetters(targetNumber, system),
        mushaf29Ordered: solveMushaf29Ordered(targetNumber, system, 16, noSharedLetters),
    };
}

// ============================================================================
// 5. محرك الميزان ذي الكفتين (الجمع في كفة اليمين + والطرح في كفة اليسار -)
// ============================================================================

export interface BalanceScaleSolution {
    id: string;
    mode: 'fawatih_min' | 'east_vs_west' | 'letters_min' | 'large_scale';
    system: JummalSystem;
    targetNumber: number;
    rightPan: OrderedBlock[]; // كفة اليمين (+)
    leftPan: OrderedBlock[];  // كفة اليسار (−)
    rightSum: number;
    leftSum: number;
    totalWeights: number;     // مجموع عدد الأوزان الفعلي في الكفتين
    eastWestLabel?: string;
    expression: string;
}

export interface EastWestComparison {
    eastMinusWest: BalanceScaleSolution[];   // الشرق (+) − الغرب (−)
    westMinusEast: BalanceScaleSolution[];   // الغرب (+) − الشرق (−)
    eastMinusWestCount: number;
    westMinusEastCount: number;
    eastMinusWestMinWeights: number | null;
    westMinusEastMinWeights: number | null;
    winnerDirection: 'east_positive' | 'west_positive' | 'tie' | 'none';
}

export interface BalanceScaleBundle {
    system: JummalSystem;
    targetNumber: number;
    fawatihMinWeights: BalanceScaleSolution[];   // أقل عدد أوزان من الفواتح
    eastVsWestBalances: BalanceScaleSolution[];  // فرز شرقي ⟷ غربي مدمج
    eastVsWestFawatih: EastWestComparison;       // مقارنة الاحتمالين على الفواتح
    eastVsWestLetters: EastWestComparison;       // مقارنة الاحتمالين على الحروف النورانية
    lettersMinWeights: BalanceScaleSolution[];   // أقل عدد أوزان من الحروف النورانية الـ 14
    maxUniqueLettersCoverage: number;
    maxUniqueFawatihCoverage: number;
}

interface ScaleCandidateItem {
    text: string;
    value: number;
    kind: 'fatihah' | 'letter';
    surahLabel: string;
    mushafOrder: number;
    zaytounaBranch: 'eastern' | 'western' | 'dual';
    letterMask?: number;
}

interface HalfBalanceState {
    sum: number;
    weightCount: number;
    posMask: number;
    negMask: number;
    letterMask: number;
}

function buildHalfBalanceMap(
    items: ScaleCandidateItem[],
    enforceDisjointLetters = false
): Map<number, HalfBalanceState[]> {
    const map = new Map<number, HalfBalanceState[]>();
    const len = items.length;

    function dfs(idx: number, sum: number, wc: number, posMask: number, negMask: number, lMask: number) {
        if (idx === len) {
            const arr = map.get(sum);
            const st: HalfBalanceState = { sum, weightCount: wc, posMask, negMask, letterMask: lMask };
            if (!arr) {
                map.set(sum, [st]);
            } else if (enforceDisjointLetters) {
                // نحتفظ بأفضل حالة لكل قناع حروف مستقل
                const existingIdx = arr.findIndex(x => x.letterMask === lMask);
                if (existingIdx >= 0) {
                    if (wc < arr[existingIdx].weightCount) arr[existingIdx] = st;
                } else {
                    arr.push(st);
                    if (arr.length > 24) {
                        arr.sort((a, b) => a.weightCount - b.weightCount);
                        arr.length = 24;
                    }
                }
            } else {
                arr.push(st);
                if (arr.length > 6) {
                    arr.sort((a, b) => a.weightCount - b.weightCount);
                    arr.length = 6;
                }
            }
            return;
        }
        dfs(idx + 1, sum, wc, posMask, negMask, lMask);
        const itemMask = items[idx].letterMask || 0;
        if (!enforceDisjointLetters || (lMask & itemMask) === 0) {
            dfs(idx + 1, sum + items[idx].value, wc + 1, posMask | (1 << idx), negMask, lMask | itemMask);
            dfs(idx + 1, sum - items[idx].value, wc + 1, posMask, negMask | (1 << idx), lMask | itemMask);
        }
    }

    dfs(0, 0, 0, 0, 0, 0);
    for (const arr of map.values()) {
        arr.sort((a, b) => a.weightCount - b.weightCount);
    }
    return map;
}

function formatScaleExpr(rightPan: OrderedBlock[], leftPan: OrderedBlock[], target: number): string {
    const rText = rightPan
        .map(b => (b.repeatCount > 1 ? `${b.text}×${b.repeatCount} (${b.value * b.repeatCount})` : `${b.text} (${b.value})`))
        .join(' + ');
    if (leftPan.length === 0) {
        return `${rText} = ${target}`;
    }
    const lText = leftPan
        .map(b => (b.repeatCount > 1 ? `${b.text}×${b.repeatCount} (${b.value * b.repeatCount})` : `${b.text} (${b.value})`))
        .join(' + ');
    return `(${rText}) − (${lText}) = ${target}`;
}

function solveMeetInMiddleTwoPan(
    items: ScaleCandidateItem[],
    target: number,
    mode: BalanceScaleSolution['mode'],
    system: JummalSystem,
    maxResults = 12,
    anchorBlock?: OrderedBlock,
    enforceDisjointLetters = false
): BalanceScaleSolution[] {
    const mid = Math.floor(items.length / 2);
    const halfA = items.slice(0, mid);
    const halfB = items.slice(mid);

    const mapA = buildHalfBalanceMap(halfA, enforceDisjointLetters);
    const anchorSum = anchorBlock ? anchorBlock.value * anchorBlock.repeatCount : 0;
    const anchorMask = anchorBlock ? (FAWATIH_MASK_BY_TEXT.get(anchorBlock.text) || 0) : 0;
    const residualTarget = target - anchorSum;

    const results: BalanceScaleSolution[] = [];
    const seenSigs = new Set<string>();

    function dfsB(idx: number, sumB: number, wcB: number, posMaskB: number, negMaskB: number, lMaskB: number) {
        if (idx === halfB.length) {
            const needA = residualTarget - sumB;
            const matchesA = mapA.get(needA);
            if (!matchesA) return;

            for (const stA of matchesA) {
                if (enforceDisjointLetters && ((stA.letterMask & lMaskB) !== 0 || (stA.letterMask & anchorMask) !== 0)) {
                    continue;
                }
                const rightPan: OrderedBlock[] = [];
                const leftPan: OrderedBlock[] = [];

                for (let i = 0; i < halfA.length; i++) {
                    const it = halfA[i];
                    if ((stA.posMask >> i) & 1) {
                        rightPan.push({ kind: it.kind, text: it.text, value: it.value, repeatCount: 1, surahLabel: it.surahLabel, mushafOrder: it.mushafOrder, zaytounaBranch: it.zaytounaBranch });
                    } else if ((stA.negMask >> i) & 1) {
                        leftPan.push({ kind: it.kind, text: it.text, value: it.value, repeatCount: 1, surahLabel: it.surahLabel, mushafOrder: it.mushafOrder, zaytounaBranch: it.zaytounaBranch });
                    }
                }
                for (let j = 0; j < halfB.length; j++) {
                    const it = halfB[j];
                    if ((posMaskB >> j) & 1) {
                        rightPan.push({ kind: it.kind, text: it.text, value: it.value, repeatCount: 1, surahLabel: it.surahLabel, mushafOrder: it.mushafOrder, zaytounaBranch: it.zaytounaBranch });
                    } else if ((negMaskB >> j) & 1) {
                        leftPan.push({ kind: it.kind, text: it.text, value: it.value, repeatCount: 1, surahLabel: it.surahLabel, mushafOrder: it.mushafOrder, zaytounaBranch: it.zaytounaBranch });
                    }
                }

                if (anchorBlock && anchorBlock.repeatCount > 0) {
                    rightPan.push(anchorBlock);
                }

                rightPan.sort((a, b) => a.mushafOrder - b.mushafOrder);
                leftPan.sort((a, b) => a.mushafOrder - b.mushafOrder);

                const rightSum = rightPan.reduce((s, b) => s + b.value * b.repeatCount, 0);
                const leftSum = leftPan.reduce((s, b) => s + b.value * b.repeatCount, 0);
                if (rightSum - leftSum !== target) continue;

                const sig = `${rightPan.map(b => `${b.text}x${b.repeatCount}`).join('+')}|${leftPan.map(b => `${b.text}x${b.repeatCount}`).join('+')}`;
                if (seenSigs.has(sig)) continue;
                seenSigs.add(sig);

                const totalWeights =
                    rightPan.reduce((s, b) => s + b.repeatCount, 0) +
                    leftPan.reduce((s, b) => s + b.repeatCount, 0);

                results.push({
                    id: `bs_${mode}_${sig}`,
                    mode,
                    system,
                    targetNumber: target,
                    rightPan,
                    leftPan,
                    rightSum,
                    leftSum,
                    totalWeights,
                    expression: formatScaleExpr(rightPan, leftPan, target),
                });
            }
            return;
        }

        dfsB(idx + 1, sumB, wcB, posMaskB, negMaskB, lMaskB);
        const itemMask = halfB[idx].letterMask || 0;
        if (!enforceDisjointLetters || ((lMaskB & itemMask) === 0 && (anchorMask & itemMask) === 0)) {
            dfsB(idx + 1, sumB + halfB[idx].value, wcB + 1, posMaskB | (1 << idx), negMaskB, lMaskB | itemMask);
            dfsB(idx + 1, sumB - halfB[idx].value, wcB + 1, posMaskB, negMaskB | (1 << idx), lMaskB | itemMask);
        }
    }

    dfsB(0, 0, 0, 0, 0, 0);

    return results
        .sort((a, b) => {
            if (a.totalWeights !== b.totalWeights) return a.totalWeights - b.totalWeights;
            const aTwoPan = a.leftPan.length > 0 ? 0 : 1;
            const bTwoPan = b.leftPan.length > 0 ? 0 : 1;
            return aTwoPan - bTwoPan;
        })
        .slice(0, maxResults);
}

function finalizeEastWestComparison(
    eastMinusWestAll: BalanceScaleSolution[],
    westMinusEastAll: BalanceScaleSolution[],
    maxPerSide = 8
): EastWestComparison {
    const sortSide = (arr: BalanceScaleSolution[]) =>
        [...arr].sort((a, b) => {
            const aBlocks = a.rightPan.length + a.leftPan.length;
            const bBlocks = b.rightPan.length + b.leftPan.length;
            if (aBlocks !== bBlocks) return aBlocks - bBlocks;
            return a.totalWeights - b.totalWeights;
        });

    const sortedEW = sortSide(eastMinusWestAll);
    const sortedWE = sortSide(westMinusEastAll);

    const ewMin = sortedEW.length > 0 ? sortedEW[0].totalWeights : null;
    const weMin = sortedWE.length > 0 ? sortedWE[0].totalWeights : null;

    let winnerDirection: EastWestComparison['winnerDirection'] = 'none';
    if (ewMin !== null && weMin !== null) {
        if (ewMin < weMin) winnerDirection = 'east_positive';
        else if (weMin < ewMin) winnerDirection = 'west_positive';
        else {
            // إذا تساوى أقل عدد من الأوزان، نفضّل من يعطي إجمالي احتمالات أقل أو متساوٍ
            winnerDirection = 'tie';
        }
    } else if (ewMin !== null) {
        winnerDirection = 'east_positive';
    } else if (weMin !== null) {
        winnerDirection = 'west_positive';
    }

    return {
        eastMinusWest: sortedEW.slice(0, maxPerSide),
        westMinusEast: sortedWE.slice(0, maxPerSide),
        eastMinusWestCount: sortedEW.length,
        westMinusEastCount: sortedWE.length,
        eastMinusWestMinWeights: ewMin,
        westMinusEastMinWeights: weMin,
        winnerDirection,
    };
}

/**
 * مقارنة الاحتمالين على مستوى فواتح السور:
 * 1) كفّة الشرق (+) − كفّة الغرب (−)
 * 2) كفّة الغرب (+) − كفّة الشرق (−)
 */
function solveEastVsWestFawatihComparison(
    target: number,
    system: JummalSystem,
    noSharedLetters = true
): EastWestComparison {
    const allFawatih: ScaleCandidateItem[] = QURANIC_FAWATIH_MUSHAF_ORDER.map(f => ({
        text: f.text,
        value: getFatihahVal(f, system),
        kind: 'fatihah',
        surahLabel: f.surahNumbers.length > 2 ? `سورة ${f.firstSurahNumber} (${f.surahCount})` : `سورة ${f.surahNumbers.join('،')}`,
        mushafOrder: f.mushafOrder,
        zaytounaBranch: f.zaytounaBranch,
        letterMask: FAWATIH_MASK_BY_ID.get(f.id) || 0,
    }));

    const almItem = allFawatih[0]; // الم (المحايدة، صالحة في الشقين)
    const pureEast = allFawatih.filter(f => f.zaytounaBranch === 'eastern');
    const pureWest = allFawatih.filter(f => f.zaytounaBranch === 'western');

    const eastWithAlm = [almItem, ...pureEast];
    const westWithAlm = [almItem, ...pureWest];

    interface SubSum { sum: number; blocks: OrderedBlock[]; hasAlm: boolean; letterMask: number; }
    const eastSubsets: SubSum[] = [];
    for (let m = 1; m < (1 << eastWithAlm.length); m++) {
        let sum = 0;
        const blocks: OrderedBlock[] = [];
        let hasAlm = false;
        let lMask = 0;
        let valid = true;
        for (let i = 0; i < eastWithAlm.length; i++) {
            if ((m >> i) & 1) {
                const it = eastWithAlm[i];
                const itMask = it.letterMask || 0;
                if (noSharedLetters && (lMask & itMask) !== 0) {
                    valid = false;
                    break;
                }
                lMask |= itMask;
                if (it.text === 'الم') hasAlm = true;
                sum += it.value;
                blocks.push({ kind: 'fatihah', text: it.text, value: it.value, repeatCount: 1, surahLabel: it.surahLabel, mushafOrder: it.mushafOrder, zaytounaBranch: 'eastern' });
            }
        }
        if (valid) eastSubsets.push({ sum, blocks, hasAlm, letterMask: lMask });
    }

    const westSubsets: SubSum[] = [];
    for (let m = 1; m < (1 << westWithAlm.length); m++) {
        let sum = 0;
        const blocks: OrderedBlock[] = [];
        let hasAlm = false;
        let lMask = 0;
        let valid = true;
        for (let i = 0; i < westWithAlm.length; i++) {
            if ((m >> i) & 1) {
                const it = westWithAlm[i];
                const itMask = it.letterMask || 0;
                if (noSharedLetters && (lMask & itMask) !== 0) {
                    valid = false;
                    break;
                }
                lMask |= itMask;
                if (it.text === 'الم') hasAlm = true;
                sum += it.value;
                blocks.push({ kind: 'fatihah', text: it.text, value: it.value, repeatCount: 1, surahLabel: it.surahLabel, mushafOrder: it.mushafOrder, zaytounaBranch: 'western' });
            }
        }
        if (valid) westSubsets.push({ sum, blocks, hasAlm, letterMask: lMask });
    }

    const ewList: BalanceScaleSolution[] = [];
    const weList: BalanceScaleSolution[] = [];
    const seenEW = new Set<string>();
    const seenWE = new Set<string>();

    // 1) البحث المباشر بدون تكرار في كلا الاتجاهين
    for (const e of eastSubsets) {
        for (const w of westSubsets) {
            if (e.hasAlm && w.hasAlm) continue;
            if (noSharedLetters && (e.letterMask & w.letterMask) !== 0) continue;

            if (e.sum - w.sum === target) {
                const sig = `${e.blocks.map(x => x.text).join('+')}|${w.blocks.map(x => x.text).join('+')}`;
                if (!seenEW.has(sig)) {
                    seenEW.add(sig);
                    ewList.push({
                        id: `ew_${sig}`,
                        mode: 'east_vs_west',
                        system,
                        targetNumber: target,
                        rightPan: e.blocks,
                        leftPan: w.blocks,
                        rightSum: e.sum,
                        leftSum: w.sum,
                        totalWeights: e.blocks.length + w.blocks.length,
                        eastWestLabel: 'كفّة الشرق (+) − كفّة الغرب (−)',
                        expression: formatScaleExpr(e.blocks, w.blocks, target),
                    });
                }
            } else if (w.sum - e.sum === target) {
                const sig = `${w.blocks.map(x => x.text).join('+')}|${e.blocks.map(x => x.text).join('+')}`;
                if (!seenWE.has(sig)) {
                    seenWE.add(sig);
                    weList.push({
                        id: `we_${sig}`,
                        mode: 'east_vs_west',
                        system,
                        targetNumber: target,
                        rightPan: w.blocks,
                        leftPan: e.blocks,
                        rightSum: w.sum,
                        leftSum: e.sum,
                        totalWeights: w.blocks.length + e.blocks.length,
                        eastWestLabel: 'كفّة الغرب (+) − كفّة الشرق (−)',
                        expression: formatScaleExpr(w.blocks, e.blocks, target),
                    });
                }
            }
        }
    }

    // 2) إذا خلا اتجاه الغرب(+) − الشرق(−)، ندعم تكرار «حم» (48) في كفة الغرب
    if (weList.length === 0 && target > 0) {
        const hmMask = FAWATIH_MASK_BY_ID.get('hm') || 0;
        const westWithoutHm = [almItem, ...pureWest.filter(f => f.text !== 'حم')];
        for (let mW = 0; mW < (1 << westWithoutHm.length); mW++) {
            let wOtherSum = 0;
            const wOtherBlocks: OrderedBlock[] = [];
            let wHasAlm = false;
            let wMask = hmMask;
            let validW = true;
            for (let i = 0; i < westWithoutHm.length; i++) {
                if ((mW >> i) & 1) {
                    const it = westWithoutHm[i];
                    const itMask = it.letterMask || 0;
                    if (noSharedLetters && (wMask & itMask) !== 0) {
                        validW = false;
                        break;
                    }
                    wMask |= itMask;
                    if (it.text === 'الم') wHasAlm = true;
                    wOtherSum += it.value;
                    wOtherBlocks.push({ kind: 'fatihah', text: it.text, value: it.value, repeatCount: 1, surahLabel: it.surahLabel, mushafOrder: it.mushafOrder, zaytounaBranch: 'western' });
                }
            }
            if (!validW) continue;

            for (const e of eastSubsets) {
                if (e.hasAlm && wHasAlm) continue;
                if (noSharedLetters && (e.letterMask & wMask) !== 0) continue;
                const rem = target + e.sum - wOtherSum;
                if (rem >= 48 && rem % 48 === 0) {
                    const k = rem / 48;
                    const hmBlock: OrderedBlock = {
                        kind: 'fatihah',
                        text: 'حم',
                        value: 48,
                        repeatCount: k,
                        surahLabel: k <= 7 ? `الحواميم (×${k})` : `تكرار حم (×${k})`,
                        mushafOrder: 11,
                        zaytounaBranch: 'western',
                    };
                    const rPan = [...wOtherBlocks, hmBlock].sort((a, b) => a.mushafOrder - b.mushafOrder);
                    const totalW = rPan.reduce((s, b) => s + b.repeatCount, 0) + e.blocks.length;
                    const sig = `${rPan.map(x => `${x.text}x${x.repeatCount}`).join('+')}|${e.blocks.map(x => x.text).join('+')}`;
                    if (!seenWE.has(sig)) {
                        seenWE.add(sig);
                        weList.push({
                            id: `wehm_${sig}`,
                            mode: 'east_vs_west',
                            system,
                            targetNumber: target,
                            rightPan: rPan,
                            leftPan: e.blocks,
                            rightSum: wOtherSum + rem,
                            leftSum: e.sum,
                            totalWeights: totalW,
                            eastWestLabel: 'كفّة الغرب (+) − كفّة الشرق (−)',
                            expression: formatScaleExpr(rPan, e.blocks, target),
                        });
                    }
                }
            }
        }
    }

    // 3) إذا خلا اتجاه الشرق(+) − الغرب(−)، ندعم تكرار «الر» (231) في كفة الشرق (5 سور متتالية 10-15)
    if (ewList.length === 0 && target > 0) {
        const alrMask = FAWATIH_MASK_BY_ID.get('alr') || 0;
        const eastWithoutAlr = [almItem, ...pureEast.filter(f => f.text !== 'الر')];
        for (let mE = 0; mE < (1 << eastWithoutAlr.length); mE++) {
            let eOtherSum = 0;
            const eOtherBlocks: OrderedBlock[] = [];
            let eHasAlm = false;
            let eMask = alrMask;
            let validE = true;
            for (let i = 0; i < eastWithoutAlr.length; i++) {
                if ((mE >> i) & 1) {
                    const it = eastWithoutAlr[i];
                    const itMask = it.letterMask || 0;
                    if (noSharedLetters && (eMask & itMask) !== 0) {
                        validE = false;
                        break;
                    }
                    eMask |= itMask;
                    if (it.text === 'الم') eHasAlm = true;
                    eOtherSum += it.value;
                    eOtherBlocks.push({ kind: 'fatihah', text: it.text, value: it.value, repeatCount: 1, surahLabel: it.surahLabel, mushafOrder: it.mushafOrder, zaytounaBranch: 'eastern' });
                }
            }
            if (!validE) continue;

            for (const w of westSubsets) {
                if (eHasAlm && w.hasAlm) continue;
                if (noSharedLetters && (eMask & w.letterMask) !== 0) continue;
                const rem = target + w.sum - eOtherSum;
                if (rem >= 231 && rem % 231 === 0) {
                    const k = rem / 231;
                    const alrBlock: OrderedBlock = {
                        kind: 'fatihah',
                        text: 'الر',
                        value: 231,
                        repeatCount: k,
                        surahLabel: k <= 5 ? `ذوات الر (×${k})` : `تكرار الر (×${k})`,
                        mushafOrder: 3,
                        zaytounaBranch: 'eastern',
                    };
                    const rPan = [...eOtherBlocks, alrBlock].sort((a, b) => a.mushafOrder - b.mushafOrder);
                    const totalW = rPan.reduce((s, b) => s + b.repeatCount, 0) + w.blocks.length;
                    const sig = `${rPan.map(x => `${x.text}x${x.repeatCount}`).join('+')}|${w.blocks.map(x => x.text).join('+')}`;
                    if (!seenEW.has(sig)) {
                        seenEW.add(sig);
                        ewList.push({
                            id: `ewalr_${sig}`,
                            mode: 'east_vs_west',
                            system,
                            targetNumber: target,
                            rightPan: rPan,
                            leftPan: w.blocks,
                            rightSum: eOtherSum + rem,
                            leftSum: w.sum,
                            totalWeights: totalW,
                            eastWestLabel: 'كفّة الشرق (+) − كفّة الغرب (−)',
                            expression: formatScaleExpr(rPan, w.blocks, target),
                        });
                    }
                }
            }
        }
    }

    return finalizeEastWestComparison(ewList, weList, 8);
}

/**
 * مقارنة الاحتمالين على مستوى الحروف النورانية الـ 14 (حروف قبل النور ⟷ حروف بعد النور)
 */
function solveEastVsWestLettersComparison(target: number, system: JummalSystem): EastWestComparison {
    const allLetters: ScaleCandidateItem[] = NOORANI_LETTERS_MUSHAF_ORDER.map(l => ({
        text: l.char,
        value: getNooraniLetterVal(l, system),
        kind: 'letter',
        surahLabel: `سورة ${l.firstSurahNumber}`,
        mushafOrder: l.mushafOrder,
        zaytounaBranch: l.firstSurahNumber < 24 ? 'eastern' : 'western',
    }));

    const eastLetters = allLetters.filter(l => l.zaytounaBranch === 'eastern'); // 10 حروف (البقرة -> طه)
    const westLetters = allLetters.filter(l => l.zaytounaBranch === 'western'); // 4 حروف (س، ح، ق، ن)

    interface SubSum { sum: number; blocks: OrderedBlock[]; }
    const eastSubsets: SubSum[] = [];
    for (let m = 1; m < (1 << eastLetters.length); m++) {
        let sum = 0;
        const blocks: OrderedBlock[] = [];
        for (let i = 0; i < eastLetters.length; i++) {
            if ((m >> i) & 1) {
                const it = eastLetters[i];
                sum += it.value;
                blocks.push({ kind: 'letter', text: it.text, value: it.value, repeatCount: 1, surahLabel: it.surahLabel, mushafOrder: it.mushafOrder, zaytounaBranch: 'eastern' });
            }
        }
        eastSubsets.push({ sum, blocks });
    }

    const westSubsets: SubSum[] = [];
    for (let m = 1; m < (1 << westLetters.length); m++) {
        let sum = 0;
        const blocks: OrderedBlock[] = [];
        for (let i = 0; i < westLetters.length; i++) {
            if ((m >> i) & 1) {
                const it = westLetters[i];
                sum += it.value;
                blocks.push({ kind: 'letter', text: it.text, value: it.value, repeatCount: 1, surahLabel: it.surahLabel, mushafOrder: it.mushafOrder, zaytounaBranch: 'western' });
            }
        }
        westSubsets.push({ sum, blocks });
    }

    const ewList: BalanceScaleSolution[] = [];
    const weList: BalanceScaleSolution[] = [];

    for (const e of eastSubsets) {
        for (const w of westSubsets) {
            if (e.sum - w.sum === target) {
                ewList.push({
                    id: `le_ew_${e.blocks.map(x => x.text).join('')}_${w.blocks.map(x => x.text).join('')}`,
                    mode: 'east_vs_west',
                    system,
                    targetNumber: target,
                    rightPan: e.blocks,
                    leftPan: w.blocks,
                    rightSum: e.sum,
                    leftSum: w.sum,
                    totalWeights: e.blocks.length + w.blocks.length,
                    eastWestLabel: 'حروف الشرق (+) − حروف الغرب (−)',
                    expression: formatScaleExpr(e.blocks, w.blocks, target),
                });
            } else if (w.sum - e.sum === target) {
                weList.push({
                    id: `le_we_${w.blocks.map(x => x.text).join('')}_${e.blocks.map(x => x.text).join('')}`,
                    mode: 'east_vs_west',
                    system,
                    targetNumber: target,
                    rightPan: w.blocks,
                    leftPan: e.blocks,
                    rightSum: w.sum,
                    leftSum: e.sum,
                    totalWeights: w.blocks.length + e.blocks.length,
                    eastWestLabel: 'حروف الغرب (+) − حروف الشرق (−)',
                    expression: formatScaleExpr(w.blocks, e.blocks, target),
                });
            }
        }
    }

    return finalizeEastWestComparison(ewList, weList, 8);
}

/**
 * حساب حلول الميزان ذي الكفتين (أقل أوزان + فرز شرقي/غربي بالاحتمالين + الحروف النورانية)
 */
export function solveBalanceScales(
    targetNumber: number,
    system: JummalSystem,
    noSharedLetters = true
): BalanceScaleBundle {
    const fawatihItems: ScaleCandidateItem[] = QURANIC_FAWATIH_MUSHAF_ORDER.map(f => ({
        text: f.text,
        value: getFatihahVal(f, system),
        kind: 'fatihah',
        surahLabel: f.surahNumbers.length > 2 ? `سورة ${f.firstSurahNumber} (${f.surahCount})` : `سورة ${f.surahNumbers.join('،')}`,
        mushafOrder: f.mushafOrder,
        zaytounaBranch: f.zaytounaBranch,
        letterMask: FAWATIH_MASK_BY_ID.get(f.id) || 0,
    }));

    const letterItems: ScaleCandidateItem[] = NOORANI_LETTERS_MUSHAF_ORDER.map(l => ({
        text: l.char,
        value: getNooraniLetterVal(l, system),
        kind: 'letter',
        surahLabel: `سورة ${l.firstSurahNumber}`,
        mushafOrder: l.mushafOrder,
        zaytounaBranch: l.firstSurahNumber < 24 ? 'eastern' : 'western',
    }));

    const maxUniqueLettersCoverage = letterItems.reduce((s, x) => s + x.value, 0);
    const maxUniqueFawatihCoverage = noSharedLetters
        ? maxUniqueLettersCoverage
        : fawatihItems.reduce((s, x) => s + x.value, 0);

    // 1. أقل عدد أوزان من الفواتح
    let fawatihMinWeights: BalanceScaleSolution[] = [];
    if (targetNumber <= maxUniqueFawatihCoverage) {
        fawatihMinWeights = solveMeetInMiddleTwoPan(
            fawatihItems,
            targetNumber,
            'fawatih_min',
            system,
            12,
            undefined,
            noSharedLetters
        );
    }

    if (fawatihMinWeights.length === 0 && targetNumber > 0) {
        const fawatihNoHm = fawatihItems.filter(x => x.text !== 'حم');
        const mid = Math.floor(fawatihNoHm.length / 2);
        const halfA = fawatihNoHm.slice(0, mid);
        const halfB = fawatihNoHm.slice(mid);
        const mapA = buildHalfBalanceMap(halfA, noSharedLetters);
        const mapB = buildHalfBalanceMap(halfB, noSharedLetters);
        const hmMask = FAWATIH_MASK_BY_ID.get('hm') || 0;

        const centerK = Math.max(1, Math.round(targetNumber / 48));
        const candidates: BalanceScaleSolution[] = [];
        const seen = new Set<string>();

        for (let delta = 0; delta <= 18; delta++) {
            const kTryList = delta === 0 ? [centerK] : [centerK - delta, centerK + delta];
            for (const k of kTryList) {
                if (k < 1) continue;
                const residual = targetNumber - k * 48;
                for (const [sumB, statesB] of mapB.entries()) {
                    const matchesA = mapA.get(residual - sumB);
                    if (!matchesA) continue;

                    let pickedPair: { stA: HalfBalanceState; stB: HalfBalanceState } | null = null;
                    for (const stB of statesB) {
                        if (noSharedLetters && (stB.letterMask & hmMask) !== 0) continue;
                        for (const stA of matchesA) {
                            if (noSharedLetters && ((stA.letterMask & hmMask) !== 0 || (stA.letterMask & stB.letterMask) !== 0)) {
                                continue;
                            }
                            pickedPair = { stA, stB };
                            break;
                        }
                        if (pickedPair) break;
                    }
                    if (!pickedPair) continue;

                    const { stA, stB } = pickedPair;
                    const rPan: OrderedBlock[] = [];
                    const lPan: OrderedBlock[] = [];
                    for (let i = 0; i < halfA.length; i++) {
                        const it = halfA[i];
                        if ((stA.posMask >> i) & 1) rPan.push({ kind: 'fatihah', text: it.text, value: it.value, repeatCount: 1, surahLabel: it.surahLabel, mushafOrder: it.mushafOrder, zaytounaBranch: it.zaytounaBranch });
                        else if ((stA.negMask >> i) & 1) lPan.push({ kind: 'fatihah', text: it.text, value: it.value, repeatCount: 1, surahLabel: it.surahLabel, mushafOrder: it.mushafOrder, zaytounaBranch: it.zaytounaBranch });
                    }
                    for (let j = 0; j < halfB.length; j++) {
                        const it = halfB[j];
                        if ((stB.posMask >> j) & 1) rPan.push({ kind: 'fatihah', text: it.text, value: it.value, repeatCount: 1, surahLabel: it.surahLabel, mushafOrder: it.mushafOrder, zaytounaBranch: it.zaytounaBranch });
                        else if ((stB.negMask >> j) & 1) lPan.push({ kind: 'fatihah', text: it.text, value: it.value, repeatCount: 1, surahLabel: it.surahLabel, mushafOrder: it.mushafOrder, zaytounaBranch: it.zaytounaBranch });
                    }
                    rPan.push({ kind: 'fatihah', text: 'حم', value: 48, repeatCount: k, surahLabel: `تكرار حم (×${k})`, mushafOrder: 11, zaytounaBranch: 'western' });
                    rPan.sort((a, b) => a.mushafOrder - b.mushafOrder);
                    lPan.sort((a, b) => a.mushafOrder - b.mushafOrder);

                    const rSum = rPan.reduce((s, b) => s + b.value * b.repeatCount, 0);
                    const lSum = lPan.reduce((s, b) => s + b.value * b.repeatCount, 0);
                    if (rSum - lSum !== targetNumber) continue;

                    const sig = `${rPan.map(b => `${b.text}x${b.repeatCount}`).join('+')}|${lPan.map(b => b.text).join('+')}`;
                    if (!seen.has(sig)) {
                        seen.add(sig);
                        candidates.push({
                            id: `fhm_scale_${sig}`,
                            mode: 'large_scale',
                            system,
                            targetNumber,
                            rightPan: rPan,
                            leftPan: lPan,
                            rightSum: rSum,
                            leftSum: lSum,
                            totalWeights: rPan.reduce((s, b) => s + b.repeatCount, 0) + lPan.reduce((s, b) => s + b.repeatCount, 0),
                            expression: formatScaleExpr(rPan, lPan, targetNumber),
                        });
                    }
                }
            }
            if (candidates.length >= 10) break;
        }
        fawatihMinWeights = candidates
            .sort((a, b) => (a.rightPan.length + a.leftPan.length) - (b.rightPan.length + b.leftPan.length) || a.totalWeights - b.totalWeights)
            .slice(0, 10);
    }

    // 2. مقارنة الاحتمالين (شرق − غرب مقابل غرب − شرق) على الفواتح والحروف
    const eastVsWestFawatih = solveEastVsWestFawatihComparison(targetNumber, system, noSharedLetters);
    const eastVsWestLetters = solveEastVsWestLettersComparison(targetNumber, system);
    const eastVsWestBalances = [...eastVsWestFawatih.eastMinusWest, ...eastVsWestFawatih.westMinusEast]
        .sort((a, b) => a.totalWeights - b.totalWeights)
        .slice(0, 12);

    // 3. أقل عدد أوزان من الحروف النورانية الـ 14
    let lettersMinWeights: BalanceScaleSolution[] = [];
    if (targetNumber <= maxUniqueLettersCoverage) {
        lettersMinWeights = solveMeetInMiddleTwoPan(letterItems, targetNumber, 'letters_min', system, 12);
    } else if (targetNumber > 0) {
        const baseChar = system === 'western' || system === 'zaytouna' ? 'س' : 'ر';
        const baseVal = baseChar === 'س' ? 300 : 200;
        const baseOrder = baseChar === 'س' ? 11 : 5;
        const baseSurah = baseChar === 'س' ? 'سورة 26' : 'سورة 10';
        const remainingLetters = letterItems.filter(x => x.text !== baseChar);

        const centerK = Math.max(1, Math.round(targetNumber / baseVal));
        for (let delta = 0; delta <= 3; delta++) {
            const kList = delta === 0 ? [centerK] : [centerK - delta, centerK + delta];
            for (const k of kList) {
                if (k < 1) continue;
                const anchor: OrderedBlock = {
                    kind: 'letter',
                    text: baseChar,
                    value: baseVal,
                    repeatCount: k,
                    surahLabel: `${baseSurah} (×${k})`,
                    mushafOrder: baseOrder,
                    zaytounaBranch: baseChar === 'س' ? 'western' : 'eastern',
                };
                const res = solveMeetInMiddleTwoPan(remainingLetters, targetNumber, 'large_scale', system, 10, anchor);
                if (res.length > 0) {
                    lettersMinWeights.push(...res);
                }
            }
            if (lettersMinWeights.length >= 6) break;
        }
        lettersMinWeights = lettersMinWeights
            .sort((a, b) => a.totalWeights - b.totalWeights)
            .slice(0, 10);
    }

    return {
        system,
        targetNumber,
        fawatihMinWeights,
        eastVsWestBalances,
        eastVsWestFawatih,
        eastVsWestLetters,
        lettersMinWeights,
        maxUniqueLettersCoverage,
        maxUniqueFawatihCoverage,
    };
}

// ============================================================================
// 6. مختبر الهندسة العكسية لمجموعة أحرف نورانية (مثل: ع س ق ص ط × 7)
// ============================================================================

export interface QuranicDivisorTag {
    divisor: number;
    quotient: number;
    label: string;
}

export interface SystemReverseMetrics {
    system: JummalSystem;
    singleSum: number;
    repeatedSum: number;
    complementSum: number;
    singleIsPrime: boolean;
    singleTags: QuranicDivisorTag[];
    repeatedTags: QuranicDivisorTag[];
    complementTags: QuranicDivisorTag[];
    eastBranchLetters: string[];
    westBranchLetters: string[];
    eastBranchSum: number;
    westBranchSum: number;
    branchDiff: number;
    branchDiffNotes: string[];
}

export interface FatihahOriginMatch {
    text: string;
    surahLabel: string;
    firstSurahNumber: number;
    zaytounaBranch: 'eastern' | 'western' | 'dual';
    matchedLetters: string[];
    isFullSubset: boolean;
}

export interface NooraniReverseAnalysis {
    selectedLetters: NooraniLetterInfo[];
    complementLetters: NooraniLetterInfo[];
    repeatCount: number;
    systems: {
        zaytouna: SystemReverseMetrics;
        eastern: SystemReverseMetrics;
        western: SystemReverseMetrics;
    };
    fullSubsetFawatih: FatihahOriginMatch[];
    intersectingFawatih: FatihahOriginMatch[];
}

export interface AyahLetterSetMatch {
    surahNumber: number;
    surahName: string;
    ayahNumber: number;
    text: string;
    wordCount: number;
    isHawameem: boolean;
    isShura: boolean;
}

export interface QuranLetterSetScanResult {
    totalMatchingAyahs: number;
    sevenWordCount: number;
    hawameemCount: number;
    highlightedAyahs: AyahLetterSetMatch[];
}

function getDivisorTags(num: number): QuranicDivisorTag[] {
    if (num <= 0) return [];
    const checks: { d: number; note: string }[] = [
        { d: 49, note: '7² ×' },
        { d: 7, note: '7 ×' },
        { d: 19, note: '19 ×' },
        { d: 29, note: '29 (سور الفواتح) ×' },
        { d: 24, note: '24 (سورة النور) ×' },
        { d: 114, note: '114 (سور المصحف) ×' },
        { d: 13, note: '13 ×' },
        { d: 11, note: '11 ×' },
    ];
    const tags: QuranicDivisorTag[] = [];
    for (const c of checks) {
        if (num >= c.d && num % c.d === 0) {
            tags.push({
                divisor: c.d,
                quotient: num / c.d,
                label: `${c.note} ${num / c.d}`,
            });
        }
    }
    return tags;
}

export function analyzeNooraniSetReverse(
    selectedChars: string[],
    repeatCount = 7
): NooraniReverseAnalysis {
    const safeRepeat = Math.max(1, Math.min(99, Math.floor(repeatCount || 1)));
    const charSet = new Set(selectedChars);

    const selectedLetters = NOORANI_LETTERS_MUSHAF_ORDER.filter(l => charSet.has(l.char));
    const complementLetters = NOORANI_LETTERS_MUSHAF_ORDER.filter(l => !charSet.has(l.char));

    const buildMetrics = (system: JummalSystem): SystemReverseMetrics => {
        const singleSum = selectedLetters.reduce((s, l) => s + getNooraniLetterVal(l, system), 0);
        const repeatedSum = singleSum * safeRepeat;
        const complementSum = complementLetters.reduce((s, l) => s + getNooraniLetterVal(l, system), 0);

        const eastList = selectedLetters.filter(l => l.firstSurahNumber < 24);
        const westList = selectedLetters.filter(l => l.firstSurahNumber >= 24);
        const eastBranchSum = eastList.reduce((s, l) => s + getNooraniLetterVal(l, system), 0);
        const westBranchSum = westList.reduce((s, l) => s + getNooraniLetterVal(l, system), 0);
        const branchDiff = Math.abs(westBranchSum - eastBranchSum);

        const branchDiffNotes: string[] = [];
        if (branchDiff > 0) {
            for (const f of QURANIC_FAWATIH_MUSHAF_ORDER) {
                if (getFatihahVal(f, system) === branchDiff) {
                    branchDiffNotes.push(`فاتحة «${f.text}» (${branchDiff})`);
                }
            }
            for (const l of NOORANI_LETTERS_MUSHAF_ORDER) {
                if (getNooraniLetterVal(l, system) === branchDiff) {
                    branchDiffNotes.push(`حرف «${l.char}» (${branchDiff})`);
                }
            }
            if (branchDiff % 29 === 0) branchDiffNotes.push(`29 × ${branchDiff / 29}`);
            if (branchDiff % 7 === 0) branchDiffNotes.push(`7 × ${branchDiff / 7}`);
            if (branchDiff % 19 === 0) branchDiffNotes.push(`19 × ${branchDiff / 19}`);
        }
        if (eastBranchSum === 169) branchDiffNotes.push('الشرق = 169 (13²)');

        return {
            system,
            singleSum,
            repeatedSum,
            complementSum,
            singleIsPrime: checkIsPrime(singleSum),
            singleTags: getDivisorTags(singleSum),
            repeatedTags: getDivisorTags(repeatedSum),
            complementTags: getDivisorTags(complementSum),
            eastBranchLetters: eastList.map(l => l.char),
            westBranchLetters: westList.map(l => l.char),
            eastBranchSum,
            westBranchSum,
            branchDiff,
            branchDiffNotes,
        };
    };

    const fullSubsetFawatih: FatihahOriginMatch[] = [];
    const intersectingFawatih: FatihahOriginMatch[] = [];

    for (const f of QURANIC_FAWATIH_MUSHAF_ORDER) {
        const matched = f.letters.filter(ch => charSet.has(ch));
        if (matched.length === 0) continue;
        const isFull = matched.length === f.letters.length;
        const entry: FatihahOriginMatch = {
            text: f.text,
            surahLabel: f.surahNumbers.length > 2
                ? `سورة ${f.firstSurahNumber} (${f.surahCount} سور)`
                : `سورة ${f.surahNumbers.join('،')}`,
            firstSurahNumber: f.firstSurahNumber,
            zaytounaBranch: f.zaytounaBranch,
            matchedLetters: matched,
            isFullSubset: isFull,
        };
        if (isFull) fullSubsetFawatih.push(entry);
        else intersectingFawatih.push(entry);
    }

    return {
        selectedLetters,
        complementLetters,
        repeatCount: safeRepeat,
        systems: {
            zaytouna: buildMetrics('zaytouna'),
            eastern: buildMetrics('eastern'),
            western: buildMetrics('western'),
        },
        fullSubsetFawatih,
        intersectingFawatih,
    };
}

export function scanQuranAyahsForLetterSet(
    surahs: { number: number; name: string; ayahs: { numberInSurah: number; text?: string }[] }[],
    selectedChars: string[],
    maxResults = 15
): QuranLetterSetScanResult {
    if (!surahs || surahs.length === 0 || selectedChars.length === 0) {
        return { totalMatchingAyahs: 0, sevenWordCount: 0, hawameemCount: 0, highlightedAyahs: [] };
    }

    const normalizedTargets = selectedChars.map(ch => (ch === 'هـ' ? 'ه' : ch));
    const matches: AyahLetterSetMatch[] = [];
    let sevenWordCount = 0;
    let hawameemCount = 0;

    for (const surah of surahs) {
        const isHawameem = surah.number >= 40 && surah.number <= 46;
        const isShura = surah.number === 42;
        for (const ayah of surah.ayahs) {
            if (!ayah.text) continue;
            const clean = ayah.text
                .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
                .replace(/[أإآٱ]/g, 'ا')
                .replace(/ى/g, 'ي')
                .replace(/ة/g, 'ه');

            let allPresent = true;
            for (const target of normalizedTargets) {
                if (!clean.includes(target)) {
                    allPresent = false;
                    break;
                }
            }
            if (!allPresent) continue;

            const wordCount = clean.trim().split(/\s+/).filter(Boolean).length;
            if (wordCount === 7) sevenWordCount++;
            if (isHawameem) hawameemCount++;

            matches.push({
                surahNumber: surah.number,
                surahName: surah.name,
                ayahNumber: ayah.numberInSurah,
                text: ayah.text,
                wordCount,
                isHawameem,
                isShura,
            });
        }
    }

    const sorted = [...matches].sort((a, b) => {
        if (a.isShura !== b.isShura) return a.isShura ? -1 : 1;
        if (a.isHawameem !== b.isHawameem) return a.isHawameem ? -1 : 1;
        const aSeven = a.wordCount === 7 ? 0 : 1;
        const bSeven = b.wordCount === 7 ? 0 : 1;
        if (aSeven !== bSeven) return aSeven - bSeven;
        return a.wordCount - b.wordCount || a.surahNumber - b.surahNumber;
    });

    return {
        totalMatchingAyahs: matches.length,
        sevenWordCount,
        hawameemCount,
        highlightedAyahs: sorted.slice(0, maxResults),
    };
}

// ============================================================================
// 7. ربط خريطة الفواتح الـ 29 بالكلمات القرآنية وتوليد العدد من الفواتح الحاضنة
// ============================================================================

export const FAWATIH_29_SURAHS: { surah: number; name: string; letters: string; fatihahIds: string[] }[] = [
    { surah: 2,  name: 'البقرة',    letters: 'الم',    fatihahIds: ['alm'] },
    { surah: 3,  name: 'آل عمران',  letters: 'الم',    fatihahIds: ['alm'] },
    { surah: 7,  name: 'الأعراف',   letters: 'المص',   fatihahIds: ['alms'] },
    { surah: 10, name: 'يونس',      letters: 'الر',    fatihahIds: ['alr'] },
    { surah: 11, name: 'هود',       letters: 'الر',    fatihahIds: ['alr'] },
    { surah: 12, name: 'يوسف',      letters: 'الر',    fatihahIds: ['alr'] },
    { surah: 13, name: 'الرعد',     letters: 'المر',   fatihahIds: ['almr'] },
    { surah: 14, name: 'إبراهيم',   letters: 'الر',    fatihahIds: ['alr'] },
    { surah: 15, name: 'الحجر',     letters: 'الر',    fatihahIds: ['alr'] },
    { surah: 19, name: 'مريم',      letters: 'كهيعص',  fatihahIds: ['khyas'] },
    { surah: 20, name: 'طه',        letters: 'طه',     fatihahIds: ['th'] },
    { surah: 26, name: 'الشعراء',   letters: 'طسم',    fatihahIds: ['tsm'] },
    { surah: 27, name: 'النمل',     letters: 'طس',     fatihahIds: ['ts'] },
    { surah: 28, name: 'القصص',     letters: 'طسم',    fatihahIds: ['tsm'] },
    { surah: 29, name: 'العنكبوت',  letters: 'الم',    fatihahIds: ['alm'] },
    { surah: 30, name: 'الروم',     letters: 'الم',    fatihahIds: ['alm'] },
    { surah: 31, name: 'لقمان',     letters: 'الم',    fatihahIds: ['alm'] },
    { surah: 32, name: 'السجدة',    letters: 'الم',    fatihahIds: ['alm'] },
    { surah: 36, name: 'يس',        letters: 'يس',     fatihahIds: ['ys'] },
    { surah: 38, name: 'ص',         letters: 'ص',      fatihahIds: ['s'] },
    { surah: 40, name: 'غافر',      letters: 'حم',     fatihahIds: ['hm'] },
    { surah: 41, name: 'فصلت',      letters: 'حم',     fatihahIds: ['hm'] },
    { surah: 42, name: 'الشورى',    letters: 'حم عسق', fatihahIds: ['hm', 'asq'] },
    { surah: 43, name: 'الزخرف',    letters: 'حم',     fatihahIds: ['hm'] },
    { surah: 44, name: 'الدخان',    letters: 'حم',     fatihahIds: ['hm'] },
    { surah: 45, name: 'الجاثية',   letters: 'حم',     fatihahIds: ['hm'] },
    { surah: 46, name: 'الأحقاف',   letters: 'حم',     fatihahIds: ['hm'] },
    { surah: 50, name: 'ق',         letters: 'ق',      fatihahIds: ['q'] },
    { surah: 68, name: 'القلم',     letters: 'ن',      fatihahIds: ['n'] },
];

const FAWATIH_29_SET = new Set(FAWATIH_29_SURAHS.map(x => x.surah));

export interface CorpusMatchedWord {
    cleanWord: string;
    word: string;
    occurrences: number;
    ayahsCount: number;
    fawatihSurahsCount: number;
}

export interface Fawatih29MapEntry {
    surah: number;
    name: string;
    letters: string;
    fatihahIds: string[];
    occurrences: number;
    ayahsCount: number;
    isMentioned: boolean;
    isActiveForSolve: boolean;
    fatihahValue: number;
}

export interface ActiveFawatihMapAnalysis {
    targetNumber: number;
    system: JummalSystem;
    noSharedLetters: boolean;
    matchedWords: CorpusMatchedWord[];
    surahStats: Fawatih29MapEntry[];
    activeSurahsCount: number;
    activeUniqueFawatih: { text: string; value: number; surahCount: number }[];
    activeUniqueLetters: { char: string; value: number; surahCount: number }[];
    directSumsFromActive: BalanceScaleSolution[];
    balancesFromActive: BalanceScaleSolution[];
    slots29FromActive: BalanceScaleSolution[];
    maxRepeatFawatihFromActive: BalanceScaleSolution[];
    maxRepeatLettersFromActive: BalanceScaleSolution[];
}

interface WordEntryInternal {
    cleanWord: string;
    bestDisplay: string;
    bestFreq: number;
    displayFreqs: Map<string, number>;
    occurrences: number;
    ayahsCount: number;
    fawatihCounts: Map<number, { occurrences: number; ayahsCount: number }>;
}

interface ValueBucketInternal {
    words: Map<string, WordEntryInternal>;
}

interface CachedUthmaniCorpusIndex {
    eastern: Map<number, ValueBucketInternal>;
    western: Map<number, ValueBucketInternal>;
    zaytouna: Map<number, ValueBucketInternal>;
}

const corpusIndexCache = new WeakMap<object, CachedUthmaniCorpusIndex>();

function getOrBuildUthmaniCorpusIndex(
    uthmaniSurahs: { number: number; name: string; ayahs: { numberInSurah: number; text?: string }[] }[]
): CachedUthmaniCorpusIndex {
    const cached = corpusIndexCache.get(uthmaniSurahs);
    if (cached) return cached;

    const index: CachedUthmaniCorpusIndex = {
        eastern: new Map(),
        western: new Map(),
        zaytouna: new Map(),
    };

    const eastValCache = new Map<string, number>();
    const westValCache = new Map<string, number>();

    const recordToken = (
        sysMap: Map<number, ValueBucketInternal>,
        val: number,
        cleanWord: string,
        displayForm: string,
        surahNum: number,
        ayahSeenSet: Set<string>
    ) => {
        if (val <= 0) return;
        let bucket = sysMap.get(val);
        if (!bucket) {
            bucket = { words: new Map() };
            sysMap.set(val, bucket);
        }
        let entry = bucket.words.get(cleanWord);
        if (!entry) {
            entry = {
                cleanWord,
                bestDisplay: displayForm,
                bestFreq: 1,
                displayFreqs: new Map([[displayForm, 1]]),
                occurrences: 0,
                ayahsCount: 0,
                fawatihCounts: new Map(),
            };
            bucket.words.set(cleanWord, entry);
        } else {
            const f = (entry.displayFreqs.get(displayForm) || 0) + 1;
            entry.displayFreqs.set(displayForm, f);
            if (f > entry.bestFreq) {
                entry.bestFreq = f;
                entry.bestDisplay = displayForm;
            }
        }

        entry.occurrences += 1;
        const ayahKey = `${val}:${cleanWord}`;
        const isNewAyahForWord = !ayahSeenSet.has(ayahKey);
        if (isNewAyahForWord) {
            ayahSeenSet.add(ayahKey);
            entry.ayahsCount += 1;
        }

        if (FAWATIH_29_SET.has(surahNum)) {
            let fStat = entry.fawatihCounts.get(surahNum);
            if (!fStat) {
                fStat = { occurrences: 0, ayahsCount: 0 };
                entry.fawatihCounts.set(surahNum, fStat);
            }
            fStat.occurrences += 1;
            if (isNewAyahForWord) {
                fStat.ayahsCount += 1;
            }
        }
    };

    for (let sIdx = 0; sIdx < uthmaniSurahs.length; sIdx++) {
        const surah = uthmaniSurahs[sIdx];
        const ayahs = surah.ayahs;
        for (let aIdx = 0; aIdx < ayahs.length; aIdx++) {
            const uAyah = ayahs[aIdx];
            const rawText = String(uAyah.text || '');
            if (!rawText) continue;

            const rawTokens = rawText
                .replace(/<[^>]*>/g, '')
                .replace(/([۞۩])/g, ' $1 ')
                .split(/\s+/)
                .filter(Boolean);

            const isZaytounaPivot =
                surah.number === ZAYTOUNA_PIVOT_SURAH &&
                uAyah.numberInSurah === ZAYTOUNA_PIVOT_AYAH;
            const zaytounaPivotIdx = isZaytounaPivot ? findZaytounaPivotTokenIndex(rawTokens) : -1;

            const seenEast = new Set<string>();
            const seenWest = new Set<string>();
            const seenZayt = new Set<string>();

            for (let tIdx = 0; tIdx < rawTokens.length; tIdx++) {
                const token = rawTokens[tIdx];
                if (token.includes('۞') || token.includes('۩') || token === '*') continue;
                const cleanWord = stripForUthmaniJummal(token);
                if (!cleanWord) continue;

                let eVal = eastValCache.get(cleanWord);
                if (eVal === undefined) {
                    const res = calculateWordJummal(cleanWord, 'eastern');
                    eVal = res.letterCount > 0 ? res.total : 0;
                    eastValCache.set(cleanWord, eVal);
                }

                let wVal = westValCache.get(cleanWord);
                if (wVal === undefined) {
                    const res = calculateWordJummal(cleanWord, 'western');
                    wVal = res.letterCount > 0 ? res.total : 0;
                    westValCache.set(cleanWord, wVal);
                }

                if (eVal <= 0 && wVal <= 0) continue;

                const cleanVocalized = token
                    .replace(/[\u0610-\u061A\u06D6-\u06ED۝۞۩*٭★☆✪✦✧𖣔܍֍«»﴿﴾\(\)\[\]"'ـ]/g, '')
                    .trim() || cleanWord;

                if (eVal > 0) recordToken(index.eastern, eVal, cleanWord, cleanVocalized, surah.number, seenEast);
                if (wVal > 0) recordToken(index.western, wVal, cleanWord, cleanVocalized, surah.number, seenWest);

                const dir = resolveJummalDirection('zaytouna', {
                    surahNumber: surah.number,
                    ayahNumberInSurah: uAyah.numberInSurah,
                    wordIndex: tIdx,
                    zaytounaWordIndex: zaytounaPivotIdx,
                });
                const zVal = dir === 'western' ? wVal : eVal;
                if (zVal > 0) recordToken(index.zaytouna, zVal, cleanWord, cleanVocalized, surah.number, seenZayt);
            }
        }
    }

    corpusIndexCache.set(uthmaniSurahs, index);
    return index;
}

/**
 * حل العدد N باستخدام الفواتح الحاضنة في مواضع السور الـ 29
 * (مع دعم تكرار نفس الفاتحة بقدر عدد سورها النشطة، ومنع خلط فاتحتين تتقاطع حروفهما عند تفعيل noSharedLetters)
 */
function solveFromActiveSurahMultiplicities(
    fatihahCounts: { info: QuranicFatihahInfo; val: number; maxCount: number; surahLabels: string[] }[],
    target: number,
    system: JummalSystem,
    maxResults = 12,
    noSharedLetters = true
): BalanceScaleSolution[] {
    if (fatihahCounts.length === 0 || target <= 0) return [];

    const n = fatihahCounts.length;
    const suffixMax = new Array<number>(n + 1).fill(0);
    for (let i = n - 1; i >= 0; i--) {
        suffixMax[i] = suffixMax[i + 1] + fatihahCounts[i].val * fatihahCounts[i].maxCount;
    }

    const found: BalanceScaleSolution[] = [];
    const seenSigs = new Set<string>();
    const rPan: OrderedBlock[] = [];
    const lPan: OrderedBlock[] = [];
    let steps = 0;

    function dfs(idx: number, diff: number, usedLetterMask: number) {
        if (++steps > 35000 || found.length >= 400) return;
        if (diff === target) {
            const rightBlocks = [...rPan];
            const leftBlocks = [...lPan];
            const totalW =
                rightBlocks.reduce((s, b) => s + b.repeatCount, 0) +
                leftBlocks.reduce((s, b) => s + b.repeatCount, 0);
            if (totalW === 0) return;
            const sig = `${rightBlocks.map(b => `${b.text}x${b.repeatCount}`).join('+')}|${leftBlocks.map(b => `${b.text}x${b.repeatCount}`).join('+')}`;
            if (!seenSigs.has(sig)) {
                seenSigs.add(sig);
                const rSum = rightBlocks.reduce((s, b) => s + b.value * b.repeatCount, 0);
                const lSum = leftBlocks.reduce((s, b) => s + b.value * b.repeatCount, 0);
                found.push({
                    id: `act29_${system}_${sig}`,
                    mode: 'fawatih_min',
                    system,
                    targetNumber: target,
                    rightPan: rightBlocks,
                    leftPan: leftBlocks,
                    rightSum: rSum,
                    leftSum: lSum,
                    totalWeights: totalW,
                    eastWestLabel: leftBlocks.length === 0 ? 'جمع مباشر من السور الحاضنة' : 'ميزان السور الـ 29 الحاضنة',
                    expression: formatScaleExpr(rightBlocks, leftBlocks, target),
                });
            }
            return;
        }
        if (idx >= n) return;
        if (diff + suffixMax[idx] < target || diff - suffixMax[idx] > target) return;

        const item = fatihahCounts[idx];
        const itemMask = FAWATIH_MASK_BY_ID.get(item.info.id) || 0;
        const canUse = !noSharedLetters || (usedLetterMask & itemMask) === 0;

        // 1) تخطي
        dfs(idx + 1, diff, usedLetterMask);
        if (!canUse) return;

        // 2) إضافة في كفة اليمين (+) حتى maxCount
        for (let c = 1; c <= item.maxCount; c++) {
            rPan.push({
                kind: 'fatihah',
                text: item.info.text,
                value: item.val,
                repeatCount: c,
                surahLabel: c === 1 ? item.surahLabels[0] : `${c} سور (${item.info.text})`,
                mushafOrder: item.info.mushafOrder,
                zaytounaBranch: item.info.zaytounaBranch,
            });
            dfs(idx + 1, diff + c * item.val, usedLetterMask | itemMask);
            rPan.pop();
        }

        // 3) طرح في كفة اليسار (−) حتى maxCount
        for (let c = 1; c <= item.maxCount; c++) {
            lPan.push({
                kind: 'fatihah',
                text: item.info.text,
                value: item.val,
                repeatCount: c,
                surahLabel: c === 1 ? item.surahLabels[0] : `${c} سور (${item.info.text})`,
                mushafOrder: item.info.mushafOrder,
                zaytounaBranch: item.info.zaytounaBranch,
            });
            dfs(idx + 1, diff - c * item.val, usedLetterMask | itemMask);
            lPan.pop();
        }
    }

    dfs(0, 0, 0);

    return found
        .sort((a, b) => {
            const aDirect = a.leftPan.length === 0 ? 0 : 1;
            const bDirect = b.leftPan.length === 0 ? 0 : 1;
            if (aDirect !== bDirect) return aDirect - bDirect;
            if (a.totalWeights !== b.totalWeights) return a.totalWeights - b.totalWeights;
            return (a.rightPan.length + a.leftPan.length) - (b.rightPan.length + b.leftPan.length);
        })
        .slice(0, maxResults);
}

/**
 * توليد العدد بأكبر عدد من التكرارات من الفواتح النشطة المتوافقة (بدون تداخل الحروف)
 */
function solveMaxRepeatDisjointFawatih(
    fatihahCounts: { info: QuranicFatihahInfo; val: number; maxCount: number; surahLabels: string[] }[],
    target: number,
    system: JummalSystem,
    noSharedLetters = true,
    maxResults = 12
): BalanceScaleSolution[] {
    if (fatihahCounts.length === 0 || target <= 0) return [];

    // جمع كل المجموعات الجزئية الصالحة من الفواتح (بحيث لا تتقاطع حروف أي فاتحتين)
    type FatihahEntry = { info: QuranicFatihahInfo; val: number; mask: number; surahLabels: string[] };
    const items: FatihahEntry[] = fatihahCounts.map(fc => ({
        info: fc.info,
        val: fc.val,
        mask: FAWATIH_MASK_BY_ID.get(fc.info.id) || 0,
        surahLabels: fc.surahLabels,
    }));

    const subsets: FatihahEntry[][] = [];
    const curSub: FatihahEntry[] = [];

    function genSubsets(idx: number, usedMask: number) {
        if (subsets.length >= 250) return;
        if (idx === items.length) {
            if (curSub.length > 0 && curSub.length <= 7) {
                subsets.push([...curSub]);
            }
            return;
        }
        const it = items[idx];
        if (!noSharedLetters || (usedMask & it.mask) === 0) {
            curSub.push(it);
            genSubsets(idx + 1, usedMask | it.mask);
            curSub.pop();
        }
        genSubsets(idx + 1, usedMask);
    }

    genSubsets(0, 0);

    const results: (BalanceScaleSolution & { isUniform?: boolean; distinctCount: number })[] = [];
    const seenSigs = new Set<string>();
    let globalBudget = 0;

    for (const sub of subsets) {
        if (globalBudget > 25000) break;
        const baseSum = sub.reduce((s, x) => s + x.val, 0);
        if (baseSum > target || baseSum <= 0) continue;

        // 1) فحص التكرار الموحّد (كل فاتحة بنفس العدد k)
        if (target % baseSum === 0) {
            const k = target / baseSum;
            if (k >= 2 || sub.length >= 2) {
                const rBlocks: OrderedBlock[] = sub
                    .map(it => ({
                        kind: 'fatihah' as const,
                        text: it.info.text,
                        value: it.val,
                        repeatCount: k,
                        surahLabel: it.surahLabels.length === 1 ? it.surahLabels[0] : `${it.surahLabels.length} سور`,
                        mushafOrder: it.info.mushafOrder,
                        zaytounaBranch: it.info.zaytounaBranch,
                    }))
                    .sort((a, b) => a.mushafOrder - b.mushafOrder);
                const totalW = k * rBlocks.length;
                const sig = rBlocks.map(b => `${b.text}x${b.repeatCount}`).join('+');
                if (!seenSigs.has(sig)) {
                    seenSigs.add(sig);
                    results.push({
                        id: `mrf_uni_${system}_${sig}`,
                        mode: 'large_scale',
                        system,
                        targetNumber: target,
                        rightPan: rBlocks,
                        leftPan: [],
                        rightSum: target,
                        leftSum: 0,
                        totalWeights: totalW,
                        eastWestLabel: k >= 2 ? `تكرار موحّد ×${k} من فواتح غير متداخلة` : 'فواتح نشطة غير متداخلة',
                        expression: formatScaleExpr(rBlocks, [], target),
                        isUniform: k >= 2,
                        distinctCount: rBlocks.length,
                    });
                }
            }
        }

        // 2) البحث عن أكبر مجموع تكرارات: c_i >= 1 لكل فاتحة في المجموعة
        const remAfterOne = target - baseSum;
        if (remAfterOne <= 0) continue;

        const sortedSub = [...sub].sort((a, b) => a.val - b.val);
        const extraCounts = new Array<number>(sortedSub.length).fill(0);
        let subSteps = 0;
        let subFound = 0;

        function solveRem(i: number, rem: number) {
            if (++subSteps > 1000 || ++globalBudget > 25000 || subFound >= 2) return;
            if (i === sortedSub.length - 1) {
                const lastVal = sortedSub[i].val;
                if (rem % lastVal !== 0) return;
                extraCounts[i] = rem / lastVal;
                subFound++;
                const rBlocks: OrderedBlock[] = sortedSub
                    .map((it, idx2) => ({
                        kind: 'fatihah' as const,
                        text: it.info.text,
                        value: it.val,
                        repeatCount: 1 + extraCounts[idx2],
                        surahLabel: it.surahLabels.length === 1 ? it.surahLabels[0] : `${it.surahLabels.length} سور`,
                        mushafOrder: it.info.mushafOrder,
                        zaytounaBranch: it.info.zaytounaBranch,
                    }))
                    .sort((a, b) => a.mushafOrder - b.mushafOrder);
                const totalW = rBlocks.reduce((s, b) => s + b.repeatCount, 0);
                const sig = rBlocks.map(b => `${b.text}x${b.repeatCount}`).join('+');
                if (!seenSigs.has(sig)) {
                    seenSigs.add(sig);
                    const allEqual = rBlocks.every(b => b.repeatCount === rBlocks[0].repeatCount);
                    results.push({
                        id: `mrf_${system}_${sig}`,
                        mode: 'large_scale',
                        system,
                        targetNumber: target,
                        rightPan: rBlocks,
                        leftPan: [],
                        rightSum: target,
                        leftSum: 0,
                        totalWeights: totalW,
                        eastWestLabel: allEqual
                            ? `تكرار موحّد ×${rBlocks[0].repeatCount}`
                            : `أكبر تكرار (${totalW} وزناً من ${rBlocks.length} فواتح)`,
                        expression: formatScaleExpr(rBlocks, [], target),
                        isUniform: allEqual,
                        distinctCount: rBlocks.length,
                    });
                }
                return;
            }

            const v = sortedSub[i].val;
            const maxExtra = Math.floor(rem / v);
            for (let c = maxExtra; c >= 0; c--) {
                extraCounts[i] = c;
                solveRem(i + 1, rem - c * v);
                if (subFound >= 2 || subSteps > 1000 || globalBudget > 25000) break;
            }
        }

        solveRem(0, remAfterOne);
    }

    return results
        .sort((a, b) => {
            if (b.totalWeights !== a.totalWeights) return b.totalWeights - a.totalWeights;
            if (!!a.isUniform !== !!b.isUniform) return a.isUniform ? -1 : 1;
            return b.distinctCount - a.distinctCount;
        })
        .slice(0, maxResults);
}

/**
 * توليد العدد بأكبر عدد من التكرارات من الأحرف النورانية النشطة في خريطة الـ 29 سورة
 */
function solveMaxRepeatActiveLetters(
    activeLetters: { info: NooraniLetterInfo; val: number; surahCount: number }[],
    target: number,
    system: JummalSystem,
    maxResults = 12
): BalanceScaleSolution[] {
    if (activeLetters.length === 0 || target <= 0) return [];

    const results: (BalanceScaleSolution & { isUniform?: boolean; distinctCount: number })[] = [];
    const seenSigs = new Set<string>();

    // 1) فحص جميع المجموعات الجزئية للأحرف النشطة للعثور على التكرار الموحّد (مثلاً ×7، ×19...)
    const m = activeLetters.length; // <= 14
    const uniformMatches: { subset: typeof activeLetters; k: number }[] = [];
    for (let mask = 1; mask < (1 << m); mask++) {
        let sum = 0;
        const subset: typeof activeLetters = [];
        for (let i = 0; i < m; i++) {
            if ((mask >> i) & 1) {
                sum += activeLetters[i].val;
                subset.push(activeLetters[i]);
            }
        }
        if (sum > 0 && target % sum === 0) {
            const k = target / sum;
            if (k >= 2 && subset.length >= 2) {
                uniformMatches.push({ subset, k });
            }
        }
    }

    uniformMatches
        .sort((a, b) => {
            // إبراز التكرار ×7 أو أكثر ثم أكبر عدد حروف متوافقة
            const aSeven = a.k === 7 ? 0 : 1;
            const bSeven = b.k === 7 ? 0 : 1;
            if (aSeven !== bSeven) return aSeven - bSeven;
            if (b.k !== a.k) return b.k - a.k;
            return b.subset.length - a.subset.length;
        })
        .slice(0, 5)
        .forEach(({ subset, k }) => {
            const rBlocks: OrderedBlock[] = subset
                .map(it => ({
                    kind: 'letter' as const,
                    text: it.info.char,
                    value: it.val,
                    repeatCount: k,
                    surahLabel: `في ${it.surahCount} من الفواتح`,
                    mushafOrder: it.info.mushafOrder,
                    zaytounaBranch: it.info.firstSurahNumber < 24 ? ('eastern' as const) : ('western' as const),
                }))
                .sort((a, b) => a.mushafOrder - b.mushafOrder);
            const sig = rBlocks.map(b => `${b.text}x${b.repeatCount}`).join('+');
            if (!seenSigs.has(sig)) {
                seenSigs.add(sig);
                results.push({
                    id: `mrl_uni_${system}_${sig}`,
                    mode: 'large_scale',
                    system,
                    targetNumber: target,
                    rightPan: rBlocks,
                    leftPan: [],
                    rightSum: target,
                    leftSum: 0,
                    totalWeights: k * rBlocks.length,
                    eastWestLabel: `تكرار موحّد ×${k} من أحرف الشبكة (${rBlocks.length} أحرف)`,
                    expression: formatScaleExpr(rBlocks, [], target),
                    isUniform: true,
                    distinctCount: rBlocks.length,
                });
            }
        });

    // 2) دالة لإيجاد أكبر تكرار إجمالي بمزيج متنوع من الأحرف النشطة (بدون الاكتفاء بـ ا×N فقط)
    const runHighRepeatSearch = (pool: typeof activeLetters, limitPerPass: number) => {
        if (pool.length === 0) return;
        const sorted = [...pool].sort((a, b) => a.val - b.val);
        const len = sorted.length;

        // تجربة أعلى الأحرف المتعددة (2..5 أحرف) أو أصغر القيم لرفع عدد التكرارات
        const counts = new Array<number>(len).fill(0);
        let steps = 0;
        let added = 0;

        function dfs(idx: number, rem: number) {
            if (++steps > 3500 || added >= limitPerPass) return;
            if (rem === 0) {
                const rBlocks: OrderedBlock[] = [];
                for (let i = 0; i < len; i++) {
                    if (counts[i] > 0) {
                        const it = sorted[i];
                        rBlocks.push({
                            kind: 'letter',
                            text: it.info.char,
                            value: it.val,
                            repeatCount: counts[i],
                            surahLabel: `في ${it.surahCount} من الفواتح`,
                            mushafOrder: it.info.mushafOrder,
                            zaytounaBranch: it.info.firstSurahNumber < 24 ? 'eastern' : 'western',
                        });
                    }
                }
                if (rBlocks.length === 0) return;
                rBlocks.sort((a, b) => a.mushafOrder - b.mushafOrder);
                const sig = rBlocks.map(b => `${b.text}x${b.repeatCount}`).join('+');
                if (!seenSigs.has(sig)) {
                    seenSigs.add(sig);
                    added++;
                    const totalW = rBlocks.reduce((s, b) => s + b.repeatCount, 0);
                    results.push({
                        id: `mrl_${system}_${sig}`,
                        mode: 'large_scale',
                        system,
                        targetNumber: target,
                        rightPan: rBlocks,
                        leftPan: [],
                        rightSum: target,
                        leftSum: 0,
                        totalWeights: totalW,
                        eastWestLabel: `${totalW} تكراراً من ${rBlocks.length} أحرف بالشبكة`,
                        expression: formatScaleExpr(rBlocks, [], target),
                        isUniform: false,
                        distinctCount: rBlocks.length,
                    });
                }
                return;
            }
            if (idx >= len) return;

            const v = sorted[idx].val;
            const maxC = Math.floor(rem / v);
            for (let c = maxC; c >= 0; c--) {
                counts[idx] = c;
                dfs(idx + 1, rem - c * v);
                if (added >= limitPerPass || steps > 3500) break;
            }
            counts[idx] = 0;
        }

        // أولاً: إلزام إشراك حرفين فأكثر لنتائج غنية ومفيدة
        if (len >= 2) {
            for (let seedB = 1; seedB < Math.min(len, 6); seedB++) {
                if (sorted[seedB].val <= target) {
                    counts.fill(0);
                    counts[seedB] = 1;
                    dfs(0, target - sorted[seedB].val);
                }
            }
        }
        // ثم البحث المفتوح على أعلى تكرار
        counts.fill(0);
        dfs(0, target);
    };

    // جولة أولى بكل الأحرف النشطة باستثناء (ا=1) إذا وجدت أحرف أخرى، ثم جولة شاملة مع (ا)
    const withoutAlif = activeLetters.filter(l => l.info.char !== 'ا');
    if (withoutAlif.length > 0) {
        runHighRepeatSearch(withoutAlif, 6);
    }
    runHighRepeatSearch(activeLetters, 4);

    return results
        .sort((a, b) => {
            if (!!a.isUniform !== !!b.isUniform) return a.isUniform ? -1 : 1;
            if (b.totalWeights !== a.totalWeights) return b.totalWeights - a.totalWeights;
            return b.distinctCount - a.distinctCount;
        })
        .slice(0, maxResults);
}

/**
 * تحليل الكلمات القرآنية المساوية للعدد في خريطة الفواتح الـ 29، وتوليد العدد من الفواتح والأحرف الحاضنة فقط
 */
export function analyzeQuranWordsAndFawatihMap(
    targetNumber: number,
    system: JummalSystem,
    uthmaniSurahs: { number: number; name: string; ayahs: { numberInSurah: number; text?: string }[] }[],
    selectedCleanWords: string[] = [],
    manualActiveSurahs?: number[],
    noSharedLetters = true
): ActiveFawatihMapAnalysis {
    const emptySurahs: Fawatih29MapEntry[] = FAWATIH_29_SURAHS.map(s => {
        const primaryFat = QURANIC_FAWATIH_MUSHAF_ORDER.find(f => f.id === s.fatihahIds[0])!;
        const val = s.fatihahIds.reduce((sum, fid) => {
            const fObj = QURANIC_FAWATIH_MUSHAF_ORDER.find(f => f.id === fid);
            return sum + (fObj ? getFatihahVal(fObj, system) : 0);
        }, 0);
        return {
            surah: s.surah,
            name: s.name,
            letters: s.letters,
            fatihahIds: s.fatihahIds,
            occurrences: 0,
            ayahsCount: 0,
            isMentioned: false,
            isActiveForSolve: manualActiveSurahs ? manualActiveSurahs.includes(s.surah) : false,
            fatihahValue: val || getFatihahVal(primaryFat, system),
        };
    });

    if (!uthmaniSurahs || uthmaniSurahs.length === 0 || targetNumber <= 0) {
        return {
            targetNumber,
            system,
            noSharedLetters,
            matchedWords: [],
            surahStats: emptySurahs,
            activeSurahsCount: 0,
            activeUniqueFawatih: [],
            activeUniqueLetters: [],
            directSumsFromActive: [],
            balancesFromActive: [],
            slots29FromActive: [],
            maxRepeatFawatihFromActive: [],
            maxRepeatLettersFromActive: [],
        };
    }

    const corpusIdx = getOrBuildUthmaniCorpusIndex(uthmaniSurahs);
    const bucket = corpusIdx[system].get(targetNumber);

    const matchedWords: CorpusMatchedWord[] = [];
    if (bucket) {
        for (const w of bucket.words.values()) {
            matchedWords.push({
                cleanWord: w.cleanWord,
                word: w.bestDisplay,
                occurrences: w.occurrences,
                ayahsCount: w.ayahsCount,
                fawatihSurahsCount: w.fawatihCounts.size,
            });
        }
        matchedWords.sort((a, b) => b.ayahsCount - a.ayahsCount || b.occurrences - a.occurrences || a.cleanWord.localeCompare(b.cleanWord, 'ar'));
    }

    const selectedWordSet = selectedCleanWords.length > 0 ? new Set(selectedCleanWords) : null;
    const surahOccurrences = new Map<number, { occurrences: number; ayahsCount: number }>();

    if (bucket) {
        for (const w of bucket.words.values()) {
            if (selectedWordSet && !selectedWordSet.has(w.cleanWord)) continue;
            for (const [surahNum, fStat] of w.fawatihCounts.entries()) {
                const prev = surahOccurrences.get(surahNum) || { occurrences: 0, ayahsCount: 0 };
                prev.occurrences += fStat.occurrences;
                prev.ayahsCount += fStat.ayahsCount;
                surahOccurrences.set(surahNum, prev);
            }
        }
    }

    const manualSet = manualActiveSurahs ? new Set(manualActiveSurahs) : null;
    const surahStats: Fawatih29MapEntry[] = FAWATIH_29_SURAHS.map(s => {
        const stat = surahOccurrences.get(s.surah);
        const occurrences = stat ? stat.occurrences : 0;
        const ayahsCount = stat ? stat.ayahsCount : 0;
        const isMentioned = occurrences > 0;
        const isActiveForSolve = manualSet ? manualSet.has(s.surah) : isMentioned;
        const val = s.fatihahIds.reduce((sum, fid) => {
            const fObj = QURANIC_FAWATIH_MUSHAF_ORDER.find(f => f.id === fid);
            return sum + (fObj ? getFatihahVal(fObj, system) : 0);
        }, 0);

        return {
            surah: s.surah,
            name: s.name,
            letters: s.letters,
            fatihahIds: s.fatihahIds,
            occurrences,
            ayahsCount,
            isMentioned,
            isActiveForSolve,
            fatihahValue: val,
        };
    });

    const activeEntries = surahStats.filter(s => s.isActiveForSolve);
    const fatihahCountMap = new Map<string, { info: QuranicFatihahInfo; val: number; maxCount: number; surahLabels: string[] }>();
    const activeLetterSurahCount = new Map<string, number>();

    for (const entry of activeEntries) {
        const entryLettersSeen = new Set<string>();
        for (const fid of entry.fatihahIds) {
            const fInfo = QURANIC_FAWATIH_MUSHAF_ORDER.find(f => f.id === fid);
            if (!fInfo) continue;
            for (const ch of fInfo.letters) {
                if (!entryLettersSeen.has(ch)) {
                    entryLettersSeen.add(ch);
                    activeLetterSurahCount.set(ch, (activeLetterSurahCount.get(ch) || 0) + 1);
                }
            }
            const existing = fatihahCountMap.get(fid);
            if (!existing) {
                fatihahCountMap.set(fid, {
                    info: fInfo,
                    val: getFatihahVal(fInfo, system),
                    maxCount: 1,
                    surahLabels: [`سورة ${entry.name} (${entry.surah})`],
                });
            } else {
                existing.maxCount += 1;
                existing.surahLabels.push(`سورة ${entry.name} (${entry.surah})`);
            }
        }
    }

    const orderedActiveFawatih = Array.from(fatihahCountMap.values())
        .sort((a, b) => a.info.mushafOrder - b.info.mushafOrder);

    const orderedActiveLetters = NOORANI_LETTERS_MUSHAF_ORDER
        .filter(l => activeLetterSurahCount.has(l.char))
        .map(l => ({
            info: l,
            val: getNooraniLetterVal(l, system),
            surahCount: activeLetterSurahCount.get(l.char) || 1,
        }));

    const activeCandidateItems: ScaleCandidateItem[] = orderedActiveFawatih.map(fc => ({
        text: fc.info.text,
        value: fc.val,
        kind: 'fatihah',
        surahLabel: fc.surahLabels.length === 1 ? fc.surahLabels[0] : `${fc.surahLabels.length} سور حاضنة`,
        mushafOrder: fc.info.mushafOrder,
        zaytounaBranch: fc.info.zaytounaBranch,
        letterMask: FAWATIH_MASK_BY_ID.get(fc.info.id) || 0,
    }));

    // 1) حل من الفواتح الفريدة الحاضنة فقط (مع منع تقاطع الحروف عند تفعيل noSharedLetters)
    const uniqueActiveSolutions = activeCandidateItems.length > 0
        ? solveMeetInMiddleTwoPan(activeCandidateItems, targetNumber, 'fawatih_min', system, 24, undefined, noSharedLetters)
        : [];

    const directSumsFromActive = uniqueActiveSolutions.filter(s => s.leftPan.length === 0).slice(0, 6);
    const balancesFromActive = uniqueActiveSolutions.filter(s => s.leftPan.length > 0).slice(0, 8);

    // 2) حل من مواضع السور الحاضنة الـ 29 (بقدر عدد السور الحاضنة، مع منع تقاطع الحروف بين الفواتح المختلفة)
    const slots29FromActive = orderedActiveFawatih.length > 0
        ? solveFromActiveSurahMultiplicities(orderedActiveFawatih, targetNumber, system, 8, noSharedLetters)
        : [];

    // 3) أكبر عدد من التكرارات من الفواتح المتوافقة (غير متداخلة الحروف)
    const maxRepeatFawatihFromActive = orderedActiveFawatih.length > 0
        ? solveMaxRepeatDisjointFawatih(orderedActiveFawatih, targetNumber, system, noSharedLetters, 10)
        : [];

    // 4) أكبر عدد من التكرارات من الأحرف النورانية النشطة في الشبكة
    const maxRepeatLettersFromActive = orderedActiveLetters.length > 0
        ? solveMaxRepeatActiveLetters(orderedActiveLetters, targetNumber, system, 10)
        : [];

    return {
        targetNumber,
        system,
        noSharedLetters,
        matchedWords,
        surahStats,
        activeSurahsCount: activeEntries.length,
        activeUniqueFawatih: orderedActiveFawatih.map(x => ({ text: x.info.text, value: x.val, surahCount: x.maxCount })),
        activeUniqueLetters: orderedActiveLetters.map(x => ({ char: x.info.char, value: x.val, surahCount: x.surahCount })),
        directSumsFromActive,
        balancesFromActive,
        slots29FromActive,
        maxRepeatFawatihFromActive,
        maxRepeatLettersFromActive,
    };
}


