/**
 * public/sw.js (plan FC-07, FC-08, 7.2's manifest precache), run in a VM with an
 * in-memory CacheStorage that honours `Vary` the way browsers do, and a fake
 * server that answers like `vite preview` (`Vary: Origin`).
 */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import viteConfig, { buildStamp, PRECACHE_MANIFEST, stampServiceWorkerSource } from '../../../../vite.config';

const SW_SOURCE = readFileSync(new URL('../../../../public/sw.js', import.meta.url), 'utf8');
const ORIGIN = 'https://garden.test';
const SCOPE = `${ORIGIN}/lotus/`;

// ---------------------------------------------------------------------------
// Fakes
// ---------------------------------------------------------------------------

interface Stored {
  url: string;
  headers: Headers;
  res: Response;
}

const urlOf = (req: RequestInfo | URL): string => (typeof req === 'string' ? req : req instanceof URL ? req.href : req.url);
const headersOf = (req: RequestInfo | URL): Headers => (typeof req === 'object' && 'headers' in req ? req.headers : new Headers());

class FakeCache {
  entries: Stored[] = [];

  async match(req: RequestInfo | URL, opts: CacheQueryOptions = {}): Promise<Response | undefined> {
    const strip = (u: string) => (opts.ignoreSearch ? u.split('?')[0] : u);
    const want = strip(urlOf(req));
    const qh = headersOf(req);
    for (const e of this.entries) {
      if (strip(e.url) !== want) continue;
      if (!opts.ignoreVary) {
        const vary = (e.res.headers.get('vary') ?? '').split(',').map((h) => h.trim()).filter(Boolean);
        if (vary.some((h) => h === '*' || (e.headers.get(h) ?? null) !== (qh.get(h) ?? null))) continue;
      }
      return e.res.clone();
    }
    return undefined;
  }

  async put(req: RequestInfo | URL, res: Response): Promise<void> {
    const url = urlOf(req);
    this.entries = this.entries.filter((e) => e.url !== url);
    this.entries.push({ url, headers: headersOf(req), res: res.clone() });
  }

  async keys(): Promise<Array<{ url: string }>> {
    return this.entries.map((e) => ({ url: e.url }));
  }

  async delete(req: RequestInfo | URL | { url: string }): Promise<boolean> {
    const url = typeof req === 'object' && 'url' in req ? req.url : urlOf(req as RequestInfo);
    const n = this.entries.length;
    this.entries = this.entries.filter((e) => e.url !== url);
    return this.entries.length !== n;
  }

  has(path: string): boolean {
    return this.entries.some((e) => e.url === new URL(path, SCOPE).href);
  }
}

class FakeCaches {
  map = new Map<string, FakeCache>();
  async open(name: string): Promise<FakeCache> {
    let c = this.map.get(name);
    if (!c) this.map.set(name, (c = new FakeCache()));
    return c;
  }
  async keys(): Promise<string[]> {
    return [...this.map.keys()];
  }
  async delete(name: string): Promise<boolean> {
    return this.map.delete(name);
  }
}

/** A build as `vite build` writes it: index.html, the build manifest and the files it lists. */
function build(tag: string, { manifest = true }: { manifest?: boolean } = {}): Record<string, string> {
  const entry = `assets/index-${tag}.js`;
  const files: Record<string, string> = {
    'index.html': `<!doctype html><link rel="manifest" href="./manifest.webmanifest"><script type="module" crossorigin src="./${entry}"></script><link rel="stylesheet" crossorigin href="./assets/index-${tag}.css">`,
    [entry]: `/* entry ${tag} */`,
    [`assets/index-${tag}.css`]: '.a{}',
    'assets/Herbarium-h1.js': '/* lazy chunk, unchanged between builds */',
    'assets/Herbarium-h1.css': '.h{}',
    'assets/aiWorker-w1.js': '/* worker */',
    'manifest.webmanifest': '{}',
    'icon.svg': '<svg/>',
  };
  if (manifest)
    files['precache-manifest.json'] = JSON.stringify({
      'index.html': { file: entry, isEntry: true, css: [`assets/index-${tag}.css`], dynamicImports: ['src/Herbarium.tsx'], assets: ['assets/aiWorker-w1.js'] },
      'src/Herbarium.tsx': { file: 'assets/Herbarium-h1.js', isDynamicEntry: true, css: ['assets/Herbarium-h1.css'] },
      '_worker_assets/aiWorker-w1.js': { file: 'assets/aiWorker-w1.js', isWorker: true },
    });
  return files;
}

