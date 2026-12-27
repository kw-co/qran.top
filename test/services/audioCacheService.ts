import { ALL_AUDIO_EDITIONS } from '../data/audioEditions';
import { QURAN_INDEX } from '../quranIndex';
import { Ayah, QuranEdition } from '../types';
import { getAudioUrl, getSurahAudioUrl, getGlobalAyahNumber } from '../utils/audio';
import { idbGet, idbSet } from '../utils/idb';

export const AUDIO_OFFLINE_CACHE_NAME = 'qran-audio-offline-v1';
const AUDIO_META_IDB_KEY = 'qran_audio_cache_meta_v1';
const AUTO_CACHE_PREF_KEY = 'qran_app_auto_cache_audio';

export interface CachedAudioMeta {
    url: string;
    reciterId: string;
    surahNumber: number;
    ayahNumber?: number; // undefined or 0 for full-surah tracks
    sizeBytes: number;
    cachedAt: number;
}

export interface AudioDownloadProgress {
    url: string;
    percent: number;
    loadedBytes: number;
    totalBytes: number;
    status: 'downloading' | 'completed' | 'error';
}

export interface ReciterBatchProgress {
    reciterId: string;
    currentSurah: number;
    currentSurahName: string;
    completedSurahs: number;
    totalSurahs: number;
    percent: number;
    downloadedBytes: number;
    status: 'downloading' | 'paused' | 'completed' | 'error';
}

export interface AudioStorageStats {
    totalFiles: number;
    totalBytes: number;
    totalMb: string;
    byReciter: Record<string, {
        filesCount: number;
        bytes: number;
        surahNumbers: number[];
        surahBytes: Record<number, number>;
        completedSurahsCount: number;
    }>;
}

export function normalizeAudioCacheUrl(url: string): string {
    if (!url) return '';
    try {
        const parsed = new URL(url);
        if (parsed.searchParams.has('cors')) {
            parsed.searchParams.delete('cors');
        }
        return parsed.toString();
    } catch {
        return url.replace(/\?cors=1(&|$)/, '').replace(/\?$/, '');
    }
}

class AudioCacheService {
    private metaMap = new Map<string, CachedAudioMeta>();
    private hydrated = false;
    private hydratePromise: Promise<void> | null = null;
    private blobUrlLru = new Map<string, string>(); // normalizedUrl -> objectURL
    private readonly MAX_BLOB_URLS = 8;
    private activeDownloads = new Map<string, { promise: Promise<boolean>; progress: AudioDownloadProgress }>();
    private listeners = new Set<() => void>();
    private urlListeners = new Map<string, Set<(progress: AudioDownloadProgress) => void>>();
    private persistFlushTimer: number | null = null;

    constructor() {
        if (typeof window !== 'undefined') {
            this.init().catch(() => {});
        }
    }

    async init(): Promise<void> {
        if (this.hydrated) return;
        if (this.hydratePromise) return this.hydratePromise;

        this.hydratePromise = (async () => {
            try {
                const stored = await idbGet<Record<string, CachedAudioMeta>>(AUDIO_META_IDB_KEY);
                if (stored && typeof stored === 'object') {
                    for (const [k, v] of Object.entries(stored)) {
                        if (v && v.url) {
                            this.metaMap.set(k, v);
                        }
                    }
                }

                // Reconcile against actual CacheStorage entries if any existed before meta saved
                if (typeof window !== 'undefined' && 'caches' in window) {
                    const cache = await caches.open(AUDIO_OFFLINE_CACHE_NAME);
                    const keys = await cache.keys();
                    const actualUrlSet = new Set(keys.map(req => normalizeAudioCacheUrl(req.url)));

                    let dirty = false;
                    // Remove stale metadata whose cache entry no longer exists
                    for (const url of this.metaMap.keys()) {
                        if (!actualUrlSet.has(url)) {
                            this.metaMap.delete(url);
                            dirty = true;
                        }
                    }
                    if (dirty) {
                        await this.flushMetaNow();
                    }
                }
            } catch {
                // Ignore IDB/Cache unavailability
            } finally {
                this.hydrated = true;
                this.notifyListeners();
            }
        })();

        return this.hydratePromise;
    }

    private notifyListeners() {
        this.listeners.forEach(cb => {
            try { cb(); } catch {}
        });
    }

