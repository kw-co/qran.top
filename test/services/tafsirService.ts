import { idbGetCompressed, idbSetCompressed } from '../utils/idb';

export type TafsirEdition = 'ar.muyassar' | 'ar.jalalayn';

type TafsirMap = Record<string, string>;

const memoryCache: Partial<Record<TafsirEdition, TafsirMap>> = {};
const inFlightLoads: Partial<Record<TafsirEdition, Promise<TafsirMap | null>>> = {};

async function loadTafsirMap(edition: TafsirEdition): Promise<TafsirMap | null> {
    if (memoryCache[edition]) {
        return memoryCache[edition]!;
    }
    if (inFlightLoads[edition]) {
        return inFlightLoads[edition]!;
    }

    const task = (async (): Promise<TafsirMap | null> => {
        const idbKey = `tafsir_map_${edition}`;
        try {
            const cached = await idbGetCompressed<TafsirMap>(idbKey);
            if (cached && typeof cached === 'object' && Object.keys(cached).length > 0) {
                memoryCache[edition] = cached;
                return cached;
            }
        } catch {}

        try {
            const res = await fetch(`./data/tafsir/${edition}.json`);
            if (res.ok) {
                const map = (await res.json()) as TafsirMap;
                if (map && typeof map === 'object' && Object.keys(map).length > 0) {
                    memoryCache[edition] = map;
                    idbSetCompressed(idbKey, map).catch(() => {});
                    return map;
                }
            }
        } catch {}

        return null;
    })().finally(() => {
        delete inFlightLoads[edition];
    });

    inFlightLoads[edition] = task;
    return task;
}

async function fetchSingleAyahTafsirFallback(verseKey: string, edition: TafsirEdition): Promise<string> {
    try {
        const res = await fetch(`https://api.alquran.cloud/v1/ayah/${verseKey}/${edition}`);
        if (!res.ok) return '';
        const json = await res.json();
        return json?.data?.text || '';
    } catch {
        return '';
    }
}

/**
 * Fetches Al-Jalalayn and Al-Muyassar tafsir for a specific ayah.
 * Reads self-hosted `./data/tafsir/*.json` first (cached compressed in IndexedDB for instant offline access)
 * and falls back to api.alquran.cloud only if the self-hosted dataset is unavailable.
 */
export async function fetchAyahTafsir(
    surahNumber: number,
    ayahNumberInSurah: number
): Promise<{ jalalaynText: string; muyassarText: string }> {
    const verseKey = `${surahNumber}:${ayahNumberInSurah}`;

    const [jalalaynMap, muyassarMap] = await Promise.all([
        loadTafsirMap('ar.jalalayn'),
        loadTafsirMap('ar.muyassar'),
    ]);

    let jalalaynText = jalalaynMap?.[verseKey] || '';
    let muyassarText = muyassarMap?.[verseKey] || '';

    if (!jalalaynText || !muyassarText) {
        const [fbJalalayn, fbMuyassar] = await Promise.all([
            jalalaynText ? Promise.resolve(jalalaynText) : fetchSingleAyahTafsirFallback(verseKey, 'ar.jalalayn'),
            muyassarText ? Promise.resolve(muyassarText) : fetchSingleAyahTafsirFallback(verseKey, 'ar.muyassar'),
        ]);
        jalalaynText = fbJalalayn;
        muyassarText = fbMuyassar;
    }

    return { jalalaynText, muyassarText };
}
