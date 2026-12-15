/**
 * Offer layout (plan LR-17, LR-12): three offers sit 3-across as compact faces with a
 * large preview of the selected card under them; four offers (Wider Petals) take a
 * 2×2 grid, or one row of four on a phone too short for the grid and the preview.
 * Pure math, so it is tested without a DOM.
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
/**
 * Wider Petals' four offers go 4-across when a 2×2 grid leaves the preview no room (a
 * short phone), down to this width; below it they keep the 2×2 grid and the body scrolls.
 */
export const OFFER_ROW_MIN_W = 72;
/** The space above the offered cards (.offer-grid) and above the preview's face (.offer-preview), screens.css. */
export const OFFER_PAD = 4;
export const PREVIEW_PAD = 10;
/** The "N in deck" label under an offered card the deck already has (.offer-slot gap + .offer-owned; less on a short phone). */
export const OWNED_LABEL_H = 24;

export interface OfferLayout {
  /** Columns of the offer grid: the offer's length up to 3; 2 for Wider Petals' four (4 on a short phone). */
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
 * The layout of `n` offers in `cols` columns, sized by the stage's width and height (the
 * cards no narrower than `minW`); `below` is the height under each row (a label).
 */
function layoutIn(n: number, cols: number, width: number, height: number, below: number, gap: number, minW: number): OfferLayout {
  const rows = Math.max(1, Math.ceil(n / cols));
  const byWidth = Math.floor((Math.max(0, width) - gap * (cols - 1)) / cols);
  const chrome = OFFER_PAD + PREVIEW_PAD + gap * (rows - 1) + below * rows;
  // Height left for the offer rows once the preview has its minimum.
  const byHeight = Math.floor((height - chrome - PREVIEW_MIN_W * CARD_RATIO) / rows / CARD_RATIO);
  const cardW = Math.max(minW, Math.min(byWidth, byHeight));
  const left = height - chrome - rows * cardW * CARD_RATIO;
  const previewW = Math.max(PREVIEW_MIN_W, Math.min(PREVIEW_MAX_W, Math.floor(left / CARD_RATIO), Math.max(0, width)));
  return { cols, cardW, previewW, fits: left >= previewW * CARD_RATIO - 0.5 };
}

/**
 * Sizes for an offer of `n` cards on a stage `width` × `height` px (the space between
 * the strip or hint row and the footer). The offered cards take the width, and shrink
 * by the height too (not below OFFER_MIN_W) to leave the preview its minimum; the
 * preview takes what height is left, between PREVIEW_MIN_W and PREVIEW_MAX_W wide.
 * Wider Petals' four take a 2×2 grid, or one row of four when the grid can't leave
 * the preview its room (P5-PROD-02). `below` is the height under each row of cards
 * (OWNED_LABEL_H when an offered card shows its "N in deck"). `fits` false: the body
 * scrolls.
 */
export function offerLayout(n: number, width: number, height: number, below = 0, gap = OFFER_GAP): OfferLayout {
  const cols = offerColumns(n);
  const grid = layoutIn(n, cols, width, height, below, gap, OFFER_MIN_W);
  if (grid.fits || n < 4) return grid;
  const row = layoutIn(n, n, width, height, below, gap, 0);
  return row.fits && row.cardW >= OFFER_ROW_MIN_W ? row : grid;
}
