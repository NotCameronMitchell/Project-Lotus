/**
 * LR-02: how the hand fans, and which card a sliding thumb is on.
 *
 * The hand overlaps (fans) its cards to fit the width. Up to 8 cards each card keeps at least
 * 40% of its width in view (5.12: at 360 px the cards peek by 40%); beyond 8 the fan compresses
 * further, down to a strip just wide enough for its 15 px pips and 12 px name tab
 * (`STRIP_MIN`), so a big hand no longer runs off the screen. Only a hand too big for even
 * that scrolls sideways (about 13 cards at 360 px).
 *
 * The thumb-peek: a press that slides sideways along the fan enlarges the card under the thumb
 * (1.6×, with its full name, cost and type). `peekSlotAt` finds that card from the slots'
 * strips, measured once when the slide starts (so a move never reads layout).
 */

/** Gap between hand cards when they don't overlap (px). */
export const HAND_GAP = 5;
/** Horizontal padding of the hand row, both sides together (duel.css `.hand-row`). */
export const HAND_PAD = 20;
/** Up to this many cards the fan keeps `PEEK_SHARE` of each card in view. */
export const FAN_ROOMY = 8;
/** The share of a card's width each strip keeps up to `FAN_ROOMY` cards (5.12: 40%). */
export const PEEK_SHARE = 0.4;
/** The narrowest strip: a 15 px pip column (12 px digits) and a 12 px vertical name tab, with margins (px). */
export const STRIP_MIN = 24;
/** From this strip width (px) the name runs the card's whole height with the pips beside it. */
export const WIDE_STRIP = 38;
/** The thumb-peek enlarges the card by this much (LR-02). */
export const PEEK_SCALE = 1.6;

export interface HandFan {
  /** Distance between the left edges of two neighbouring cards (px). */
  step: number;
  /** `step - cardWidth`: negative when the cards overlap. */
  overlap: number;
  /** The cards overlap: each one but the last (and a lifted one) shows only its strip. */
  overlapped: boolean;
  /** The fan went below `PEEK_SHARE` (more than `FAN_ROOMY` cards). */
  compressed: boolean;
  /** Even the narrowest strips don't fit: the row scrolls sideways (no thumb-peek then). */
  scrolls: boolean;
}

/** The fan of `n` cards `cardWidth` px wide in a hand `width` px wide (0 before it is measured). */
export function handFan(n: number, cardWidth: number, width: number): HandFan {
  const avail = Math.max(0, width - HAND_PAD);
  const loose = cardWidth + HAND_GAP;
  if (n <= 1 || avail <= 0 || n * cardWidth + (n - 1) * HAND_GAP <= avail) {
    return { step: loose, overlap: HAND_GAP, overlapped: false, compressed: false, scrolls: false };
  }
  const fit = (avail - cardWidth) / (n - 1);
  const floor = n <= FAN_ROOMY ? cardWidth * PEEK_SHARE : Math.min(cardWidth * PEEK_SHARE, STRIP_MIN);
  const step = Math.min(loose, Math.max(floor, fit));
  const scrolls = cardWidth + step * (n - 1) > avail + 1;
  return { step, overlap: step - cardWidth, overlapped: step < cardWidth, compressed: step < cardWidth * PEEK_SHARE - 0.01, scrolls };
}

/** One hand card's place on screen when a slide starts (viewport px). */
export interface PeekSlot {
  uid: string;
  defId: string;
  left: number;
  right: number;
  /** The card's top edge (the peek stands above it). */
  top: number;
}

/**
 * The card under a thumb at `x`: the one whose visible strip holds it (a card's strip runs
 * from its left edge to the next card's left edge; the last card shows whole). Left of the
 * first card or right of the last, the nearest end card.
 */
export function peekSlotAt(slots: readonly PeekSlot[], x: number): PeekSlot | null {
  if (slots.length === 0) return null;
  const sorted = [...slots].sort((a, b) => a.left - b.left);
  if (x < sorted[0].left) return sorted[0];
  for (let i = 0; i < sorted.length - 1; i++) {
    if (x >= sorted[i].left && x < sorted[i + 1].left) return sorted[i];
  }
  return sorted[sorted.length - 1];
}

/**
 * Where the peeked card stands: centred over its strip, kept inside the hand (`lo`–`hi`, in the
 * same coordinates). Returns the peek's left edge.
 */
export function peekLeft(slot: { left: number; right: number }, stripRight: number, peekWidth: number, lo: number, hi: number): number {
  const centre = (slot.left + Math.min(slot.right, stripRight)) / 2;
  const left = centre - peekWidth / 2;
  if (peekWidth >= hi - lo) return lo;
  return Math.max(lo, Math.min(hi - peekWidth, left));
}
