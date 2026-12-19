/**
 * How an md or lg card face fits its rules box (plan LR-13), and what it costs.
 *
 * CardFace starts at the level its character-count estimate picks and, once laid out,
 * steps on while the rules box still overflows (`stepFit`). Measuring reads layout, so:
 * - a fit is measured once per session for a given card, size and width: the settled
 *   result is kept in a module cache (`startFit` seeds a face from it, with no read);
 * - a face in a slot marked `data-fit-defer` (the Herbarium's `content-visibility: auto`
 *   slots) is not measured until the slot nears the screen (`whenNear`), so a mount never
 *   forces the layout of hundreds of skipped faces.
 * LR-11 (the text-adaptive frame): once the text fits, the rules box gives its spare height to
 * the illustration (`grow`, in px, measured below the last line and clear of the P/T shield), and
 * a face whose rules are one line (or none) is marked `full` for the full-art frame. Both are
 * part of the settled fit, so they too are measured once per card, size and width. The growth
 * settles the fit in the same reading: the art takes exactly the measured spare height (the box
 * keeps its width, so no line re-wraps), and a second reading would cost every new face one more
 * layout and paint (PF-01: the opening hand's faces all mount within a few frames).
 * Pure apart from the cache and the observers; no DOM access at import time.
 */

/** The fit levels, loosest first: the flavour line goes first, then the text gets denser, then the illustration window gets shorter. */
export const FIT_LEVELS = [
  { flavor: true, density: '', art: '' },
  { flavor: false, density: '', art: '' },
  { flavor: false, density: 'text-dense', art: '' },
  { flavor: false, density: 'text-xdense', art: '' },
  { flavor: false, density: 'text-xdense', art: 'art-short' },
  { flavor: false, density: 'text-xdense', art: 'art-shorter' },
] as const;

export const LAST_FIT_LEVEL = FIT_LEVELS.length - 1;

/** Measured steps past the estimate, for one card, size, width and keyword set (`key`). */
export interface FitState {
  key: string;
  steps: number;
  /** The type line shows element dots instead of names (it didn't fit). */
  dots: boolean;
  /**
   * Even with dots the type line didn't fit: it drops its timing medallion (AU-02). The bar's
   * shape and colour and the word ("Windsown rite") still show the timing (R2: the enemy's
   * cast reveal at 360x640 cut every rite to "Handsown ri…").
   */
  bare: boolean;
  /** Still overflowing at the last level: the box fades its bottom out (full text: long-press). */
  cut: boolean;
  /** Nothing more to change: the face is not measured again. */
  settled: boolean;
  /** LR-11: px the illustration grows by, taken from the rules box's spare height. */
  grow: number;
  /** LR-11: the rules are one line or none: the full-art frame. */
  full: boolean;
}

/** One read of a laid-out face. */
export interface FitReading {
  /** The face has a laid-out rules box (false inside `display: none`, or before layout). */
  laidOut: boolean;
  /** The rules box overflows. */
  over: boolean;
  /** The type line overflows. */
  typeOver: boolean;
  /** The type line has a timing medallion it can drop (a rite, or a spirit with Windsown). */
  typeIcon?: boolean;
  /** LR-11: spare px below the text (clear of the P/T shield); 0 when unknown. */
  slack?: number;
  /** LR-11: the rules are one line or none. */
  oneLine?: boolean;
}

/** LR-11: spare height under this many px is left in the rules box (no re-render for a sliver). */
export const GROW_MIN_PX = 3;

/**
 * The fit key: card, size, width and the keywords shown. '' for sm faces (never fitted).
 * Only a face with an explicit `width` can share its fit (`cacheable`): without one, CSS
 * picks the width, and the same card can be two widths on two screens.
 */
export function fitKey(defId: string | undefined, size: 'sm' | 'md' | 'lg', width: number | undefined, keywords: readonly string[]): string {
  return defId && size !== 'sm' ? `${defId}|${size}|${width ?? ''}|${keywords.join(',')}` : '';
}

const FIT_CACHE = new Map<string, FitState>();
/** Measurements taken this session (a perf probe for scripts; see `fitStats`). */
let measured = 0;

/** The state a face starts from: the remembered fit when there is one (no measurement), else the estimate. */
export function startFit(key: string, cacheable: boolean): FitState {
  const hit = cacheable && key ? FIT_CACHE.get(key) : undefined;
  return hit ?? { key, steps: 0, dots: false, bare: false, cut: false, settled: !key, grow: 0, full: false };
}

/**
 * The verdict of one measurement of a face rendered at `level` (the estimate plus
 * `fit.steps`): the next state. Steps on while the text overflows below the last level,
 * switches the type line to dots when it overflows (then, if it still does, drops its timing
 * medallion), and marks `cut` at the last level.
 * Once nothing changes the fit settles, and a cacheable one is remembered for the session.
 * A reading with no layout (a hidden face) changes nothing.
 * LR-11: a face that fits with spare height grows its illustration by it and settles.
 */
