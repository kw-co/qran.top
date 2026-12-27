import { QURAN_INDEX } from '../quranIndex';
import type { Ayah, SurahData, SurahReference } from '../types';

interface IndexedSurahEntry {
    surah: SurahData;
    ayahMap: Map<number, Ayah>;
}

const editionIndexCache = new WeakMap<SurahData[], Map<number, IndexedSurahEntry>>();
const surahMetaCache = new Map<number, SurahReference>();

for (let i = 0; i < QURAN_INDEX.length; i++) {
    const meta = QURAN_INDEX[i];
    surahMetaCache.set(meta.number, meta);
}

const getEditionIndex = (editionData: SurahData[]): Map<number, IndexedSurahEntry> => {
    let surahMap = editionIndexCache.get(editionData);
    if (surahMap) return surahMap;

    surahMap = new Map<number, IndexedSurahEntry>();
    for (let i = 0; i < editionData.length; i++) {
        const surah = editionData[i];
        const ayahMap = new Map<number, Ayah>();
        const ayahs = surah.ayahs;
        if (Array.isArray(ayahs)) {
            for (let j = 0; j < ayahs.length; j++) {
                const ayah = ayahs[j];
                ayahMap.set(ayah.numberInSurah, ayah);
            }
        }
        surahMap.set(surah.number, { surah, ayahMap });
    }

    editionIndexCache.set(editionData, surahMap);
    return surahMap;
};

/**
 * Returns the matching SurahData and Ayah for a given (surahNumber, ayahNumberInSurah)
 * within a loaded edition array, using a GC-safe WeakMap index for O(1) lookups.
 */
export const getAyahInEdition = (
    editionData: SurahData[] | undefined | null,
    surahNumber: number | undefined,
    ayahNumberInSurah: number | undefined
): { surah: SurahData; ayah: Ayah } | null => {
    if (!editionData || editionData.length === 0 || !surahNumber || !ayahNumberInSurah) {
        return null;
    }
    const surahEntry = getEditionIndex(editionData).get(surahNumber);
    if (!surahEntry) return null;
    const ayah = surahEntry.ayahMap.get(ayahNumberInSurah);
    if (!ayah) return null;
    return { surah: surahEntry.surah, ayah };
};

/**
 * Returns SurahReference metadata from QURAN_INDEX in O(1) time.
 */
export const getSurahMeta = (surahNumber: number | undefined): SurahReference | undefined => {
    if (!surahNumber) return undefined;
    return surahMetaCache.get(surahNumber);
};
