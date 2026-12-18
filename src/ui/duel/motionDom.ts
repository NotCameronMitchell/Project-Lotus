/**
 * WP-10: the duel's imperative motion (6.8), driven by the fx timeline (fx.ts). Everything
 * here is a short, compositor-only animation (transform and opacity, through WAAPI's
 * individual `translate`/`scale`/`rotate` properties so it never fights a tile's CSS
 * transforms) started at its effect's `delay`:
 * - AF-01 lunges: wind-up (lifts 6 px back, 150 ms), lunge to the blockers or the portrait
 *   (120 ms, ease-in), held through the hit-stop, then the recoil. Calm motion: a 150 ms
 *   highlight on the swinger instead of any travel.
 * - AF-01 shake: trauma (decays 1.5/s), offset trauma² × 6 px and rotation trauma² × 1.5°,
 *   on the board layer only (the fields and talisman rows: never the bars or any text).
 * - AF-04 motes: after a fall's dissolve a mote flies to its owner's 🥀 counter, which pulses.
 * - AF-05 draws: a face-down card flies from the deck counter, flips mid-way and slots in;
 *   the enemy's card back slides into its hand chip, which pulses.
 *
 * Nothing here decides timing: fx.ts does (and its tests pin it); this only draws it.
 */
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { RefObject } from 'preact';
import { addTrauma, CALM_CROSSFADE_MS, decayTrauma, EASE, shakeAmplitude } from '../feel';
import { beforePaint } from '../components/beforePaint';
import { iconMarkup } from '../components/icons';

/** The card back's lotus (AU-03), built once. */
const LOTUS_MARK = iconMarkup('lotus');
import { lungeVector, WINDUP_PX } from './choreo';
import type { CounterFx, DrawFx, FxState, GhostFx, LungeFx } from './fx';

type Point = { x: number; y: number; h: number };

/** Whether WAAPI is there (old browsers, jsdom): without it the motion is skipped. */
function canAnimate(el: Element | null | undefined): el is HTMLElement {
  return !!el && typeof (el as HTMLElement).animate === 'function';
}

function safeAnimate(el: HTMLElement, frames: Keyframe[], opts: KeyframeAnimationOptions): Animation | null {
  try {
    return el.animate(frames, opts);
  } catch {
    return null;
  }
}

function centre(el: Element): Point | null {
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height };
}

/** The element showing a refKey: a spirit tile ('s:<uid>') or a portrait ('p:<player>'). */
export function refElement(root: ParentNode, key: string): HTMLElement | null {
  if (key.startsWith('p:')) return root.querySelector<HTMLElement>(`[data-testid="${key.slice(2)}-portrait"]`);
  if (key.startsWith('s:')) return root.querySelector<HTMLElement>(`[data-testid="spirit"][data-uid="${key.slice(2)}"]`);
  return null;
}

/** A counter of the bars (`fallen:player`, `hand:enemy`, `deck:player`…). */
export function counterElement(root: ParentNode, at: string): HTMLElement | null {
  return root.querySelector<HTMLElement>(`[data-counter="${at}"]`);
}

/**
 * AF-01: one swing, starting `delay` ms from now. PF-01: the swing is handed to the compositor
 * with its delay as soon as its batch commits (a WAAPI delay, not a timer), so a long task on
 * the main thread afterwards can't hold the hit back. Where it swings to is measured now: the
 * tiles stay put through their combat step (a fallen one is kept as a ghost until it dissolves).
 */
