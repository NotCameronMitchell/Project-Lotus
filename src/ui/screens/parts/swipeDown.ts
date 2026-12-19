/**
 * Swipe down to close (plan FC-25), for the deck overlay: a drag down on its grip or header
 * moves the overlay with the finger; a long enough drag, or a quick flick, closes it, and a
 * short one springs back. The thresholds match the bottom sheet's (components/Sheet.tsx).
 */
import { useRef } from 'preact/hooks';

export const SWIPE_CLOSE = {
  /** A drag this far (px) closes, however slow. */
  far: 80,
  /** A flick closes from this far (px)... */
  flick: 24,
  /** ...when it moves at least this fast (px per ms). */
  speed: 0.6,
} as const;

/** Whether a drag of `dy` px down over `ms` closes. */
export function swipeCloses(dy: number, ms: number): boolean {
  if (dy > SWIPE_CLOSE.far) return true;
  return dy > SWIPE_CLOSE.flick && dy / Math.max(1, ms) > SWIPE_CLOSE.speed;
}

export interface SwipeHandlers {
  onPointerDown: (e: PointerEvent) => void;
  onPointerMove: (e: PointerEvent) => void;
  onPointerUp: (e: PointerEvent) => void;
  onPointerCancel: () => void;
}

/**
 * Pointer handlers for a drag zone. `panel` gives the element that moves with the finger.
 * A press that starts on a button stays a tap.
 */
export function useSwipeDown(onClose: () => void, panel: () => HTMLElement | null): SwipeHandlers {
  const drag = useRef<{ id: number; y: number; t: number; dy: number } | null>(null);
  const setOffset = (dy: number, animate: boolean) => {
    const el = panel();
    if (!el) return;
    // The entry animation's fill would override an inline transform.
    el.style.animation = 'none';
    el.style.transition = animate ? 'transform 160ms ease-out' : 'none';
    el.style.transform = dy > 0 ? `translateY(${dy}px)` : '';
  };
  return {
    onPointerDown: (e) => {
      if ((e.target as HTMLElement | null)?.closest('button')) return;
      drag.current = { id: e.pointerId, y: e.clientY, t: e.timeStamp, dy: 0 };
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    },
    onPointerMove: (e) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      d.dy = Math.max(0, e.clientY - d.y);
      setOffset(d.dy, false);
    },
    onPointerUp: (e) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      drag.current = null;
      if (swipeCloses(d.dy, e.timeStamp - d.t)) {
        setOffset(0, false);
        onClose();
      } else {
        setOffset(0, true);
      }
    },
    onPointerCancel: () => {
      drag.current = null;
      setOffset(0, true);
    },
  };
}