class FakeServer {
  online = true;
  fetched: string[] = [];
  constructor(public files: Record<string, string>) {}
  fetch = async (req: RequestInfo | URL): Promise<Response> => {
    const url = new URL(urlOf(req));
    this.fetched.push(url.pathname);
    if (!this.online) throw new TypeError('Failed to fetch');
    let path = url.pathname.slice(new URL(SCOPE).pathname.length);
    if (path === '') path = 'index.html';
    const body = this.files[path];
    const headers = { vary: 'Origin', 'content-type': path.endsWith('.json') ? 'application/json' : 'text/plain' };
    if (body === undefined) return new Response('not found', { status: 404, headers });
    // A real fetch response from the network: type "basic", like same-origin responses.
    const res = new Response(body, { status: 200, headers });
    Object.defineProperty(res, 'type', { value: 'basic' });
    return res;
  };
}

type Listener = (e: unknown) => void;

/** One service worker instance: sw.js evaluated against the fakes. */
function boot(server: FakeServer, cachesFake: FakeCaches, { active = false, source = SW_SOURCE }: { active?: boolean; source?: string } = {}) {
  const listeners = new Map<string, Listener[]>();
  let skipped = 0;
  const self = {
    registration: { scope: SCOPE, active: active ? {} : null },
    location: { origin: ORIGIN },
    addEventListener: (type: string, fn: Listener) => listeners.set(type, [...(listeners.get(type) ?? []), fn]),
    skipWaiting: async () => {
      skipped += 1;
    },
    clients: { claim: async () => undefined },
  };
  vm.runInNewContext(source, {
    self,
    caches: cachesFake,
    fetch: server.fetch,
    Response,
    Request,
    Headers,
    URL,
    console,
    setTimeout,
    clearTimeout,
  });
  const dispatch = async (type: string, extra: Record<string, unknown> = {}) => {
    const waits: Array<Promise<unknown>> = [];
    let responded: Promise<Response> | null = null;
    const event = {
      ...extra,
      waitUntil: (p: Promise<unknown>) => waits.push(p),
      respondWith: (p: Promise<Response>) => (responded = p),
    };
    for (const fn of listeners.get(type) ?? []) fn(event);
    const res = responded ? await responded : null;
    await Promise.all(waits);
    return res as Response | null;
  };
  return {
    install: () => dispatch('install'),
    activate: () => dispatch('activate'),
    fetch: (request: Request) => dispatch('fetch', { request }),
    message: (data: unknown, port?: { postMessage: (m: unknown) => void }) => dispatch('message', { data, ports: port ? [port] : [], source: null }),
    get skipped() {
      return skipped;
    },
  };
}

/** A module script request, as the page makes it (CORS mode sends an Origin header). */
const moduleRequest = (path: string) => new Request(new URL(path, SCOPE).href, { headers: { Origin: ORIGIN } });
const navigation = (path: string) => {
  const req = new Request(new URL(path, SCOPE).href);
  Object.defineProperty(req, 'mode', { value: 'navigate' });
  return req;
};