export function playLunge(root: ParentNode, l: LungeFx, delay = 0): Animation | null {
  const el = root.querySelector<HTMLElement>(`[data-testid="spirit"][data-uid="${l.uid}"]`);
  if (!canAnimate(el)) return null;
  const wait = Math.max(0, Math.round(delay));
  if (l.calm) {
    // Calm motion: a short highlight instead of travel (6.8).
    const body = el.querySelector<HTMLElement>('.spirit-body');
    return canAnimate(body)
      ? safeAnimate(body, [{ opacity: 1 }, { opacity: 0.6 }, { opacity: 1 }], { duration: CALM_CROSSFADE_MS, delay: wait, easing: 'ease-in-out' })
      : null;
  }
  const from = centre(el);
  const targets = l.to.map((k) => refElement(root, k)).filter((t): t is HTMLElement => !!t).map(centre).filter((p): p is Point => !!p);
  if (!from || targets.length === 0) return null;
  const v = lungeVector(from, targets, l.jab);
  const d = Math.hypot(v.dx, v.dy) || 1;
  // The wind-up lifts the tile 6 px back, away from what it swings at.
  const back = `${((-v.dx / d) * WINDUP_PX).toFixed(1)}px ${((-v.dy / d) * WINDUP_PX).toFixed(1)}px`;
  const hit = `${v.dx}px ${v.dy}px`;
  const total = l.windup + l.lunge + l.stop + l.recoil;
  if (total <= 0) return null;
  const at = (ms: number) => Math.min(1, ms / total);
  return safeAnimate(
    el,
    [
      { translate: '0px 0px', easing: EASE.enter, offset: 0 },
      { translate: back, easing: 'cubic-bezier(0.55, 0, 1, 0.45)', offset: at(l.windup) },
      { translate: hit, offset: at(l.windup + l.lunge) },
      { translate: hit, easing: EASE.move, offset: at(l.windup + l.lunge + l.stop) },
      { translate: '0px 0px', offset: 1 },
    ],
    { duration: total, delay: wait },
  );
}

/** AF-01: the trauma shake on the board layer. */
export class Shaker {
  private trauma = 0;
  private last = 0;
  private raf = 0;
  private readonly seed = Math.random() * 100;
  constructor(private readonly targets: () => HTMLElement[]) {}

  add(trauma: number): void {
    if (!(trauma > 0) || typeof requestAnimationFrame !== 'function') return;
    this.trauma = addTrauma(this.trauma, trauma);
    if (!this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    }
  }

  private readonly tick = (now: number) => {
    this.trauma = decayTrauma(this.trauma, now - this.last);
    this.last = now;
    const els = this.targets();
    if (this.trauma <= 0) {
      this.reset(els);
      return;
    }
    const { px, deg } = shakeAmplitude(this.trauma);
    const s = now / 1000;
    const x = px * Math.sin(s * 47 + this.seed);
    const y = px * Math.sin(s * 59 + this.seed * 2);
    const r = deg * Math.sin(s * 41 + this.seed * 3);
    for (const el of els) {
      el.style.translate = `${x.toFixed(2)}px ${y.toFixed(2)}px`;
      el.style.rotate = `${r.toFixed(3)}deg`;
    }
    this.raf = requestAnimationFrame(this.tick);
  };

  private reset(els: HTMLElement[]): void {
    this.raf = 0;
    this.trauma = 0;
    for (const el of els) {
      el.style.removeProperty('translate');
      el.style.removeProperty('rotate');
    }
  }

  stop(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.reset(this.targets());
  }
}

/** A counter pulse (the 🥀 counter a mote reached, the enemy's hand chip). */
export function pulseCounter(root: ParentNode, c: CounterFx): void {
  const el = counterElement(root, c.at);
  if (!canAnimate(el)) return;
  safeAnimate(el, [{ scale: '1' }, { scale: '1.28' }, { scale: '1' }], { duration: 320, easing: EASE.move });
}

/** A small flying element in the fixed fx layer, removed when its animation ends. */
function flier(layer: HTMLElement, cls: string, at: Point, w: number, h: number): HTMLElement {
  const el = document.createElement('div');
  el.className = `fx-flier ${cls}`;
  el.setAttribute('aria-hidden', 'true');
  el.style.left = `${(at.x - w / 2).toFixed(1)}px`;
  el.style.top = `${(at.y - h / 2).toFixed(1)}px`;
  el.style.width = `${w}px`;
  el.style.height = `${h}px`;
  layer.appendChild(el);
  return el;
}

function removeAfter(el: HTMLElement, anim: Animation | null, ms: number): void {
  const done = () => el.remove();
  if (anim) {
    anim.onfinish = done;
    anim.oncancel = done;
  }
  setTimeout(done, ms + 100);
}

