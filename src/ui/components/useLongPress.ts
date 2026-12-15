import { useEffect, useRef } from 'preact/hooks';
import { buzz, isHapticSwitchEvent } from '../feel/haptics';

export interface LongPressOptions {
  /** Hold duration before the long press fires. Default 450ms. */
  ms?: number;
  /** Pointer movement (px) that cancels the press (scrolling). Default 10. */
  moveTolerance?: number;
  /** Normal tap handler. Not called for a tap that turned into a long press. */
  onClick?: (e: MouseEvent) => void;
}

export interface LongPressHandlers {
  onPointerDown: (e: PointerEvent) => void;
  onPointerMove: (e: PointerEvent) => void;
  onPointerUp: (e: PointerEvent) => void;
  onPointerCancel: (e: PointerEvent) => void;
  onPointerLeave: (e: PointerEvent) => void;
  onClick: (e: MouseEvent) => void;
  onContextMenu: (e: MouseEvent) => void;
}

/**
 * Press-and-hold detection that keeps normal taps working. Spread the returned
 * handlers on an element:
 *
 *   const lp = useLongPress(() => showCardDetail(def), { onClick: select });
 *   <div {...lp}>…</div>
 *
 * - Fires `onLongPress` after `ms` (450) of holding still; moving more than
 *   `moveTolerance` px (e.g. scrolling) cancels it.
 * - The click that follows a long press is swallowed, so `onClick` only runs for
 *   real taps. The browser context menu is suppressed while long-press is active;
 *   with a mouse, right-click triggers the long press instead.
 * - Pass `null`/`undefined` as onLongPress to disable it (taps still work).
 */
export function useLongPress(
  onLongPress: ((e: PointerEvent) => void) | null | undefined,
  options: LongPressOptions = {},
): LongPressHandlers {
  const { ms = 450, moveTolerance = 10 } = options;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const pointerType = useRef('');
  const cbRef = useRef(onLongPress);
  cbRef.current = onLongPress;
  const clickRef = useRef(options.onClick);
  clickRef.current = options.onClick;

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    start.current = null;
  };

  useEffect(() => clear, []);

  /**
   * After a long press the browser still sends a click on release — and with touch
   * it goes to whatever is under the finger *now* (e.g. the backdrop of the sheet
   * the long press just opened). Swallow that one click, wherever it lands.
   */
  const swallowNextClick = () => {
    if (typeof document === 'undefined') return;
    const onClick = (ev: Event) => {
      // The haptic switch's own synthetic click is not the release click.
      if (isHapticSwitchEvent(ev)) return;
      ev.preventDefault();
      ev.stopPropagation();
      done();
    };
    const done = () => {
      document.removeEventListener('click', onClick, true);
      clearTimeout(t);
    };
    const t = setTimeout(done, 900);
    document.addEventListener('click', onClick, true);
  };

  return {
    onPointerDown: (e: PointerEvent) => {
      fired.current = false;
      pointerType.current = e.pointerType;
      clear();
      if (!cbRef.current) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      start.current = { x: e.clientX, y: e.clientY };
      timer.current = setTimeout(() => {
        timer.current = null;
        start.current = null;
        fired.current = true;
        // A light pattern (6.11). On iOS the tick needs a gesture, which a held
        // press is not, so only Android feels this one.
        buzz('light');
        swallowNextClick();
        cbRef.current?.(e);
      }, ms);
    },
    onPointerMove: (e: PointerEvent) => {
      const s = start.current;
      if (!s) return;
      if (Math.abs(e.clientX - s.x) > moveTolerance || Math.abs(e.clientY - s.y) > moveTolerance) clear();
    },
    onPointerUp: () => clear(),
    onPointerCancel: () => clear(),
    onPointerLeave: () => clear(),
    onClick: (e: MouseEvent) => {
      if (fired.current) {
        fired.current = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      clickRef.current?.(e);
    },
    onContextMenu: (e: MouseEvent) => {
      if (!cbRef.current) return;
      e.preventDefault();
      // Desktop: right-click opens the same details as a long press.
      if (pointerType.current === 'mouse' && !fired.current) {
        clear();
        cbRef.current(e as PointerEvent);
      }
    },
  };
}
