import { afterEach, describe, expect, it } from 'vitest';
import {
  ART_VERSION,
  BUCKETS,
  MEMORY_LIMIT,
  RasterCache,
  bucketFor,
  finalVersion,
  isStaleKey,
  parseRasterKey,
  rasterCache,
  rasterKey,
  rasterSize,
  renderedVersion,
} from './raster';
import type { BlobStore, RasterDeps } from './raster';
import * as SUBJECTS from './subjects/art-subjects';
import { SUBJECT_VERSIONS, setSubjectChunk } from './subjects/registry';

afterEach(() => setSubjectChunk(null));

describe('raster buckets', () => {
  it('picks the smallest bucket that covers the box at its DPR', () => {
    // sm tile (portrait crop, 72 × 74 CSS px): covered by width
    expect(bucketFor('portrait', 72, 74, 1)).toBe(96);
    expect(bucketFor('portrait', 72, 74, 2)).toBe(144);
    expect(bucketFor('portrait', 72, 74, 3)).toBe(224);
    // md art window (140 × 73)
    expect(bucketFor('full', 140, 73, 1)).toBe(144);
    expect(bucketFor('full', 140, 73, 2)).toBe(288);
    expect(bucketFor('full', 140, 73, 3)).toBe(432);
    // a 4:3 box is covered by its height × 4/3 as much as by its width
    expect(bucketFor('full', 100, 100, 1)).toBe(144);
  });

  it('leaves lg art to live SVG', () => {
    expect(bucketFor('full', 225, 120, 2)).toBeNull();
    expect(bucketFor('full', 281, 159, 2)).toBeNull();
    expect(bucketFor('full', 281, 159, 3)).toBeNull();
    // a lg card on a DPR 1 screen fits a bucket
    expect(bucketFor('full', 225, 120, 1)).toBe(224);
  });

  it('allows a 2% stretch and no more', () => {
    expect(bucketFor('full', 146, 10, 1)).toBe(144);
    expect(bucketFor('full', 148, 10, 1)).toBe(192);
  });

  it('gives no bucket for an empty box', () => {
    expect(bucketFor('full', 0, 70, 2)).toBeNull();
    expect(bucketFor('full', 140, 0, 2)).toBeNull();
  });

  it('sizes rasters to the variant', () => {
    expect(rasterSize('full', 288)).toEqual([288, 216]);
    expect(rasterSize('portrait', 144)).toEqual([144, 160]);
    for (const b of BUCKETS) {
      const [w, h] = rasterSize('full', b);
      expect(Math.abs(w / h - 4 / 3)).toBeLessThan(0.01);
    }
  });
});

describe('raster keys', () => {
  it('round-trip and carry the art version', () => {
    const key = rasterKey(ART_VERSION, 'portrait', 144, 'ember_fox');
    expect(key).toBe(`${ART_VERSION}|portrait|144|ember_fox`);
    expect(parseRasterKey(key)).toEqual({ version: ART_VERSION, variant: 'portrait', bucket: 144, id: 'ember_fox' });
    expect(parseRasterKey('x|full|100|id')).toBeNull();
    expect(parseRasterKey('x|wide|144|id')).toBeNull();
    expect(parseRasterKey('nonsense')).toBeNull();
  });

  it('version drawn subjects by their drawing, and their emoji stand-in apart', () => {
    const id = 'sh_hushwing_owl';
    expect(finalVersion('ember_fox')).toBe(ART_VERSION);
    expect(finalVersion(id)).toBe(`${ART_VERSION}.s${SUBJECT_VERSIONS[id]}`);
    expect(renderedVersion(id)).toBe(`${ART_VERSION}.e`);
    setSubjectChunk({ SUBJECTS: SUBJECTS.SUBJECTS, MOTIFS: SUBJECTS.MOTIFS, makeKit: SUBJECTS.makeKit });
    expect(renderedVersion(id)).toBe(finalVersion(id));
    expect(renderedVersion('ember_fox')).toBe(ART_VERSION);
  });

  it('marks keys of other art versions as stale', () => {
    expect(isStaleKey(rasterKey(ART_VERSION, 'full', 288, 'ember_fox'))).toBe(false);
    expect(isStaleKey(rasterKey('a1', 'full', 288, 'ember_fox'))).toBe(true);
    expect(isStaleKey(rasterKey(`${ART_VERSION}.e`, 'full', 288, 'sh_hushwing_owl'))).toBe(true);
    expect(isStaleKey(rasterKey(finalVersion('sh_hushwing_owl'), 'full', 288, 'sh_hushwing_owl'))).toBe(false);
    expect(isStaleKey('garbage')).toBe(true);
  });
});

