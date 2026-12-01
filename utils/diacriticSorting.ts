import { normalizeArabicText } from './text';

export type DiacriticSortMode =
  | 'freq'         // الأكثر تكراراً
  | 'alpha'        // الترتيب الأبجدي (أ - ي)
  | 'ending'       // حركة آخر الكلمة (الحرف الأخير)
  | 'stem_ending'  // حركة إعراب الكلمة (قبل الضمير المتصل)
  | 'starting'     // حركة أول الكلمة
  | 'length';      // طول الكلمة (المجرد والأقصر أولاً)

export type HarakahCategory = 'damma' | 'fatha' | 'kasra' | 'sukun';

export type HarakahFilterType = 'all' | HarakahCategory | 'tanween';

export interface WordDiacriticAnalysis {
  /** Primary ending category of the full orthographic word */
  endingCategory: HarakahCategory;
  /** Detailed ending label, e.g. 'ضمة' | 'تنوين ضم' | 'فتحة' | 'تنوين فتح' | 'كسرة' | 'تنوين كسر' | 'سكون' | 'مد' */
  endingDetail: string;
  /** Numeric rank for sorting within ending category */
  endingSubRank: number;
  /** Whether the word ends with Tanween (ـٌ / ـً / ـٍ) */
  isTanween: boolean;
  /** Ending category of the stem before any attached pronoun (ـه، ـهم، ـكم، ـنا، ـك...) */
  stemEndingCategory: HarakahCategory;
  stemEndingDetail: string;
  stemEndingSubRank: number;
  /** Starting harakah category (first letter after optional ال التعريف) */
  startingCategory: HarakahCategory;
  startingDetail: string;
  /** Number of base Arabic letters (excluding diacritics) */
  letterCount: number;
  /** Stripped unvoweled word for alphabetical tie-breaking */
  plainWord: string;
}

interface LetterCluster {
  letter: string;
  diacritics: string;
}

const BASE_LETTER_REGEX = /[\u0621-\u063A\u0641-\u064A\u066E-\u066F\u0671-\u06D3]/;
const COMBINING_MARK_REGEX = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF]/;

/**
 * Splits a single Arabic vocalized word into base-letter clusters,
 * keeping each base letter paired with all combining marks on it.
 */
function parseWordClusters(rawWord: string): LetterCluster[] {
  const clusters: LetterCluster[] = [];
  const cleaned = rawWord.trim();

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    // Small Uthmani Waw (\u06E5 ۥ) and Small Yeh (\u06E6 ۦ) are Silah marks following Haa al-Dameer
    // Attach them to the current cluster's diacritics rather than treating them as a new unvoweled base letter
    if (ch === '\u06E5' || ch === '\u06E6') {
      if (clusters.length > 0) {
        clusters[clusters.length - 1].diacritics += ch;
      }
      continue;
    }

    if (BASE_LETTER_REGEX.test(ch)) {
      clusters.push({ letter: ch, diacritics: '' });
    } else if (COMBINING_MARK_REGEX.test(ch)) {
      if (clusters.length > 0) {
        clusters[clusters.length - 1].diacritics += ch;
      }
    }
  }

  return clusters;
}

/**
 * Classifies a specific cluster (usually the last cluster of the word or stem)
 * taking into account trailing silent alif after tanween fath (ـًا) or waw al-jama'ah (ـُوا).
 */