    private notifyUrlListeners(url: string, progress: AudioDownloadProgress) {
        const set = this.urlListeners.get(url);
        if (set) {
            set.forEach(cb => {
                try { cb(progress); } catch {}
            });
        }
    }

    subscribe(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    subscribeUrlProgress(url: string, listener: (progress: AudioDownloadProgress) => void): () => void {
        const cleanUrl = normalizeAudioCacheUrl(url);
        if (!cleanUrl) return () => {};
        let set = this.urlListeners.get(cleanUrl);
        if (!set) {
            set = new Set();
            this.urlListeners.set(cleanUrl, set);
        }
        set.add(listener);

        const active = this.activeDownloads.get(cleanUrl);
        if (active) {
            listener(active.progress);
        }

        return () => {
            const current = this.urlListeners.get(cleanUrl);
            if (current) {
                current.delete(listener);
                if (current.size === 0) {
                    this.urlListeners.delete(cleanUrl);
                }
            }
        };
    }

    getAutoCacheEnabled(): boolean {
        try {
            const val = localStorage.getItem(AUTO_CACHE_PREF_KEY);
            return val === null ? true : val === 'true';
        } catch {
            return true;
        }
    }

    setAutoCacheEnabled(enabled: boolean): void {
        try {
            localStorage.setItem(AUTO_CACHE_PREF_KEY, String(enabled));
        } catch {}
        this.notifyListeners();
    }

    private scheduleFlushMeta() {
        if (this.persistFlushTimer !== null) return;
        this.persistFlushTimer = window.setTimeout(() => {
            this.persistFlushTimer = null;
            this.flushMetaNow();
        }, 400);
    }

    private async flushMetaNow(): Promise<void> {
        try {
            const obj: Record<string, CachedAudioMeta> = {};
            this.metaMap.forEach((v, k) => {
                obj[k] = v;
            });
            await idbSet(AUDIO_META_IDB_KEY, obj);
        } catch {}
    }

    private async requestPersistentStorageOnce() {
        try {
            if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
                const persisted = await navigator.storage.persisted?.();
                if (!persisted) {
                    await navigator.storage.persist();
                }
            }
        } catch {}
    }

    isHydrated(): boolean {
        return this.hydrated;
    }

    isCachedSync(url?: string): boolean {
        if (!url) return false;
        const cleanUrl = normalizeAudioCacheUrl(url);
        return this.metaMap.has(cleanUrl);
    }

    getCachedBlobUrlSync(url?: string): string | null {
        if (!url) return null;
        const cleanUrl = normalizeAudioCacheUrl(url);
        return this.blobUrlLru.get(cleanUrl) || null;
    }

    getActiveDownloadProgress(url?: string): AudioDownloadProgress | null {
        if (!url) return null;
        const cleanUrl = normalizeAudioCacheUrl(url);
        return this.activeDownloads.get(cleanUrl)?.progress || null;
    }

    async hasCachedAudio(url?: string): Promise<boolean> {
        if (!url || typeof window === 'undefined' || !('caches' in window)) return false;
        await this.init();
        const cleanUrl = normalizeAudioCacheUrl(url);
        if (this.metaMap.has(cleanUrl)) {
            return true;
        }
        try {
            const cache = await caches.open(AUDIO_OFFLINE_CACHE_NAME);
            const match = await cache.match(cleanUrl);
            return Boolean(match);
        } catch {
            return false;
        }
    }

