// utils/idb.ts
// Lightweight, promise-based IndexedDB wrapper with zero dependencies

const DB_NAME = 'qran_top_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'quran_store';

let dbPromise: Promise<IDBDatabase> | null = null;

function getDb(): Promise<IDBDatabase> {
    if (!dbPromise) {
        dbPromise = new Promise((resolve, reject) => {
            if (typeof window === 'undefined' || !('indexedDB' in window)) {
                reject(new Error('IndexedDB not supported'));
                return;
            }

            const request = indexedDB.open(DB_NAME, DB_VERSION);

            request.onupgradeneeded = (event) => {
                const db = (event.target as IDBOpenDBRequest).result;
                if (!db.objectStoreNames.contains(STORE_NAME)) {
                    db.createObjectStore(STORE_NAME);
                }
            };

            request.onsuccess = () => {
                resolve(request.result);
            };

            request.onerror = () => {
                reject(request.error);
            };
        });
    }
    return dbPromise;
}

export async function idbGet<T = any>(key: string): Promise<T | null> {
    try {
        const db = await getDb();
        return new Promise((resolve) => {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const store = tx.objectStore(STORE_NAME);
            const req = store.get(key);
            req.onsuccess = () => {
                resolve(req.result !== undefined ? req.result : null);
            };
            req.onerror = () => {
                resolve(null);
            };
        });
    } catch {
        return null;
    }
}

export async function idbSet<T = any>(key: string, value: T): Promise<boolean> {
    try {
        const db = await getDb();
        return new Promise((resolve) => {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            const store = tx.objectStore(STORE_NAME);
            const req = store.put(value, key);
            req.onsuccess = () => {
                resolve(true);
            };
            req.onerror = () => {
                resolve(false);
            };
        });
    } catch {
        return false;
    }
}

export async function idbDelete(key: string): Promise<boolean> {
    try {
        const db = await getDb();
        return new Promise((resolve) => {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            const store = tx.objectStore(STORE_NAME);
            const req = store.delete(key);
            req.onsuccess = () => {
                resolve(true);
            };
            req.onerror = () => {
                resolve(false);
            };
        });
    } catch {
        return false;
    }
}

interface CompressedIdbEnvelope {
    __qranGzipV1: true;
    bytes: Uint8Array;
}

const isCompressedEnvelope = (val: unknown): val is CompressedIdbEnvelope => {
    return (
        typeof val === 'object' &&
        val !== null &&
        (val as any).__qranGzipV1 === true &&
        ((val as any).bytes instanceof Uint8Array || (val as any).bytes instanceof ArrayBuffer)
    );
};

async function gzipCompressJson(value: unknown): Promise<Uint8Array | null> {
    if (typeof CompressionStream === 'undefined' || typeof Response === 'undefined') {
        return null;
    }
    try {
        const jsonStr = JSON.stringify(value);
        const inputStream = new Blob([jsonStr]).stream();
        const compressedStream = inputStream.pipeThrough(new CompressionStream('gzip'));
        const buffer = await new Response(compressedStream).arrayBuffer();
        return new Uint8Array(buffer);
    } catch {
        return null;
    }
}

async function gzipDecompressJson<T>(rawBytes: Uint8Array | ArrayBuffer): Promise<T | null> {
    if (typeof DecompressionStream === 'undefined' || typeof Response === 'undefined') {
        return null;
    }
    try {
        const bytes = rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes);
        const inputStream = new Blob([bytes as BlobPart]).stream();
        const decompressedStream = inputStream.pipeThrough(new DecompressionStream('gzip'));
        const text = await new Response(decompressedStream).text();
        return JSON.parse(text) as T;
    } catch {
        return null;
    }
}

/**
 * Stores a large JSON payload (such as a full Quran edition) compressed with native
 * browser `CompressionStream('gzip')` (~75-85% smaller in IndexedDB, faster disk I/O).
 * Falls back cleanly to uncompressed `idbSet` on older browsers.
 */
export async function idbSetCompressed<T = any>(key: string, value: T): Promise<boolean> {
    const bytes = await gzipCompressJson(value);
    if (bytes && bytes.byteLength > 0) {
        const envelope: CompressedIdbEnvelope = { __qranGzipV1: true, bytes };
        return idbSet(key, envelope);
    }
    return idbSet(key, value);
}

/**
 * Reads a value stored via `idbSetCompressed` OR a legacy uncompressed `idbSet` entry.
 * Fully backwards-compatible with existing offline users' IndexedDB data.
 */
export async function idbGetCompressed<T = any>(key: string): Promise<T | null> {
    const raw = await idbGet<unknown>(key);
    if (raw === null || raw === undefined) return null;
    if (isCompressedEnvelope(raw)) {
        return gzipDecompressJson<T>(raw.bytes);
    }
    return raw as T;
}
