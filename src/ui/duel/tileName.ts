/**
 * LR-06: a spirit tile's name band. One line at the tile's own size when the name fits; else two
 * lines, first at that size, then stepped down to the 12 px floor; only a name too long even
 * then is cut (with an ellipsis on its second line). Worked out from the name and the tile's
 * width alone (no measuring, so a re-layout never reads layout, PF-01); the CSS line clamp is
 * the safety net. Compact tiles (LR-03) show no name.
 *
 * Also the duplicate index dot: two or more of one card on a side are numbered 1, 2, … in
 * board order, so "which Pillar Sage" has an answer at a glance.
 */

/** The 12 px floor (LR-01). */
export const NAME_FLOOR_PX = 12;
/** The band's own size: 13.5% of the tile's width (duel.css `.spirit-name`). */
export const NAME_SCALE = 0.135;
/** Average advance of a bold UI-font character, in em (a little generous, so the estimate errs towards wrapping). */
const CHAR_EM = 0.6;
/** Line height of a two-line band, in em. */
export const NAME_LINE = 1.08;
/** The band's height share of the tile when it is one line (duel.css: 27%). */
export const BAND_SHARE = 0.27;
/** Spirit tile aspect (height / width; Field.tsx TILE_RATIO). */
const TILE_RATIO = 1.3;

export interface TileNameFit {
  lines: 1 | 2;
  /** Font size (px). */
  px: number;
  /** The band's height (px). */
  band: number;
  /** Even two lines at the floor can't hold it: the second line ends in an ellipsis. */
  cut: boolean;
}

/** Characters that fit on one line of the band at `px`. */
function perLine(w: number, px: number): number {
  // The band's side padding is 5% of the tile on each side, plus the tile's 2 px frame.
  const room = w * 0.9 - 4;
  return Math.max(1, Math.floor(room / (px * CHAR_EM)));
}

/** Greedy word wrap: the lines the name takes at `n` characters per line (a hyphen may end a line; a long word breaks). */
export function wrapLines(name: string, n: number): number {
  const words = name
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((w) => w.split(/(?<=-)/));
  let lines = 1;
  let used = 0;
  let afterHyphen = false;
  for (const w of words) {
    const need = used === 0 ? w.length : used + (afterHyphen ? 0 : 1) + w.length;
    afterHyphen = w.endsWith('-');
    if (need <= n) {
      used = need;
      continue;
    }
    if (used > 0) lines++;
    // A word longer than a line runs onto the next ones.
    lines += Math.floor(Math.max(0, w.length - 1) / n);
    used = w.length % n || n;
  }
  return lines;
}

export function tileNameFit(name: string, w: number): TileNameFit {
  const base = Math.max(NAME_FLOOR_PX, Math.round(w * NAME_SCALE * 10) / 10);
  const one = Math.round(w * TILE_RATIO * BAND_SHARE);
  if (wrapLines(name, perLine(w, base)) <= 1 && name.length <= perLine(w, base)) return { lines: 1, px: base, band: one, cut: false };
  const two = (px: number) => Math.max(one, Math.ceil(2 * px * NAME_LINE + 4));
  for (let px = base; px >= NAME_FLOOR_PX; px = Math.round((px - 0.5) * 10) / 10) {
    if (wrapLines(name, perLine(w, px)) <= 2) return { lines: 2, px, band: two(px), cut: false };
    if (px === NAME_FLOOR_PX) break;
    if (px - 0.5 < NAME_FLOOR_PX) px = NAME_FLOOR_PX + 0.5;
  }
  return { lines: 2, px: NAME_FLOOR_PX, band: two(NAME_FLOOR_PX), cut: true };
}

/**
 * The duplicate index of each spirit (by uid) among those on one side that share a card: 1, 2, …
 * in board order. Spirits with no twin get no index.
 */
export function duplicateIndex(views: ReadonlyArray<{ uid: string; defId: string }>): Map<string, number> {
  const count = new Map<string, number>();
  for (const v of views) count.set(v.defId, (count.get(v.defId) ?? 0) + 1);
  const seen = new Map<string, number>();
  const out = new Map<string, number>();
  for (const v of views) {
    if ((count.get(v.defId) ?? 0) < 2) continue;
    const n = (seen.get(v.defId) ?? 0) + 1;
    seen.set(v.defId, n);
    out.set(v.uid, n);
  }
  return out;
}
