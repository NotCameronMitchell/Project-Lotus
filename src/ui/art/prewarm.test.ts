/**
 * P9-PROD-01: the Ladder builds the duel's art ahead of time, in idle slices, so the opening
 * hand's first frames do not build scenes. The order (most copies first, then the foe's cards),
 * the slices (one card each, both variants), the cancel, and the scene kept between variants.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { CARDS, initGameDb } from '../../data';
import { fullDeck, newMeta, startRun } from '../../run';
import { prewarmOrder } from '../screens/parts/artPrewarm';
import { artIsWarm, cardArtFocus, cardArtUrl, clearCardArtCache, prewarmCardArt } from './CardArt';
import { renderedVersion } from './raster';
import { needsChunk, setSubjectChunk, subjectsLoaded } from './subjects/registry';

beforeAll(() => initGameDb());

type IdleCb = (d: { timeRemaining(): number; didTimeout: boolean }) => void;

/** A fake requestIdleCallback: slices run when the test says so. */
function fakeIdle(): { run(ms?: number): number; pending(): number; restore(): void } {
  const queue: IdleCb[] = [];
  const g = globalThis as unknown as { requestIdleCallback?: unknown; cancelIdleCallback?: unknown };
  const had = { r: g.requestIdleCallback, c: g.cancelIdleCallback };
  g.requestIdleCallback = (cb: IdleCb) => queue.push(cb);
  g.cancelIdleCallback = (h: number) => {
    queue[h - 1] = () => {};
  };
  return {
    run(ms = 50) {
      const list = queue.splice(0);
      for (const cb of list) cb({ timeRemaining: () => ms, didTimeout: false });
      return list.length;
    },
    pending: () => queue.length,
    restore() {
      g.requestIdleCallback = had.r;
      g.cancelIdleCallback = had.c;
    },
  };
}

afterEach(() => {
  setSubjectChunk(null);
  clearCardArtCache();
});

describe('art prewarm (P9-PROD-01)', () => {
  it('orders the run deck by copies, then the foe, each card once', () => {
    const [a, b, c] = CARDS.filter((x) => !x.token && x.type === 'spirit').map((x) => x.id);
    const { run: fresh } = startRun(newMeta(), 4242, 0);
    const run = { ...fresh, deck: [a!, b!, b!], shrines: { bloom: 3, tide: 0, shade: 0, ember: 0, stone: 1 } };
    const foe = { deck: [c!, b!, 'shrine_bloom', c!] };
    const order = prewarmOrder(run, foe).map((d) => d.id);
    expect(order).toEqual(['shrine_bloom', b, a, 'shrine_stone', c]);
    // the foe alone, and an unknown id, are skipped quietly
    expect(prewarmOrder({ ...run, deck: ['no_such_card'], shrines: { bloom: 0, tide: 0, shade: 0, ember: 0, stone: 0 } }).map((d) => d.id)).toEqual([]);
    expect(new Set(fullDeck(run)).size).toBe(4);
  });

  it('builds one card a slice, both variants, and stops when cancelled', () => {
    const idle = fakeIdle();
    try {
      const defs = CARDS.filter((c) => !c.token && c.type === 'spirit' && !needsChunk(c.id)).slice(0, 4);
      const cancel = prewarmCardArt(defs);
      expect(defs.some((d) => artIsWarm(d))).toBe(false);
      idle.run();
      expect(defs.filter((d) => artIsWarm(d)).length).toBe(1);
      idle.run();
      expect(defs.filter((d) => artIsWarm(d)).length).toBe(2);
      // a slice with no room left builds nothing
      idle.run(2);
      expect(defs.filter((d) => artIsWarm(d)).length).toBe(2);
      cancel();
      idle.run();
      expect(defs.filter((d) => artIsWarm(d)).length).toBe(2);
      expect(idle.pending()).toBe(0);
    } finally {
      idle.restore();
    }
  });

  it('skips cards already built, and the variants share one scene', () => {
    const idle = fakeIdle();
    try {
      const [a, b] = CARDS.filter((c) => !c.token && c.type === 'spirit' && !needsChunk(c.id));
      cardArtUrl(a!, 'full');
      expect(artIsWarm(a!)).toBe(false);
      cardArtUrl(a!, 'portrait');
      expect(artIsWarm(a!)).toBe(true);
      prewarmCardArt([a!, b!]);
      idle.run();
      // a was warm, so the first slice went on to b
      expect(artIsWarm(b!)).toBe(true);
      // the focus comes from the same scene as the art
      expect(cardArtFocus(b!)).toBeGreaterThanOrEqual(0);
    } finally {
      idle.restore();
    }
  });

  it('loads the subject chunk first, so a drawn card is built once, as its drawing', async () => {
    const idle = fakeIdle();
    try {
      const def = CARDS.find((c) => c.id === 'st_pebblefist_initiate')!;
      expect(subjectsLoaded()).toBe(false);
      prewarmCardArt([def]);
      // nothing is built while the chunk loads (the emoji stand-in is never built ahead)
      idle.run();
      expect(artIsWarm(def)).toBe(false);
      await vi.waitFor(() => expect(subjectsLoaded()).toBe(true));
      idle.run();
      expect(artIsWarm(def)).toBe(true);
      expect(renderedVersion(def.id)).not.toMatch(/\.e$/);
    } finally {
      idle.restore();
    }
  });

  it('falls back to timers where there is no requestIdleCallback', () => {
    vi.useFakeTimers();
    const g = globalThis as unknown as { requestIdleCallback?: unknown };
    const had = g.requestIdleCallback;
    g.requestIdleCallback = undefined;
    try {
      const def = CARDS.find((c) => !c.token && c.type === 'talisman' && !needsChunk(c.id))!;
      prewarmCardArt([def]);
      expect(artIsWarm(def)).toBe(false);
      vi.advanceTimersByTime(100);
      expect(artIsWarm(def)).toBe(true);
    } finally {
      g.requestIdleCallback = had;
      vi.useRealTimers();
    }
  });
});