async function installed(files = build('a1'), opts: { active?: boolean } = {}) {
  const server = new FakeServer(files);
  const cachesFake = new FakeCaches();
  const sw = boot(server, cachesFake, opts);
  await sw.install();
  await sw.activate();
  const [name] = await cachesFake.keys();
  return { server, cachesFake, sw, cache: await cachesFake.open(name) };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('service worker: precache from the build manifest', () => {
  it('precaches index.html and every file the manifest lists: lazy chunks, their CSS and the AI worker', async () => {
    const { cache, sw } = await installed();
    for (const p of ['index.html', 'assets/index-a1.js', 'assets/index-a1.css', 'assets/Herbarium-h1.js', 'assets/Herbarium-h1.css', 'assets/aiWorker-w1.js', 'precache-manifest.json', 'manifest.webmanifest'])
      expect(cache.has(p), p).toBe(true);
    // The protocol mark, so the next version knows this page can show the update toast.
    expect(cache.has('__lotus-sw-protocol')).toBe(true);
    // A first install has nothing to wait for: it is never told to skip waiting.
    expect(sw.skipped).toBe(0);
  });

  it('without a build manifest, precaches what index.html references', async () => {
    const { cache } = await installed(build('a1', { manifest: false }));
    expect(cache.has('assets/index-a1.js')).toBe(true);
    expect(cache.has('assets/index-a1.css')).toBe(true);
    expect(cache.has('assets/Herbarium-h1.js')).toBe(false);
  });

  it('fails the install when a listed file is missing, so the browser retries later', async () => {
    const files = build('a1');
    delete files['assets/aiWorker-w1.js'];
    const sw = boot(new FakeServer(files), new FakeCaches());
    await expect(sw.install()).rejects.toThrow(/aiWorker/);
  });

  it('copies unchanged hashed files from the previous version instead of fetching them', async () => {
    const { server, cachesFake } = await installed();
    const next = boot(server, cachesFake, { active: true });
    server.files = build('b2');
    server.fetched = [];
    // A different VERSION: simulate by renaming the old cache.
    const [oldName] = await cachesFake.keys();
    cachesFake.map.set('lotus-older', cachesFake.map.get(oldName)!);
    cachesFake.map.delete(oldName);
    await next.install();
    expect(server.fetched).toContain('/lotus/assets/index-b2.js');
    expect(server.fetched).not.toContain('/lotus/assets/Herbarium-h1.js');
    expect(server.fetched).not.toContain('/lotus/assets/aiWorker-w1.js');
  });
});

describe('service worker: offline first visit (FC-07)', () => {
  it('serves precached module scripts despite Vary: Origin', async () => {
    const { server, sw, cache } = await installed();
    server.online = false;
    // The fake cache honours Vary like a browser: a strict match misses.
    expect(await cache.match(moduleRequest('assets/index-a1.js'))).toBeUndefined();
    for (const p of ['assets/index-a1.js', 'assets/Herbarium-h1.js', 'assets/aiWorker-w1.js', 'assets/index-a1.css']) {
      const res = await sw.fetch(moduleRequest(p));
      expect(res?.status, p).toBe(200);
    }
  });

  it('answers every navigation offline with the app page, query strings included', async () => {
    const { server, sw } = await installed();
    server.online = false;
    for (const p of ['', 'index.html', '?sfx', '?gallery=md']) {
      const res = await sw.fetch(navigation(p));
      expect(await res?.text(), p).toContain('index-a1.js');
    }
  });

  it('keeps lazy chunks the fresh index.html does not reference (they are in the manifest)', async () => {
    const { server, sw, cache } = await installed();
    await cache.put(new URL('assets/stale-old.js', SCOPE).href, new Response('old'));
    await sw.fetch(navigation(''));
    expect(cache.has('assets/Herbarium-h1.js')).toBe(true);
    expect(cache.has('assets/aiWorker-w1.js')).toBe(true);
    expect(cache.has('assets/stale-old.js')).toBe(false);
    expect(server.fetched).toContain('/lotus/');
  });
});

describe('service worker: updates (FC-08)', () => {
  it('a new version waits when the active worker speaks the protocol, and skips on request', async () => {
    const { server, cachesFake } = await installed();
    server.files = build('b2');
    const next = boot(server, cachesFake, { active: true });
    await next.install();
    expect(next.skipped).toBe(0);
    await next.message({ type: 'lotus-skip-waiting' });
    expect(next.skipped).toBe(1);
  });

  it('activates at once over a legacy worker (no protocol mark: v0.2, v0.3.0-preview.1)', async () => {
    const server = new FakeServer(build('b2'));
    const cachesFake = new FakeCaches();
    const legacy = await cachesFake.open('lotus-v3-0.3.0-preview.1');
    await legacy.put(new URL('index.html', SCOPE).href, new Response('<old>'));
    const next = boot(server, cachesFake, { active: true });
    await next.install();
    expect(next.skipped).toBe(1);
  });

  it('tells the page its version and the entry chunk it holds', async () => {
    const { sw } = await installed();
    const got: unknown[] = [];
    await sw.message({ type: 'lotus-sw-info' }, { postMessage: (m) => got.push(m) });
    expect(got).toEqual([{ type: 'lotus-sw-info', version: expect.any(String), build: 'dev', protocol: 1, entry: '/lotus/assets/index-a1.js' }]);
  });

  it('reads the entry from index.html when there is no build manifest', async () => {
    const { sw } = await installed(build('a1', { manifest: false }));
    const got: Array<{ entry: string }> = [];
    await sw.message({ type: 'lotus-sw-info' }, { postMessage: (m) => got.push(m as { entry: string }) });
    expect(got[0].entry).toBe('/lotus/assets/index-a1.js');
  });

  it('deletes the other versions’ caches on activate', async () => {
    const server = new FakeServer(build('a1'));
    const cachesFake = new FakeCaches();
    await cachesFake.open('lotus-v2-0.2.0-old');
    await cachesFake.open('someone-else');
    const sw = boot(server, cachesFake);
    await sw.install();
    await sw.activate();
    const keys = await cachesFake.keys();
    expect(keys).not.toContain('lotus-v2-0.2.0-old');
    expect(keys).toContain('someone-else');
    expect(keys.filter((k) => k.startsWith('lotus-'))).toHaveLength(1);
  });

  it('the build writes Vite’s manifest where the worker reads it, outside any dot-folder', () => {
    const cfg = viteConfig as { build?: { manifest?: unknown } };
    expect(cfg.build?.manifest).toBe(PRECACHE_MANIFEST);
    // Some hosts and upload steps leave out dot-files and dot-folders (such as `.vite/`).
    expect(PRECACHE_MANIFEST.split('/').some((part) => part.startsWith('.'))).toBe(false);
    expect(SW_SOURCE).toContain(`new URL('./${PRECACHE_MANIFEST}', SCOPE)`);
  });

  it('the build stamps BUILD, so a new build is a new worker script with its own cache', async () => {
    const a = buildStamp('{"index.html":{"file":"assets/index-a1.js"}}', '<html>a1</html>');
    const b = buildStamp('{"index.html":{"file":"assets/index-b2.js"}}', '<html>b2</html>');
    expect(a).toMatch(/^[0-9a-f]{12}$/);
    expect(b).not.toBe(a);
    expect(buildStamp('{"index.html":{"file":"assets/index-a1.js"}}', '<html>a1</html>')).toBe(a);

    const stamped = stampServiceWorkerSource(SW_SOURCE, a);
    expect(stamped).not.toBe(SW_SOURCE);
    expect(stamped).toContain(`const BUILD = '${a}';`);
    expect(() => stampServiceWorkerSource('const VERSION = 1;', a)).toThrow();

    const cachesFake = new FakeCaches();
    const sw = boot(new FakeServer(build('a1')), cachesFake, { source: stamped });
    await sw.install();
    expect((await cachesFake.keys()).some((k) => k.endsWith(`-${a}`))).toBe(true);
    const got: Array<{ build: string }> = [];
    await sw.message({ type: 'lotus-sw-info' }, { postMessage: (m) => got.push(m as { build: string }) });
    expect(got[0].build).toBe(a);
  });
});