export function stepFit(fit: FitState, level: number, r: FitReading, cacheable: boolean): FitState {
  measured++;
  if (!r.laidOut) return fit;
  const textOver = r.over && level < LAST_FIT_LEVEL;
  const cut = r.over && !textOver;
  // The type line's steps, one per reading: element dots first, then no medallion.
  const toDots = r.typeOver && !fit.dots;
  const toBare = r.typeOver && fit.dots && !fit.bare && !!r.typeIcon;
  const full = fit.full || (!r.over && !!r.oneLine);
  if (textOver || toDots || toBare || cut !== fit.cut) {
    return { ...fit, steps: fit.steps + (textOver ? 1 : 0), dots: fit.dots || toDots, bare: fit.bare || toBare, cut, full };
  }
  const slack = Math.floor(r.slack ?? 0);
  const grow = !r.over && slack >= GROW_MIN_PX ? fit.grow + slack : fit.grow;
  const done: FitState = { ...fit, grow, full, settled: true };
  if (cacheable && fit.key) FIT_CACHE.set(fit.key, done);
  return done;
}

/** Counters for perf checks (the smoke run's Herbarium re-open measures nothing). */
export function fitStats(): { measured: number; cached: number } {
  return { measured, cached: FIT_CACHE.size };
}

/** Test hook: forget every remembered fit and reset the counter. */
export function resetFitCache(): void {
  FIT_CACHE.clear();
  measured = 0;
}

// ---------------------------------------------------------------------------
// Deferring faces that content-visibility skips
// ---------------------------------------------------------------------------

/**
 * Marks an element with `content-visibility: auto` (the Herbarium's slots): the faces in it
 * are fitted only once it nears the screen. Reading a face's size inside it while it is
 * off-screen would force the very layout (and style) `content-visibility` saves, so the
 * check is an attribute lookup, never a style read.
 */
export const FIT_DEFER_ATTR = 'data-fit-defer';

/**
 * What to watch before measuring `el`, or null to measure it now: the nearest element marked
 * with FIT_DEFER_ATTR (it has a size of its own, so it can be watched as it nears the screen;
 * an on-screen slot's first frame is its fade-in, so the wait doesn't show), else the face
 * itself when it isn't rendered at all (watched until it is shown).
 */
export function deferTarget(el: Element): Element | null {
  const slot = el.closest(`[${FIT_DEFER_ATTR}]`);
  if (slot) return slot;
  if (typeof el.checkVisibility !== 'function') return null;
  return el.checkVisibility() ? null : el;
}

/** Faces waiting on each watched element (several faces can share one skipped ancestor). */
const waiting = new Map<Element, Set<() => void>>();
/** One observer per scroll container (the margin must apply to the box that clips the face). */
const observers = new WeakMap<Element, IntersectionObserver>();
let viewportObserver: IntersectionObserver | null = null;
/** The nearest scrolling ancestor of each watched element's parent (shared by a grid's slots). */
const rootOf = new WeakMap<Element, Element | null>();

/**
 * The nearest ancestor that scrolls vertically, or null for the viewport. A margin on the
 * viewport doesn't reach past an inner scroller's clip (the Herbarium scrolls `.screen-body`),
 * so the observer for `el` uses this as its root.
 */
function scrollRoot(el: Element): Element | null {
  const parent = el.parentElement;
  if (!parent) return null;
  const known = rootOf.get(parent);
  if (known !== undefined) return known;
  let root: Element | null = null;
  for (let a: Element | null = parent; a && a !== document.documentElement && a !== document.body; a = a.parentElement) {
    if (/^(auto|scroll|overlay)$/.test(getComputedStyle(a).overflowY)) {
      root = a;
      break;
    }
  }
  rootOf.set(parent, root);
  return root;
}

function observerFor(root: Element | null): IntersectionObserver {
  const known = root ? observers.get(root) : viewportObserver;
  if (known) return known;
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const runs = waiting.get(e.target);
        waiting.delete(e.target);
        io.unobserve(e.target);
        runs?.forEach((run) => run());
      }
    },
    { root, rootMargin: '100% 0px' },
  );
  if (root) observers.set(root, io);
  else viewportObserver = io;
  return io;
}

/**
 * Run `fn` once `el` is near the visible part of its scroll container (within a screen
 * above or below, so a face is fitted before it scrolls into view). One observer per
 * scroll container: its callback reads a whole batch of faces before any of them
 * re-renders, since the fit's state updates are deferred. Returns the cancel function.
 * Without IntersectionObserver, runs `fn` at once.
 */
export function whenNear(el: Element, fn: () => void): () => void {
  if (typeof IntersectionObserver !== 'function') {
    fn();
    return () => {};
  }
  const io = observerFor(scrollRoot(el));
  let runs = waiting.get(el);
  if (!runs) {
    runs = new Set();
    waiting.set(el, runs);
    io.observe(el);
  }
  runs.add(fn);
  return () => {
    const set = waiting.get(el);
    if (!set?.delete(fn) || set.size > 0) return;
    waiting.delete(el);
    io.unobserve(el);
  };
}

/**
 * AU-06: card names are set in the display face, which swaps in when it has loaded. A reading
 * taken while a font is still loading would settle a fit that the swap then breaks (a name that
 * takes a second line shrinks the rules box), so such a reading is dropped (`fontsPending`) and
 * the face measures again once the fonts are in (`afterFonts`). Without a font API (tests) fonts
 * count as loaded.
 */
export function fontsPending(): boolean {
  return typeof document !== 'undefined' && !!document.fonts && document.fonts.status === 'loading';
}

/** Runs `fn` once the document's fonts have loaded; returns a cancel. */
export function afterFonts(fn: () => void): () => void {
  let live = true;
  void document.fonts.ready.then(() => {
    if (live) fn();
  });
  return () => {
    live = false;
  };
}