function classifyClusterAt(
  clusters: LetterCluster[],
  targetIdx: number
): { category: HarakahCategory; detail: string; subRank: number; isTanween: boolean } {
  if (clusters.length === 0 || targetIdx < 0 || targetIdx >= clusters.length) {
    return { category: 'sukun', detail: 'سكون', subRank: 8, isTanween: false };
  }

  const current = clusters[targetIdx];
  const prev = targetIdx > 0 ? clusters[targetIdx - 1] : null;
  const d = current.diacritics;

  // 1. Check for Tanween Fath followed by trailing Alif or Alif Maqsura (e.g. كِتَابًا / هُدًى)
  const isAlifLike = current.letter === 'ا' || current.letter === 'ى' || current.letter === 'ٱ';
  if (isAlifLike && prev && prev.diacritics.includes('\u064B')) {
    return { category: 'fatha', detail: 'تنوين فتح', subRank: 4, isTanween: true };
  }

  // 2. Direct Tanween on the target cluster
  if (d.includes('\u064C') || (d.includes('\u064F') && (d.includes('\u06E2') || d.includes('\u06ED')))) {
    return { category: 'damma', detail: 'تنوين ضم', subRank: 2, isTanween: true };
  }
  if (d.includes('\u064B') || (d.includes('\u064E') && (d.includes('\u06E2') || d.includes('\u06ED')))) {
    return { category: 'fatha', detail: 'تنوين فتح', subRank: 4, isTanween: true };
  }
  if (d.includes('\u064D') || (d.includes('\u0650') && (d.includes('\u06E2') || d.includes('\u06ED')))) {
    return { category: 'kasra', detail: 'تنوين كسر', subRank: 6, isTanween: true };
  }

  // 3. Single short vowels (Damma, Fatha, Kasra)
  if (d.includes('\u064F') || d.includes('\u0619')) {
    return { category: 'damma', detail: 'ضمة', subRank: 1, isTanween: false };
  }
  if (d.includes('\u064E') || d.includes('\u0618')) {
    // Check if this letter is followed by nothing and has dagger alif (\u0670) -> e.g. عَلَىٰ / مُوسَىٰ
    if (isAlifLike && d.includes('\u0670')) {
      return { category: 'sukun', detail: 'مد', subRank: 8, isTanween: false };
    }
    return { category: 'fatha', detail: 'فتحة', subRank: 3, isTanween: false };
  }
  if (d.includes('\u0650') || d.includes('\u061A')) {
    return { category: 'kasra', detail: 'كسرة', subRank: 5, isTanween: false };
  }

  // 4. Explicit Sukun (\u0652 or Uthmani Sukun \u06E1)
  if (d.includes('\u0652') || d.includes('\u06E1')) {
    return { category: 'sukun', detail: 'سكون', subRank: 7, isTanween: false };
  }

  // 5. Madd letters or silent trailing letters (ا، ى، و، ي، ـٰ)
  if (isAlifLike || current.letter === 'و' || current.letter === 'ي' || current.letter === 'ۦ' || d.includes('\u0670')) {
    return { category: 'sukun', detail: 'مد', subRank: 8, isTanween: false };
  }

  // Default: unvoweled final consonant (Sukun)
  return { category: 'sukun', detail: 'سكون', subRank: 7, isTanween: false };
}

// Common attached Arabic suffix pronouns (longest first)
const ATTACHED_PRONOUN_SUFFIXES = [
  'كمو', 'همو', 'هما', 'كما', 'هم', 'هن', 'كم', 'كن', 'ها', 'نا', 'ه', 'ك'
];

/**
 * Finds the index of the stem's final cluster before any attached suffix pronoun
 * (e.g. in رَبُّكُمْ -> points to بُّ; in بِكَلِمَاتِهِ -> points to تِ; in عَلَّمَنَا -> points to مَ).
 */
function findStemFinalClusterIndex(clusters: LetterCluster[], query?: string): number {
  const n = clusters.length;
  if (n <= 2) return n - 1;

  const plainLetters = clusters.map(c => normalizeArabicText(c.letter)).join('');
  const normQuery = query ? normalizeArabicText(query.trim()) : '';

  // Rule A: Words with Tanween never have attached pronouns
  const lastDiacritics = clusters[n - 1].diacritics + (n >= 2 ? clusters[n - 2].diacritics : '');
  if (/[\u064B\u064C\u064D]/.test(lastDiacritics)) {
    return n - 1;
  }

  // Rule B: Words containing Definite Article (ال التعريف) after optional 1-letter prefix (و، ف، ب، ك، ل)
  // do not take attached possessive pronouns in Arabic grammar
  if (/^[وفبكل]?ال/.test(plainLetters)) {
    return n - 1;
  }

  // Try matching known attached pronoun suffixes
  for (const suffix of ATTACHED_PRONOUN_SUFFIXES) {
    if (plainLetters.endsWith(suffix)) {
      // Rule C: If the user's search query itself ends with this suffix (e.g. الله، ملك، فواكه، إله),
      // then the suffix letters are part of the root/stem, not an attached pronoun
      if (normQuery && normQuery.endsWith(suffix)) {
        continue;
      }

      const remainingLength = n - suffix.length;
      // Strip optional single-letter prefix (و، ف، ب، ل، ك) when checking minimum stem length
      const hasPrefix = remainingLength > 2 && /^[وفبلك]/.test(plainLetters);
      const effectiveStemLen = hasPrefix ? remainingLength - 1 : remainingLength;

      if (effectiveStemLen >= 2) {
        return n - suffix.length - 1;
      }
    }
  }

  return n - 1;
}

