/**
 * LR-06: a spirit tile's name band. One line at the tile's own size when the name fits; else two
 * lines, first at that size, then stepped down to the 12 px floor. A name still too wide at the
 * floor gets its lines squeezed a little (never under `MIN_SQUEEZE` of their width), and on a
 * small tile a third line (the band grows into the art) when that shows the whole name. Lines
 * break between words (after a space or a hyphen), never inside one (P6-PROD-01), except that
 * a one-word compound too wide for a line ("Widowmother") may break at its join with a hyphen
 * shown ("Widow-" / "mother", compound.ts). A name that still can't fit is cut with a clean
 * ellipsis at the end of a line.
 *
 * Worked out from the name and the tile's width alone (no measuring, so a re-layout never reads
 * layout, PF-01): a table of the UI font's advance widths at its 800 weight. Each line renders as
 * its own nowrap box with an ellipsis, the safety net if a phone's font runs wider than the
 * table. Compact tiles (LR-03) show no name.
 *
 * The hand's plaque (the whole front card) sets its name the same way in the display face
 * (`plaqueNameFit`, a table of Lotus Display's advances): up to two lines, broken between words
 * or at a compound's join, then a clean ellipsis; never mid-word ("Knotwoo d").
 *
 * Also the duplicate index dot: two or more of one card on a side are numbered 1, 2, … in
 * board order, so "which Pillar Sage" has an answer at a glance.
 */
import { compoundSplit } from './compound';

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

/**
 * Advance widths (em) of the display face (Lotus Display: Fraunces at opsz 14, wght 700, the
 * game's own woff2, so every phone sets it alike), measured in Chromium, before the plaque's
 * -0.01em letter spacing.
 */
const DISPLAY_ADVANCE: Readonly<Record<string, number>> = {
  a: 0.579, b: 0.628, c: 0.539, d: 0.64, e: 0.545, f: 0.424, g: 0.596, h: 0.661, i: 0.333, j: 0.333, k: 0.638, l: 0.334, m: 0.981,
  n: 0.661, o: 0.608, p: 0.643, q: 0.629, r: 0.505, s: 0.51, t: 0.414, u: 0.65, v: 0.57, w: 0.86, x: 0.575, y: 0.587, z: 0.51,
  A: 0.76, B: 0.74, C: 0.712, D: 0.816, E: 0.675, F: 0.631, G: 0.774, H: 0.876, I: 0.434, J: 0.555, K: 0.828, L: 0.648, M: 0.955,
  N: 0.772, O: 0.8, P: 0.731, Q: 0.8, R: 0.79, S: 0.628, T: 0.721, U: 0.758, V: 0.737, W: 1.089, X: 0.742, Y: 0.7, Z: 0.652,
  ' ': 0.21, '-': 0.404, "'": 0.198, '’': 0.261, ',': 0.31, '.': 0.298, '!': 0.332, '?': 0.569,
};

/** A face to measure with: its advance table, the width of a character not in it, and its letter spacing (em). */
export interface NameFace {
  advance: Readonly<Record<string, number>>;
  wide: number;
  spacing: number;
}

/** The tile band's bold sans (its table already holds the -0.01em spacing). */
export const TILE_FACE: NameFace = { advance: ADVANCE, wide: WIDE, spacing: 0 };
/** The hand plaque's display serif at -0.01em. */
export const PLAQUE_FACE: NameFace = { advance: DISPLAY_ADVANCE, wide: 0.9, spacing: -0.01 };
/** The display serif with no letter spacing (the duel bar's names). */
export const DISPLAY_FACE: NameFace = { advance: DISPLAY_ADVANCE, wide: 0.9, spacing: 0 };

/** Estimated width (px) of `text` at `px`. */
export function textWidth(text: string, px: number, face: NameFace = TILE_FACE): number {
  let em = 0;
  for (const ch of text) em += (face.advance[ch] ?? face.wide) + face.spacing;
  return em * px * SAFETY;
}

/** The band's text room (px): the tile less its 2 px frame each side and 5% padding each side. */
export function nameRoom(w: number): number {
  return w * 0.9 - 4;
}

export interface TileNameFit {
  /** The name's lines as shown, top to bottom (each breaks after a space or a hyphen, or at a compound's join). */
  lines: string[];
  /** Each line ends at a compound's join: the band shows a hyphen after it (CSS), not in its text. */
  hy: boolean[];
  /** Each line's horizontal scale (1 = none; never under MIN_SQUEEZE). */
  squeeze: number[];
  /** Font size (px). */
  px: number;
  /** The band's height (px). */
  band: number;
  /** Even squeezed, some line can't hold its words: it ends in an ellipsis. */
  cut: boolean;
}

