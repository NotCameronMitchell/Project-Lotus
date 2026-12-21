/**
 * Where a toast sits in a duel (Close V4, then the Drop 2 carry): never over a spirit or its
 * pair badge. Its usual spot under the top bar first; where that would cover a spirit (360x640's
 * short board), over the hand area, centred in it; only when the hand has no room either (a
 * peek or a preview fills it), over the enemy bar, as before, which hides his name and life.
 */

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export type ToastSpot = { at: 'top' } | { at: 'hand'; top: number } | { at: 'bar' };

/** The gap kept between the toast and the hand area's edges (px). */
const HAND_PAD = 6;

const hits = (a: Box, b: Box): boolean => a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;

/**
 * The spot for a toast whose box at its usual spot is `toast`, given the hand area's box (null
 * when there is none) and the boxes it must not cover (spirits, pair badges, a hand preview).
 */
export function toastSpot(toast: Box, hand: Box | null, keepClear: readonly Box[]): ToastSpot {
  const clear = (b: Box) => !keepClear.some((k) => hits(b, k));
  if (clear(toast)) return { at: 'top' };
  const h = toast.bottom - toast.top;
  if (hand && hand.bottom - hand.top >= h + 2 * HAND_PAD) {
    const top = Math.round(hand.top + (hand.bottom - hand.top - h) / 2);
    if (clear({ ...toast, top, bottom: top + h })) return { at: 'hand', top };
  }
  return { at: 'bar' };
}