    async getCachedBlobUrl(url?: string, fallbackUrls?: string[]): Promise<{ blobUrl: string; matchedUrl: string } | null> {
        if (typeof window === 'undefined' || !('caches' in window)) return null;
        await this.init();

        const candidates = [url, ...(fallbackUrls || [])].filter((u): u is string => Boolean(u));
        if (candidates.length === 0) return null;

        try {
            const cache = await caches.open(AUDIO_OFFLINE_CACHE_NAME);
            for (const candidate of candidates) {
                const cleanUrl = normalizeAudioCacheUrl(candidate);
                const existingObjectUrl = this.blobUrlLru.get(cleanUrl);
                if (existingObjectUrl) {
                    // Refresh LRU position
                    this.blobUrlLru.delete(cleanUrl);
                    this.blobUrlLru.set(cleanUrl, existingObjectUrl);
                    return { blobUrl: existingObjectUrl, matchedUrl: cleanUrl };
                }

                const match = await cache.match(cleanUrl);
                if (match && match.ok) {
                    const blob = await match.blob();
                    if (blob.size > 0) {
                        const objectUrl = URL.createObjectURL(blob);
                        this.blobUrlLru.set(cleanUrl, objectUrl);

                        // Keep LRU bounded without leaking memory
                        if (this.blobUrlLru.size > this.MAX_BLOB_URLS) {
                            const oldestKey = this.blobUrlLru.keys().next().value;
                            if (oldestKey && oldestKey !== cleanUrl) {
                                const oldObj = this.blobUrlLru.get(oldestKey);
                                this.blobUrlLru.delete(oldestKey);
                                if (oldObj) {
                                    try { URL.revokeObjectURL(oldObj); } catch {}
                                }
                            }
                        }

                        if (!this.metaMap.has(cleanUrl)) {
                            this.metaMap.set(cleanUrl, {
                                url: cleanUrl,
                                reciterId: 'unknown',
                                surahNumber: 0,
                                sizeBytes: blob.size,
                                cachedAt: Date.now(),
                            });
                            this.scheduleFlushMeta();
                        }

                        return { blobUrl: objectUrl, matchedUrl: cleanUrl };
                    }
                }
            }
        } catch (err) {
            console.warn('[AudioCache] Failed reading cached blob:', err);
        }
        return null;
    }

    async downloadAudioWithProgress(
        url: string,
        meta: { reciterId: string; surahNumber: number; ayahNumber?: number },
        onProgress?: (progress: AudioDownloadProgress) => void,
        signal?: AbortSignal
    ): Promise<boolean> {
        if (!url || typeof window === 'undefined' || !('caches' in window)) return false;
        await this.init();

        const cleanUrl = normalizeAudioCacheUrl(url);
        if (!cleanUrl) return false;

        // If already cached, emit completed immediately
        if (await this.hasCachedAudio(cleanUrl)) {
            const existingMeta = this.metaMap.get(cleanUrl);
            const doneProg: AudioDownloadProgress = {
                url: cleanUrl,
                percent: 100,
                loadedBytes: existingMeta?.sizeBytes || 0,
                totalBytes: existingMeta?.sizeBytes || 0,
                status: 'completed',
            };
            onProgress?.(doneProg);
            this.notifyUrlListeners(cleanUrl, doneProg);
            return true;
        }

        // Deduplicate concurrent download for same URL
        const existingActive = this.activeDownloads.get(cleanUrl);
        if (existingActive) {
            onProgress?.(existingActive.progress);
            const unsub = onProgress ? this.subscribeUrlProgress(cleanUrl, onProgress) : undefined;
            try {
                return await existingActive.promise;
            } finally {
                unsub?.();
            }
        }

        // Hosts without CORS headers cannot be streamed via fetch(..., { mode: 'cors' })
        if (cleanUrl.includes('islamic.network')) {
            return false;
        }

        const initialProg: AudioDownloadProgress = {
            url: cleanUrl,
            percent: 0,
            loadedBytes: 0,
            totalBytes: 0,
            status: 'downloading',
        };

        const runPromise = (async (): Promise<boolean> => {
            try {
                await this.requestPersistentStorageOnce();
                const res = await fetch(cleanUrl, { mode: 'cors', signal });
                if (!res.ok) {
                    throw new Error(`HTTP ${res.status}`);
                }

                const contentLengthHeader = res.headers.get('content-length');
                const totalBytes = contentLengthHeader ? parseInt(contentLengthHeader, 10) : 0;
                const contentType = res.headers.get('content-type') || 'audio/mpeg';

                let blob: Blob;
                if (res.body && typeof res.body.getReader === 'function') {
                    const reader = res.body.getReader();
                    const chunks: Uint8Array[] = [];
                    let loadedBytes = 0;
                    let lastReportedPct = -1;
                    let lastReportTime = 0;

                    while (true) {
                        const { done, value } = await reader.read();
                        if (done) break;
                        if (value) {
                            chunks.push(value);
                            loadedBytes += value.byteLength;

                            const now = Date.now();
                            const pct = totalBytes > 0
                                ? Math.min(99, Math.round((loadedBytes / totalBytes) * 100))
                                : 0;

                            if (pct !== lastReportedPct || now - lastReportTime >= 180) {
                                lastReportedPct = pct;
                                lastReportTime = now;
                                const prog: AudioDownloadProgress = {
                                    url: cleanUrl,
                                    percent: pct,
                                    loadedBytes,
                                    totalBytes,
                                    status: 'downloading',
                                };
                                const entry = this.activeDownloads.get(cleanUrl);
                                if (entry) entry.progress = prog;
                                onProgress?.(prog);
                                this.notifyUrlListeners(cleanUrl, prog);
                            }
                        }
                    }

                    blob = new Blob(chunks as BlobPart[], { type: contentType });
                } else {
                    blob = await res.blob();
                }

                if (!blob || blob.size < 256) {
                    throw new Error('Downloaded audio file too small or empty');
                }

                const cache = await caches.open(AUDIO_OFFLINE_CACHE_NAME);
                const cachedRes = new Response(blob, {
                    status: 200,
                    statusText: 'OK',
                    headers: {
                        'Content-Type': contentType,
                        'Content-Length': String(blob.size),
                    },
                });
                await cache.put(cleanUrl, cachedRes);

                this.metaMap.set(cleanUrl, {
                    url: cleanUrl,
                    reciterId: meta.reciterId,
                    surahNumber: meta.surahNumber,
                    ayahNumber: meta.ayahNumber,
                    sizeBytes: blob.size,
                    cachedAt: Date.now(),
                });
                await this.flushMetaNow();

                const doneProg: AudioDownloadProgress = {
                    url: cleanUrl,
                    percent: 100,
                    loadedBytes: blob.size,
                    totalBytes: blob.size,
                    status: 'completed',
                };
                onProgress?.(doneProg);
                this.notifyUrlListeners(cleanUrl, doneProg);
                this.notifyListeners();
                return true;
            } catch (err: any) {
                if (err?.name !== 'AbortError') {
                    console.warn('[AudioCache] Download error:', cleanUrl, err);
                }
                const errProg: AudioDownloadProgress = {
                    url: cleanUrl,
                    percent: 0,
                    loadedBytes: 0,
                    totalBytes: 0,
                    status: 'error',
                };
                onProgress?.(errProg);
                this.notifyUrlListeners(cleanUrl, errProg);
                return false;
            } finally {
                this.activeDownloads.delete(cleanUrl);
                this.notifyListeners();
            }
        })();

        this.activeDownloads.set(cleanUrl, { promise: runPromise, progress: initialProg });
        onProgress?.(initialProg);
        this.notifyUrlListeners(cleanUrl, initialProg);
        this.notifyListeners();
        return runPromise;
    }

