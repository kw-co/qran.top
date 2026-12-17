/**
 * Single source of truth for canonical Quran structural constants
 * shared across search engines, Web Workers, analytics utilities, and UI components.
 */

export interface MuqattaatSurahEntry {
    surah: number;
    name: string;
    letters: string;
}

/** Complete list of all 29 Muqatta'at (Fawatih) Surahs in Quranic order */
export const FULL_29_MUQATTAAT_LIST: readonly MuqattaatSurahEntry[] = [
    { surah: 2,  name: "البقرة",    letters: "الم" },
    { surah: 3,  name: "آل عمران",  letters: "الم" },
    { surah: 7,  name: "الأعراف",   letters: "المص" },
    { surah: 10, name: "يونس",      letters: "الر" },
    { surah: 11, name: "هود",       letters: "الر" },
    { surah: 12, name: "يوسف",      letters: "الر" },
    { surah: 13, name: "الرعد",     letters: "المر" },
    { surah: 14, name: "إبراهيم",   letters: "الر" },
    { surah: 15, name: "الحجر",     letters: "الر" },
    { surah: 19, name: "مريم",      letters: "كهيعص" },
    { surah: 20, name: "طه",        letters: "طه" },
    { surah: 26, name: "الشعراء",   letters: "طسم" },
    { surah: 27, name: "النمل",     letters: "طس" },
    { surah: 28, name: "القصص",     letters: "طسم" },
    { surah: 29, name: "العنكبوت",  letters: "الم" },
    { surah: 30, name: "الروم",     letters: "الم" },
    { surah: 31, name: "لقمان",     letters: "الم" },
    { surah: 32, name: "السجدة",    letters: "الم" },
    { surah: 36, name: "يس",        letters: "يس" },
    { surah: 38, name: "ص",         letters: "ص" },
    { surah: 40, name: "غافر",      letters: "حم" },
    { surah: 41, name: "فصلت",      letters: "حم" },
    { surah: 42, name: "الشورى",    letters: "حم عسق" },
    { surah: 43, name: "الزخرف",    letters: "حم" },
    { surah: 44, name: "الدخان",    letters: "حم" },
    { surah: 45, name: "الجاثية",   letters: "حم" },
    { surah: 46, name: "الأحقاف",   letters: "حم" },
    { surah: 50, name: "ق",         letters: "ق" },
    { surah: 68, name: "القلم",     letters: "ن" },
];

/** O(1) lookup map from surah number to its opening Muqatta'at letters */
export const SURAH_MUQATTAAT_MAP: Readonly<Record<number, string>> = Object.fromEntries(
    FULL_29_MUQATTAAT_LIST.map(({ surah, letters }) => [surah, letters])
);

export const getSurahMuqattaat = (surahNumber?: number): string | null => {
    if (!surahNumber) return null;
    return SURAH_MUQATTAAT_MAP[surahNumber] || null;
};

/** The 7 Hawameem (حم) surah numbers: Ghafir (40) through Al-Ahqaf (46) */
export const HAWAMEEM_SURAH_NUMBERS: readonly number[] = [40, 41, 42, 43, 44, 45, 46];

/** O(1) membership lookup for the 7 Hawameem surahs */
export const HAWAMEEM_SET: ReadonlySet<number> = new Set(HAWAMEEM_SURAH_NUMBERS);
