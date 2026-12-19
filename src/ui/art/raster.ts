/**
 * The raster cache (plan AU-07). Live SVG art re-rasterizes whenever a card scales
 * or animates, and the integration pass and drawn subjects cost more per raster.
 * So sm and md art is rasterized once per size bucket, in idle time, and shown as
 * a bitmap: cached in memory (object URLs) and in IndexedDB, keyed by the card id,
 * the variant, the bucket and the art version. A later visit paints from
 * IndexedDB, never rasterizing again until the art version changes. Art bigger
 * than the largest bucket (lg cards) stays live SVG.
 *
 * Everything degrades to the SVG data URL: no DOM (tests), no IndexedDB (private
 * mode), a canvas that will not encode, or `?raster=0`.
 */
import { chunkTag, subjectsLoaded } from './subjects/registry';

/** Dev and bench hooks on `window.__lotusArt` (only where rasters are on). */
export interface LotusArtDebug {
  cache: RasterCache;
  stats(): RasterStats & { pending: number; usable: boolean };
  /** forget the in-memory rasters, so the next lookups go to IndexedDB */
  clearMemory(): void;
}

declare global {
  interface Window {
    __lotusArt?: LotusArtDebug;
  }
}

/**
 * Bump whenever the art code changes how cards look: it is part of every raster key.
 * a5 (WP-20): the subject kit's back rim and halo, and lighter dark subjects on night scenes.
 * a6: drawn subjects for the 24 rites whose emoji looked out of place on an iPhone.
 * a7 (R2): drawn rites keep their main read clear of the cost pips; six rites redrawn.
 */
export const ART_VERSION = 'a7';

export type ArtVariantKey = 'full' | 'portrait';

/**
 * Raster widths in device px. sm tiles need 72–216 (DPR 1–3), md art windows
 * 140–420; lg needs 450 and up at DPR 2, more than the last bucket, so it stays
 * live SVG (plan AU-07).
 */
export const BUCKETS = [96, 144, 192, 224, 288, 352, 432] as const;
export type Bucket = (typeof BUCKETS)[number];

/** Width ÷ height of each variant's picture: the full 4:3 scene, or the 9:10 sm crop. */
export const VARIANT_ASPECT: Record<ArtVariantKey, number> = { full: 4 / 3, portrait: 176 / 196 };

/**
 * The bucket for a box of `w` × `h` CSS px at `dpr`: the picture covers the box
 * (object-fit: cover), so it needs max(w, h × aspect) device px of width. A bucket
 * may be stretched by 2% at most (sub-pixel boxes). Null: bigger than every bucket (live SVG).
 */
export function bucketFor(variant: ArtVariantKey, w: number, h: number, dpr: number): Bucket | null {
  if (!(w > 0 && h > 0)) return null;
  const need = Math.max(w, h * VARIANT_ASPECT[variant]) * Math.max(1, dpr);
  for (const b of BUCKETS) if (need <= b * 1.02) return b;
  return null;
}

/** The raster's pixel size for a bucket. */
export function rasterSize(variant: ArtVariantKey, bucket: Bucket): [number, number] {
  return [bucket, Math.round(bucket / VARIANT_ASPECT[variant])];
}

/**
 * The version of the art a card renders right now: the art version, plus the drawn
 * subject's version once the art-subjects chunk is in (`.e` while a card that has one
 * still shows its emoji: CardArt never rasterizes that stand-in, it shows the stored final raster or the SVG).
 */
export function renderedVersion(id: string): string {
  const tag = chunkTag(id);
  if (!tag) return ART_VERSION;
  return subjectsLoaded() ? `${ART_VERSION}.${tag}` : `${ART_VERSION}.e`;
}

/** The final version of a card's art (what a stored raster must have). */
export function finalVersion(id: string): string {
  const tag = chunkTag(id);
  return tag ? `${ART_VERSION}.${tag}` : ART_VERSION;
}

export function rasterKey(version: string, variant: ArtVariantKey, bucket: Bucket, id: string): string {
  return `${version}|${variant}|${bucket}|${id}`;
}

/** Parse a raster key; null if it is not one. */
export function parseRasterKey(key: string): { version: string; variant: ArtVariantKey; bucket: Bucket; id: string } | null {
  const parts = key.split('|');
  if (parts.length !== 4) return null;
  const [version, variant, b, id] = parts;
  const bucket = Number(b) as Bucket;
  if ((variant !== 'full' && variant !== 'portrait') || !BUCKETS.includes(bucket) || !id) return null;
  return { version, variant, bucket, id };
}

/** Whether a stored key is stale: another art version, or an old drawing. */
export function isStaleKey(key: string): boolean {
  const k = parseRasterKey(key);
  return !k || k.version !== finalVersion(k.id);
}