/**
 * One piece of a name that never breaks, and what joins it to the next: a space, nothing (it
 * ends in a hyphen of the name's own), or a soft join (a compound's halves: a line that breaks
 * there shows a hyphen).
 */
interface Piece {
  text: string;
  glue: ' ' | '' | 'soft';
}

/**
 * The name's pieces: its words, a hyphenated word split after its hyphen, and with `hyph` a
 * compound word split at its join.
 */
function pieces(name: string, hyph: boolean): Piece[] {
  const out: Piece[] = [];
  const ws = name.split(/\s+/).filter(Boolean);
  ws.forEach((w, wi) => {
    const parts = w.split(/(?<=-)/);
    parts.forEach((part, pi) => {
      const glue: Piece['glue'] = pi < parts.length - 1 || wi === ws.length - 1 ? '' : ' ';
      const at = hyph ? compoundSplit(part) : -1;
      if (at > 0) out.push({ text: part.slice(0, at), glue: 'soft' }, { text: part.slice(at), glue });
      else out.push({ text: part, glue });
    });
  });
  return out;
}

/** Lines and, for each, whether it ends at a compound's join (a hyphen shows). */
interface Wrapped {
  lines: string[];
  hy: boolean[];
}

/** A line as it shows: with its hyphen when it ends at a compound's join. */
const shown = (line: string, hy: boolean): string => (hy ? `${line}-` : line);

/**
 * Greedy wrap at `px` into lines of at most `room` px once squeezed to `squeeze`. Breaks only
 * between pieces: a piece wider than a line takes a line of its own (and overflows it).
 */
function wrap(ps: readonly Piece[], room: number, px: number, squeeze: number, face: NameFace): Wrapped {
  const lines: string[] = [];
  const hy: boolean[] = [];
  let cur = '';
  let glue: Piece['glue'] = '';
  for (const p of ps) {
    const next = cur === '' ? p.text : cur + (glue === ' ' ? ' ' : '') + p.text;
    if (cur === '' || textWidth(shown(next, p.glue === 'soft'), px, face) * squeeze <= room) cur = next;
    else {
      lines.push(cur);
      hy.push(glue === 'soft');
      cur = p.text;
    }
    glue = p.glue;
  }
  if (cur !== '') {
    lines.push(cur);
    hy.push(false);
  }
  return { lines, hy };
}

/**
 * Greedy word wrap at `px` into lines of at most `room` px once squeezed to `squeeze`. Never
 * breaks a word: a word wider than a line takes a line of its own (and overflows it).
 */
export function wrapWords(name: string, room: number, px: number, squeeze = 1): string[] {
  return wrap(pieces(name, false), room, px, squeeze, TILE_FACE).lines;
}

const fits = (w: Wrapped, room: number, px: number, squeeze: number, face: NameFace): boolean =>
  w.lines.every((l, i) => textWidth(shown(l, w.hy[i]), px, face) * squeeze <= room);

/** Each line's squeeze: none when it fits, else just enough, down to MIN_SQUEEZE. */
const squeezes = (w: Wrapped, room: number, px: number, face: NameFace): number[] =>
  w.lines.map((l, i) => {
    const k = room / textWidth(shown(l, w.hy[i]), px, face);
    return k >= 1 ? 1 : Math.max(MIN_SQUEEZE, Math.floor(k * 100) / 100);
  });

/** Lines past the `n`th run on in the `n`th (what doesn't fit ends in its ellipsis). */
function cutTo(w: Wrapped, n: number): Wrapped {
  if (w.lines.length <= n) return w;
  let rest = w.lines[n - 1];
  for (let i = n; i < w.lines.length; i++) rest += (w.hy[i - 1] || rest.endsWith('-') ? '' : ' ') + w.lines[i];
  return { lines: [...w.lines.slice(0, n - 1), rest], hy: [...w.hy.slice(0, n - 1), false] };
}

const cutTo2 = (w: Wrapped): Wrapped => cutTo(w, 2);

/**
 * The tries at the floor, in order: plain words first, then compounds broken at their joins;
 * each as `[most lines, squeeze]`.
 */
function atFloor(name: string, room: number, px: number, tries: ReadonlyArray<[number, number]>, face: NameFace): Wrapped | null {
  for (const hyph of [false, true]) {
    const ps = pieces(name, hyph);
    if (hyph && !ps.some((p) => p.glue === 'soft')) break;
    for (const [n, k] of tries) {
      const w = wrap(ps, room, px, k, face);
      if (w.lines.length <= n && fits(w, room, px, k, face)) return w;
    }
  }
  return null;
}

