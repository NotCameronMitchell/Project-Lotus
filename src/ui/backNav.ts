/**
 * Android back gesture / browser Back support.
 *
 * The app keeps one extra history entry (a "guard") while there is something to
 * close or navigate up from: an open sheet, an in-screen layer, or any screen
 * other than Home. Back pops the guard; the topmost layer then handles it
 * (closes the sheet, opens the duel menu, goes up to Home) and the guard is
 * pushed again if still needed. At Home with nothing open there is no guard, so
 * Back leaves the page / closes the installed app as usual.
 */
import { useEffect, useRef } from 'preact/hooks';

type Handler = () => void;

const GUARD = 'lotusBackGuard';
const layers: Array<{ fn: Handler }> = [];
let screenBack: Handler | null = null;
let installed = false;
/** Whether the current history entry is our guard. */
let guarded = false;
/** popstate events caused by our own history.back() calls. */
let ignorePops = 0;
let scheduled = false;

const isGuard = (st: unknown): boolean => typeof st === 'object' && st !== null && (st as Record<string, unknown>)[GUARD] === true;

function needsGuard(): boolean {
  return layers.length > 0 || screenBack !== null;
}

function sync(): void {
  scheduled = false;
  if (!installed) return;
  const need = needsGuard();
  try {
    if (need && !guarded) {
      history.pushState({ [GUARD]: true }, '');
      guarded = true;
    } else if (!need && guarded) {
      guarded = false;
      ignorePops++;
      history.back();
    }
  } catch {
    /* history unavailable (sandboxed frame): Back simply isn't intercepted */
  }
}

function schedule(): void {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(sync);
}

function onPop(e: PopStateEvent): void {
  // Re-derive where we are from the entry itself (self-correcting if events raced).
  const onGuard = isGuard(e.state);
  guarded = onGuard;
  if (ignorePops > 0) {
    ignorePops--;
    schedule();
    return;
  }
  if (!onGuard) {
    const top = layers.length > 0 ? layers[layers.length - 1].fn : screenBack;
    try {
      top?.();
    } catch (err) {
      console.error('[lotus] back handler failed', err);
    }
  }
  schedule();
}

/** Start intercepting Back (call once, in the browser). */
export function installBackNav(): void {
  if (installed || typeof window === 'undefined' || typeof history === 'undefined' || typeof history.pushState !== 'function') return;
  installed = true;
  guarded = isGuard(history.state);
  window.addEventListener('popstate', onPop);
  schedule();
}

/** Register a layer that Back closes (topmost first). Returns the unregister function. */
export function pushBackLayer(fn: Handler): () => void {
  const layer = { fn };
  layers.push(layer);
  schedule();
  return () => {
    const i = layers.indexOf(layer);
    if (i >= 0) layers.splice(i, 1);
    schedule();
  };
}

/** What Back does when no layer is open (null on Home: Back leaves the app). */
export function setScreenBack(fn: Handler | null): void {
  screenBack = fn;
  schedule();
}

/** While `active`, Back calls `fn` (the latest one) instead of going further back. */
export function useBackLayer(active: boolean, fn: Handler): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!active) return undefined;
    return pushBackLayer(() => ref.current());
  }, [active]);
}