/** AF-04: a fall's mote flies from the ghost to its owner's 🥀 counter. */
export function flyMote(root: ParentNode, layer: HTMLElement, g: GhostFx): void {
  const tile = root.querySelector<HTMLElement>(`[data-testid="spirit-ghost"][data-uid="${g.view.uid}"]`);
  const to = counterElement(root, `fallen:${g.view.owner}`);
  const a = tile && centre(tile);
  const b = to && centre(to);
  if (!a || !b || !g.mote) return;
  const el = flier(layer, `fx-mote el-${g.view.def.elements[0] ?? 'none'}`, a, 12, 12);
  if (typeof el.animate !== 'function') {
    el.remove();
    return;
  }
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  // A slight arc: up (or down) a little at the middle.
  const lift = Math.min(40, Math.abs(dx) * 0.25 + 12) * (dy < 0 ? -1 : 1);
  const anim = safeAnimate(
    el,
    [
      { translate: '0px 0px', scale: '1.3', opacity: 1 },
      { translate: `${(dx * 0.5).toFixed(1)}px ${(dy * 0.5 + lift).toFixed(1)}px`, scale: '1', opacity: 1, offset: 0.5 },
      { translate: `${dx.toFixed(1)}px ${dy.toFixed(1)}px`, scale: '0.6', opacity: 0.2 },
    ],
    { duration: g.mote, easing: EASE.move, fill: 'forwards' },
  );
  removeAfter(el, anim, g.mote);
}

/** AF-05: hide the slots of cards about to fly in (before paint) so they don't show twice. */
export function hideDrawSlots(root: ParentNode, draws: readonly DrawFx[]): void {
  for (const d of draws) {
    if (!d.uid) continue;
    const slot = root.querySelector<HTMLElement>(`[data-testid="hand-card"][data-uid="${d.uid}"]`);
    if (slot) slot.style.opacity = '0';
  }
}

/** AF-05: one draw. Your card flies from your deck counter and flips into its slot. */
export function flyDraw(root: ParentNode, layer: HTMLElement, d: DrawFx, calm: boolean): void {
  if (d.player === 'enemy') {
    // The enemy's card back slides from its deck counter into its hand chip.
    const a = counterElement(root, 'deck:enemy');
    const b = counterElement(root, 'hand:enemy');
    const pa = a && centre(a);
    const pb = b && centre(b);
    if (!pa || !pb || calm) return;
    const el = flier(layer, 'fx-draw-back card card-sm card-back', pa, 18, 25);
    el.style.setProperty('--cw', '18px');
    const anim = canAnimate(el)
      ? safeAnimate(
          el,
          [
            { translate: '0px 0px', opacity: 0 },
            { translate: '0px 0px', opacity: 1, offset: 0.15 },
            { translate: `${(pb.x - pa.x).toFixed(1)}px ${(pb.y - pa.y).toFixed(1)}px`, scale: '0.7', opacity: 0.3 },
          ],
          { duration: d.duration, easing: EASE.move, fill: 'forwards' },
        )
      : null;
    removeAfter(el, anim, d.duration);
    return;
  }
  const slot = d.uid ? root.querySelector<HTMLElement>(`[data-testid="hand-card"][data-uid="${d.uid}"]`) : null;
  if (!slot) return;
  const show = () => slot.style.removeProperty('opacity');
  const deck = counterElement(root, 'deck:player');
  const to = slot.getBoundingClientRect();
  const from = deck && centre(deck);
  if (calm || !from || !canAnimate(slot) || to.width === 0) {
    // Calm motion: the card fades in where it lands.
    show();
    if (canAnimate(slot)) safeAnimate(slot, [{ opacity: 0 }, { opacity: 1 }], { duration: CALM_CROSSFADE_MS });
    return;
  }
  const at = { x: to.left + to.width / 2, y: to.top + to.height / 2, h: to.height };
  const el = flier(layer, 'fx-draw', at, to.width, to.height);
  const back = document.createElement('div');
  back.className = 'card card-sm card-back fx-draw-face';
  back.style.setProperty('--cw', `${to.width}px`);
  back.innerHTML = `<div class="card-inner"><span class="card-back-mark">${LOTUS_MARK}</span></div>`;
  const front = slot.cloneNode(true) as HTMLElement;
  front.className = `${front.className} fx-draw-face`;
  front.removeAttribute('data-testid');
  for (const n of Array.from(front.querySelectorAll('[data-testid]'))) n.removeAttribute('data-testid');
  front.style.cssText = '';
  el.append(back, front);
  const dur = d.duration;
  const s = Math.max(0.3, Math.min(1, 24 / Math.max(1, to.width)));
  const anim = safeAnimate(
    el,
    [
      { translate: `${(from.x - at.x).toFixed(1)}px ${(from.y - at.y).toFixed(1)}px`, scale: `${s}` },
      { translate: '0px 0px', scale: '1' },
    ],
    { duration: dur, easing: EASE.move, fill: 'forwards' },
  );
  // The flip: the back turns away in the first half, the face turns in the second.
  safeAnimate(back, [{ scale: '1 1' }, { scale: '0 1', offset: 0.5 }, { scale: '0 1' }], { duration: dur, fill: 'forwards' });
  safeAnimate(front, [{ scale: '0 1' }, { scale: '0 1', offset: 0.5 }, { scale: '1 1' }], { duration: dur, fill: 'forwards' });
  const done = () => {
    show();
    el.remove();
  };
  if (anim) {
    anim.onfinish = done;
    anim.oncancel = done;
  }
  setTimeout(done, dur + 100);
}

