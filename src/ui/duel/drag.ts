/**
 * Drag-to-play from the hand, with Pointer Events.
 *
 * Press a hand card and move it up (mostly upward, past a small threshold) to
 * pick it up: a ghost of the card follows the finger and the board shows where
 * it can go. Mostly sideways movement is the thumb-peek (LR-02): the card under
 * the thumb is enlarged while it slides along the fan, and pushing up from there
 * picks that card up. Only a hand too big to fan (it scrolls, `handFan`) leaves
 * sideways movement to the browser (`touch-action: pan-x`), so it still scrolls.
 * Taps (select + Play) and long-press (details) keep working: they never
 * cross the threshold.
 *
 * Moves only update a `transform` on the ghost, once per animation frame; drop
 * zones are measured once when the card is picked up, so a move never reads
 * layout. React state changes only when the card is picked up, when the zone
 * under the finger changes, and when it is released.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { buzz, buzzFor, isHapticSwitchEvent } from '../feel/haptics';
import { duelCue } from './cues';
import { peekSlotAt } from './handFan';
import type { PeekSlot } from './handFan';

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface DragZones {
  /** Viewport y of the hand's top edge: releasing below it puts the card back. */
  handTop: number;
  /**
   * Viewport y of the bottom of the play area (your field; for a shrine, your
   * shrine row). Releasing between it and the hand (over your bar or shrine row)
   * puts the card back too, unless it is over a target. Omitted: handTop.
   */
  boardBottom?: number;
  /** Valid targets of a targeted card: refKey + viewport rect (already padded). */
  targets: Array<{ key: string; rect: Rect }>;
}

export type DragHover = { kind: 'hand' } | { kind: 'board' } | { kind: 'target'; key: string };

export interface DragView {
  uid: string;
  defId: string;
  /** Hand card width in px (the ghost draws the same face, lifted). */
  width: number;
  /** Where the ghost starts (viewport center of the hand card). */
  x0: number;
  y0: number;
  hover: DragHover;
  /** 'drag' while held; then 'land' (it was played) or 'back' (snaps back) while it animates out. */
  phase: 'drag' | 'land' | 'back';
}

export interface DropBurst {
  id: number;
  x: number;
  y: number;
  defId: string;
}

export interface DropResult {
  /** 'played': it left the hand (landing animation); 'back': it returns to its hand slot. */
  kind: 'played' | 'back';
  /** Viewport point the played card flies to before it lands (default: where it was released). */
  to?: { x: number; y: number };
  /** 'back' because the card can't be played there (6.11: invalid drop → warning). */
  invalid?: boolean;
}

export interface HandDragConfig {
  /** May a card be picked up now? */
  canStart: (uid: string) => boolean;
  /** Measure the drop zones when a card is picked up. */
  measure: (uid: string) => DragZones;
  /** A card was picked up. */
  onStart?: (uid: string) => void;
  /** The card was released over `hover`: act, and say what happened (for the animation). */
  onDrop: (uid: string, hover: DragHover) => DropResult;
  /** Animation speed factor (1 normal, 0.5 fast, ~0.2 reduced motion). */
  speed: number;
  /**
   * LR-02: may a sideways slide peek now (the fan fits, nothing else is going on)? Without it,
   * a sideways move is left to the browser (scrolling).
   */
  canPeek?: () => boolean;
  /** LR-02: the hand cards' places when a slide starts (measured once per slide). */
  measurePeek?: () => PeekSlot[];
}

/** LR-02: the card a sliding thumb is on (with its strip's right edge, viewport px). */
export interface HandPeek {
  uid: string;
  defId: string;
  left: number;
  right: number;
  /** The card's top edge (the peek stands above it). */
  top: number;
  /** Where the next card starts (the strip ends there); `right` for the last card. */
  stripRight: number;
}