    async getStorageStats(): Promise<AudioStorageStats> {
        await this.init();
        let totalBytes = 0;
        let totalFiles = 0;
        const byReciter: AudioStorageStats['byReciter'] = {};
        const surahsByReciter = new Map<string, Set<number>>();
        const ayahsCountByReciterSurah = new Map<string, Map<number, number>>();

        for (const meta of this.metaMap.values()) {
            totalFiles += 1;
            totalBytes += meta.sizeBytes || 0;
            const rId = meta.reciterId || 'unknown';
            if (!byReciter[rId]) {
                byReciter[rId] = {
                    filesCount: 0,
                    bytes: 0,
                    surahNumbers: [],
                    surahBytes: {},
                    completedSurahsCount: 0,
                };
                surahsByReciter.set(rId, new Set());
                ayahsCountByReciterSurah.set(rId, new Map());
            }
            byReciter[rId].filesCount += 1;
            byReciter[rId].bytes += meta.sizeBytes || 0;

            if (meta.surahNumber > 0) {
                surahsByReciter.get(rId)!.add(meta.surahNumber);
                byReciter[rId].surahBytes[meta.surahNumber] =
                    (byReciter[rId].surahBytes[meta.surahNumber] || 0) + (meta.sizeBytes || 0);
                if (!meta.ayahNumber || meta.ayahNumber === 0) {
                    // Full surah file
                    ayahsCountByReciterSurah.get(rId)!.set(meta.surahNumber, -1);
                } else {
                    const prev = ayahsCountByReciterSurah.get(rId)!.get(meta.surahNumber) || 0;
                    if (prev !== -1) {
                        ayahsCountByReciterSurah.get(rId)!.set(meta.surahNumber, prev + 1);
                    }
                }
            }
        }

        for (const [rId, info] of Object.entries(byReciter)) {
            const sSet = surahsByReciter.get(rId);
            info.surahNumbers = sSet ? Array.from(sSet).sort((a, b) => a - b) : [];
            const countsMap = ayahsCountByReciterSurah.get(rId);
            let completed = 0;
            if (countsMap) {
                for (const [surahNum, count] of countsMap.entries()) {
                    if (count === -1) {
                        completed += 1;
                    } else {
                        const sMeta = QURAN_INDEX.find(s => s.number === surahNum);
                        if (sMeta && count >= sMeta.numberOfAyahs) {
                            completed += 1;
                        }
                    }
                }
            }
            info.completedSurahsCount = completed;
        }

        const totalMb = (totalBytes / (1024 * 1024)).toFixed(totalBytes > 0 && totalBytes < 1024 * 1024 ? 2 : 1);
        return { totalFiles, totalBytes, totalMb, byReciter };
    }

