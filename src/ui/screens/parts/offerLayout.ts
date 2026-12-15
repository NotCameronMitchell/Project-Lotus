/**
 * Offer layout (plan LR-17, LR-12): three offers sit 3-across as compact faces with a
 * large preview of the selected card under them; four offers (Wider Petals) take a
 * 2×2 grid. Pure math, so it is tested without a DOM.
 */
import { COMPACT_MAX_W } from '../../components/CardFace';

/** Card height over width (5:7). */
export const CARD_RATIO = 1.4;
/** Gap between offered cards (px). */
export const OFFER_GAP = 8;
/** The preview never goes below the 11 px floor's width, and stops growing at the lg face. */
export const PREVIEW_MIN_W = COMPACT_MAX_W;
export const PREVIEW_MAX_W = 240;
/** Offered faces never shrink below this (the compact face stays readable). */
export const OFFER_MIN_W = 92;

export interface OfferLayout {
  /** Columns of the offer grid: the offer's length up to 3; 2 for Wider Petals' four. */
  cols: number;
  /** Width of each offered card (px). */
  cardW: number;
  /** Width of the large preview (px), at least PREVIEW_MIN_W. */
  previewW: number;
  /** Whether the offers and the preview fit the stage's height without scrolling. */
  fits: boolean;
}

/** Columns for an offer of `n` cards: 3-across (or fewer), 2×2 only for four. */
export function offerColumns(n: number): number {
  if (n >= 4) return 2;
  return Math.max(1, n);
}

/**
 * Sizes for an offer of `n` cards on a stage `width` × `height` px (the space between
 * the deck strip and the footer). The offered cards take the width; the preview takes
 * what height is left, between PREVIEW_MIN_W and PREVIEW_MAX_W wide. Wider Petals' 2×2
 * grid shrinks its cards (not below OFFER_MIN_W) to leave the preview its minimum.
 */
export function offerLayout(n: number, width: number, height: number, gap = OFFER_GAP): OfferLayout {
  const cols = offerColumns(n);
  const rows = Math.max(1, Math.ceil(n / cols));
  const byWidth = Math.floor((Math.max(0, width) - gap * (cols - 1)) / cols);
  const previewMinH = PREVIEW_MIN_W * CARD_RATIO;
  // Height left for the offer rows once the preview has its minimum (and the gaps).
  const rowRoom = (height - previewMinH - gap * rows) / rows;
  const byHeight = Math.floor(rowRoom / CARD_RATIO);
  // One row of three is sized by the width (always compact on a phone); a 2×2 grid also by the height.
  const cardW = Math.max(OFFER_MIN_W, rows > 1 ? Math.min(byWidth, byHeight) : byWidth);
  const left = height - rows * cardW * CARD_RATIO - gap * rows;
  const previewW = Math.max(PREVIEW_MIN_W, Math.min(PREVIEW_MAX_W, Math.floor(left / CARD_RATIO), Math.max(0, width)));
  const fits = left >= previewW * CARD_RATIO - 0.5;
  return { cols, cardW, previewW, fits };
}