/** A cache on fake deps: jobs run when `flush()` is called; the store is a Map. */
function harness(opts: { fail?: boolean; store?: boolean } = {}) {
  const stored = new Map<string, Blob>();
  const idle: Array<() => void> = [];
  const revoked: string[] = [];
  let n = 0;
  let gets = 0;
  const store: BlobStore = {
    async get(keys) {
      gets++;
      return keys.map((k) => stored.get(k));
    },
    async put(key, blob) {
      stored.set(key, blob);
    },
    async keys() {
      return [...stored.keys()];
    },
    async remove(keys) {
      for (const k of keys) stored.delete(k);
    },
  };
  const rasterized: string[] = [];
  const deps: RasterDeps = {
    async rasterize(svgUrl, w, h) {
      if (opts.fail) throw new Error('tainted');
      rasterized.push(`${svgUrl}@${w}x${h}`);
      return new Blob([svgUrl], { type: 'image/webp' });
    },
    store: opts.store === false ? null : store,
    createUrl: () => `blob:${++n}`,
    revokeUrl: (u) => void revoked.push(u),
    idle: (job) => void idle.push(job),
    now: () => 0,
  };
  const cache = new RasterCache(deps);
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const flush = async () => {
    for (let i = 0; i < 50 && (idle.length || i < 3); i++) {
      const job = idle.shift();
      job?.();
      await tick();
    }
  };
  return { cache, stored, rasterized, revoked, flush, tick, gets: () => gets };
}