/**
 * Analyzes a vocalized Arabic word (or phrase) and extracts its ending harakah,
 * stem ending harakah (before pronouns), starting harakah, and letter count.
 */
export function analyzeWordDiacritics(voweledText: string, query?: string): WordDiacriticAnalysis {
  const parts = voweledText.trim().split(/\s+/).filter(Boolean);
  const lastWord = parts[parts.length - 1] || voweledText;
  const firstWord = parts[0] || voweledText;

  const lastWordClusters = parseWordClusters(lastWord);
  const firstWordClusters = parts.length === 1 ? lastWordClusters : parseWordClusters(firstWord);

  // 1. Literal ending of the word
  const endingInfo = classifyClusterAt(lastWordClusters, lastWordClusters.length - 1);

  // 2. Stem ending (before attached pronoun)
  const stemIdx = findStemFinalClusterIndex(lastWordClusters, query);
  const stemEndingInfo = classifyClusterAt(lastWordClusters, stemIdx);

  // 3. Starting harakah (skip leading ال التعريف if present so words aren't all grouped under Hamzat al-Wasl)
  let startIdx = 0;
  if (
    firstWordClusters.length >= 3 &&
    (firstWordClusters[0].letter === 'ا' || firstWordClusters[0].letter === 'ٱ') &&
    firstWordClusters[1].letter === 'ل'
  ) {
    startIdx = 2;
  } else if (
    firstWordClusters.length >= 4 &&
    /^[وفبكل]$/.test(firstWordClusters[0].letter) &&
    (firstWordClusters[1].letter === 'ا' || firstWordClusters[1].letter === 'ٱ') &&
    firstWordClusters[2].letter === 'ل'
  ) {
    startIdx = 3;
  }
  const startingInfo = classifyClusterAt(firstWordClusters, startIdx);

  // 4. Total base letter count across the voweled token
  const allClusters = parts.length === 1 ? lastWordClusters : parseWordClusters(voweledText);
  const plainWord = normalizeArabicText(voweledText);

  return {
    endingCategory: endingInfo.category,
    endingDetail: endingInfo.detail,
    endingSubRank: endingInfo.subRank,
    isTanween: endingInfo.isTanween,
    stemEndingCategory: stemEndingInfo.category,
    stemEndingDetail: stemEndingInfo.detail,
    stemEndingSubRank: stemEndingInfo.subRank,
    startingCategory: startingInfo.category,
    startingDetail: startingInfo.detail,
    letterCount: allClusters.length,
    plainWord,
  };
}

export const HARAKAH_CATEGORY_META: Record<
  HarakahCategory,
  {
    id: HarakahCategory;
    label: string;
    shortLabel: string;
    symbol: string;
    grammaticalTitle: string;
    order: number;
    badgeClass: string;
    activeClass: string;
  }
> = {
  damma: {
    id: 'damma',
    label: 'الضم (ـُ / ـٌ)',
    shortLabel: 'الضم',
    symbol: 'ـُ',
    grammaticalTitle: 'المرفوع / المضموم (ضمة أو تنوين ضم)',
    order: 1,
    badgeClass: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30 hover:bg-sky-500/20',
    activeClass: 'bg-sky-600 text-white border-sky-600 shadow-2xs',
  },
  fatha: {
    id: 'fatha',
    label: 'الفتح (ـَ / ـً)',
    shortLabel: 'الفتح',
    symbol: 'ـَ',
    grammaticalTitle: 'المنصوب / المفتوح (فتحة أو تنوين فتح)',
    order: 2,
    badgeClass: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30 hover:bg-amber-500/20',
    activeClass: 'bg-amber-600 text-white border-amber-600 shadow-2xs',
  },
  kasra: {
    id: 'kasra',
    label: 'الكسر (ـِ / ـٍ)',
    shortLabel: 'الكسر',
    symbol: 'ـِ',
    grammaticalTitle: 'المجرور / المكسور (كسرة أو تنوين كسر)',
    order: 3,
    badgeClass: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20',
    activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-2xs',
  },
  sukun: {
    id: 'sukun',
    label: 'السكون / المد (ـْ)',
    shortLabel: 'السكون',
    symbol: 'ـْ',
    grammaticalTitle: 'المجزوم / الساكن / المعتل الآخر',
    order: 4,
    badgeClass: 'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/30 hover:bg-purple-500/20',
    activeClass: 'bg-purple-600 text-white border-purple-600 shadow-2xs',
  },
};

export const HARAKAH_CATEGORIES_ORDERED: HarakahCategory[] = ['damma', 'fatha', 'kasra', 'sukun'];
