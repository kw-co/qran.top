// service-worker.js

const STATIC_CACHE_NAME = 'qran-top-static-v42'; // Auto-stamped on every build by vite.config.ts
const DATA_CACHE_NAME = 'qran-top-data-v23'; // Persistent cache for Quran texts & Mushaf fonts (never deleted on UI updates)

const IS_PREVIEW_HOST =
  self.location.hostname === 'localhost' ||
  self.location.hostname === '127.0.0.1' ||
  self.location.hostname.endsWith('.run.app') ||
  self.location.hostname.endsWith('.googleusercontent.com');

// Core data files that are essential for the app to work offline (self-hosted on GitHub Pages).
const CORE_DATA_URLS = [
  './data/editions/quran-simple-clean.json',
  './data/editions/quran-uthmani-quran-academy.json',
  './data/editions/quran-simple.json',
];

// Minimal offline fallback shell
const STATIC_FILES_TO_CACHE = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './icon-192x192.png',
  './icon-512x512.png',
  './icon-maskable-512x512.png',
  './apple-touch-icon.png'
];

// Every ./assets/*.js and *.css of this build (all lazy-loaded pages included), filled in by vite.config.ts
const BUILD_ASSETS = [];

const LOCAL_LATIN_FONTS = [
  './fonts/tajawal-400-latin.woff2',
  './fonts/tajawal-700-latin.woff2',
  './fonts/amiri-quran-latin.woff2'
];

// Tafsir & Tajweed data (~1.6 MB gzip), so these also work offline without having been opened before
const REFERENCE_DATA_URLS = [
  './data/tafsir/ar.muyassar.json',
  './data/tafsir/ar.jalalayn.json',
  ...Array.from({ length: 114 }, (_, i) => `./data/tajweed/${i + 1}.json`)
];

// Tiny self-hosted Arabic WOFF2 subsets (~63 KB total) cached persistently so typography works offline from visit 1
const LOCAL_ARABIC_FONTS = [
  './fonts/tajawal-400-arabic.woff2',
  './fonts/tajawal-700-arabic.woff2',
  './fonts/amiri-quran-arabic.woff2'
];

async function cacheUrlsResiliently(cacheName, urls, skipIfCached = false) {
  const cache = await caches.open(cacheName);
  const results = await Promise.allSettled(
    urls.map(async (url) => {
      try {
        if (skipIfCached) {
          const existing = await cache.match(url);
          if (existing && existing.status === 200) {
            return url;
          }
        }
        const req = new Request(url, { cache: skipIfCached ? 'default' : 'reload' });
        const res = await fetch(req);
        if (res && res.status === 200) {
          await cache.put(req, res);
          return url;
        }
        throw new Error(`Status ${res ? res.status : 'unknown'}`);
      } catch (err) {
        throw err;
      }
    })
  );
  return results;
}

// Saves the whole app for offline use. Skips what is already cached, so an interrupted run resumes on the next visit.
async function precacheForOffline() {
  await cacheUrlsResiliently(STATIC_CACHE_NAME, [...STATIC_FILES_TO_CACHE, ...BUILD_ASSETS], true);
  await cacheUrlsResiliently(DATA_CACHE_NAME, [...LOCAL_ARABIC_FONTS, ...LOCAL_LATIN_FONTS], true);
  const conn = self.navigator.connection;
  if (conn && (conn.saveData || /2g|3g/.test(conn.effectiveType || ''))) return;
  await cacheUrlsResiliently(DATA_CACHE_NAME, REFERENCE_DATA_URLS, true);
}

// Install event: activate IMMEDIATELY so Chrome fires beforeinstallprompt in < 50ms,
// while warming only the tiny offline shell & self-hosted Arabic WOFF2 fonts (~63 KB).
self.addEventListener('install', event => {
  if (IS_PREVIEW_HOST) {
    event.waitUntil(self.skipWaiting());
    return;
  }
  // Background warm-up of minimal app shell & local Arabic fonts
  Promise.allSettled([
    cacheUrlsResiliently(STATIC_CACHE_NAME, STATIC_FILES_TO_CACHE, false),
    cacheUrlsResiliently(DATA_CACHE_NAME, LOCAL_ARABIC_FONTS, true)
  ]).catch(() => {});

  event.waitUntil(self.skipWaiting());
});

