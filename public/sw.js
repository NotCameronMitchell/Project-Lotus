/*
 * Project Lotus service worker: offline play and update notices.
 *
 * - Versioned cache: bump VERSION on release; old caches are deleted on activate.
 *   The build stamps BUILD (vite.config.ts, `stampServiceWorker`) with a hash of
 *   its manifest and index.html, so every deploy that changes a file changes
 *   this script too: the browser installs the new worker, which precaches the
 *   new build (lazy chunks included) even when VERSION wasn't bumped.
 * - Precache (plan 7.2, 8.3 WP-16): index.html, plus every file of Vite's build
 *   manifest (vite.config.ts writes it to `precache-manifest.json`, not to the
 *   default `.vite/` folder, which some hosts leave out): the entry
 *   chunk and its CSS, every lazy chunk and its CSS, the AI worker (an entry
 *   with `isWorker`) and every asset a chunk imports (Drop 2's art chunk and
 *   font included). All of these are required (a failed fetch fails the install,
 *   which the browser retries), and none is ever pruned. Files unchanged since
 *   the previous version (same hashed name) are copied from its cache, not
 *   fetched again. The web manifest and icons are optional. If the build
 *   manifest can't be read, the files index.html references are precached
 *   instead (the entry still works; lazy chunks fill in at runtime).
 * - Matching ignores `Vary` (FC-07): servers such as `vite preview` answer with
 *   `Vary: Origin` and module scripts are requested with an Origin header, so a
 *   strict match missed every precached chunk on an offline first visit.
 * - Navigations: network-first (fresh deploys win), falling back to the cached
 *   page, then to the cached index.html (offline). A navigation slower than
 *   NAV_TIMEOUT_MS is answered from the cache; the network copy still refreshes it.
 * - Other same-origin GET requests: cache-first, filled at runtime. A fresh
 *   index.html prunes runtime-cached assets/ files that neither it nor this
 *   version's build manifest references.
 * - Updates (FC-08): a new version installs and then WAITS, so an open app keeps
 *   one consistent build. The page asks a waiting worker what it holds
 *   (`{type: 'lotus-sw-info'}` → `{version, protocol, entry}`) and shows the
 *   update toast when that entry chunk differs from its own; Refresh posts
 *   `{type: 'lotus-skip-waiting'}` and reloads on `controllerchange`. A worker
 *   replacing one from before this protocol (no PROTOCOL_URL entry in any
 *   cache: v0.2 and v0.3.0-preview.1) activates at once, as those did, since
 *   their pages can't show the toast.
 * - Non-GET and cross-origin requests are not touched. All URLs are resolved
 *   against the registration scope, so it works under any base path (e.g.
 *   https://user.github.io/project-lotus/).
 */
const VERSION = 'v3-0.3.1';
/** Replaced at build time with a hash of the build (see vite.config.ts); 'dev' in the source. */
const BUILD = 'dev';
const CACHE = `lotus-${VERSION}-${BUILD}`;
/** Bump when the page ↔ worker messages change. 1: the update toast (FC-08). */
const PROTOCOL = 1;
const SCOPE = self.registration.scope;
const INDEX_URL = new URL('./index.html', SCOPE).href;
const ASSETS_PREFIX = new URL('./assets/', SCOPE).href;
const MANIFEST_URL = new URL('./precache-manifest.json', SCOPE).href;
/** A cache entry marking a cache as written by a worker that speaks the update protocol. */
const PROTOCOL_URL = new URL('./__lotus-sw-protocol', SCOPE).href;
const NAV_TIMEOUT_MS = 3500;
const MATCH = { ignoreVary: true };
const OPTIONAL = ['./', './manifest.webmanifest', './icon.svg', './icon-192.png', './apple-touch-icon.png'].map(
  (u) => new URL(u, SCOPE).href,
);

function inScope(href) {
  try {
    const url = new URL(href);
    return url.origin === self.location.origin && url.href.startsWith(SCOPE);
  } catch {
    return false;
  }
}

/** Same-origin asset URLs referenced by an HTML document (scripts, styles, preloads, icons). */
function htmlUrls(html, baseUrl) {
  const out = new Set();
  const re = /\b(?:src|href)\s*=\s*["']([^"'#]+)["']/gi;
  let m;
  while ((m = re.exec(html))) {
    try {
      const url = new URL(m[1], baseUrl).href;
      if (inScope(url)) out.add(url);
    } catch {
      /* ignore malformed */
    }
  }
  return [...out];
}

