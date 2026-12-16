/**
 * LR-06: a spirit tile's name band. One line at the tile's own size when the name fits; else two
 * lines, first at that size, then stepped down to the 12 px floor. A name still too wide at the
 * floor gets its lines squeezed a little (never under `MIN_SQUEEZE` of their width), and on a
 * small tile a third line (the band grows into the art) when that shows the whole name. Lines
 * break only between words (after a space or a hyphen), never inside one (P6-PROD-01): a name
 * that still can't fit is cut with a clean ellipsis at the end of a line.
 *
 * Worked out from the name and the tile's width alone (no measuring, so a re-layout never reads
 * layout, PF-01): a table of the UI font's advance widths at its 800 weight. Each line renders as
 * its own nowrap box with an ellipsis, the safety net if a phone's font runs wider than the
 * table. Compact tiles (LR-03) show no name.
 *
 * Also the duplicate index dot: two or more of one card on a side are numbered 1, 2, … in
 * board order, so "which Pillar Sage" has an answer at a glance.
 */

/** The 12 px floor (LR-01). */
export const NAME_FLOOR_PX = 12;
/** The band's own size: 13.5% of the tile's width (duel.css `.spirit-name`). */
export const NAME_SCALE = 0.135;
/** Line height of a band of two or three lines, in em (duel.css `.spirit-name.is-two`). */
export const NAME_LINE = 1.08;
/** The band's height share of the tile when it is one line (duel.css: 27%). */
export const BAND_SHARE = 0.27;
/** Spirit tile aspect (height / width; Field.tsx TILE_RATIO). */
const TILE_RATIO = 1.3;
/** The narrowest a line may be squeezed (horizontal scale) before the name is cut instead. */
export const MIN_SQUEEZE = 0.88;
/** Tiles narrower than this may take a third name line (from the art) to show a name whole. */
export const THREE_LINE_MAX_W = 90;

/**
 * Advance widths (em) of the bold (800) UI font with the band's -0.01em letter spacing, measured
 * from Inter (system-ui here; SF Pro on iPhone runs a touch narrower). Unknown characters count
 * as wide.
 */
const ADVANCE: Readonly<Record<string, number>> = {
  a: 0.578, b: 0.628, c: 0.585, d: 0.628, e: 0.591, f: 0.4, g: 0.629, h: 0.625, i: 0.273, j: 0.273, k: 0.583, l: 0.273, m: 0.917,
  n: 0.625, o: 0.609, p: 0.628, q: 0.628, r: 0.41, s: 0.563, t: 0.372, u: 0.625, v: 0.605, w: 0.853, x: 0.584, y: 0.608, z: 0.571,
  A: 0.76, B: 0.655, C: 0.734, D: 0.713, E: 0.6, F: 0.575, G: 0.742, H: 0.739, I: 0.276, J: 0.58, K: 0.728, L: 0.555, M: 0.933,
  N: 0.756, O: 0.763, P: 0.642, Q: 0.772, R: 0.652, S: 0.65, T: 0.667, U: 0.717, V: 0.76, W: 1.049, X: 0.751, Y: 0.742, Z: 0.669,
  ' ': 0.209, '-': 0.461, "'": 0.344, '’': 0.344, ',': 0.343, '.': 0.343, '!': 0.348, '?': 0.569,
};
const WIDE = 0.68;
/** The estimate's margin over the table (rounding, kerning, a slightly wider phone font). */
const SAFETY = 1.03;

/** Estimated width (px) of `text` at `px`. */
export function textWidth(text: string, px: number): number {
  let em = 0;
  for (const ch of text) em += ADVANCE[ch] ?? WIDE;
  return em * px * SAFETY;
}

/** The band's text room (px): the tile less its 2 px frame each side and 5% padding each side. */
export function nameRoom(w: number): number {
  return w * 0.9 - 4;
}

export interface TileNameFit {
  /** The name's lines as shown, top to bottom (each breaks after a space or a hyphen). */
  lines: string[];
  /** Each line's horizontal scale (1 = none; never under MIN_SQUEEZE). */
  squeeze: number[];
  /** Font size (px). */
  px: number;
  /** The band's height (px). */
  band: number;
  /** Even squeezed, some line can't hold its words: it ends in an ellipsis. */
  cut: boolean;
}

/** The name's words; a hyphenated word splits after its hyphen (a line may break there). */
function words(name: string): string[] {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((w) => w.split(/(?<=-)/));
}

const join = (line: string, word: string): string => (line === '' ? word : line.endsWith('-') ? line + word : `${line} ${word}`);

/**
 * Greedy word wrap at `px` into lines of at most `room` px once squeezed to `squeeze`. Never
 * breaks a word: a word wider than a line takes a line of its own (and overflows it).
 */
export function wrapWords(name: string, room: number, px: number, squeeze = 1): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const w of words(name)) {
    const next = join(cur, w);
    if (cur === '' || textWidth(next, px) * squeeze <= room) cur = next;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur !== '') lines.push(cur);
  return lines;
}

const fits = (lines: readonly string[], room: number, px: number, squeeze: number): boolean => lines.every((l) => textWidth(l, px) * squeeze <= room);

/** Each line's squeeze: none when it fits, else just enough, down to MIN_SQUEEZE. */
const squeezes = (lines: readonly string[], room: number, px: number): number[] =>
  lines.map((l) => {
    const k = room / textWidth(l, px);
    return k >= 1 ? 1 : Math.max(MIN_SQUEEZE, Math.floor(k * 100) / 100);
  });

export function tileNameFit(name: string, w: number): TileNameFit {
  const room = nameRoom(w);
  const base = Math.max(NAME_FLOOR_PX, Math.round(w * NAME_SCALE * 10) / 10);
  const one = Math.round(w * TILE_RATIO * BAND_SHARE);
  const band = (n: number, px: number) => (n === 1 ? one : Math.max(one, Math.ceil(n * px * NAME_LINE + 4)));
  const shape = (lines: string[], px: number, cut = false): TileNameFit => ({ lines, squeeze: squeezes(lines, room, px), px, band: band(lines.length, px), cut });
  if (textWidth(name, base) <= room) return shape([name], base);
  // Two lines, stepping the size down to the floor.
  for (let px = base; ; px = Math.max(NAME_FLOOR_PX, Math.round((px - 0.5) * 10) / 10)) {
    const lines = wrapWords(name, room, px);
    if (lines.length <= 2 && fits(lines, room, px, 1)) return shape(lines, px);
    if (px === NAME_FLOOR_PX) break;
  }
  const px = NAME_FLOOR_PX;
  // Then squeezed lines: two, or on a small tile three (plain first, then squeezed).
  const tries: Array<[number, number]> = [[2, MIN_SQUEEZE]];
  if (w < THREE_LINE_MAX_W) tries.push([3, 1], [3, MIN_SQUEEZE]);
  for (const [n, k] of tries) {
    const lines = wrapWords(name, room, px, k);
    if (lines.length <= n && fits(lines, room, px, k)) return shape(lines, px);
  }
  // Cut: two squeezed lines; what doesn't fit runs on in the second, which ends in an ellipsis
  // (a word wider than a line ends in one too).
  const wrapped = wrapWords(name, room, px, MIN_SQUEEZE);
  const lines = wrapped.length <= 2 ? wrapped : [wrapped[0], wrapped.slice(1).reduce(join, '')];
  return shape(lines, px, true);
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
