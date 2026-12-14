/**
 * Drag a link from one thing on the board to another (P4-PROD-07): drag-to-join a Thicket (5.6:
 * one of your spirits onto an attacker) and drag from the Bud chip onto a glowing target to
 * re-aim (5.4c). Both are second ways to do what two taps already do, so they share one small
 * gesture: press on a source, move 10 px (the long press's own cancel distance), and a line
 * follows the finger; the target under it lights (`is-drop-hover`); letting go on a target
 * links them, anywhere else does nothing. The click that follows a drag is swallowed, so it
 * never reads as a tap; the hidden haptic switch's clicks go through (6.11: a link made on
 * release still ticks on iPhone, inside the gesture).
 *
 * Everything runs on pointer events and direct DOM writes: a drag re-renders nothing.
 */
import { useEffect, useRef } from 'preact/hooks';
import { isHapticSwitchEvent } from '../feel/haptics';

/** Movement that turns a press into a drag (px): the long press's cancel distance. */
export const LINK_START_PX = 10;

export interface DragLinkSpec {
  /** The key of the drag source at (or around) an element, or null. */
  source: (el: Element) => string | null;
  /** The drop target for `source` at (or around) an element, or null. */
  target: (el: Element, source: string) => { key: string; el: HTMLElement } | null;
  /** Let go on a target. Runs inside the pointerup (a user gesture). */
  onLink: (source: string, target: string) => void;
}

interface Drag {
  id: number;
  src: string;
  x0: number;
  y0: number;
  on: boolean;
  line: HTMLElement | null;
  hot: HTMLElement | null;
  key: string | null;
}

/** Swallow the click a finished drag leaves behind (it would read as a tap where the finger lifted). */
function swallowNextClick(x: number, y: number): void {
  // Only the drag's own click: at the release point, before any new press. A tap that comes
  // soon after (the next card, the next tile) is a tap of its own.
  const done = () => {
    window.removeEventListener('click', stop, true);
    window.removeEventListener('pointerdown', done, true);
    clearTimeout(timer);
  };
  const stop = (e: MouseEvent) => {
    if (isHapticSwitchEvent(e)) return;
    if (Math.hypot(e.clientX - x, e.clientY - y) < 8) {
      e.stopPropagation();
      e.preventDefault();
    }
    done();
  };
  window.addEventListener('click', stop, true);
  window.addEventListener('pointerdown', done, true);
  const timer = setTimeout(done, 400);
}

/** Lines dragged from a source to a target inside `root` while `spec` is set (null: off). */
export function useDragLink(root: { current: HTMLElement | null }, spec: DragLinkSpec | null): void {
  const live = useRef(spec);
  live.current = spec;
  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    let drag: Drag | null = null;
    const end = () => {
      if (!drag) return;
      drag.line?.remove();
      drag.hot?.classList.remove('is-drop-hover');
      drag = null;
    };
    const down = (e: PointerEvent) => {
      const s = live.current;
      if (!s || drag || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0) || !(e.target instanceof Element)) return;
      const src = s.source(e.target);
      if (src) drag = { id: e.pointerId, src, x0: e.clientX, y0: e.clientY, on: false, line: null, hot: null, key: null };
    };
    const move = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const s = live.current;
      if (!s) {
        end();
        return;
      }
      const dx = e.clientX - drag.x0;
      const dy = e.clientY - drag.y0;
      if (!drag.on) {
        if (Math.hypot(dx, dy) < LINK_START_PX) return;
        drag.on = true;
        const line = document.createElement('div');
        line.className = 'drag-link';
        line.setAttribute('aria-hidden', 'true');
        line.dataset.testid = 'drag-link';
        el.appendChild(line);
        drag.line = line;
      }
      if (drag.line) {
        drag.line.style.left = `${drag.x0}px`;
        drag.line.style.top = `${drag.y0}px`;
        drag.line.style.width = `${Math.hypot(dx, dy).toFixed(1)}px`;
        drag.line.style.rotate = `${Math.atan2(dy, dx).toFixed(4)}rad`;
      }
      const under = document.elementFromPoint(e.clientX, e.clientY);
      const t = under ? s.target(under, drag.src) : null;
      const hot = t?.el ?? null;
      if (hot !== drag.hot) {
        drag.hot?.classList.remove('is-drop-hover');
        hot?.classList.add('is-drop-hover');
        drag.hot = hot;
      }
      drag.key = t?.key ?? null;
      if (e.cancelable) e.preventDefault();
    };
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag;
      end();
      if (!d.on) return;
      const s = live.current;
      if (s && d.key) s.onLink(d.src, d.key);
      swallowNextClick(e.clientX, e.clientY);
    };
    const cancel = (e: PointerEvent) => {
      if (drag && e.pointerId === drag.id) end();
    };
    el.addEventListener('pointerdown', down, true);
    window.addEventListener('pointermove', move, { capture: true, passive: false });
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', cancel, true);
    return () => {
      el.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', cancel, true);
      end();
    };
  }, []);
}
