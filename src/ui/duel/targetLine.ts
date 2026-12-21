/**
 * Close 2 V1: where an enemy cast's dashed line to its target is drawn, and where its ring sits.
 *
 * The line from the cast to its target passes the board's chrome on its way (the phase bar with
 * "Budding · … → …", your Tailwind and energy row, the bars): it crossed their text. It now leaves
 * a gap over each of those boxes, as if it ran under them. The ring sat on the target's middle,
 * which is the P/T badge's corner on a spirit tile and the heart of the life pill on a portrait:
 * it now marks the spirit's art (above its P/T) or the portrait's own circle.
 */

export interface Pt {
  x: number;
  y: number;
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** A piece of the line: its two ends, and how far along the whole line it starts (for the dash phase). */
export interface Piece {
  a: Pt;
  b: Pt;
  from: number;
}

/** Pieces shorter than this (px) are dropped: a stub of dash between two boxes reads as noise. */
const MIN_PIECE = 6;

/** The part [t0, t1] of a → b (0 at a, 1 at b) inside `box`, or null (Liang–Barsky). */
function inside(a: Pt, b: Pt, box: Box): [number, number] | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const edges: Array<[number, number]> = [
    [-dx, a.x - box.left],
    [dx, box.right - a.x],
    [-dy, a.y - box.top],
    [dy, box.bottom - a.y],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const r = q / p;
    if (p < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
    if (t0 > t1) return null;
  }
  return [t0, t1];
}

const contains = (box: Box, p: Pt): boolean => p.x >= box.left && p.x <= box.right && p.y >= box.top && p.y <= box.bottom;

/**
 * The line a → b with a gap over each box (grown by `pad` px). A box that holds either end is
 * left alone: the line has to start or arrive there.
 */
export function lineAround(a: Pt, b: Pt, boxes: readonly Box[], pad = 3): Piece[] {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len === 0) return [];
  const cuts: Array<[number, number]> = [];
  for (const raw of boxes) {
    const box = { left: raw.left - pad, top: raw.top - pad, right: raw.right + pad, bottom: raw.bottom + pad };
    if (contains(box, a) || contains(box, b)) continue;
    const hit = inside(a, b, box);
    if (hit) cuts.push(hit);
  }
  cuts.sort((p, q) => p[0] - q[0]);
  const at = (t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const out: Piece[] = [];
  let from = 0;
  const keep = (t0: number, t1: number) => {
    if ((t1 - t0) * len >= MIN_PIECE) out.push({ a: at(t0), b: at(t1), from: t0 * len });
  };
  for (const [t0, t1] of cuts) {
    if (t0 > from) keep(from, t0);
    from = Math.max(from, t1);
  }
  if (from < 1) keep(from, 1);
  return out;
}

/**
 * The ring on a spirit: the middle of its art, raised so the ring (radius `r`, its stroke
 * included) stays clear of the P/T badge; never above the art's top.
 */
export function ringOnArt(art: Box, pt: Box | null, r: number): Pt {
  const x = (art.left + art.right) / 2;
  let y = (art.top + art.bottom) / 2;
  if (pt && x + r > pt.left - 2 && x - r < pt.right + 2) y = Math.min(y, pt.top - r - 3);
  return { x, y: Math.max(y, art.top + r + 2) };
}
