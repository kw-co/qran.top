export interface OpenQuranSymbolModalOptions {
  type?: 'sajdah' | 'hizb' | 'juz';
  sajdahNumber?: number; // 1-15
  hizbNumber?: number; // 1-60
  quarterNumber?: number; // 1-240
  juzNumber?: number; // 1-30
  surahNumber?: number;
  ayahNumberInSurah?: number;
}

export const openQuranSymbolModal = (options?: OpenQuranSymbolModalOptions) => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('open-quran-symbol-modal', { detail: options || {} }));
  }
};
