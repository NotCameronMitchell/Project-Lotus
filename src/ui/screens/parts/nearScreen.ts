/**
 * Mount heavy children only near the screen, a few per frame (plan PF-02): the
 * Herbarium keeps a light slot for every card (its count and size are right
 * from the first frame) and draws a card's face only once the slot scrolls
 * within NEAR_MARGIN_PX of its scroll box. Faces that come into range together
 * are drawn a few per frame (as many as fit FACE_BUDGET_MS on this device), so
 * no single task draws a screenful.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { RefObject } from 'preact';

/** How far beyond the scroll box (above and below) a slot counts as near. */
export const NEAR_MARGIN_PX = 600;
/** Time a frame spends drawing faces, aimed at (script, render and forced layout). */
export const FACE_BUDGET_MS = 12;
/** Most faces drawn in one frame. */
export const MAX_FACES_PER_FRAME = 6;
/** Slots a list renders at once, then per frame after that (useProgressiveCount). */
export const FIRST_SLOTS = 18;
export const SLOTS_PER_FRAME = 36;

type Frame = (cb: () => void) => void;

/**
 * Work spread over animation frames, in two lanes: faces first, and only in a
 * frame with no face to draw, one background job (more slots). So a frame does
 * one of the two, never both.
 *
 * Faces per frame adapt to the device: the first frame draws one (it pays the
 * one-off costs), then each batch is sized from how long the last one took
 * (its script, render and the layout it forced, measured to the end of its
 * microtasks), aiming at FACE_BUDGET_MS, between 1 and MAX_FACES_PER_FRAME.
 */
export class FrameWork {
  private faces: Array<() => void> = [];
  private background: Array<() => void> = [];
  private scheduled = false;
  private perFrame = 1;

  constructor(
    private readonly frame: Frame,
    private readonly now: () => number = () => performance.now(),
    private readonly budgetMs = FACE_BUDGET_MS,
    private readonly maxPerFrame = MAX_FACES_PER_FRAME,
  ) {}

  /** Queue a face; returns a cancel function (a no-op once it ran). */
  addFace(run: () => void): () => void {
    return this.add(this.faces, run);
  }

  /** Queue a background job for a frame with no face to draw; returns a cancel function. */
  addBackground(run: () => void): () => void {
    return this.add(this.background, run);
  }

  get pending(): number {
    return this.faces.length + this.background.length;
  }

  /** Faces the next frame draws. */
  get facesPerFrame(): number {
    return this.perFrame;
  }

  /** Size the next batch from the last one: `n` faces took `ms`. */
  adapt(n: number, ms: number): void {
    const each = Math.max(0.1, ms / Math.max(1, n));
    this.perFrame = Math.max(1, Math.min(this.maxPerFrame, Math.floor(this.budgetMs / each)));
  }

  private add(lane: Array<() => void>, run: () => void): () => void {
    lane.push(run);
    this.schedule();
    return () => {
      const i = lane.indexOf(run);
      if (i >= 0) lane.splice(i, 1);
    };
  }

  private schedule(): void {
    if (this.scheduled || this.pending === 0) return;
    this.scheduled = true;
    this.frame(() => this.pump());
  }

  private pump(): void {
    this.scheduled = false;
    if (this.faces.length) {
      const batch = this.faces.splice(0, this.perFrame);
      const t0 = this.now();
      for (const run of batch) run();
      // The batch renders in a microtask queued by its first setState: this one runs after it.
      void Promise.resolve().then(() => this.adapt(batch.length, this.now() - t0));
    } else {
      this.background.shift()?.();
    }
    this.schedule();
  }
}

const defaultFrame: Frame = (cb) => {
  if (typeof requestAnimationFrame === 'function' && typeof document !== 'undefined' && document.visibilityState !== 'hidden') {
    requestAnimationFrame(() => cb());
  } else {
    setTimeout(cb, 16);
  }
};

const work = new FrameWork(defaultFrame);

type NearCallback = () => void;

/** One IntersectionObserver per scroll box, shared by its slots. */
const observers = new Map<Element | null, { io: IntersectionObserver; watch: Map<Element, NearCallback> }>();

function observerFor(root: Element | null) {
  const known = observers.get(root);
  if (known) return known;
  const watch = new Map<Element, NearCallback>();
  const io = new IntersectionObserver(
    (records) => {
      for (const r of records) {
        if (!r.isIntersecting) continue;
        const cb = watch.get(r.target);
        if (!cb) continue;
        watch.delete(r.target);
        io.unobserve(r.target);
        cb();
      }
      if (watch.size === 0 && observers.get(root)?.io === io) {
        io.disconnect();
        observers.delete(root);
      }
    },
    { root, rootMargin: `${NEAR_MARGIN_PX}px 0px` },
  );
  const entry = { io, watch };
  observers.set(root, entry);
  return entry;
}

function watchNear(el: Element, onNear: NearCallback): () => void {
  if (typeof IntersectionObserver === 'undefined') {
    onNear();
    return () => undefined;
  }
  const root = el.closest('.screen-body');
  const entry = observerFor(root);
  entry.watch.set(el, onNear);
  entry.io.observe(el);
  return () => {
    if (entry.watch.delete(el)) entry.io.unobserve(el);
    if (entry.watch.size === 0) {
      entry.io.disconnect();
      observers.delete(root);
    }
  };
}

/**
 * A ref for a slot, and whether its heavy content may mount: false until the
 * slot nears the screen and its turn in the frame queue comes; then true for
 * good (a face that was drawn stays, so scrolling back costs nothing).
 */
export function useMountWhenNear<T extends Element>(): [RefObject<T>, boolean] {
  const ref = useRef<T>(null);
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (ready || !el) return undefined;
    let cancelMount: (() => void) | null = null;
    const stopWatch = watchNear(el, () => {
      cancelMount = work.addFace(() => setReady(true));
    });
    return () => {
      stopWatch();
      cancelMount?.();
    };
  }, [ready]);
  return [ref, ready];
}

/** The count a progressive list shows after `frames` frames (pure, for the tests). */
export function progressiveCount(total: number, frames: number, first = FIRST_SLOTS, step = SLOTS_PER_FRAME): number {
  return Math.min(total, first + Math.max(0, frames) * step);
}

/**
 * How many of `total` items to render: FIRST_SLOTS now, then SLOTS_PER_FRAME more
 * per frame that draws no face, until all are in. Starts over when any of `deps`
 * changes (a new filter).
 */
export function useProgressiveCount(total: number, deps: readonly unknown[]): number {
  const [frames, setFrames] = useState(0);
  const seen = useRef(deps);
  const changed = deps.length !== seen.current.length || deps.some((d, i) => d !== seen.current[i]);
  if (changed) seen.current = deps;
  const shownFrames = changed ? 0 : frames;
  if (changed && frames !== 0) setFrames(0);
  const count = progressiveCount(total, shownFrames);
  const more = count < total;
  useEffect(() => {
    if (!more) return undefined;
    return work.addBackground(() => setFrames((f) => f + 1));
  }, [more, shownFrames]);
  return count;
}

/**
 * How many of `total` items to render: `first` now (0: none until the next frame), then `step`
 * more per frame that draws no face, until all are in (the Almanac's sections, P10-PROD-04).
 * `first` may grow (a new target).
 */
export function useProgressive(total: number, first: number, step: number): number {
  const [frames, setFrames] = useState(0);
  const count = progressiveCount(total, frames, Math.max(0, first), step);
  const more = count < total;
  useEffect(() => {
    if (!more) return undefined;
    return work.addBackground(() => setFrames((f) => f + 1));
  }, [more, frames]);
  return count;
}
