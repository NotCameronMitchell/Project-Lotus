/**
 * Card text fit (plan LR-13) and its cost: a fit is measured once per session for a card,
 * size and width, and faces in the Herbarium's content-visibility slots wait until they
 * near the screen (P2 review finding P2-PROD-1: the Herbarium measured all ~364 faces on
 * every open, forcing the layout content-visibility skips).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type CardFit = typeof import('./cardFit');
let fit: CardFit;

beforeEach(async () => {
  vi.resetModules();
  fit = await import('./cardFit');
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const laidOut = (over = false, typeOver = false) => ({ laidOut: true, over, typeOver });

describe('fitKey', () => {
  it('names the card, size, width and keywords; sm faces and unknown cards are never fitted', () => {
    expect(fit.fitKey('zap', 'md', 150, ['swift', 'venom'])).toBe('zap|md|150|swift,venom');
    expect(fit.fitKey('zap', 'lg', undefined, [])).toBe('zap|lg||');
    expect(fit.fitKey('zap', 'sm', 72, [])).toBe('');
    expect(fit.fitKey(undefined, 'md', 150, [])).toBe('');
    expect(fit.startFit('', true).settled).toBe(true);
  });
});

describe('stepFit', () => {
  it('steps while the text overflows, marks cut at the last level, then settles', () => {
    let s = fit.startFit('a|md|110|', true);
    expect(s).toEqual({ key: 'a|md|110|', steps: 0, dots: false, bare: false, cut: false, settled: false, grow: 0, full: false });
    s = fit.stepFit(s, 2, laidOut(true), true);
    expect(s).toMatchObject({ steps: 1, cut: false, settled: false });
    // At the last level an overflow can't step: the box is cut (fades out), then it settles.
    s = fit.stepFit({ ...s, steps: 3 }, fit.LAST_FIT_LEVEL, laidOut(true), true);
    expect(s).toMatchObject({ steps: 3, cut: true, settled: false });
    s = fit.stepFit(s, fit.LAST_FIT_LEVEL, laidOut(true), true);
    expect(s).toMatchObject({ steps: 3, cut: true, settled: true });
  });

  it('switches the type line to dots once, and a fitting face settles at once', () => {
    let s = fit.stepFit(fit.startFit('b|md|110|', true), 1, laidOut(false, true), true);
    expect(s).toMatchObject({ steps: 0, dots: true, settled: false });
    s = fit.stepFit(s, 1, laidOut(false, true), true);
    expect(s).toMatchObject({ dots: true, settled: true });
  });

  it('a timed type line that still overflows with dots drops its medallion, then settles (R2)', () => {
    // The enemy's cast reveal at 360x640 (a 94 px face): "Handsown rite ●" plus the sun medallion
    // was 6-7 px too wide for every rite, so each showed "Handsown ri…".
    const timed = { laidOut: true, over: false, typeOver: true, typeIcon: true };
    let s = fit.stepFit(fit.startFit('e|md|94|', true), 1, timed, true);
    expect(s).toMatchObject({ dots: true, bare: false, settled: false });
    s = fit.stepFit(s, 1, timed, true);
    expect(s).toMatchObject({ dots: true, bare: true, settled: false });
    // Without the medallion it fits: settled, and remembered for this card and width.
    s = fit.stepFit(s, 1, laidOut(), true);
    expect(s).toMatchObject({ dots: true, bare: true, settled: true });
    expect(fit.startFit('e|md|94|', true)).toMatchObject({ dots: true, bare: true, settled: true });
  });

  it('keeps the medallion while dots are enough, and an untimed type line has none to drop', () => {
    let s = fit.stepFit(fit.startFit('f|md|120|', true), 1, { laidOut: true, over: false, typeOver: true, typeIcon: true }, true);
    s = fit.stepFit(s, 1, laidOut(), true);
    expect(s).toMatchObject({ dots: true, bare: false, settled: true });
    let u = fit.stepFit(fit.startFit('g|md|94|', true), 1, laidOut(false, true), true);
    u = fit.stepFit(u, 1, laidOut(false, true), true);
    expect(u).toMatchObject({ dots: true, bare: false, settled: true });
  });

  it('a face with no layout (hidden) learns nothing and remembers nothing', () => {
    const s = fit.startFit('c|md|110|', true);
    expect(fit.stepFit(s, 0, { laidOut: false, over: false, typeOver: false }, true)).toBe(s);
    expect(fit.fitStats()).toEqual({ measured: 1, cached: 0 });
  });
});

describe('LR-11: the text-adaptive frame', () => {
  const fits = (slack: number, oneLine = false) => ({ laidOut: true, over: false, typeOver: false, slack, oneLine });

  it('a fitting face gives its spare height to the art and settles in the same reading', () => {
    const s = fit.stepFit(fit.startFit('g|md|150|', true), 0, fits(37.6), true);
    expect(s).toMatchObject({ grow: 37, settled: true });
    expect(fit.fitStats().measured).toBe(1);
    // Measured once per card, size and width: a remount starts grown and settled.
    expect(fit.startFit('g|md|150|', true)).toMatchObject({ grow: 37, settled: true });
  });

  it('a face that steps denser grows only from the reading where its text fits', () => {
    let s = fit.startFit('i|md|150|', true);
    s = fit.stepFit(s, 0, { laidOut: true, over: true, typeOver: false, slack: 0 }, true);
    expect(s).toMatchObject({ steps: 1, grow: 0, settled: false });
    s = fit.stepFit(s, 1, fits(9.9), true);
    expect(s).toMatchObject({ steps: 1, grow: 9, settled: true });
  });

  it('a sliver of spare height (under GROW_MIN_PX) is left alone', () => {
    const s = fit.stepFit(fit.startFit('h|md|150|', true), 0, fits(fit.GROW_MIN_PX - 1), true);
    expect(s).toMatchObject({ grow: 0, settled: true });
  });

  it('one line of rules (or none) marks the full-art frame; an overflowing reading never does', () => {
    expect(fit.stepFit(fit.startFit('k|md|150|', true), 0, fits(0, true), true)).toMatchObject({ full: true, settled: true });
    const over = fit.stepFit(fit.startFit('l|md|150|', true), 0, { laidOut: true, over: true, typeOver: false, oneLine: true }, true);
    expect(over.full).toBe(false);
    expect(fit.stepFit(fit.startFit('m|md|150|', true), 0, fits(0, false), true).full).toBe(false);
  });
});

describe('AU-06: fits wait for the display face', () => {
  it('without a font API fonts count as loaded; a loading font defers the reading until fonts are ready', async () => {
    expect(fit.fontsPending()).toBe(false);
    let ready!: () => void;
    const fonts = { status: 'loading', ready: new Promise<void>((r) => (ready = r)) };
    vi.stubGlobal('document', { fonts });
    expect(fit.fontsPending()).toBe(true);
    const runs: string[] = [];
    fit.afterFonts(() => runs.push('a'));
    const stop = fit.afterFonts(() => runs.push('b'));
    stop();
    fonts.status = 'loaded';
    ready();
    await fonts.ready;
    expect(runs).toEqual(['a']);
    expect(fit.fontsPending()).toBe(false);
  });
});

describe('the session cache', () => {
  it('a settled fit with an explicit width seeds every later face: no measurement on remount', () => {
    let s = fit.startFit('d|md|114|', true);
    s = fit.stepFit(s, 1, laidOut(true), true);
    s = fit.stepFit(s, 2, laidOut(false), true);
    expect(s).toMatchObject({ steps: 1, settled: true });
    expect(fit.fitStats()).toEqual({ measured: 2, cached: 1 });
    // A remount (the Herbarium opened again) starts settled at the measured level.
    expect(fit.startFit('d|md|114|', true)).toEqual({ key: 'd|md|114|', steps: 1, dots: false, bare: false, cut: false, settled: true, grow: 0, full: false });
    // Another width is another fit.
    expect(fit.startFit('d|md|150|', true).settled).toBe(false);
  });

  it('a face without an explicit width (CSS picks it) is never shared', () => {
    const s = fit.stepFit(fit.startFit('e|md||', false), 0, laidOut(false), false);
    expect(s.settled).toBe(true);
    expect(fit.fitStats().cached).toBe(0);
    expect(fit.startFit('e|md||', false).settled).toBe(false);
    expect(fit.startFit('e|md||', true).settled).toBe(false);
  });

  it('resetFitCache forgets everything', () => {
    fit.stepFit(fit.startFit('f|md|114|', true), 0, laidOut(false), true);
    fit.resetFitCache();
    expect(fit.fitStats()).toEqual({ measured: 0, cached: 0 });
    expect(fit.startFit('f|md|114|', true).settled).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Deferring faces in content-visibility slots (DOM faked: the tests run in node)
// ---------------------------------------------------------------------------

interface FakeEl {
  parentElement: FakeEl | null;
  overflowY?: string;
  deferSlot?: boolean;
  visible?: boolean;
  closest(sel: string): FakeEl | null;
  checkVisibility?: () => boolean;
}
function el(parent: FakeEl | null, extra: Partial<FakeEl> = {}): FakeEl {
  const node: FakeEl = {
    parentElement: parent,
    visible: true,
    closest(sel: string) {
      expect(sel).toBe(`[${fit.FIT_DEFER_ATTR}]`);
      for (let a: FakeEl | null = node; a; a = a.parentElement) if (a.deferSlot) return a;
      return null;
    },
    checkVisibility: () => node.visible !== false,
    ...extra,
  };
  return node;
}

class FakeIO {
  static all: FakeIO[] = [];
  observed = new Set<unknown>();
  constructor(
    public cb: (entries: Array<{ target: unknown; isIntersecting: boolean }>) => void,
    public opts: { root: unknown; rootMargin: string },
  ) {
    FakeIO.all.push(this);
  }
  observe(t: unknown) {
    this.observed.add(t);
  }
  unobserve(t: unknown) {
    this.observed.delete(t);
  }
  fire(target: unknown, isIntersecting = true) {
    this.cb([{ target, isIntersecting }]);
  }
}

function fakeDom() {
  FakeIO.all = [];
  const html = el(null);
  const body = el(html);
  vi.stubGlobal('document', { documentElement: html, body });
  vi.stubGlobal('getComputedStyle', (e: FakeEl) => ({ overflowY: e.overflowY ?? 'visible' }));
  vi.stubGlobal('IntersectionObserver', FakeIO);
  const scroller = el(body, { overflowY: 'auto' });
  const grid = el(scroller);
  return { body, scroller, grid };
}

describe('deferTarget', () => {
  it('a face in a marked slot waits on the slot; a hidden face waits on itself; a shown one measures now', () => {
    const { grid } = fakeDom();
    const slot = el(grid, { deferSlot: true });
    const face = el(el(slot));
    expect(fit.deferTarget(face as unknown as Element)).toBe(slot);
    const plain = el(grid);
    expect(fit.deferTarget(plain as unknown as Element)).toBeNull();
    const hidden = el(grid, { visible: false });
    expect(fit.deferTarget(hidden as unknown as Element)).toBe(hidden);
    // No checkVisibility (older browsers): measure at once, as before.
    const old = el(grid, { checkVisibility: undefined });
    expect(fit.deferTarget(old as unknown as Element)).toBeNull();
  });
});

describe('whenNear', () => {
  it('watches against the nearest scroll container, with a screen of margin, and runs each face once', () => {
    const { scroller, grid } = fakeDom();
    const slotA = el(grid, { deferSlot: true });
    const slotB = el(grid, { deferSlot: true });
    const runs: string[] = [];
    fit.whenNear(slotA as unknown as Element, () => runs.push('a1'));
    fit.whenNear(slotA as unknown as Element, () => runs.push('a2'));
    fit.whenNear(slotB as unknown as Element, () => runs.push('b'));
    expect(FakeIO.all).toHaveLength(1);
    const io = FakeIO.all[0];
    expect(io.opts).toEqual({ root: scroller, rootMargin: '100% 0px' });
    expect([...io.observed]).toEqual([slotA, slotB]);
    io.fire(slotA, false);
    expect(runs).toEqual([]);
    io.fire(slotA);
    expect(runs).toEqual(['a1', 'a2']);
    expect([...io.observed]).toEqual([slotB]);
    io.fire(slotA);
    expect(runs).toEqual(['a1', 'a2']);
  });

  it('cancelling stops a face; the slot is unobserved once no face waits on it', () => {
    const { grid } = fakeDom();
    const slot = el(grid, { deferSlot: true });
    const runs: string[] = [];
    const stop1 = fit.whenNear(slot as unknown as Element, () => runs.push('1'));
    const stop2 = fit.whenNear(slot as unknown as Element, () => runs.push('2'));
    const io = FakeIO.all[0];
    stop1();
    expect(io.observed.has(slot)).toBe(true);
    stop2();
    expect(io.observed.has(slot)).toBe(false);
    io.fire(slot);
    expect(runs).toEqual([]);
  });

  it('without IntersectionObserver the face is measured at once', () => {
    fakeDom();
    vi.stubGlobal('IntersectionObserver', undefined);
    const run = vi.fn();
    fit.whenNear({} as Element, run);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
