/**
 * PF-01: layout reads moved out of the task that changed the state.
 *
 * A measurement in a layout effect forces the browser to lay the page out inside the task that
 * committed the change (the tap, the drop, the driver's timer), adding the whole board's layout
 * to that task. Run in the next frame's animation callbacks instead, the same read uses the
 * layout that frame does anyway, and it still lands before that frame paints: nothing is shown
 * unmeasured. Work it causes (a re-render, an animation) also lands in that frame: while a frame
 * is being prepared, later requests run at once rather than a frame late.
 */
import type { Inputs } from 'preact/hooks';
import { useLayoutEffect } from 'preact/hooks';

/** True from a frame callback until the task after that frame (see `beforePaint`). */
let inFrame = false;

function enterFrame(): void {
  if (inFrame) return;
  inFrame = true;
  // The frame's own work (its callbacks, the microtasks they queue) runs before any task.
  setTimeout(() => {
    inFrame = false;
  }, 0);
}

/**
 * Runs `fn` before the next paint, in that frame's animation callbacks (at once inside one, or
 * where frames aren't available). Returns a function that cancels it if it hasn't run.
 */
export function beforePaint(fn: () => void): () => void {
  if (inFrame || typeof requestAnimationFrame !== 'function') {
    fn();
    return () => {};
  }
  const id = requestAnimationFrame(() => {
    enterFrame();
    fn();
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
