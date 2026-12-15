/**
 * Screen transitions (plan AF-11, 6.8): a navigation forward pushes the new
 * screen in from the right, Back (and Home) pops it in from the left, both over
 * the `base` token (250 ms; exits at 0.8×). Calm motion turns both into a 150 ms
 * crossfade. The ladder hero (`view-transition-name: foe-hero`) morphs into the
 * duel's opening-hand portrait, which carries the same name (WP-15).
 *
 * Where the View Transitions API exists (Chromium, Safari 18+), the old screen
 * is captured before the new one renders: the store change holds Preact's render
 * queue (`options.debounceRendering`) until the transition's update callback, so
 * the snapshot really is the old screen and no empty frame shows between the two.
 * Elsewhere the new screen animates in on mount (the CSS fallback in styles.css,
 * `.screen-host.nav-*`).
 */
import { options } from 'preact';

/** How one screen replaces another. */
export type NavKind = 'push' | 'pop' | 'fade';

/** Where the app is, as far as transitions care. */
export interface NavPlace {
  /** The store's screen (`home`, `run`, `deck`, `tree`, `codex`, `settings`). */
  screen: string;
  /** The run's stage while on the run (`draft`, `ladder`, `duel`, `reward`, `victory`, `defeat`). */
  stage: string | null;
  /** Bumped when the run screens remount from another window's save, or a dev fixture loads. */
  rev: number;
}

/** The name the ladder hero and the opening-hand portrait share (AF-11, FC-12). */
export const HERO_TRANSITION_NAME = 'foe-hero';

/** Whether two places show the same screen (the deck overlay keeps the run screen beneath it). */
export function samePlace(a: NavPlace, b: NavPlace): boolean {
  return a.screen === b.screen && a.stage === b.stage && a.rev === b.rev;
}

/**
 * The transition between two places, or null for none:
 * - a remount from another window or a dev fixture (`rev` changed) is not a navigation;
 * - the deck overlay slides itself in and out (its own CSS), so it takes none;
 * - going Home is always a pop (Back from any screen leads there), as is leaving the deck;
 * - anything else moves forward: a push;
 * - calm motion makes every transition a crossfade (6.8).
 */
export function navKind(from: NavPlace, to: NavPlace, calm: boolean): NavKind | null {
  if (samePlace(from, to)) return null;
  if (from.rev !== to.rev) return null;
  const overlay = (p: NavPlace) => (p.screen === 'deck' ? 'run' : p.screen);
  if ((from.screen === 'deck' || to.screen === 'deck') && overlay(from) === overlay(to) && from.stage === to.stage) return null;
  if (calm) return 'fade';
  return to.screen === 'home' ? 'pop' : 'push';
}

// ---------------------------------------------------------------------------
// Running a transition
// ---------------------------------------------------------------------------

interface ViewTransitionLike {
  finished: Promise<unknown>;
  ready: Promise<unknown>;
  updateCallbackDone: Promise<unknown>;
}

type StartViewTransition = (update: () => Promise<void> | void) => ViewTransitionLike;

/** Preact's own default: flush the render queue in a microtask. */
const defer = (cb: () => void) => void Promise.resolve().then(cb);

/** Render flushes held while a transition waits for its old-state capture. */
let held: Array<() => void> | null = null;
let gateInstalled = false;
/** What the pending transition must wait for before it renders the new screen (e.g. a lazy chunk). */
let pendingPrepare: (() => Promise<unknown>) | null = null;
/** The latest transition, so an older one finishing never clears a newer one's `data-nav`. */
let navToken = 0;

/** Longest a navigation waits for its screen's code before it renders anyway. */
export const PREPARE_TIMEOUT_MS = 400;
/** Longest the render queue is ever held, whatever the browser does with the transition. */
export const HOLD_LIMIT_MS = 1000;

/**
 * Route Preact's render flushes through the gate. Call once before the first
 * render: the decision to hold is taken when the flush runs (a microtask after
 * the store notified everyone), so it doesn't matter which listener ran first.
 */
export function installNavGate(): void {
  if (gateInstalled) return;
  gateInstalled = true;
  const prev = options.debounceRendering;
  options.debounceRendering = (cb: () => void) => {
    (prev ?? defer)(() => {
      if (held) held.push(cb);
      else cb();
    });
  };
}

function release(): void {
  const q = held;
  held = null;
  pendingPrepare = null;
  if (q) for (const cb of q) cb();
}

const settle = (p: Promise<unknown>) =>
  p.then(
    () => undefined,
    () => undefined,
  );

const raceTimeout = (p: Promise<unknown>, ms: number) => Promise.race([settle(p), new Promise((r) => setTimeout(r, ms))]);

/**
 * Hold rendering until `ready` settles (at most PREPARE_TIMEOUT_MS): the next
 * screen's code is still loading, and showing a blank placeholder first would be
 * the empty frame AF-11 removes. No-op while a transition already holds.
 */
export function holdRenderUntil(ready: Promise<unknown>): void {
  installNavGate();
  if (held) return;
  held = [];
  void raceTimeout(ready, PREPARE_TIMEOUT_MS).then(release);
}

function startFn(doc: Document | undefined): StartViewTransition | null {
  const d = doc as (Document & { startViewTransition?: StartViewTransition }) | undefined;
  if (!d || typeof d.startViewTransition !== 'function') return null;
  return d.startViewTransition.bind(d);
}

/** Whether this browser runs same-document view transitions. */
export function viewTransitionsSupported(doc: Document | undefined = typeof document === 'undefined' ? undefined : document): boolean {
  return startFn(doc) !== null;
}

/**
 * Call synchronously from the store listener, before Preact re-renders: runs a
 * view transition of `kind`, rendering the new screen inside its update callback
 * once `prepare` (the next screen's code) is ready. Returns false when the
 * browser has no view transitions (the caller uses the CSS fallback).
 */
export function startNavTransition(kind: NavKind, prepare: () => Promise<unknown> = () => Promise.resolve()): boolean {
  const doc = typeof document === 'undefined' ? undefined : document;
  const start = startFn(doc);
  if (!start || !doc || doc.visibilityState === 'hidden') return false;
  installNavGate();
  // A second navigation before the first one rendered: the pending callback renders the latest.
  if (held && pendingPrepare) {
    pendingPrepare = prepare;
    return true;
  }
  release();
  held = [];
  pendingPrepare = prepare;
  const root = doc.documentElement;
  const token = ++navToken;
  root.dataset.nav = kind;
  const safety = setTimeout(release, HOLD_LIMIT_MS);
  let vt: ViewTransitionLike;
  try {
    vt = start(async () => {
      const ready = pendingPrepare;
      if (ready) await raceTimeout(ready(), PREPARE_TIMEOUT_MS);
      clearTimeout(safety);
      release();
    });
  } catch {
    clearTimeout(safety);
    release();
    delete root.dataset.nav;
    return false;
  }
  // A skipped or aborted transition still renders the new screen (the update callback runs).
  void settle(vt.ready);
  void settle(vt.updateCallbackDone);
  void settle(vt.finished).then(() => {
    if (token === navToken) delete root.dataset.nav;
  });
  return true;
}

/** Tests only. */
export function navTransitionHeld(): boolean {
  return held !== null;
}