// ---------------------------------------------------------------------------
// The cache
// ---------------------------------------------------------------------------

/** Where blobs persist (IndexedDB in the browser, a Map in tests). */
export interface BlobStore {
  get(keys: string[]): Promise<Array<Blob | undefined>>;
  put(key: string, blob: Blob): Promise<void>;
  keys(): Promise<string[]>;
  remove(keys: string[]): Promise<void>;
}

export interface RasterDeps {
  /** SVG URL → encoded bitmap of w × h px. */
  rasterize(svgUrl: string, w: number, h: number): Promise<Blob>;
  store: BlobStore | null;
  createUrl(blob: Blob): string;
  revokeUrl(url: string): void;
  /** Run `job` when the page is idle. */
  idle(job: () => void): void;
  now(): number;
}

export interface RasterStats {
  /** found in memory */
  memHits: number;
  /** found in IndexedDB */
  storeHits: number;
  /** not cached anywhere: rasterized */
  misses: number;
  rasterized: number;
  failures: number;
  /** wall time of each raster job, ms (draw + encode) */
  jobMs: number[];
  /** keys put into IndexedDB */
  stored: number;
  /** stale keys removed from IndexedDB */
  pruned: number;
  /** queued jobs dropped because no card wanted them any more (its box changed bucket, or it left) */
  dropped: number;
}

interface Job {
  key: string;
  svgUrl: string;
  w: number;
  h: number;
  persist: boolean;
  waiters: Array<(url: string | null) => void>;
  /** One per waiter: whether it still wants this raster (checked when the job comes up). */
  wanted: Array<() => boolean>;
}

/** The most object URLs kept alive at once (each holds a 10–40 KB blob). */
export const MEMORY_LIMIT = 900;

export class RasterCache {
  private readonly mem = new Map<string, string>();
  private readonly jobs = new Map<string, Job>();
  private readonly queue: Job[] = [];
  private pumping = false;
  private pendingGets: Array<{ key: string; done: (url: string | undefined) => void }> = [];
  private getScheduled = false;
  private broken = false;
  readonly stats: RasterStats = { memHits: 0, storeHits: 0, misses: 0, rasterized: 0, failures: 0, jobMs: [], stored: 0, pruned: 0, dropped: 0 };

  constructor(private readonly deps: RasterDeps) {}

  /** Whether rasters can be made at all (false after a canvas or encoder failure). */
  get usable(): boolean {
    return !this.broken;
  }

  /** The object URL in memory for `key`, if any. */
  peek(key: string): string | undefined {
    const url = this.mem.get(key);
    if (url !== undefined) {
      // keep recently used keys at the end (simple LRU order)
      this.mem.delete(key);
      this.mem.set(key, url);
    }
    return url;
  }

  /** The best raster in memory for this card, any bucket (largest first). */
  best(version: string, variant: ArtVariantKey, id: string): string | undefined {
    for (let i = BUCKETS.length - 1; i >= 0; i--) {
      const url = this.mem.get(rasterKey(version, variant, BUCKETS[i], id));
      if (url !== undefined) return url;
    }
    return undefined;
  }

  private remember(key: string, url: string): void {
    this.mem.set(key, url);
    while (this.mem.size > MEMORY_LIMIT) {
      const oldest = this.mem.keys().next().value as string;
      const old = this.mem.get(oldest);
      this.mem.delete(oldest);
      if (old) this.deps.revokeUrl(old);
    }
  }

  /** Memory, then the store (batched into one read per tick). Undefined if neither has it. */
  lookup(key: string): Promise<string | undefined> {
    const hit = this.peek(key);
    if (hit !== undefined) {
      this.stats.memHits++;
      return Promise.resolve(hit);
    }
    if (!this.deps.store) return Promise.resolve(undefined);
    return new Promise((resolve) => {
      this.pendingGets.push({ key, done: resolve });
      if (!this.getScheduled) {
        this.getScheduled = true;
        queueMicrotask(() => void this.flushGets());
      }
    });
  }

  private async flushGets(): Promise<void> {
    this.getScheduled = false;
    const batch = this.pendingGets;
    this.pendingGets = [];
    if (!batch.length || !this.deps.store) return;
    let blobs: Array<Blob | undefined>;
    try {
      blobs = await this.deps.store.get(batch.map((b) => b.key));
    } catch {
      blobs = batch.map(() => undefined);
    }
    batch.forEach((b, i) => {
      const blob = blobs[i];
      if (!blob) return b.done(this.peek(b.key));
      let url = this.peek(b.key);
      if (url === undefined) {
        url = this.deps.createUrl(blob);
        this.remember(b.key, url);
      }
      this.stats.storeHits++;
      b.done(url);
    });
  }

