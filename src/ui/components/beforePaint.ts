/**
 * PF-01: layout reads moved out of the task that changed the state.
 *
 * A measurement in a layout effect forces the browser to lay the page out inside the task that
 * committed the change (the tap, the drop, the driver's timer), adding the whole board's layout
 * to that task. Run in the next frame's animation callbacks instead, the same read uses the
 * layout that frame does anyway, and it still lands before that frame paints: nothing is shown
 * unmeasured. Work it causes (a re-render, an animation) also lands in that frame: while a frame
 * is being prepared, later requests run at once rather than a frame late. A request that can
 * wait (a card face's next fit step) runs at once only until the frame has spent
 * FRAME_BUDGET_MS; past that it waits for the next frame (a fit step a frame late, rather than
 * one frame long enough to stutter on a slow phone).
 */
import type { Inputs } from 'preact/hooks';
import { useLayoutEffect } from 'preact/hooks';

/** True from a frame callback until the task after that frame (see `beforePaint`). */
let inFrame = false;
/** The frame being prepared (its callbacks' timestamp) and when its first callback ran. */
let frameTime = -1;
let frameStart = 0;
/** How long a frame's callbacks may run requests at once (ms; measured, so throttled time). */
export const FRAME_BUDGET_MS = 40;

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function enterFrame(time: number): void {
  if (inFrame && time === frameTime) return;
  inFrame = true;
  frameTime = time;
  frameStart = now();
  // The frame's own work (its callbacks, the microtasks they queue) runs before any task.
  setTimeout(() => {
    inFrame = false;
  }, 0);
}

/** True while a frame's `beforePaint` callbacks (and the microtasks they queue) run. */
export function inBeforePaintFrame(): boolean {
  return inFrame;
}

/** How a frame's callbacks run (renderTasks.ts: a render they ask for lands in that frame). */
let frameWrap: ((fn: () => void) => void) | null = null;

/** Set (or clear, with null) the wrapper every `beforePaint` callback runs through. */
export function setFrameWrap(wrap: ((fn: () => void) => void) | null): void {
  frameWrap = wrap;
}

const runInFrame = (fn: () => void): void => {
  if (frameWrap) frameWrap(fn);
  else fn();
};

/**
 * Runs `fn` before the next paint, in that frame's animation callbacks (at once inside one, or
 * where frames aren't available). With `canWait`, at once inside one only while the frame is
 * within its budget. Returns a function that cancels it if it hasn't run.
 */
export function beforePaint(fn: () => void, canWait = false): () => void {
  if (typeof requestAnimationFrame !== 'function') {
    fn();
    return () => {};
  }
  if (inFrame && (!canWait || now() - frameStart < FRAME_BUDGET_MS)) {
    runInFrame(fn);
    return () => {};
  }
  const id = requestAnimationFrame((time) => {
    enterFrame(time);
    runInFrame(fn);
  });
  return () => cancelAnimationFrame(id);
}

/** A layout effect whose body runs before the next paint (see `beforePaint`). */
export function useBeforePaint(fn: () => void | (() => void), deps: Inputs): void {
  useLayoutEffect(() => {
    let cleanup: void | (() => void);
    const cancel = beforePaint(() => {
      cleanup = fn();
    });
    return () => {
      cancel();
      if (typeof cleanup === 'function') cleanup();
    };
  }, deps);
}
