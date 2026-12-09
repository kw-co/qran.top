

export interface SurahReference {
  number: number;
  name: string;
  englishName: string;
  englishNameTranslation: string;
  revelationType: string;
  numberOfAyahs?: number; // Made optional as it's not in all contexts
}

export interface Ayah {
  number: number;
  text?: string; // Made optional to support audio-only editions
  audio?: string; // Added for audio editions
  audioSecondary?: string[]; // Added for audio editions
  startMs?: number; // Segment start timestamp in ms for single-file surah audio
  endMs?: number; // Segment end timestamp in ms for single-file surah audio
  numberInSurah: number;
  juz?: number;
  manzil?: number;
  page?: number;
  ruku?: number;
  hizbQuarter?: number;
  sajda?: boolean;
  surah?: SurahReference; // Added to support search results which include surah info
}

export interface SurahData extends SurahReference {
  ayahs: Ayah[];
  numberOfAyahs: number; // Ensure it's required here
}

export interface QuranEdition {
    id?: string; // Added for Firestore management
    identifier: string;
    language: string;
    name: string;
    englishName: string;
    format: string;
    type: string;
    direction: string;
    sourceApi?: 'alquran.cloud' | 'fawazahmed0' | 'manual' | 'versebyversequran.com' | 'islamic-network' | 'mp3quran.net';
    reciterIdentifier?: string; // For APIs like everyayah.com or mp3quran.net
    playbackScope?: 'ayah' | 'surah';
    surahAudioBaseUrl?: string;
}

export interface QuranFont {
  id?: string; // Added for Firestore management
  name: string;
  font_family: string;
  url?: string; // URL for dynamic font loading
}

export interface Comment {
  id: string;
  topicId: string;
  text: string;
  createdAt: any; // Firestore Timestamp
  parentId: string | null;
  author?: {
    uid: string;
    displayName: string | null;
    photoURL: string | null;
  };

  // New model properties for append-only moderation system
  type?: 'comment' | 'report' | 'deletion';
  targetId?: string; // For 'report' and 'deletion' types, points to the doc being actioned on.

  // Kept for potential data migration, but new logic avoids them
  replyCount?: number;
  isEdited?: boolean;
  isDeleted?: boolean;
  flagCount?: number;
}


// --- Types for Saved Items (Tadabbur Notebook) ---

export type SavedItemType = 'ayah' | 'search';

export interface SavedAyahItem {
  type: 'ayah';
  id: string; // e.g., "2:153"
  surah: number;
  ayah: number;
  text: string; // a snippet of the ayah text
  customText?: string; // Optional user customized/truncated verse text for printing or dhikr
  createdAt: number; // Timestamp
  notes?: string; // Added for Tadabbur
}

export interface SavedSearchItem {
  type: 'search';
  id: string; // The search query itself
  query: string;
  createdAt: number; // Timestamp
  notes?: string; // Added for Tadabbur
}

export type SavedItem = SavedAyahItem | SavedSearchItem;

export interface Collection {
  id: string;
  name: string;
  items: SavedItem[];
  createdAt: number; // Timestamp
}

export type Collections = Record<string, Collection>;

// --- Type for new settings ---
export type FontSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'xxl';
export type MushafType = 'madinah' | 'shamarly';
export type FontStyleType = 'imlai_1' | 'uthmani' | 'mushaf';
export type MushafFrameStyle = 'classic' | 'minimal' | 'borderless' | 'ornate' | 'none';
export type AyahHighlightDuration = '3s' | '5s' | 'permanent';
export type PlaybackMode = 'continuous' | 'single' | 'selection_juz' | 'selection_surah';
export type WordClickBehavior = 'auto' | 'direct_search' | 'show_menu';
export type CopyTextFormat = 'clean' | 'tashkeel' | 'imlaei' | 'current_view';
export type CopyCitationFormat = 'none' | 'short' | 'number_only' | 'long' | 'quran_brackets' | 'quran_brackets_with_ref';
export type CopyMultiFormat = 'numbers_as_separators' | 'consecutive_with_surah' | 'separated' | 'plain_continuous' | 'consecutive';
export type JummalMethod = 'eastern' | 'western' | 'zaytouna';
export type NumericSearchMode =
  | 'ayah_number'
  | 'digit_sum'
  | 'jummal_eastern'
  | 'jummal_western'
  | 'jummal_zaytouna'
  | 'word_count'
  | 'letter_count';

// --- Types for Group Khatmah (الختمة الجماعية) ---
export interface KhatmahPart {
  partNumber: number; // 1 to 30
  status: 'available' | 'reserved' | 'completed';
  reservedBy?: string;
  reservedAt?: number; // timestamp
  completedBy?: string;
  completedAt?: number; // timestamp
}

export interface GroupKhatmah {
  id: string; // short unique code e.g. "KHT-8291"
  title: string; // e.g. "ختمة المرحوم فلان"
  dedication?: string; // e.g. "بنية الشفاء / عن روح..."
  targetDate?: string; // YYYY-MM-DD
  createdBy?: string;
  createdAt: number;
  isCompleted: boolean;
  completedAt?: number;
  parts: Record<number, KhatmahPart>;
  khatmahType?: 'once' | 'monthly_recurring'; // نوع الختمة: لمرة واحدة أو دورية شهرية
  currentCycleMonth?: string; // e.g. "2026-08"
  cycleNumber?: number; // رقم الدورة الحالية (1, 2, ...)
}