  /**
   * The raster for `key`: from memory or the store, else rasterized in idle time.
   * Resolves null when rasters do not work here. `persist`: store it (final art only).
   */
  async get(key: string, svgUrl: string, w: number, h: number, persist: boolean): Promise<string | null> {
    const found = await this.lookup(key);
    if (found !== undefined) return found;
    return this.make(key, svgUrl, w, h, persist);
  }

  /**
   * Rasterize `key` in idle time (after a lookup missed). Resolves null when rasters do not work here,
   * or when the job was dropped: `wanted` is asked when the job comes up, and a job no caller still
   * wants is not rasterized (a box that changed bucket before its job ran, e.g. LR-11's fit).
   */
  make(key: string, svgUrl: string, w: number, h: number, persist: boolean, wanted: () => boolean = () => true): Promise<string | null> {
    const hit = this.peek(key);
    if (hit !== undefined) return Promise.resolve(hit);
    if (this.broken) return Promise.resolve(null);
    return new Promise((resolve) => {
      const running = this.jobs.get(key);
      if (running) {
        running.waiters.push(resolve);
        running.wanted.push(wanted);
        return;
      }
      const job: Job = { key, svgUrl, w, h, persist, waiters: [resolve], wanted: [wanted] };
      this.jobs.set(key, job);
      this.queue.push(job);
      this.stats.misses++;
      this.pump();
    });
  }

  private pump(): void {
    if (this.pumping || !this.queue.length) return;
    this.pumping = true;
    this.deps.idle(() => void this.runOne());
  }

  private async runOne(): Promise<void> {
    const job = this.queue.shift();
    if (!job) {
      this.pumping = false;
      return;
    }
    let url: string | null = this.peek(job.key) ?? null;
    if (url === null && !this.broken && !job.wanted.some((w) => w())) {
      this.stats.dropped++;
    } else if (url === null && !this.broken) {
      const t0 = this.deps.now();
      try {
        const blob = await this.deps.rasterize(job.svgUrl, job.w, job.h);
        this.stats.jobMs.push(Math.round((this.deps.now() - t0) * 10) / 10);
        if (this.stats.jobMs.length > 400) this.stats.jobMs.splice(0, this.stats.jobMs.length - 400);
        url = this.deps.createUrl(blob);
        this.remember(job.key, url);
        this.stats.rasterized++;
        if (job.persist && this.deps.store) {
          this.deps.store.put(job.key, blob).then(
            () => void this.stats.stored++,
            () => {},
          );
        }
      } catch {
        this.stats.failures++;
        // two failures in a row on a fresh cache: the canvas path does not work here
        if (this.stats.failures >= 2 && this.stats.rasterized === 0) this.broken = true;
      }
    }
    this.jobs.delete(job.key);
    for (const w of job.waiters) w(url);
    this.pumping = false;
    if (this.broken) {
      for (const j of this.queue.splice(0)) {
        this.jobs.delete(j.key);
        for (const w of j.waiters) w(null);
      }
      return;
    }
    this.pump();
  }

  /** Remove stored rasters of other art versions (run once, in idle time). */
  async prune(): Promise<number> {
    if (!this.deps.store) return 0;
    try {
      const stale = (await this.deps.store.keys()).filter(isStaleKey);
      if (stale.length) await this.deps.store.remove(stale);
      this.stats.pruned += stale.length;
      return stale.length;
    } catch {
      return 0;
    }
  }

  /** Forget what is in memory (the bench uses it to prove the store hits). */
  clearMemory(): void {
    for (const url of this.mem.values()) this.deps.revokeUrl(url);
    this.mem.clear();
  }

  /** Jobs waiting to run. */
  get pending(): number {
    return this.queue.length;
  }
}

// ---------------------------------------------------------------------------
// Browser deps
// ---------------------------------------------------------------------------

const DB_NAME = 'lotus-art';
const STORE = 'raster';

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/** The IndexedDB store, or null where IndexedDB is missing or refuses to open. */
export function openIdbStore(): Promise<BlobStore | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise<IDBDatabase | null>((resolve) => {
    let open: IDBOpenDBRequest;
    try {
      open = indexedDB.open(DB_NAME, 1);
    } catch {
      resolve(null);
      return;
    }
    open.onupgradeneeded = () => {
      if (!open.result.objectStoreNames.contains(STORE)) open.result.createObjectStore(STORE);
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => resolve(null);
    open.onblocked = () => resolve(null);
  }).then((db) => {
    if (!db) return null;
    const tx = (mode: IDBTransactionMode) => db.transaction(STORE, mode).objectStore(STORE);
    const store: BlobStore = {
      async get(keys) {
        const os = tx('readonly');
        return Promise.all(keys.map((k) => req(os.get(k) as IDBRequest<Blob | undefined>).catch(() => undefined)));
      },
      async put(key, blob) {
        await req(tx('readwrite').put(blob, key));
      },
      async keys() {
        return (await req(tx('readonly').getAllKeys())).map(String);
      },
      async remove(keys) {
        const os = tx('readwrite');
        await Promise.all(keys.map((k) => req(os.delete(k))));
      },
    };
    return store;
  });
}