export interface BoardMotionOptions {
  fx: FxState;
  /** The duel screen (everything is looked up inside it). */
  root: RefObject<HTMLElement>;
  /** The fixed layer the fliers are drawn in. */
  layer: RefObject<HTMLElement>;
  calm: boolean;
}

/**
 * Start each new lunge, shake, counter pulse, mote and draw flight at its delay. Effects are
 * matched by id, so each plays once; pending timers are cleared on unmount.
 */
export function useBoardMotion({ fx, root, layer, calm }: BoardMotionOptions): void {
  const seen = useRef(new Set<string>());
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const shaker = useRef<Shaker | null>(null);
  if (!shaker.current) {
    shaker.current = new Shaker(() =>
      root.current ? Array.from(root.current.querySelectorAll<HTMLElement>('.board > .field, .board > .talisman-row')) : [],
    );
  }
  const later = (fn: () => void, ms: number) => {
    const t = setTimeout(() => {
      timers.current.delete(t);
      fn();
    }, Math.max(0, ms));
    timers.current.add(t);
  };
  const fresh = (kind: string, id: number) => {
    const key = `${kind}:${id}`;
    if (seen.current.has(key)) return false;
    seen.current.add(key);
    return true;
  };

  // PF-01: the swings go to the compositor in the frame their batch commits, before paint,
  // each with its delay (no timer: a long task can't hold a hit back).
  const swings = useRef(new Set<Animation>());
  // Where each swings to is read in that frame's callbacks (before it paints), so the layout
  // isn't forced inside the task that committed the batch; the wait counts from the commit.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const lunges = fx.lunges.filter((l) => !seen.current.has(`lunge:${l.id}`));
    if (lunges.length === 0) return undefined;
    const committed = performance.now();
    return beforePaint(() => {
      const late = performance.now() - committed;
      for (const l of lunges) {
        if (!fresh('lunge', l.id)) continue;
        const a = playLunge(el, l, Math.max(0, l.delay - late));
        if (!a) continue;
        swings.current.add(a);
        a.onfinish = a.oncancel = () => swings.current.delete(a);
      }
    });
  }, [fx.lunges]);

  // Before paint: a drawn card's real slot stays hidden until its flight lands.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const draws = fx.draws.filter((d) => !seen.current.has(`draw:${d.id}`));
    if (!calm) hideDrawSlots(el, draws);
  }, [fx.draws]);

  useEffect(() => {
    const el = root.current;
    const fl = layer.current;
    if (!el) return;
    for (const s of fx.shakes) if (fresh('shake', s.id)) later(() => shaker.current?.add(s.trauma), s.delay);
    for (const c of fx.counters) if (fresh('counter', c.id)) later(() => root.current && pulseCounter(root.current, c), c.delay);
    for (const g of fx.ghosts) {
      if (!g.mote || !fresh('mote', g.id)) continue;
      later(() => root.current && fl && flyMote(root.current, fl, g), g.delay + (g.dissolve ?? 0));
    }
    for (const d of fx.draws) if (fresh('draw', d.id)) later(() => root.current && fl && flyDraw(root.current, fl, d, calm), d.delay);
    // Forget ids that left the state (keeps the set small over a long duel).
    if (seen.current.size > 400) {
      const live = new Set<string>();
      for (const l of fx.lunges) live.add(`lunge:${l.id}`);
      for (const s of fx.shakes) live.add(`shake:${s.id}`);
      for (const c of fx.counters) live.add(`counter:${c.id}`);
      for (const g of fx.ghosts) live.add(`mote:${g.id}`);
      for (const d of fx.draws) live.add(`draw:${d.id}`);
      seen.current = live;
    }
  }, [fx.lunges, fx.shakes, fx.counters, fx.ghosts, fx.draws]);

  useEffect(
    () => () => {
      for (const t of timers.current) clearTimeout(t);
      timers.current.clear();
      for (const a of swings.current) a.cancel();
      swings.current.clear();
      shaker.current?.stop();
    },
    [],
  );
}
