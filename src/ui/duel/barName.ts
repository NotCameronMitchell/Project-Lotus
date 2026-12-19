/**
 * WP-20: the opponent's name in the duel's enemy bar, whole on a phone ("The Sunke…" beside the
 * BOSS tag at 390x844 before). The tier tag now rides on the portrait (Bars.tsx), so the name row
 * holds the name, any relic chips and the energy pips. The name takes, in order: one line at
 * 16 px; the same beside a Till dawn pill without its label; with the energy pips kept short
 * (past two sources, one pip and "ready/total"; no "no shrines" text); one line a step or three
 * smaller (down to 13 px); then two lines (15 px down to the 12 px floor); and last, two lines
 * at 12 px with an ellipsis.
 *
 * Worked out from the bar's width and the name alone, against the row's fullest state (the
 * pill shown on the enemy's turn, four sources' pips), so the name never changes size or
 * lines during a duel and never needs a measure (PF-01). Widths are the CSS's (duel.css
 * `.duel-bar`, `.portrait`, `.till-dawn-pill`, `.bar-relics .relic-compact`, `.enemy-pips`).
 */
import { DISPLAY_FACE, NAME_FLOOR_PX, textWidth } from './tileName';

/** The app's widest column (styles.css `--app-max`): the duel's bars are no wider. */
export const APP_MAX_W = 480;

/** The bar's padding (both sides) and the gap after the portrait and before the pill (px). */
const BAR_PAD = 20;
const BAR_GAP = 8;
/** The portrait with a two-digit life chip (smaller type at 360 and below). */
const portraitW = (barW: number): number => (barW <= 360 ? 88 : 99);
/** The Till dawn pill with its label, and without (always so at 360 and below). */
const PILL_FULL = 101;
const PILL_ICON = 44;
/** The name row's gap, a relic chip and the gap between chips. */
const ROW_GAP = 6;
const RELIC_W = 28;
const RELIC_GAP = 4;
/** The energy pips at their widest: four pips; kept short: one pip and "10/12". */
export const PIPS_FULL_W = 65;
export const PIPS_SHORT_W = 48;
/** The line height of a two-line name (duel.css `.bar-name.is-two`). */
export const BAR_NAME_LINE = 1.04;

export interface BarNameFit {
  /** Font size (px). */
  px: number;
  /** One line, or two (broken between words). */
  lines: string[];
  /** Even two lines at 12 px can't hold it: the last line ends in an ellipsis. */
  cut: boolean;
  /** The Till dawn pill shows only its icon. */
  pillIcon: boolean;
  /** The energy pips keep short: one pip and "ready/total" past two sources, no "no shrines". */
  shortPips: boolean;
}

/** The name's room (px) on its row. */
export function barNameRoom(barW: number, relics: number, pillIcon: boolean, shortPips: boolean): number {
  const pill = barW <= 360 || pillIcon ? PILL_ICON : PILL_FULL;
  const info = barW - BAR_PAD - portraitW(barW) - BAR_GAP - (pill + BAR_GAP);
  const chips = relics > 0 ? relics * RELIC_W + (relics - 1) * RELIC_GAP + ROW_GAP : 0;
  return info - chips - (shortPips ? PIPS_SHORT_W : PIPS_FULL_W) - ROW_GAP;
}

/** The two-line split with the narrower longest line (between words). */
function twoLines(name: string, px: number): string[] | null {
  const words = name.split(/\s+/).filter(Boolean);
  let best: string[] | null = null;
  let bestW = Infinity;
  for (let i = 1; i < words.length; i++) {
    const lines = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    const w = Math.max(...lines.map((l) => textWidth(l, px, DISPLAY_FACE)));
    if (w < bestW) {
      bestW = w;
      best = lines;
    }
  }
  return best;
}

const cache = new Map<string, BarNameFit>();

/** The enemy's name in a bar `barW` px wide with `relics` relic chips on its row. */
export function barNameFit(name: string, barW: number, relics: number): BarNameFit {
  const key = `${name}|${Math.round(barW)}|${relics}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const fit = makeFit(name, barW, relics);
  if (cache.size > 200) cache.clear();
  cache.set(key, fit);
  return fit;
}

function makeFit(name: string, barW: number, relics: number): BarNameFit {
  const one = (px: number, pillIcon: boolean, shortPips: boolean): BarNameFit | null =>
    textWidth(name, px, DISPLAY_FACE) <= barNameRoom(barW, relics, pillIcon, shortPips) ? { px, lines: [name], cut: false, pillIcon, shortPips } : null;
  const found = one(16, false, false) ?? one(16, true, false) ?? one(16, true, true) ?? one(15, true, true) ?? one(14, true, true) ?? one(13, true, true);
  if (found) return found;
  const room = barNameRoom(barW, relics, true, true);
  for (const px of [15, 14, 13, NAME_FLOOR_PX]) {
    const lines = twoLines(name, px);
    if (lines && lines.every((l) => textWidth(l, px, DISPLAY_FACE) <= room)) return { px, lines, cut: false, pillIcon: true, shortPips: true };
  }
  return { px: NAME_FLOOR_PX, lines: twoLines(name, NAME_FLOOR_PX) ?? [name], cut: true, pillIcon: true, shortPips: true };
}
