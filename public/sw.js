/*
 * Project Lotus service worker — offline support.
 *
 * - Versioned cache: bump VERSION on release; old caches are deleted on activate.
 * - Precache: the app shell (index + manifest + icons) and the JS/CSS assets
 *   referenced by index.html (parsed at install time, so hashed bundle names work).
 * - Navigations: network-first (fresh deploys win), falling back to the cached
 *   page, then to the cached index.html (offline). A navigation that takes
 *   longer than NAV_TIMEOUT_MS is answered from the cache when there is a
 *   cached copy; the network response still refreshes the cache.
 * - Each fresh index.html prunes cached assets/ files it no longer references,
 *   so old hashed bundles do not pile up across deploys. (The app ships one JS
 *   and one CSS bundle; if code splitting is added, lazy chunks would be pruned
 *   and refetched at runtime.)
 * - Other same-origin GET requests: cache-first, filled at runtime.
 * - Non-GET and cross-origin requests are not touched.
 * - All URLs are resolved against the registration scope, so it works under any
 *   base path (e.g. https://user.github.io/project-lotus/).
 */
const VERSION = 'v3-0.3.0-preview.1';
const CACHE = `lotus-${VERSION}`;
const SCOPE = self.registration.scope;
const INDEX_URL = new URL('./index.html', SCOPE).href;
const ASSETS_PREFIX = new URL('./assets/', SCOPE).href;
const NAV_TIMEOUT_MS = 3500;
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  './icon-192.png',
  './apple-touch-icon.png',
].map((u) => new URL(u, SCOPE).href);

/** Same-origin asset URLs referenced by an HTML document (scripts, styles, preloads, icons). */
function assetUrls(html, baseUrl) {
  const out = new Set();
  const re = /\b(?:src|href)\s*=\s*["']([^"'#]+)["']/gi;
  let m;
  while ((m = re.exec(html))) {
    try {
      const url = new URL(m[1], baseUrl);
      if (url.origin === self.location.origin && url.href.startsWith(SCOPE)) out.add(url.href);
    } catch {
      /* ignore malformed */
    }
  }
  return [...out];
}

async function precache() {
  const cache = await caches.open(CACHE);
  // The shell: tolerate individual failures (e.g. a missing icon) so install still succeeds.
  await Promise.all(
    SHELL.map((url) =>
      fetch(url, { cache: 'reload' })
        .then((res) => (res.ok ? cache.put(url, res) : undefined))
        .catch(() => undefined),
    ),
  );
  // Assets referenced by index.html (hashed bundle names).
  try {
    const res = await fetch(INDEX_URL, { cache: 'reload' });
    if (res.ok) {
      const html = await res.clone().text();
      await cache.put(INDEX_URL, res);
      await Promise.all(
        assetUrls(html, INDEX_URL).map((url) =>
          fetch(url)
            .then((r) => (r.ok ? cache.put(url, r) : undefined))
            .catch(() => undefined),
        ),
      );
    }
  } catch {
    /* offline during install: runtime caching will fill in */
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('lotus-') && k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

/** Delete cached assets/ files that the given index.html no longer references. */
async function pruneAssets(cache, html, baseUrl) {
  const keep = new Set(assetUrls(html, baseUrl));
  const keys = await cache.keys();
  await Promise.all(
    keys.filter((req) => req.url.startsWith(ASSETS_PREFIX) && !keep.has(req.url)).map((req) => cache.delete(req)),
  );
}

/** Cache a fresh navigation response; a fresh app page also refreshes the offline fallback and prunes. */
async function storePage(cache, request, res) {
  if (request.url !== SCOPE && request.url !== INDEX_URL) {
    await cache.put(request, res);
    return;
  }
  const html = await res.clone().text();
  await Promise.all([cache.put(request, res.clone()), cache.put(INDEX_URL, res)]);
  // Only prune when the page really references bundles (not an error page).
  if (assetUrls(html, request.url).some((u) => u.startsWith(ASSETS_PREFIX))) await pruneAssets(cache, html, request.url);
}

async function networkFirst(event) {
  const { request } = event;
  const cache = await caches.open(CACHE);
  // Keep the worker alive until the fresh copy is stored, even if the cache answered first.
  let settle;
  event.waitUntil(new Promise((resolve) => (settle = resolve)));
  const network = fetch(request).then(
    (res) => {
      settle(res.ok ? storePage(cache, request, res.clone()).catch(() => undefined) : undefined);
      return res;
    },
    (err) => {
      settle();
      throw err;
    },
  );
  const cachedPage = async () =>
    (await cache.match(request, { ignoreSearch: true })) || (await cache.match(INDEX_URL)) || (await cache.match(SCOPE));
  let timer;
  const timeout = new Promise((resolve) => (timer = setTimeout(() => resolve(null), NAV_TIMEOUT_MS)));
  try {
    const first = await Promise.race([network, timeout]);
    if (first) return first;
    // Slow network: answer from the cache if we can, otherwise keep waiting.
    return (await cachedPage()) || (await network);
  } catch (err) {
    const cached = await cachedPage();
    if (cached) return cached;
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  if (res.ok && res.type === 'basic') cache.put(request, res.clone());
  return res;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(event));
    return;
  }
  if (!url.href.startsWith(SCOPE)) return;
  event.respondWith(cacheFirst(request));
});
