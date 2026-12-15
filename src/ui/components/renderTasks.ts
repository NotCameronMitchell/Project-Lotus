/**
 * PF-01: while the duel is up, Preact's re-renders run in a task of their own.
 *
 * Preact renders a state change in a microtask, so the board's re-render ran inside the task
 * that changed the state: a tap's handler, then the render, then (input is dispatched at the
 * start of a frame) that frame's style, layout and paint, one task of 100–150 ms at 4× throttle.
 * With renders posted as their own task, the tap's task ends after its handler, the render runs
 * next, and the frame after it lays out and paints: three tasks, none long enough to stutter.
 *
 * A render requested inside a frame's `beforePaint` callbacks (a fit step, the hand fan, a tile
 * name) still runs in that frame's microtasks, so nothing is painted unmeasured. An input event
 * made after a render was asked for runs that render first (a capture listener on the window,
 * ahead of every handler), so no new tap, drag or key is handled against a stale board. A render
 * asked for by a handler of the same input (a drop's `pointerup`, then its `touchend`) keeps its
 * own task: the input's time (`event.timeStamp`) is earlier than the request.
 *
 * Preact asks for one render per batch, so a state change made inside a frame while a posted
 * batch waits would join that batch and render after the paint. While installed, state changes
 * are counted (`setState`/`forceUpdate`); a `beforePaint` callback (or `renderInThisFrame`, for
 * a ResizeObserver) that made one renders the waiting batch in its frame, before the paint.
 *
 * A tapped button keeps the focus (Chrome focuses it on the tap), and removing the focused
 * element makes the browser bring style and layout up to date on the spot: in a render task
 * that has just rewritten the board (Play's preview closing on a cast, To blows giving way to
 * the damage), that is the whole board's style and layout inside the render, 30–50 ms at 4×,
 * and the frame lays out again. So while installed, a click made with a pointer lets go of the
 * focus before its handlers run, while the page is still clean (`releasePointerFocus`); a
 * keyboard click (`detail` 0) keeps it, and so does a text field.
 */
import { Component, options } from 'preact';
import { inBeforePaintFrame, setFrameWrap } from './beforePaint';

type Debounce = NonNullable<typeof options.debounceRendering>;

/** Callbacks waiting for the render task (Preact posts one per batch). */
const pending: (() => void)[] = [];
/** When the first waiting render was asked for (performance.now(), the clock of event.timeStamp). */
let pendingSince = 0;
let channel: MessageChannel | null = null;

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function runPending(): void {
  const list = pending.splice(0);
  for (const cb of list) cb();
}

/** State changes (setState / forceUpdate) made while installed: a render was asked for. */
let asked = 0;
type Proto = { setState: (...args: unknown[]) => void; forceUpdate: (...args: unknown[]) => void };
let plain: Proto | null = null;

function countRequests(on: boolean): void {
  const proto = Component.prototype as unknown as Proto;
  if (on && !plain) {
    plain = { setState: proto.setState, forceUpdate: proto.forceUpdate };
    const { setState, forceUpdate } = plain;
    proto.setState = function (this: unknown, ...args: unknown[]) {
      asked++;
      return setState.apply(this, args);
    };
    proto.forceUpdate = function (this: unknown, ...args: unknown[]) {
      asked++;
      return forceUpdate.apply(this, args);
    };
  } else if (!on && plain) {
    proto.setState = plain.setState;
    proto.forceUpdate = plain.forceUpdate;
    plain = null;
  }
}

/**
 * Run `fn`, a callback of the frame being prepared (a `beforePaint` callback, a ResizeObserver's):
 * a render it asks for lands in this frame, before its paint, even if a posted batch was waiting.
 */
export function renderInThisFrame(fn: () => void): void {
  const mark = asked;
  fn();
  if (asked !== mark && pending.length) void Promise.resolve().then(runPending);
}

/**
 * An input event is about to be handled: run a waiting render first if it was asked for before
 * the input was made (without an event, whenever one waits).
 */
export function flushRenders(e?: Event): void {
  if (!pending.length) return;
  if (e && typeof e.timeStamp === 'number' && e.timeStamp > 0 && e.timeStamp <= pendingSince) return;
  runPending();
}

/** A click made with a pointer (not the keyboard) lets go of the focus before its handlers run. */
export function releasePointerFocus(e: Event): void {
  if (!(e as MouseEvent).detail || typeof document === 'undefined') return;
  const el = document.activeElement as HTMLElement | null;
  if (!el || el === document.body || typeof el.blur !== 'function' || el.isContentEditable) return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
  el.blur();
}

/** The input events that run a waiting render before any handler sees them. */
export const FLUSH_EVENTS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'touchstart', 'touchend', 'click', 'keydown', 'contextmenu'] as const;

function listen(on: boolean): void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  // The focus goes first, so a waiting render that the click flushes no longer holds it.
  if (on) window.addEventListener('click', releasePointerFocus, { capture: true, passive: true });
  else window.removeEventListener('click', releasePointerFocus, { capture: true });
  for (const type of FLUSH_EVENTS) {
    if (on) window.addEventListener(type, flushRenders, { capture: true, passive: true });
    else window.removeEventListener(type, flushRenders, { capture: true });
  }
}

function post(): void {
  if (typeof MessageChannel === 'function') {
    if (!channel) {
      channel = new MessageChannel();
      channel.port1.onmessage = runPending;
    }
    channel.port2.postMessage(null);
  } else {
    setTimeout(runPending, 0);
  }
}

/** Preact's `debounceRendering` while installed: a task of its own, or this frame inside one. */
export const renderInOwnTask: Debounce = (cb) => {
  if (inBeforePaintFrame()) {
    void Promise.resolve().then(cb);
    return;
  }
  pending.push(cb);
  if (pending.length === 1) {
    pendingSince = now();
    post();
  }
};

let installs = 0;
let before: typeof options.debounceRendering;

/**
 * Install `renderInOwnTask` (counted: nested installs keep it until the last one leaves).
 *
 * A debounce already in place (the app's navigation gate, AF-11) still sees every render: the
 * render's own task hands the flush to it, which runs it in that task's microtasks or holds it.
 * So a view transition leaving the duel captures the board before the next screen renders.
 */
export function installRenderTasks(): () => void {
  if (installs++ === 0) {
    before = options.debounceRendering;
    const outer = before;
    options.debounceRendering = outer ? (cb) => renderInOwnTask(() => outer(cb)) : renderInOwnTask;
    listen(true);
    countRequests(true);
    setFrameWrap(renderInThisFrame);
  }
  let done = false;
  return () => {
    if (done) return;
    done = true;
    // Anything still waiting keeps its posted task.
    if (--installs === 0) {
      options.debounceRendering = before;
      before = undefined;
      listen(false);
      countRequests(false);
      setFrameWrap(null);
    }
  };
}

/** Whether renders currently run in their own task (for the dev hooks and tests). */
export function renderTasksInstalled(): boolean {
  return installs > 0;
}