/** Every file of Vite's build manifest (each entry's `file`, `css` and `assets`), as URLs in scope. */
function manifestUrls(manifest) {
  const out = new Set();
  if (!manifest || typeof manifest !== 'object') return [];
  for (const entry of Object.values(manifest)) {
    if (!entry || typeof entry !== 'object') continue;
    for (const f of [entry.file, ...(Array.isArray(entry.css) ? entry.css : []), ...(Array.isArray(entry.assets) ? entry.assets : [])]) {
      if (typeof f !== 'string' || !f) continue;
      const url = new URL(f, SCOPE).href;
      if (inScope(url)) out.add(url);
    }
  }
  return [...out];
}

async function readManifest(cache) {
  const res = await cache.match(MANIFEST_URL, MATCH);
  if (!res) return null;
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * The build's entry chunk (index.html's module script) as a path: two builds
 * with the same entry are the same build. From the build manifest, else from
 * the cached index.html.
 */
async function entryOf(cache) {
  const manifest = await readManifest(cache);
  const file = manifest && manifest['index.html'] && manifest['index.html'].file;
  if (typeof file === 'string' && file) return new URL(file, SCOPE).pathname;
  const page = await cache.match(INDEX_URL, MATCH);
  if (!page) return null;
  const m = /<script\b[^>]*\btype=["']module["'][^>]*\bsrc=["']([^"']+)["']/i.exec(await page.text());
  return m ? new URL(m[1], INDEX_URL).pathname : null;
}

/** A response for `url`: from an older version's cache when the hashed file is unchanged, else the network. */
async function fetchRequired(url, older) {
  if (url.startsWith(ASSETS_PREFIX)) {
    for (const c of older) {
      const hit = await c.match(url, MATCH);
      if (hit) return hit;
    }
  }
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`precache ${url}: HTTP ${res.status}`);
  return res;
}

async function precache() {
  const cache = await caches.open(CACHE);
  const older = await Promise.all(
    (await caches.keys()).filter((k) => k.startsWith('lotus-') && k !== CACHE).map((k) => caches.open(k)),
  );
  await Promise.all(
    OPTIONAL.map((url) =>
      fetch(url, { cache: 'reload' })
        .then((res) => (res.ok ? cache.put(url, res) : undefined))
        .catch(() => undefined),
    ),
  );
  const page = await fetch(INDEX_URL, { cache: 'reload' });
  if (!page.ok) throw new Error(`precache index.html: HTTP ${page.status}`);
  const html = await page.clone().text();
  await cache.put(INDEX_URL, page);
  let files = [];
  try {
    const res = await fetch(MANIFEST_URL, { cache: 'reload' });
    if (res.ok) {
      files = manifestUrls(await res.clone().json());
      if (files.length) await cache.put(MANIFEST_URL, res);
    }
  } catch {
    files = [];
  }
  // No build manifest (an old build, or a host that hides dot-folders): what index.html references.
  if (!files.length) files = htmlUrls(html, INDEX_URL);
  await Promise.all(files.map(async (url) => cache.put(url, await fetchRequired(url, older))));
  await cache.put(PROTOCOL_URL, new Response(String(PROTOCOL), { headers: { 'content-type': 'text/plain' } }));
}

/** Whether the active worker predates the update protocol (no cache carries the protocol mark). */
async function activeIsLegacy() {
  if (!self.registration.active) return false;
  for (const key of await caches.keys()) {
    if (key.startsWith('lotus-') && (await (await caches.open(key)).match(PROTOCOL_URL, MATCH))) return false;
  }
  return true;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const legacy = await activeIsLegacy();
      await precache();
      // A first install has nothing to wait for; a legacy page can't show the update toast.
      if (legacy) await self.skipWaiting();
    })(),
  );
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

self.addEventListener('message', (event) => {
  const type = event.data && event.data.type;
  if (type === 'lotus-skip-waiting') {
    event.waitUntil(self.skipWaiting());
  } else if (type === 'lotus-sw-info') {
    const port = event.ports && event.ports[0];
    event.waitUntil(
      (async () => {
        const entry = await entryOf(await caches.open(CACHE));
        const info = { type: 'lotus-sw-info', version: VERSION, build: BUILD, protocol: PROTOCOL, entry };
        if (port) port.postMessage(info);
        else if (event.source) event.source.postMessage(info);
      })(),
    );
  }
});

/** Delete runtime-cached assets/ files that neither the fresh index.html nor this version's manifest references. */
async function pruneAssets(cache, html, baseUrl) {
  const keep = new Set([...htmlUrls(html, baseUrl), ...manifestUrls(await readManifest(cache))]);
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
  if (htmlUrls(html, request.url).some((u) => u.startsWith(ASSETS_PREFIX))) await pruneAssets(cache, html, request.url);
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
    (await cache.match(request, { ignoreSearch: true, ignoreVary: true })) ||
    (await cache.match(INDEX_URL, MATCH)) ||
    (await cache.match(SCOPE, MATCH));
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
  const cached = await cache.match(request, MATCH);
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
