/**
 * The Lotus Tree's growth moment (plan AF-16): petals stream from the balance to the branch
 * that grew, its blossom opens, and the balance counts down. The petals are short-lived
 * fixed-position elements moved by the Web Animations API (transform and opacity only), so
 * nothing re-lays out while they fly. Under calm motion no petals fly; the blossom and the
 * counter still change (as a fade and an instant value).
 */

export interface Point {
  x: number;
  y: number;
}

/** Timings in ms at normal speed (6.8's tokens: `move` 350, `slow` 500). */
export const GROW_FX = {
  petals: 7,
  /** Each petal's flight. */
  flight: 560,
  /** Gap between petals leaving. */
  stagger: 45,
  /** The counter's tween. */
  count: 650,
} as const;

/** When the last petal lands (the blossom opens then). */
export const landsAt = (speed = 1): number => (GROW_FX.flight + GROW_FX.stagger * (GROW_FX.petals - 1)) * speed;

/**
 * One petal's flight path: from `a` to `b` along a gentle arc that bows up and out by a
 * different amount for each petal, so the stream reads as many petals and not one line.
 * Returns the keyframe offsets (translate in px from `a`, rotation, scale and opacity).
 */
export function petalPath(a: Point, b: Point, i: number, n: number = GROW_FX.petals): Keyframe[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const spread = n > 1 ? i / (n - 1) - 0.5 : 0;
  // The arc's bow: perpendicular to the line, alternating sides, larger in the middle of the stream.
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const bow = (i % 2 ? 1 : -1) * (24 + 40 * (0.5 - Math.abs(spread)));
  const mx = dx * 0.5 + nx * bow;
  const my = dy * 0.5 + ny * bow - 18;
  const spin = 140 + i * 37;
  return [
    { transform: `translate(0px, 0px) rotate(0deg) scale(0.6)`, opacity: 0, offset: 0 },
    { transform: `translate(${(mx * 0.4).toFixed(1)}px, ${(my * 0.4).toFixed(1)}px) rotate(${spin * 0.3}deg) scale(1)`, opacity: 1, offset: 0.2 },
    { transform: `translate(${mx.toFixed(1)}px, ${my.toFixed(1)}px) rotate(${spin * 0.6}deg) scale(0.95)`, opacity: 1, offset: 0.55 },
    { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) rotate(${spin}deg) scale(0.45)`, opacity: 0, offset: 1 },
  ];
}

/** The centre of an element on screen (null when it has no box). */
export function centreOf(el: Element | null | undefined): Point | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

const PETAL_SVG =
  '<svg viewBox="0 0 20 12" width="18" height="11" aria-hidden="true"><path d="M1 6C4 1.5 11 0.5 19 6C11 11.5 4 10.5 1 6Z" fill="#ffc7e6"/><path d="M3 6C8 5.2 13 5.2 17 6" fill="none" stroke="#e48fc2" stroke-width="0.8" stroke-linecap="round"/></svg>';

/**
 * Fly the petals from `from` to `to` (screen points). `speed` scales the timings (0.5 for
 * fast animations). Returns how many petals flew (0 without the Web Animations API).
 */
export function streamPetals(from: Point, to: Point, speed = 1, doc: Document = document): number {
  const host = doc.body;
  if (!host || typeof (host as HTMLElement).animate !== 'function') return 0;
  const layer = doc.createElement('div');
  layer.className = 'grow-petals';
  layer.setAttribute('aria-hidden', 'true');
  layer.dataset.testid = 'grow-petals';
  host.appendChild(layer);
  let left = GROW_FX.petals;
  for (let i = 0; i < GROW_FX.petals; i += 1) {
    const p = doc.createElement('span');
    p.className = 'grow-petal';
    p.innerHTML = PETAL_SVG;
    p.style.left = `${from.x - 9}px`;
    p.style.top = `${from.y - 5.5}px`;
    layer.appendChild(p);
    const anim = p.animate(petalPath(from, to, i), {
      duration: GROW_FX.flight * speed,
      delay: GROW_FX.stagger * i * speed,
      easing: 'cubic-bezier(0.65, 0, 0.35, 1)',
      fill: 'both',
    });
    const done = () => {
      p.remove();
      left -= 1;
      if (left === 0) layer.remove();
    };
    anim.onfinish = done;
    anim.oncancel = done;
  }
  return GROW_FX.petals;
}

/** The counter's value `t` (0..1) of the way from `a` to `b`, eased out and rounded. */
export function tweenValue(a: number, b: number, t: number): number {
  const k = Math.min(1, Math.max(0, t));
  const eased = 1 - (1 - k) ** 3;
  return Math.round(a + (b - a) * eased);
}