export interface HandDrag {
  /** Current drag (null when none), for rendering the ghost and the drop zones. */
  view: DragView | null;
  /** Landing bursts to draw (each removes itself). */
  bursts: DropBurst[];
  /** LR-02: the card enlarged under a sliding thumb (null when none). */
  peek: HandPeek | null;
  /** Attach to the ghost's outer element (its transform is written directly). */
  ghostRef: { current: HTMLDivElement | null };
  /** Pointer-down handler for a hand card slot. */
  onPointerDown: (e: PointerEvent, uid: string, defId: string) => void;
  /** Cancel a drag in progress (snaps back). Safe to call any time. */
  cancel: () => void;
  /** True while a card is held (also during its pick-up threshold: false). */
  isDragging: () => boolean;
  /**
   * AF-06: a card played by tapping flies from its hand slot (`from`, measured before it
   * left the hand) to `to` (its target, the shrine row or the Bud) with the drag landing.
   */
  fly: (uid: string, defId: string, from: Rect, to: { x: number; y: number } | null) => void;
}

/** Movement (px) before a press becomes a drag (upward) or is left to scrolling (sideways). */
export const DRAG_THRESHOLD = 10;
/** A press that held still this long has opened the details (long press): no drag. */
const LONG_PRESS_MS = 430;
/** LR-02: rising this far (px) from the lowest point of a peek picks the peeked card up. */
export const PEEK_LIFT = 28;

interface Controller {
  onPointerDown: (e: PointerEvent, uid: string, defId: string) => void;
  cancel: () => void;
  drop: () => void;
  fly: HandDrag['fly'];
}