export function tileNameFit(name: string, w: number): TileNameFit {
  const room = nameRoom(w);
  const base = Math.max(NAME_FLOOR_PX, Math.round(w * NAME_SCALE * 10) / 10);
  const one = Math.round(w * TILE_RATIO * BAND_SHARE);
  const band = (n: number, px: number) => (n === 1 ? one : Math.max(one, Math.ceil(n * px * NAME_LINE + 4)));
  const shape = (wr: Wrapped, px: number, cut = false): TileNameFit => ({
    lines: wr.lines,
    hy: wr.hy,
    squeeze: squeezes(wr, room, px, TILE_FACE),
    px,
    band: band(wr.lines.length, px),
    cut,
  });
  if (textWidth(name, base) <= room) return shape({ lines: [name], hy: [false] }, base);
  // Two lines, stepping the size down to the floor.
  const plain = pieces(name, false);
  for (let px = base; ; px = Math.max(NAME_FLOOR_PX, Math.round((px - 0.5) * 10) / 10)) {
    const wr = wrap(plain, room, px, 1, TILE_FACE);
    if (wr.lines.length <= 2 && fits(wr, room, px, 1, TILE_FACE)) return shape(wr, px);
    if (px === NAME_FLOOR_PX) break;
  }
  const px = NAME_FLOOR_PX;
  // Then squeezed lines: two, or on a small tile three (plain first, then squeezed); first by
  // words, then with compounds broken at their joins.
  const tries: Array<[number, number]> = [
    [2, 1],
    [2, MIN_SQUEEZE],
  ];
  if (w < THREE_LINE_MAX_W) tries.push([3, 1], [3, MIN_SQUEEZE]);
  const ok = atFloor(name, room, px, tries, TILE_FACE);
  if (ok) return shape(ok, px);
  // Cut: two squeezed lines; what doesn't fit runs on in the second, which ends in an ellipsis
  // (a word wider than a line ends in one too).
  return shape(cutTo2(wrap(pieces(name, true), room, px, MIN_SQUEEZE, TILE_FACE)), px, true);
}

/** The plaque's name size: the 12 px floor (duel.css `.hand-name`). */
export const PLAQUE_PX = 12;

/**
 * The most lines a plaque takes (WP-20): a third only when that shows the name whole; the
 * plaque then grows into the art, and the P/T and reason glyph stand on it (duel.css
 * `.hand-slot.is-plaque3`).
 */
export const PLAQUE_MAX_LINES = 3;

/** The plaque's text room (px): the card less 4% each side and 2 px padding each side. */
export function plaqueRoom(cardW: number): number {
  return cardW * 0.92 - 4;
}

export interface PlaqueNameFit {
  lines: string[];
  hy: boolean[];
  squeeze: number[];
  cut: boolean;
}

const plaqueCache = new Map<string, PlaqueNameFit>();

/** The tries for up to `n` lines: each count plain, then squeezed. */
function lineTries(n: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let k = 1; k <= n; k++) out.push([k, 1], [k, MIN_SQUEEZE]);
  return out;
}

/**
 * The hand plaque's name: one or two lines at 12 px in the display face (a third when only that
 * shows it whole), broken between words, then (squeezed a little if need be) at a compound's
 * join; a name that still can't fit runs on in its last line, which ends in a clean ellipsis.
 */
export function plaqueNameFit(name: string, cardW: number, maxLines = PLAQUE_MAX_LINES): PlaqueNameFit {
  const key = `${name}|${Math.round(cardW * 2) / 2}|${maxLines}`;
  const hit = plaqueCache.get(key);
  if (hit) return hit;
  const room = plaqueRoom(cardW);
  const px = PLAQUE_PX;
  const two: Array<[number, number]> = [
    [2, 1],
    [2, MIN_SQUEEZE],
  ];
  const ok = atFloor(name, room, px, two, PLAQUE_FACE) ?? (maxLines >= 3 ? atFloor(name, room, px, lineTries(maxLines).filter(([n]) => n >= 3), PLAQUE_FACE) : null);
  // P10-ART-03: a third line is taken only when it makes the name whole; a name cut anyway
  // keeps the two-line plaque (no raised P/T, no art lost for an ellipsis).
  const wr = ok ?? cutTo(wrap(pieces(name, true), room, px, MIN_SQUEEZE, PLAQUE_FACE), Math.min(2, maxLines));
  const fit: PlaqueNameFit = { lines: wr.lines, hy: wr.hy, squeeze: squeezes(wr, room, px, PLAQUE_FACE), cut: !ok };
  if (plaqueCache.size > 600) plaqueCache.clear();
  plaqueCache.set(key, fit);
  return fit;
}