let encodeType: 'image/webp' | 'image/jpeg' | null = null;

/** Draw an SVG URL into a w × h bitmap and encode it (WebP, or JPEG where WebP will not encode). */
export async function rasterizeSvg(svgUrl: string, w: number, h: number): Promise<Blob> {
  const img = new Image();
  img.decoding = 'async';
  img.src = svgUrl;
  await img.decode();
  // the draw is the costly step: give it an idle slice of its own (the decode's answer may land mid-frame)
  await new Promise<void>((resolve) => idle(resolve));
  const encode = async (type: string, quality: number): Promise<Blob> => {
    if (typeof OffscreenCanvas !== 'undefined') {
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('no 2d context');
      ctx.drawImage(img, 0, 0, w, h);
      return canvas.convertToBlob({ type, quality });
    }
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no 2d context');
    ctx.drawImage(img, 0, 0, w, h);
    return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), type, quality));
  };
  if (encodeType !== 'image/jpeg') {
    const blob = await encode('image/webp', 0.86);
    if (blob.type === 'image/webp') {
      encodeType = 'image/webp';
      return blob;
    }
    encodeType = 'image/jpeg';
  }
  // The art is opaque (sky to vignette), so JPEG loses nothing a PNG would keep.
  return encode('image/jpeg', 0.88);
}

/** How long a job waits for an idle slice before it runs anyway (a duel's animations leave few). */
const IDLE_TIMEOUT_MS = 5000;

/** Run a job in idle time: requestIdleCallback where it exists, else a short timeout. */
function idle(job: () => void): void {
  const w = globalThis as typeof globalThis & { requestIdleCallback?: (cb: (d: { timeRemaining(): number; didTimeout: boolean }) => void, o?: { timeout: number }) => number };
  if (typeof w.requestIdleCallback === 'function') {
    const run = (d: { timeRemaining(): number; didTimeout: boolean }) => {
      // a raster job takes a few ms: wait for a slice with room, unless it waited long
      if (d.timeRemaining() < 6 && !d.didTimeout) w.requestIdleCallback!(run, { timeout: IDLE_TIMEOUT_MS });
      else job();
    };
    w.requestIdleCallback(run, { timeout: IDLE_TIMEOUT_MS });
  } else {
    setTimeout(job, 40);
  }
}

function rasterRequested(): boolean {
  if (typeof location === 'undefined') return true;
  return new URLSearchParams(location.search).get('raster') !== '0';
}

/** Whether this environment can rasterize at all (a DOM with images and a canvas). */
export function rasterSupported(): boolean {
  return (
    typeof document !== 'undefined' &&
    typeof Image !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function' &&
    (typeof OffscreenCanvas !== 'undefined' || typeof document.createElement === 'function') &&
    rasterRequested()
  );
}

let cache: RasterCache | null | undefined;

/** The page's raster cache, or null where rasters are off (tests, `?raster=0`). */
export function rasterCache(): RasterCache | null {
  if (cache !== undefined) return cache;
  if (!rasterSupported()) return (cache = null);
  let store: BlobStore | null = null;
  const storeReady = openIdbStore().then((s) => (store = s));
  const lazyStore: BlobStore = {
    get: async (keys) => ((await storeReady) ? store!.get(keys) : keys.map(() => undefined)),
    put: async (key, blob) => void ((await storeReady) && (await store!.put(key, blob))),
    keys: async () => ((await storeReady) ? store!.keys() : []),
    remove: async (keys) => void ((await storeReady) && (await store!.remove(keys))),
  };
  cache = new RasterCache({
    rasterize: rasterizeSvg,
    store: lazyStore,
    createUrl: (b) => URL.createObjectURL(b),
    revokeUrl: (u) => URL.revokeObjectURL(u),
    idle,
    now: () => performance.now(),
  });
  // drop rasters of older art once the page is idle
  const c = cache;
  idle(() => void c.prune());
  window.__lotusArt = {
    cache: c,
    stats: () => ({ ...c.stats, pending: c.pending, usable: c.usable }),
    clearMemory: () => c.clearMemory(),
  };
  return cache;
}