    async downloadSurahForReciter(
        reciter: QuranEdition,
        surahNumber: number,
        onProgress?: (pct: number) => void,
        signal?: AbortSignal
    ): Promise<boolean> {
        await this.init();
        if (reciter.playbackScope === 'surah') {
            const url = getSurahAudioUrl(surahNumber, reciter);
            if (!url) return false;
            return this.downloadAudioWithProgress(
                url,
                { reciterId: reciter.identifier, surahNumber },
                (p) => onProgress?.(p.percent),
                signal
            );
        }

        const surahMeta = QURAN_INDEX.find(s => s.number === surahNumber);
        if (!surahMeta) return false;
        const total = surahMeta.numberOfAyahs;
        let done = 0;

        // Build all ayah URLs in this surah
        const tasks: { url: string; ayahNumber: number }[] = [];
        for (let a = 1; a <= total; a++) {
            const fakeAyah: Ayah = {
                number: getGlobalAyahNumber(surahNumber, a),
                numberInSurah: a,
                surah: {
                    number: surahMeta.number,
                    name: surahMeta.name,
                    englishName: surahMeta.englishName,
                    englishNameTranslation: surahMeta.englishNameTranslation,
                    revelationType: surahMeta.revelationType,
                    numberOfAyahs: surahMeta.numberOfAyahs,
                },
            };
            const url = getAudioUrl(fakeAyah, reciter);
            if (url) {
                tasks.push({ url, ayahNumber: a });
            }
        }

        if (tasks.length === 0) return false;
        let allOk = true;
        const concurrency = 4;
        let idx = 0;

        const worker = async () => {
            while (idx < tasks.length) {
                if (signal?.aborted) return;
                const current = tasks[idx++];
                const ok = await this.downloadAudioWithProgress(
                    current.url,
                    { reciterId: reciter.identifier, surahNumber, ayahNumber: current.ayahNumber },
                    undefined,
                    signal
                );
                if (!ok) allOk = false;
                done += 1;
                onProgress?.(Math.round((done / tasks.length) * 100));
            }
        };

        await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, () => worker()));
        return allOk && !signal?.aborted;
    }

    async downloadAllSurahsForReciter(
        reciterId: string,
        onProgress: (progress: ReciterBatchProgress) => void,
        signal?: AbortSignal
    ): Promise<void> {
        await this.init();
        const reciter = ALL_AUDIO_EDITIONS.find(e => e.identifier === reciterId);
        if (!reciter) {
            onProgress({
                reciterId,
                currentSurah: 0,
                currentSurahName: '',
                completedSurahs: 0,
                totalSurahs: 114,
                percent: 0,
                downloadedBytes: 0,
                status: 'error',
            });
            return;
        }

        await this.requestPersistentStorageOnce();
        let completedSurahs = 0;
        let downloadedBytes = 0;

        for (let i = 0; i < QURAN_INDEX.length; i++) {
            if (signal?.aborted) {
                onProgress({
                    reciterId,
                    currentSurah: QURAN_INDEX[i].number,
                    currentSurahName: QURAN_INDEX[i].name,
                    completedSurahs,
                    totalSurahs: 114,
                    percent: Math.round((completedSurahs / 114) * 100),
                    downloadedBytes,
                    status: 'paused',
                });
                return;
            }

            const s = QURAN_INDEX[i];
            onProgress({
                reciterId,
                currentSurah: s.number,
                currentSurahName: s.name,
                completedSurahs,
                totalSurahs: 114,
                percent: Math.round((completedSurahs / 114) * 100),
                downloadedBytes,
                status: 'downloading',
            });

            await this.downloadSurahForReciter(
                reciter,
                s.number,
                (surahPct) => {
                    const overallPct = Math.min(99, Math.round(((completedSurahs + surahPct / 100) / 114) * 100));
                    onProgress({
                        reciterId,
                        currentSurah: s.number,
                        currentSurahName: s.name,
                        completedSurahs,
                        totalSurahs: 114,
                        percent: overallPct,
                        downloadedBytes,
                        status: 'downloading',
                    });
                },
                signal
            );

            if (signal?.aborted) {
                onProgress({
                    reciterId,
                    currentSurah: s.number,
                    currentSurahName: s.name,
                    completedSurahs,
                    totalSurahs: 114,
                    percent: Math.round((completedSurahs / 114) * 100),
                    downloadedBytes,
                    status: 'paused',
                });
                return;
            }

            completedSurahs += 1;
            const stats = await this.getStorageStats();
            downloadedBytes = stats.byReciter[reciterId]?.bytes || downloadedBytes;
        }

        onProgress({
            reciterId,
            currentSurah: 114,
            currentSurahName: QURAN_INDEX[113]?.name || '',
            completedSurahs: 114,
            totalSurahs: 114,
            percent: 100,
            downloadedBytes,
            status: 'completed',
        });
    }

    async clearSurahAudioCache(reciterId: string, surahNumber: number): Promise<void> {
        await this.init();
        try {
            const cache = typeof window !== 'undefined' && 'caches' in window
                ? await caches.open(AUDIO_OFFLINE_CACHE_NAME)
                : null;

            const urlsToRemove: string[] = [];
            for (const [url, meta] of this.metaMap.entries()) {
                if (meta.reciterId === reciterId && meta.surahNumber === surahNumber) {
                    urlsToRemove.push(url);
                }
            }

            for (const url of urlsToRemove) {
                this.metaMap.delete(url);
                const obj = this.blobUrlLru.get(url);
                if (obj) {
                    this.blobUrlLru.delete(url);
                    try { URL.revokeObjectURL(obj); } catch {}
                }
                if (cache) {
                    await cache.delete(url).catch(() => {});
                }
            }

            await this.flushMetaNow();
            this.notifyListeners();
        } catch (err) {
            console.warn('[AudioCache] Clear surah failed:', err);
        }
    }

    async clearReciterAudioCache(reciterId: string): Promise<void> {
        await this.init();
        try {
            const cache = typeof window !== 'undefined' && 'caches' in window
                ? await caches.open(AUDIO_OFFLINE_CACHE_NAME)
                : null;

            const urlsToRemove: string[] = [];
            for (const [url, meta] of this.metaMap.entries()) {
                if (meta.reciterId === reciterId) {
                    urlsToRemove.push(url);
                }
            }

            for (const url of urlsToRemove) {
                this.metaMap.delete(url);
                const obj = this.blobUrlLru.get(url);
                if (obj) {
                    this.blobUrlLru.delete(url);
                    try { URL.revokeObjectURL(obj); } catch {}
                }
                if (cache) {
                    await cache.delete(url).catch(() => {});
                }
            }

            await this.flushMetaNow();
            this.notifyListeners();
        } catch (err) {
            console.warn('[AudioCache] Clear reciter failed:', err);
        }
    }

    async clearAllAudioCache(): Promise<void> {
        try {
            for (const obj of this.blobUrlLru.values()) {
                try { URL.revokeObjectURL(obj); } catch {}
            }
            this.blobUrlLru.clear();
            this.metaMap.clear();
            if (typeof window !== 'undefined' && 'caches' in window) {
                await caches.delete(AUDIO_OFFLINE_CACHE_NAME);
            }
            await this.flushMetaNow();
            this.notifyListeners();
        } catch (err) {
            console.warn('[AudioCache] Clear all failed:', err);
        }
    }
}

export const audioCacheService = new AudioCacheService();