// Activate event: delete old UI static caches while strictly preserving Quran data & Mushaf font caches,
// and enable Navigation Preload so navigation requests run in parallel with SW cold startup.
self.addEventListener('activate', event => {
  if (IS_PREVIEW_HOST) {
    event.waitUntil(
      (async () => {
        const keys = await caches.keys();
        await Promise.all(
          keys.map(k => (k.includes('static') ? caches.delete(k) : Promise.resolve()))
        );
        await self.registration.unregister();
      })()
    );
    return;
  }

  const cacheWhitelist = [STATIC_CACHE_NAME, DATA_CACHE_NAME, 'qran-mushaf-v2-cache-v1', 'qran-audio-offline-v1'];
  event.waitUntil(
    (async () => {
      if (self.registration.navigationPreload) {
        await self.registration.navigationPreload.enable().catch(() => {});
      }
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames.map(async cacheName => {
          const isPersistentDataOrFont =
            cacheWhitelist.indexOf(cacheName) !== -1 ||
            cacheName.includes('data') ||
            cacheName.includes('mushaf') ||
            cacheName.includes('font') ||
            cacheName.includes('audio-offline') ||
            cacheName.includes('qran-audio');
          if (!isPersistentDataOrFont) {
            return caches.delete(cacheName);
          }

          // Clean up any previously cached audio files from persistent data caches to unblock Android devices
          if (cacheName.includes('data')) {
            try {
              const dataCache = await caches.open(cacheName);
              const keys = await dataCache.keys();
              for (const req of keys) {
                const u = new URL(req.url);
                if (
                  u.pathname.endsWith('.mp3') ||
                  u.pathname.includes('/audio/') ||
                  u.hostname === 'everyayah.com' ||
                  u.hostname === 'cdn.islamic.network' ||
                  u.hostname.includes('mp3quran')
                ) {
                  await dataCache.delete(req);
                }
              }
            } catch (e) {
              console.warn('[SW] Cleanup audio cache notice:', e);
            }
          }
          return Promise.resolve();
        })
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', event => {
  if (IS_PREVIEW_HOST) {
    return;
  }

  const { request } = event;
  if (!request.url.startsWith('http') || request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);

  // 1. CRITICAL: NEVER intercept audio or video media streaming requests!
  // Android Chrome, iOS, and mobile WebViews strictly require native HTTP 206 Partial Content
  // range handling directly with the media CDNs.
  // Intercepting media in Service Worker corrupts range requests and causes severe stuttering,
  // buffer underruns, and digital distortion ("تقطيع وتغبيش مثل الراديو").
  if (
    request.destination === 'audio' ||
    request.destination === 'video' ||
    request.headers.has('range') ||
    url.pathname.endsWith('.mp3') ||
    url.pathname.endsWith('.ogg') ||
    url.pathname.endsWith('.m4a') ||
    url.pathname.endsWith('.wav') ||
    url.pathname.includes('/audio/') ||
    url.hostname === 'everyayah.com' ||
    url.hostname === 'cdn.islamic.network' ||
    url.hostname.includes('mp3quran.net') ||
    url.hostname.includes('qurancdn.com')
  ) {
    return; // Pass through directly to native browser network engine
  }

  // 2. Never intercept cache-busted update URLs, version.json, service-worker.js, /test preview subpath, or internal/live APIs
  if (
    url.searchParams.has('_u') ||
    url.searchParams.has('t') ||
    url.pathname === '/test' ||
    url.pathname.startsWith('/test/') ||
    url.pathname.endsWith('/version.json') ||
    url.pathname.endsWith('/service-worker.js') ||
    url.searchParams.has('__aistudio_auth_token') ||
    url.searchParams.has('__storage_access_granted') ||
    url.pathname.startsWith('/__') ||
    url.pathname.startsWith('/_aistudio') ||
    url.pathname.startsWith('/@vite') ||
    url.pathname.startsWith('/node_modules/') ||
    url.hostname.includes('firebase') ||
    url.hostname.includes('workers.dev') ||
    url.pathname.startsWith('/api')
  ) {
    return;
  }

  // Strategy 1 (Persistent Offline Cache First): Quran Data, Mushaf Page Fonts (.woff2), & Web Fonts
  const isQuranDataOrFont =
    url.pathname.includes('/fonts/') ||
    url.pathname.endsWith('.woff2') ||
    url.pathname.endsWith('.woff') ||
    url.pathname.endsWith('.ttf') ||
    (url.pathname.includes('/data/') && url.pathname.endsWith('.json')) ||
    url.hostname === 'storage.googleapis.com' ||
    url.hostname === 'api.alquran.cloud' ||
    url.hostname === 'api.quran.com' ||
    url.hostname === 'cdn.jsdelivr.net' ||
    url.hostname.includes('fonts.gstatic.com') ||
    url.hostname.includes('fonts.googleapis.com') ||
    url.hostname.includes('verses.quran.foundation') ||
    url.hostname.includes('fonts.quran.com');

  if (isQuranDataOrFont) {
    event.respondWith(
      caches.open(DATA_CACHE_NAME).then(cache => {
        return cache.match(request).then(cachedResponse => {
          if (cachedResponse) {
            return cachedResponse;
          }
          return fetch(request).then(networkResponse => {
            if (networkResponse && networkResponse.status === 200) {
              cache.put(request, networkResponse.clone());
            }
            return networkResponse;
          });
        });
      })
    );
    return;
  }

  // Strategy 2 (Instant Cache First for Vite Immutable Hashed Assets /assets/*.js, .css, etc.)
  const isSameOrigin = url.origin === self.location.origin;
  const isHashedAsset =
    isSameOrigin &&
    url.pathname.includes('/assets/') &&
    (url.pathname.endsWith('.js') || url.pathname.endsWith('.css'));

  if (isHashedAsset) {
    event.respondWith(
      caches.open(STATIC_CACHE_NAME).then(cache => {
        return cache.match(request).then(cachedResponse => {
          if (cachedResponse) {
            return cachedResponse;
          }
          return fetch(request).then(networkResponse => {
            if (networkResponse && networkResponse.status === 200) {
              cache.put(request, networkResponse.clone());
            }
            return networkResponse;
          });
        });
      })
    );
    return;
  }

  // Strategy 3 (Fast Network First with Offline/Timeout Fallback): HTML documents & manifest
  const isHtmlOrManifest =
    request.mode === 'navigate' ||
    request.destination === 'document' ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('manifest.json');

  if (isHtmlOrManifest) {
    // idea.html, Privacy-Policy.html etc. must never be saved as, or replaced by, the app's own page
    const isAppShell = request.mode === 'navigate' && /\/(index\.html)?$/.test(url.pathname);
    event.respondWith(
      caches.open(STATIC_CACHE_NAME).then(async cache => {
        const cached = await cache.match(request, { ignoreSearch: true })
          || (isAppShell ? (await cache.match('./index.html') || await cache.match('./')) : undefined);

        const networkFetch = (async () => {
          let networkResponse = null;
          if (request.mode === 'navigate' && event.preloadResponse) {
            try {
              networkResponse = await event.preloadResponse;
            } catch {}
          }
          if (!networkResponse) {
            networkResponse = await fetch(request, { cache: 'no-cache' });
          }
          if (
            networkResponse &&
            (networkResponse.type === 'opaqueredirect' ||
              networkResponse.redirected ||
              (networkResponse.status >= 300 && networkResponse.status < 400 && networkResponse.status !== 304))
          ) {
            return networkResponse;
          }
          if (networkResponse && networkResponse.status === 200) {
            cache.put(request, networkResponse.clone());
            if (isAppShell && !url.search) {
              cache.put('./', networkResponse.clone()).catch(() => {});
              cache.put('./index.html', networkResponse.clone()).catch(() => {});
            }
            return networkResponse;
          }
          return cached || networkResponse;
        })();

        // If offline or slow connection and we already have a cached shell, don't hang past 2.5s
        if (cached) {
          if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            return cached;
          }
          event.waitUntil(networkFetch.catch(() => {}));
          return Promise.race([
            networkFetch.catch(() => cached),
            new Promise(resolve => setTimeout(() => resolve(cached), 2500))
          ]);
        }

        return networkFetch.catch(async () =>
          (request.mode === 'navigate' && await cache.match('./index.html')) || new Response('', { status: 503, statusText: 'Offline' }));
      })
    );
    return;
  }

  // Strategy 4: Other static assets (icons, svg, png, non-hashed scripts)
  event.respondWith(
    caches.match(request).then(cachedResponse => {
      return (
        cachedResponse ||
        fetch(request).then(networkResponse => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(STATIC_CACHE_NAME).then(cache => {
              cache.put(request, responseClone);
            });
            return networkResponse;
          }
          return networkResponse;
        })
      );
    })
  );
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data && event.data.type === 'PRECACHE_OFFLINE' && !IS_PREVIEW_HOST) {
    event.waitUntil(precacheForOffline());
  }
});