/**
 * A strip's name (LR-02, WP-20): the covered hand card's name, reading down the strip in the
 * display face at 12 px. Beside the cost pips when the strip is wide enough for the lines the
 * name needs ("side"); else below them ("top"), where the strip's whole width takes lines.
 * The pips stay in the strip's top-left corner either way.
 */
export interface StripNameFit extends PlaqueNameFit {
  /** The name runs beside the pips (the strip's whole height), not below them. */
  side: boolean;
}

/** A strip line's advance (px): 12 px at line-height 1.04 (duel.css `.hand-tab.is-strip .hand-name`). */
export const STRIP_LINE = 12.48;
/** The strip's pip column (15 px pips) and the gap after it (px). */
const STRIP_PIPS_W = 16;
/** The name box's padding: across (both sides together) and along (both ends together), px. */
const STRIP_PAD_X = 1;
const STRIP_PAD_Y = 8;
/** The tab's inset from the card's top and bottom (px), and the reason disc's room below a "top" tab. */
const STRIP_INSET = 8;
const STRIP_REASON = 19;
/** A 15 px pip, the next one overlapping it by 4 px (duel.css `.hand-tab-pips .pip + .pip`). */
const pipsHeight = (pips: number): number => (pips > 0 ? 15 + (pips - 1) * 11 : 0);

export interface StripSpec {
  /** The card's width (px); its height is 7/5 of it. */
  cardW: number;
  /** The strip tab's width (px). */
  stripW: number;
  /** Cost pips shown in the strip. */
  pips: number;
  /** The Windsown glyph sits under the pips. */
  glyph: boolean;
  /** The reason disc sits at the strip's foot. */
  reason: boolean;
}

/** Lines of `STRIP_LINE` that fit across `w` px of name box. */
const stripLines = (w: number): number => Math.max(0, Math.min(3, Math.floor((w - STRIP_PAD_X + 0.01) / STRIP_LINE)));

/** The name's length room (px) beside the pips, and below them. */
export function stripRooms(s: StripSpec): { side: number; top: number; sideLines: number; topLines: number } {
  const tab = (s.cardW * 7) / 5 - STRIP_INSET;
  const side = tab - STRIP_PAD_Y;
  const above = pipsHeight(s.pips) + (s.glyph ? 13 + 3 : 0) + (s.pips > 0 ? 3 : 0);
  const top = tab - (s.reason ? STRIP_REASON : 0) - above - STRIP_PAD_Y;
  return { side, top, sideLines: stripLines(s.stripW - STRIP_PIPS_W), topLines: Math.max(1, stripLines(s.stripW)) };
}

/** A strip's tries: one or two lines plain, then squeezed, then three. */
function stripTries(n: number): Array<[number, number]> {
  const out: Array<[number, number]> = [[1, 1]];
  if (n >= 2) out.push([2, 1]);
  out.push([1, MIN_SQUEEZE]);
  if (n >= 2) out.push([2, MIN_SQUEEZE]);
  if (n >= 3) out.push([3, 1], [3, MIN_SQUEEZE]);
  return out;
}

const stripCache = new Map<string, StripNameFit>();

/** The least room (px) a cut strip line needs: the name's first two letters and an ellipsis. */
export function stripCutMin(name: string, px = PLAQUE_PX): number {
  return textWidth(`${[...name.replace(/\s+/g, '')].slice(0, 2).join('')}…`, px, PLAQUE_FACE) + 1;
}

/**
 * A strip's name: beside the pips in as many lines as the strip has room for, when that shows it
 * whole; else below them, across the strip's width; else cut (beside the pips when there's room
 * for a line there, with a clean ellipsis at the end of its last line).
 */
