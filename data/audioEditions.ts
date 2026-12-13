import type { QuranEdition } from '../types';

export const DEFAULT_PRIMARY_AUDIO_EDITION = 'ar.muhammadfaqih.surah';
export const DEFAULT_SECONDARY_AUDIO_EDITION = 'ar.muhammadayyoub';

export const ALL_AUDIO_EDITIONS: QuranEdition[] = [
    {
        identifier: "ar.muhammadfaqih.surah",
        language: "ar",
        name: "محمد الفقيه",
        englishName: "Muhammad Al-Faqih (Surah)",
        format: "audio",
        type: "surah",
        direction: "rtl",
        sourceApi: "mp3quran.net",
        reciterIdentifier: "muhammad-faqih/r1",
        surahAudioBaseUrl: "https://cdn.mp3quran.net/audio/muhammad-faqih/r1/",
        playbackScope: "surah",
    },
    {
        identifier: "ar.muhammadayyoub",
        language: "ar",
        name: "محمد أيوب",
        englishName: "Muhammad Ayyub",
        format: "audio",
        type: "versebyverse",
        direction: "rtl",
        sourceApi: "versebyversequran.com",
        reciterIdentifier: "Muhammad_Ayyoub_128kbps",
        playbackScope: "ayah",
    },
];