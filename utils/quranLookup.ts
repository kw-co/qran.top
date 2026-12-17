import type { Ayah, SurahData, SurahReference } from '../types';
import { QURAN_INDEX } from '../quranIndex';

interface EditionLookupIndex {
    surahsByNumber: Map<number, SurahData>;
    ayahsBySurah: Map<number, Map<number, Ayah>>;
    ayahsByGlobalNumber: Map<number, Ayah>;
}

const editionIndexCache = new WeakMap<SurahData[], EditionLookupIndex>();

function getOrBuildIndex(editionData: SurahData[]): EditionLookupIndex {
    let idx = editionIndexCache.get(editionData);
    if (idx) return idx;

    const surahsByNumber = new Map<number, SurahData>();
    const ayahsBySurah = new Map<number, Map<number, Ayah>>();
    const ayahsByGlobalNumber = new Map<number, Ayah>();

    for (let i = 0; i < editionData.length; i++) {
        const surah = editionData[i];
        if (!surah) continue;
        surahsByNumber.set(surah.number, surah);

        const ayahMap = new Map<number, Ayah>();
        const ayahs = surah.ayahs;
        if (ayahs) {
            for (let j = 0; j < ayahs.length; j++) {
                const a = ayahs[j];
                ayahMap.set(a.numberInSurah, a);
                if (typeof a.number === 'number') {
                    ayahsByGlobalNumber.set(a.number, a);
                }
            }
        }
        ayahsBySurah.set(surah.number, ayahMap);
    }

    idx = { surahsByNumber, ayahsBySurah, ayahsByGlobalNumber };
    editionIndexCache.set(editionData, idx);
    return idx;
}

/** O(1) WeakMap-cached Surah lookup by surah number (1..114). */
export const getSurahByNumber = (
    editionData: SurahData[] | undefined | null,
    surahNumber: number | undefined | null
): SurahData | undefined => {
    if (!editionData || editionData.length === 0 || !surahNumber) return undefined;
    return getOrBuildIndex(editionData).surahsByNumber.get(surahNumber);
};

/** O(1) WeakMap-cached Ayah + Surah lookup by (surahNumber, numberInSurah). */
export const getAyahInEdition = (
    editionData: SurahData[] | undefined | null,
    surahNumber: number | undefined | null,
    numberInSurah: number | undefined | null
): { surah: SurahData; ayah: Ayah } | undefined => {
    if (!editionData || editionData.length === 0 || !surahNumber || !numberInSurah) return undefined;
    const idx = getOrBuildIndex(editionData);
    const surah = idx.surahsByNumber.get(surahNumber);
    if (!surah) return undefined;
    const ayah = idx.ayahsBySurah.get(surahNumber)?.get(numberInSurah);
    if (!ayah) return undefined;
    return { surah, ayah };
};

/** O(1) WeakMap-cached Ayah lookup by global Mushaf ayah number (1..6236). */
export const getAyahByGlobalNumber = (
    editionData: SurahData[] | undefined | null,
    globalNumber: number | undefined | null
): Ayah | undefined => {
    if (!editionData || editionData.length === 0 || !globalNumber) return undefined;
    return getOrBuildIndex(editionData).ayahsByGlobalNumber.get(globalNumber);
};

// O(1) Map lookup for embedded QURAN_INDEX surah metadata
const surahMetaByNumber = new Map<number, SurahReference>();
for (let i = 0; i < QURAN_INDEX.length; i++) {
    surahMetaByNumber.set(QURAN_INDEX[i].number, QURAN_INDEX[i]);
}

/** O(1) lookup for static Surah metadata from QURAN_INDEX. */
export const getSurahMeta = (surahNumber: number | undefined | null): SurahReference | undefined => {
    if (!surahNumber) return undefined;
    return surahMetaByNumber.get(surahNumber);
};