interface Gesture {
  pointerId: number;
  pointerType: string;
  uid: string;
  defId: string;
  el: HTMLElement;
  t0: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  /** Largest distance moved before the long-press time. */
  earlyMax: number;
  dragging: boolean;
  zones: DragZones | null;
  w: number;
  h: number;
  /** Ghost center minus pointer. */
  offX: number;
  offY: number;
  tilt: number;
  lastX: number;
  hover: DragHover;
  raf: number;
  /** LR-02: the press slid sideways: the thumb-peek runs (`slots` measured when it began). */
  peeking: boolean;
  slots: PeekSlot[];
  /** The lowest point (largest y) of the peek so far. */
  peekLow: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** LR-02: the peek for a slot, with the end of its visible strip. */
export function peekOf(slots: readonly PeekSlot[], slot: PeekSlot): HandPeek {
  const next = slots.filter((s) => s.left > slot.left).reduce((m, s) => Math.min(m, s.left), Infinity);
  return { uid: slot.uid, defId: slot.defId, left: slot.left, right: slot.right, top: slot.top, stripRight: Math.min(slot.right, next) };
}

/**
 * After a thumb-peek the browser may still click (a mouse released over a card): swallow that
 * one click if it lands in the hand, so a peek never also selects a card.
 */
function swallowHandClick(): void {
  if (typeof document === 'undefined') return;
  const onClick = (ev: MouseEvent) => {
    if (isHapticSwitchEvent(ev)) return;
    const t = ev.target;
    if (t instanceof Element && t.closest('[data-testid="hand"]')) {
      ev.preventDefault();
      ev.stopPropagation();
    }
    done();
  };
  const done = () => {
    document.removeEventListener('click', onClick, true);
    clearTimeout(timer);
  };
  const timer = setTimeout(done, 250);
  document.addEventListener('click', onClick, true);
}

function sameHover(a: DragHover, b: DragHover): boolean {
  return a.kind === b.kind && (a.kind !== 'target' || (b.kind === 'target' && a.key === b.key));
}

/** Which zone a viewport point is over. */
export function hitZone(z: DragZones, x: number, y: number): DragHover {
  if (y >= z.handTop) return { kind: 'hand' };
  for (const t of z.targets) {
    if (x >= t.rect.left && x <= t.rect.right && y >= t.rect.top && y <= t.rect.bottom) return { kind: 'target', key: t.key };
  }
  // The band just above the hand (your bar, shrine and talisman rows) is not the
  // board: a card lifted only a little and let go there goes back.
  if (z.boardBottom !== undefined && y > z.boardBottom) return { kind: 'hand' };
  return { kind: 'board' };
}

/**
 * After a mouse drag the browser still clicks: on the card it was picked up
 * from (pointer capture) or where the button went up. Swallow that one click,
 * and only that one: any other click (e.g. a quick tap on End turn) goes through.
 * Touch drags make no click, so this is mouse-only.
 */
function swallowDragClick(source: Element, x: number, y: number): void {
  if (typeof document === 'undefined') return;
  const onClick = (ev: MouseEvent) => {
    // The haptic switch's own synthetic click is not the drag's click.
    if (isHapticSwitchEvent(ev)) return;
    const t = ev.target;
    const fromDrag = (t instanceof Node && source.contains(t)) || Math.hypot(ev.clientX - x, ev.clientY - y) < 8;
    if (fromDrag) {
      ev.preventDefault();
      ev.stopPropagation();
    }
    done();
  };
  const done = () => {
    document.removeEventListener('click', onClick, true);
    clearTimeout(timer);
  };
  const timer = setTimeout(done, 250);
  document.addEventListener('click', onClick, true);
}

export function useHandDrag(cfg: HandDragConfig): HandDrag {
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;
  const [view, setViewState] = useState<DragView | null>(null);
  const [peek, setPeekState] = useState<HandPeek | null>(null);
  const [bursts, setBursts] = useState<DropBurst[]>([]);
  const viewRef = useRef<DragView | null>(null);
  const ghostRef = useRef<HTMLDivElement | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const burstId = useRef(1);
  const alive = useRef(true);

  // Handlers are created once: window listeners must be removed with the same functions.
  const ctl = useRef<Controller | null>(null);
  if (!ctl.current) {
    ctl.current = (() => {
      const setView = (v: DragView | null) => {
        viewRef.current = v;
        if (alive.current) setViewState(v);
      };

      const later = (fn: () => void, ms: number) => {
        const t = setTimeout(() => {
          timers.current.delete(t);
          fn();
        }, ms);
        timers.current.add(t);
      };

      const ms = (n: number) => Math.max(60, Math.round(n * cfgRef.current.speed));

      // ---- listeners -------------------------------------------------------------

      const detach = () => {
        window.removeEventListener('pointermove', onMove, true);
        window.removeEventListener('pointerup', onUp, true);
        window.removeEventListener('pointercancel', onCancel, true);
        window.removeEventListener('blur', onBlur);
      };

      const setPeek = (p: HandPeek | null) => {
        if (alive.current) setPeekState((cur) => (cur === p || (cur && p && cur.uid === p.uid && cur.left === p.left) ? cur : p));
      };

      /** Forget the gesture (no animation). */
      const drop = () => {
        const g = gesture.current;
        if (!g) return;
        if (g.peeking) {
          g.peeking = false;
          setPeek(null);
          swallowHandClick();
        }
        cancelAnimationFrame(g.raf);
        try {
          if (g.el.hasPointerCapture?.(g.pointerId)) g.el.releasePointerCapture(g.pointerId);
        } catch {
          /* already released */
        }
        g.el.classList.remove('is-grabbed');
        gesture.current = null;
        detach();
      };

      const place = (g: Gesture) => {
        const el = ghostRef.current;
        if (!el) return;
        const cx = g.x + g.offX;
        const cy = g.y + g.offY;
        el.style.transform = `translate3d(${(cx - g.w / 2).toFixed(1)}px, ${(cy - g.h / 2).toFixed(1)}px, 0) rotate(${g.tilt.toFixed(2)}deg)`;
        // FC-21: the label above the card keeps inside the screen (duel.css reads --gx).
        el.style.setProperty('--gx', `${Math.round(cx - g.w / 2)}px`);
      };

      const tick = () => {
        const g = gesture.current;
        if (!g || !g.dragging) return;
        // Lift the card above the finger (so the finger doesn't hide it), smoothly.
        const liftY = g.pointerType === 'mouse' ? -g.h * 0.18 : -g.h * 0.46;
        g.offX += (0 - g.offX) * 0.3;
        g.offY += (liftY - g.offY) * 0.3;
        // Tilt with the sideways speed, easing back to upright.
        const vx = g.x - g.lastX;
        g.lastX = g.x;
        g.tilt += (clamp(vx * 0.9, -14, 14) - g.tilt) * 0.22;
        place(g);
        if (g.zones) {
          const hover = hitZone(g.zones, g.x, g.y);
          if (!sameHover(hover, g.hover)) {
            g.hover = hover;
            const v = viewRef.current;
            if (v && v.uid === g.uid) setView({ ...v, hover });
          }
        }
        g.raf = requestAnimationFrame(tick);
      };

      const start = (g: Gesture) => {
        const rect = g.el.getBoundingClientRect();
        g.w = rect.width;
        g.h = rect.height;
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        g.offX = cx - g.x;
        g.offY = cy - g.y;
        g.lastX = g.x;
        g.dragging = true;
        try {
          g.zones = cfgRef.current.measure(g.uid);
        } catch (err) {
          console.error('[lotus] drop zones', err);
          g.zones = { handTop: rect.top, targets: [] };
        }
        g.hover = hitZone(g.zones, g.x, g.y);
        try {
          g.el.setPointerCapture(g.pointerId);
        } catch {
          /* not capturable (synthetic pointer): window listeners still see it */
        }
        // The held card shows the grabbing cursor (it holds the pointer's capture). PF-01: only that
        // card restyles; a rule on every element restyled the whole page as a drag began.
        g.el.classList.add('is-grabbed');
        // 6.10 `card.lift`, 6.11 lift → light.
        duelCue('card.lift');
        buzzFor('card.lift');
        cfgRef.current.onStart?.(g.uid);
        setView({ uid: g.uid, defId: g.defId, width: rect.width, x0: cx, y0: cy, hover: g.hover, phase: 'drag' });
        g.raf = requestAnimationFrame(tick);
      };

      /** Animate the ghost back into its hand slot, then clear. */
      const snapBack = (uid: string, w: number, h: number) => {
        const el = ghostRef.current;
        const v = viewRef.current;
        if (v) setView({ ...v, phase: 'back' });
        const slot = document.querySelector<HTMLElement>(`[data-testid="hand-card"][data-uid="${uid}"]`);
        const r = slot?.getBoundingClientRect();
        const dur = ms(230);
        if (el && r && typeof el.animate === 'function') {
          const to = `translate3d(${(r.left + r.width / 2 - w / 2).toFixed(1)}px, ${(r.top + r.height / 2 - h / 2).toFixed(1)}px, 0) rotate(0deg)`;
          try {
            el.animate([{ transform: el.style.transform }, { transform: to }], { duration: dur, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'forwards' });
          } catch {
            /* no WAAPI */
          }
        }
        later(() => {
          if (viewRef.current?.uid === uid && viewRef.current.phase === 'back') setView(null);
        }, dur + 20);
      };

      /** Landing: the ghost flies to `to` (or stays) and dissolves into a burst. */
      const land = (uid: string, defId: string, at: { x: number; y: number }, to: { x: number; y: number } | undefined, w: number, h: number) => {
        const el = ghostRef.current;
        const v = viewRef.current;
        if (v) setView({ ...v, phase: 'land' });
        const dur = ms(to ? 260 : 300);
        const end = to ?? at;
        if (el && typeof el.animate === 'function') {
          const base = (x: number, y: number) => `translate3d(${(x - w / 2).toFixed(1)}px, ${(y - h / 2).toFixed(1)}px, 0)`;
          const frames: Keyframe[] = to
            ? [
                { transform: el.style.transform, opacity: 1 },
                { transform: `${base(end.x, end.y)} rotate(0deg) scale(0.42)`, opacity: 0.15 },
              ]
            : [
                { transform: el.style.transform, opacity: 1 },
                { transform: `${base(at.x, at.y)} rotate(0deg) scale(1.16)`, opacity: 1, offset: 0.35 },
                { transform: `${base(at.x, at.y)} rotate(0deg) scale(0.5)`, opacity: 0 },
              ];
          try {
            el.animate(frames, { duration: dur, easing: to ? 'cubic-bezier(0.5, 0, 0.75, 0.2)' : 'ease-out', fill: 'forwards' });
          } catch {
            /* no WAAPI */
          }
        }
        later(
          () => {
            const id = burstId.current++;
            if (alive.current) setBursts((b) => [...b, { id, x: end.x, y: end.y, defId }]);
            later(() => {
              if (alive.current) setBursts((b) => b.filter((x) => x.id !== id));
            }, ms(720) + 40);
          },
          to ? Math.round(dur * 0.75) : Math.round(dur * 0.3),
        );
        later(() => {
          if (viewRef.current?.uid === uid && viewRef.current.phase === 'land') setView(null);
        }, dur + 20);
      };

      const release = (g: Gesture, played: boolean) => {
        if (!g.dragging) {
          drop();
          return;
        }
        if (g.zones) g.hover = hitZone(g.zones, g.x, g.y);
        const at = { x: g.x + g.offX, y: g.y + g.offY };
        place(g);
        const { uid, defId, w, h, hover } = g;
        drop();
        if (!played) {
          snapBack(uid, w, h);
          return;
        }
        let res: DropResult = { kind: 'back' };
        try {
          res = cfgRef.current.onDrop(uid, hover);
        } catch (err) {
          console.error('[lotus] drop failed', err);
        }
        if (res.kind === 'played') {
          // Inside the pointerup handler, so the iOS tick stays inside the gesture (6.11: land → medium).
          buzz('medium');
          duelCue('card.flick');
          land(uid, defId, at, res.to, w, h);
        } else {
          if (res.invalid) {
            duelCue('ui.invalid');
            buzzFor('card.invalid');
          }
          snapBack(uid, w, h);
        }
      };

      function onMove(e: PointerEvent) {
        const g = gesture.current;
        if (!g || e.pointerId !== g.pointerId) return;
        g.x = e.clientX;
        g.y = e.clientY;
        if (g.dragging) {
          if (e.cancelable) e.preventDefault();
          return;
        }
        if (g.peeking) {
          if (e.cancelable) e.preventDefault();
          movePeek(g);
          return;
        }
        const dx = g.x - g.startX;
        const dy = g.y - g.startY;
        const dist = Math.hypot(dx, dy);
        const elapsed = performance.now() - g.t0;
        if (elapsed <= LONG_PRESS_MS) g.earlyMax = Math.max(g.earlyMax, dist);
        if (dist < DRAG_THRESHOLD) return;
        // Held still long enough to open the details: that press is not a drag.
        if (elapsed > LONG_PRESS_MS && g.earlyMax < DRAG_THRESHOLD) {
          drop();
          return;
        }
        // Mostly upward: pick it up. Sideways: the thumb-peek (LR-02), or scrolling when the hand
        // is too big to fan. Anything else (downward): let go.
        if (-dy >= DRAG_THRESHOLD * 0.8 && -dy > Math.abs(dx) * 1.1) {
          if (!cfgRef.current.canStart(g.uid)) {
            drop();
            return;
          }
          start(g);
        } else if (Math.abs(dx) >= Math.abs(dy) && cfgRef.current.canPeek?.() && cfgRef.current.measurePeek) {
          if (e.cancelable) e.preventDefault();
          startPeek(g);
        } else drop();
      }

      /** LR-02: the press slid sideways: enlarge the card under the thumb. */
      function startPeek(g: Gesture) {
        try {
          g.slots = cfgRef.current.measurePeek?.() ?? [];
        } catch (err) {
          console.error('[lotus] hand peek', err);
          g.slots = [];
        }
        if (g.slots.length === 0) {
          drop();
          return;
        }
        g.peeking = true;
        g.peekLow = g.y;
        movePeek(g);
      }

      /** The thumb moved during a peek: follow it along the fan, or pick the card up when it rises. */
      function movePeek(g: Gesture) {
        g.peekLow = Math.max(g.peekLow, g.y);
        const slot = peekSlotAt(g.slots, g.x);
        if (!slot) return;
        if (g.peekLow - g.y >= PEEK_LIFT) {
          // Pushed up from the peek: pick up the card under the thumb (5.5's drag from there on).
          g.peeking = false;
          setPeek(null);
          const el = document.querySelector<HTMLElement>(`[data-testid="hand-card"][data-uid="${slot.uid}"]`);
          if (!el || !cfgRef.current.canStart(slot.uid)) {
            drop();
            return;
          }
          g.uid = slot.uid;
          g.defId = slot.defId;
          g.el = el;
          start(g);
          return;
        }
        setPeek(peekOf(g.slots, slot));
      }

      function onUp(e: PointerEvent) {
        const g = gesture.current;
        if (!g || e.pointerId !== g.pointerId) return;
        g.x = e.clientX;
        g.y = e.clientY;
        if (g.dragging && g.pointerType === 'mouse') swallowDragClick(g.el, e.clientX, e.clientY);
        release(g, true);
      }

      function onCancel(e: PointerEvent) {
        const g = gesture.current;
        if (!g || e.pointerId !== g.pointerId) return;
        release(g, false);
      }

      function onBlur() {
        const g = gesture.current;
        if (g) release(g, false);
      }

      /** Cut short the previous card's landing / snap-back animation (its bursts keep going). */
      const finishAnimation = () => {
        const el = ghostRef.current;
        try {
          if (el && typeof el.getAnimations === 'function') for (const a of el.getAnimations()) a.cancel();
        } catch {
          /* no WAAPI */
        }
        setView(null);
      };

      const onPointerDown = (e: PointerEvent, uid: string, defId: string) => {
        if (gesture.current) return;
        // A new press while the last card is still landing or snapping back: finish
        // that animation now instead of ignoring the press (fast play: shrine, then spirit).
        if (viewRef.current) {
          if (viewRef.current.phase === 'drag') return;
          finishAnimation();
        }
        if (!e.isPrimary) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        const el = e.currentTarget as HTMLElement | null;
        if (!el) return;
        gesture.current = {
          pointerId: e.pointerId,
          pointerType: e.pointerType || 'mouse',
          uid,
          defId,
          el,
          t0: performance.now(),
          startX: e.clientX,
          startY: e.clientY,
          x: e.clientX,
          y: e.clientY,
          earlyMax: 0,
          dragging: false,
          zones: null,
          w: 0,
          h: 0,
          offX: 0,
          offY: 0,
          tilt: 0,
          lastX: e.clientX,
          hover: { kind: 'hand' },
          raf: 0,
          peeking: false,
          slots: [],
          peekLow: 0,
        };
        window.addEventListener('pointermove', onMove, true);
        window.addEventListener('pointerup', onUp, true);
        window.addEventListener('pointercancel', onCancel, true);
        window.addEventListener('blur', onBlur);
      };

      const cancel = () => {
        const g = gesture.current;
        if (g) release(g, false);
      };

      const fly = (uid: string, defId: string, from: Rect, to: { x: number; y: number } | null) => {
        if (gesture.current?.dragging) return;
        if (viewRef.current) finishAnimation();
        const w = from.right - from.left;
        const h = from.bottom - from.top;
        const at = { x: from.left + w / 2, y: from.top + h / 2 };
        setView({ uid, defId, width: w, x0: at.x, y0: at.y, hover: { kind: 'board' }, phase: 'land' });
        // After the ghost has rendered at the slot.
        later(() => land(uid, defId, at, to ?? undefined, w, h), 0);
      };

      return { onPointerDown, cancel, drop, fly };
    })();
  }
  const { onPointerDown, cancel, drop, fly } = ctl.current;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      drop();
      for (const t of timers.current) clearTimeout(t);
      timers.current.clear();
    };
  }, []);

  return {
    view,
    peek,
    bursts,
    ghostRef,
    onPointerDown,
    cancel,
    isDragging: () => !!gesture.current?.dragging,
    fly,
  };
}

/**
 * Keep the browser from scrolling (or pulling to refresh) under a held card:
 * a non-passive touchmove listener on `el` that cancels moves while dragging.
 * Registered up front so the compositor knows to wait for it.
 */
export function useNoScrollWhileDragging(ref: { current: HTMLElement | null }, isDragging: () => boolean): void {
  const fn = useRef(isDragging);
  fn.current = isDragging;
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const onTouchMove = (e: TouchEvent) => {
      if (fn.current() && e.cancelable) e.preventDefault();
    };
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => el.removeEventListener('touchmove', onTouchMove);
  }, [ref]);
}