describe('RasterCache', () => {
  it('rasterizes a miss in idle time, stores it, then hits memory', async () => {
    const h = harness();
    const key = rasterKey(ART_VERSION, 'full', 288, 'a');
    const p = h.cache.get(key, 'data:a', 288, 216, true);
    await h.tick();
    expect(h.rasterized).toEqual([]); // waits for idle time
    await h.flush();
    expect(await p).toBe('blob:1');
    expect(h.rasterized).toEqual(['data:a@288x216']);
    expect(h.stored.has(key)).toBe(true);
    expect(await h.cache.get(key, 'data:a', 288, 216, true)).toBe('blob:1');
    expect(h.cache.stats).toMatchObject({ misses: 1, rasterized: 1, memHits: 1, storeHits: 0 });
  });

  it('serves a later visit from the store without rasterizing (one batched read)', async () => {
    const first = harness();
    const keys = ['a', 'b', 'c'].map((id) => rasterKey(ART_VERSION, 'portrait', 144, id));
    const made = keys.map((k) => first.cache.get(k, `data:${k}`, 144, 160, true));
    await first.flush();
    await Promise.all(made);
    expect(first.stored.size).toBe(3);

    // a new page: empty memory, same store
    const second = harness();
    for (const [k, v] of first.stored) second.stored.set(k, v);
    const urls = await Promise.all(keys.map((k) => second.cache.get(k, `data:${k}`, 144, 160, true)));
    expect(urls.every((u) => u?.startsWith('blob:'))).toBe(true);
    expect(second.rasterized).toEqual([]);
    expect(second.gets()).toBe(1);
    expect(second.cache.stats).toMatchObject({ storeHits: 3, misses: 0, rasterized: 0 });
  });

  it('looks up, then makes on a miss (what CardArt does, showing the SVG in between)', async () => {
    const h = harness();
    const key = rasterKey(ART_VERSION, 'portrait', 96, 'a');
    expect(await h.cache.lookup(key)).toBeUndefined();
    const made = h.cache.make(key, 'data:a', 96, 107, true);
    await h.flush();
    expect(await made).toBe('blob:1');
    expect(await h.cache.lookup(key)).toBe('blob:1');
    expect(h.stored.has(key)).toBe(true);
  });

  it('keeps emoji stand-ins in memory only', async () => {
    const h = harness();
    const key = rasterKey(`${ART_VERSION}.e`, 'full', 288, 'sh_hushwing_owl');
    const p = h.cache.get(key, 'data:e', 288, 216, false);
    await h.flush();
    expect(await p).toBe('blob:1');
    expect(h.stored.size).toBe(0);
  });

  it('drops a queued job no card wants any more (a box that changed bucket before it ran)', async () => {
    // P8 gate: LR-11's fit resizes a fresh md face once; on a later visit the first bucket missed
    // the store and its job ran anyway, so the reload rasterized (and stored) a size nobody showed.
    const h = harness();
    const first = rasterKey(ART_VERSION, 'full', 352, 'a');
    const final = rasterKey(ART_VERSION, 'full', 288, 'a');
    let live = true;
    const dropped = h.cache.make(first, 'data:a', 352, 264, true, () => live);
    live = false; // the box shrank: CardArt's effect for the 352 bucket was cleaned up
    const kept = h.cache.make(final, 'data:a', 288, 216, true, () => true);
    await h.flush();
    expect(await dropped).toBeNull();
    expect(await kept).toBe('blob:1');
    expect(h.rasterized).toEqual(['data:a@288x216']);
    expect([...h.stored.keys()]).toEqual([final]);
    expect(h.cache.stats).toMatchObject({ rasterized: 1, dropped: 1 });
    // another card still wanting the same key keeps the job alive
    const shared = rasterKey(ART_VERSION, 'full', 144, 'b');
    const gone = h.cache.make(shared, 'data:b', 144, 108, true, () => false);
    const stays = h.cache.make(shared, 'data:b', 144, 108, true, () => true);
    await h.flush();
    expect(await gone).toBe('blob:2');
    expect(await stays).toBe('blob:2');
    expect(h.cache.stats).toMatchObject({ rasterized: 2, dropped: 1 });
  });

  it('runs one job per key however many cards ask', async () => {
    const h = harness();
    const key = rasterKey(ART_VERSION, 'full', 144, 'a');
    const ps = [1, 2, 3].map(() => h.cache.get(key, 'data:a', 144, 108, true));
    await h.flush();
    expect(new Set(await Promise.all(ps))).toEqual(new Set(['blob:1']));
    expect(h.rasterized.length).toBe(1);
  });

  it('gives up after repeated failures and answers null (callers show the SVG)', async () => {
    const h = harness({ fail: true });
    const ps = ['a', 'b', 'c'].map((id) => h.cache.get(rasterKey(ART_VERSION, 'full', 144, id), 'data:x', 144, 108, true));
    await h.flush();
    expect(await Promise.all(ps)).toEqual([null, null, null]);
    expect(h.cache.usable).toBe(false);
    expect(await h.cache.get(rasterKey(ART_VERSION, 'full', 144, 'd'), 'data:x', 144, 108, true)).toBeNull();
  });

  it('works without a store', async () => {
    const h = harness({ store: false });
    const p = h.cache.get(rasterKey(ART_VERSION, 'full', 144, 'a'), 'data:a', 144, 108, true);
    await h.flush();
    expect(await p).toBe('blob:1');
  });

  it('finds the best bucket in memory and evicts the oldest past the limit', async () => {
    const h = harness();
    const small = rasterKey(ART_VERSION, 'full', 144, 'a');
    const big = rasterKey(ART_VERSION, 'full', 288, 'a');
    const ps = [h.cache.get(small, 'data:a', 144, 108, false), h.cache.get(big, 'data:a', 288, 216, false)];
    await h.flush();
    await Promise.all(ps);
    expect(h.cache.best(ART_VERSION, 'full', 'a')).toBe(h.cache.peek(big));
    expect(h.cache.best(ART_VERSION, 'portrait', 'a')).toBeUndefined();

    const more = Array.from({ length: MEMORY_LIMIT }, (_, i) => h.cache.get(rasterKey(ART_VERSION, 'full', 96, `x${i}`), 'data:x', 96, 72, false));
    for (let i = 0; i < MEMORY_LIMIT + 10; i++) await h.flush();
    await Promise.all(more);
    expect(h.cache.peek(small)).toBeUndefined();
    expect(h.revoked.length).toBeGreaterThanOrEqual(2);
  });

  it('prunes stored rasters of other art versions', async () => {
    const h = harness();
    const keep = rasterKey(ART_VERSION, 'full', 144, 'a');
    h.stored.set(keep, new Blob(['a']));
    h.stored.set(rasterKey('a1', 'full', 144, 'a'), new Blob(['old']));
    h.stored.set(rasterKey(`${ART_VERSION}.e`, 'full', 144, 'sh_hushwing_owl'), new Blob(['emoji']));
    expect(await h.cache.prune()).toBe(2);
    expect([...h.stored.keys()]).toEqual([keep]);
  });

  it('is off where there is no DOM (tests, node)', () => {
    expect(rasterCache()).toBeNull();
  });
});