export function stripNameFit(name: string, s: StripSpec): StripNameFit {
  const key = `${name}|${Math.round(s.cardW * 2) / 2}|${Math.round(s.stripW)}|${s.pips}|${s.glyph ? 1 : 0}|${s.reason ? 1 : 0}`;
  const hit = stripCache.get(key);
  if (hit) return hit;
  const r = stripRooms(s);
  const px = PLAQUE_PX;
  const make = (wr: Wrapped, room: number, side: boolean, cut: boolean): StripNameFit => ({
    lines: wr.lines,
    hy: wr.hy,
    squeeze: squeezes(wr, room, px, PLAQUE_FACE),
    cut,
    side,
  });
  let fit: StripNameFit | null = null;
  if (r.sideLines >= 1) {
    const ok = atFloor(name, r.side, px, stripTries(r.sideLines), PLAQUE_FACE);
    if (ok) fit = make(ok, r.side, true, false);
  }
  if (!fit && r.top > 0) {
    const ok = atFloor(name, r.top, px, stripTries(r.topLines), PLAQUE_FACE);
    if (ok) fit = make(ok, r.top, false, false);
  }
  if (!fit) {
    // Cut where more of the name shows: the longer run of lines.
    const side = r.sideLines >= 1 && r.side * r.sideLines >= r.top * r.topLines;
    const room = side ? r.side : Math.max(1, r.top);
    const n = side ? r.sideLines : r.topLines;
    // P10-ART-05: a cut line shows at least two letters and its ellipsis; a strip with less room
    // shows no name (its pips alone), never a bare initial with no sign of the cut.
    fit =
      room < stripCutMin(name, px)
        ? { lines: [], hy: [], squeeze: [], cut: true, side }
        : make(cutTo(wrap(pieces(name, true), room, px, MIN_SQUEEZE, PLAQUE_FACE), n), room, side, true);
  }
  if (stripCache.size > 1200) stripCache.clear();
  stripCache.set(key, fit);
  return fit;
}

/**
 * Close 2 V2: a talisman chip's name room (px). A lone chip has the row to itself; two share it,
 * less room when the row holds Spur talismans (their 44 px gems stand beside the chips: a 360 px
 * row holds two named chips and their gems). Three or more chips are compact and show no name.
 */
export function chipNameRoom(count: number, vw: number, spurs = false): number {
  if (count <= 1) return 140;
  if (spurs) return vw <= 380 ? 70 : 92;
  return vw <= 380 ? 86 : 100;
}

/** The ellipsis a cut name ends in. */
const ELLIPSIS = '\u2026';
/** Words a cut name never ends on. */
const WEAK_WORDS = new Set(['a', 'an', 'the', 'of', 'to', 'in', 'on', 'at', 'and', 'or', 'that', 'by', 'for', 'with']);

/**
 * Close 2 V2: a talisman chip's name in the bold UI face at the 12 px floor: one line when it fits,
 * else two broken between words (squeezed a little if need be, then at a compound's join). A name
 * that still can't fit ends its second line after a whole word, with an ellipsis: never mid-word
 * ("Patient Wate…", "Bone Wind-C…" before).
 */
export function chipNameFit(name: string, room: number): PlaqueNameFit {
  const px = NAME_FLOOR_PX;
  const ok = atFloor(
    name,
    room,
    px,
    [
      [1, 1],
      [1, MIN_SQUEEZE],
      [2, 1],
      [2, MIN_SQUEEZE],
    ],
    TILE_FACE,
  );
  if (ok) return { lines: ok.lines, hy: ok.hy, squeeze: squeezes(ok, room, px, TILE_FACE), cut: false };
  // Cut: the first line takes whole pieces while they fit (squeezed), the second while they
  // fit with the ellipsis after them.
  const ps = pieces(name, false);
  const join = (from: number, to: number): string => {
    let t = '';
    for (let i = from; i < to; i++) t += ps[i].text + (i < to - 1 && ps[i].glue === ' ' ? ' ' : '');
    return t;
  };
  // (the ellipsis measured as three dots: the table has no "…", and it runs wide in the bold face)
  const fitsRoom = (t: string) => textWidth(t.replace(ELLIPSIS, '...'), px, TILE_FACE) * MIN_SQUEEZE <= room;
  let n1 = 1;
  while (n1 < ps.length && fitsRoom(join(0, n1 + 1))) n1++;
  let n2 = n1;
  while (n2 < ps.length && fitsRoom(join(n1, n2 + 1) + ELLIPSIS)) n2++;
  // A cut never ends on a small word ("First Coin of / the…" reads as "First Coin…").
  const weak = (i: number) => ps[i].glue === ' ' && WEAK_WORDS.has(ps[i].text.toLowerCase());
  while (n2 > n1 && weak(n2 - 1)) n2--;
  if (n2 === n1) {
    while (n1 > 1 && (weak(n1 - 1) || !fitsRoom(join(0, n1) + ELLIPSIS))) n1--;
    n2 = n1;
  }
  const lines = n2 > n1 ? [join(0, n1), join(n1, n2) + ELLIPSIS] : [join(0, n1) + ELLIPSIS];
  const measured: Wrapped = { lines: lines.map((l) => l.replace(ELLIPSIS, '...')), hy: lines.map(() => false) };
  return { lines, hy: measured.hy, squeeze: squeezes(measured, room, px, TILE_FACE), cut: true };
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
