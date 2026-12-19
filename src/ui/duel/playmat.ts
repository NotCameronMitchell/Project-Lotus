/**
 * The playmat (plan AU-09): a procedural mat under each side of the board, drawn from that
 * side's elements (the enemy's from its opponent, yours from your deck's two main elements),
 * and a pond strip under the phase bar, where the Bud fan opens. Original motifs only: small
 * blossoms and leaves for Bloom, ripple rings for Tide, moons and stars for Shade, sparks for
 * Ember, pebbles and facets for Stone. Each mat is an SVG data: URL, built once per side and
 * element pair, and laid out by duel.css (`.playmat`); its colours stay faint so the board
 * reads as before.
 */
import { ELEMENT_INFO } from '../../engine';
import type { Element, PlayerId } from '../../engine';
import { hashString } from '../art';

/** The mat's drawing box; the SVG fills its box by `slice`, so its middle always shows. */
export const MAT_W = 420;
export const MAT_H = 320;

const f = (n: number): string => (Math.round(n * 10) / 10).toString();

/** The elements a mat shows: up to two, without repeats, in the order given. */
export function matElements(elements: readonly Element[] | null | undefined): Element[] {
  const out: Element[] = [];
  for (const e of elements ?? []) {
    if (e in ELEMENT_INFO && !out.includes(e)) out.push(e);
    if (out.length === 2) break;
  }
  return out;
}

/** A small seeded random source (mulberry32), so a mat is the same every time. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One motif of an element at (x, y), size s, turned r degrees, in colour c. */
export function motif(e: Element, x: number, y: number, s: number, r: number, c: string): string {
  const at = `transform="translate(${f(x)} ${f(y)}) rotate(${f(r)}) scale(${f(s / 10)})"`;
  switch (e) {
    case 'bloom': {
      // A five-petal blossom, or a leaf sprig.
      if (r % 2 < 1) {
        let petals = '';
        for (let i = 0; i < 5; i += 1) petals += `<ellipse cx="0" cy="-4.4" rx="2.6" ry="4.2" transform="rotate(${i * 72})"/>`;
        return `<g ${at} fill="${c}">${petals}<circle r="1.6" fill="#fff3c4"/></g>`;
      }
      return `<g ${at} fill="none" stroke="${c}" stroke-width="1.2" stroke-linecap="round"><path d="M-8 6Q0 0 8-6"/><path d="M-2 2Q-6-4-1-8Q2-3-2 2Z" fill="${c}"/><path d="M3-2Q7 3 2 7Q-1 2 3-2Z" fill="${c}"/></g>`;
    }
    case 'tide':
      // Ripple rings, or a curl of a wave.
      if (r % 2 < 1) return `<g ${at} fill="none" stroke="${c}" stroke-width="1"><ellipse rx="9" ry="3.6"/><ellipse rx="5.4" ry="2.1"/><ellipse rx="2" ry="0.8"/></g>`;
      return `<g ${at} fill="none" stroke="${c}" stroke-width="1.3" stroke-linecap="round"><path d="M-9 3Q-5-4 0 0T9-2"/><path d="M-6 7Q-2 2 3 5T10 4"/></g>`;
    case 'shade':
      // A crescent moon, or a four-point star.
      if (r % 2 < 1) return `<path ${at} fill="${c}" d="M3-8A8 8 0 1 0 3 8A6.4 6.4 0 1 1 3-8Z"/>`;
      return `<path ${at} fill="${c}" d="M0-7L1.4-1.4L7 0L1.4 1.4L0 7L-1.4 1.4L-7 0L-1.4-1.4Z"/>`;
    case 'ember':
      // A rising spark, or a flame tongue.
      if (r % 2 < 1) return `<g ${at} fill="${c}"><path d="M0-7L1.6-1.6L7 0L1.6 1.6L0 7L-1.6 1.6L-7 0L-1.6-1.6Z" opacity=".8"/><circle r="1.4" fill="#fff0c0"/></g>`;
      return `<path ${at} fill="${c}" d="M0 8C-5 8-6 3-3-1C-2 2 0 2 0 0C0-3-2-5 1-9C2-5 6-3 5 2C4.6 6 3 8 0 8Z"/>`;
    case 'stone':
    default:
      // A pebble, or a crystal facet.
      if (r % 2 < 1) return `<ellipse ${at} rx="7" ry="4.6" fill="none" stroke="${c}" stroke-width="1.1"/>`;
      return `<path ${at} fill="none" stroke="${c}" stroke-width="1.1" stroke-linejoin="round" d="M0-9L6-3L4 7L-4 7L-6-3Z M0-9L0 7 M-6-3L6-3"/>`;
  }
}

/**
 * The mat for one side as a standalone SVG. `side` turns the gradient so each mat brightens
 * toward the pond in the middle of the board.
 */
export function playmatSvg(side: PlayerId, elements: readonly Element[]): string {
  const els = matElements(elements);
  const [a, b] = els.length > 0 ? [ELEMENT_INFO[els[0]!].colors[0], ELEMENT_INFO[els[els.length - 1]!].colors[els.length > 1 ? 0 : 1]] : ['#c9c2e4', '#5b5578'];
  const rand = seeded(hashString(`playmat:${side}:${els.join('+')}`));
  const toPond = side === 'enemy' ? { y1: 0, y2: 1 } : { y1: 1, y2: 0 };
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MAT_W} ${MAT_H}" preserveAspectRatio="xMidYMid slice">`,
    '<defs>',
    `<linearGradient id="w" x1="0" y1="${toPond.y1}" x2="0" y2="${toPond.y2}">`,
    `<stop offset="0" stop-color="${a}" stop-opacity="0.02"/><stop offset="1" stop-color="${a}" stop-opacity="0.11"/>`,
    '</linearGradient>',
    `<linearGradient id="s" x1="0" y1="0" x2="1" y2="0">`,
    `<stop offset="0" stop-color="${a}" stop-opacity="0.08"/><stop offset="0.5" stop-color="${a}" stop-opacity="0"/><stop offset="1" stop-color="${b}" stop-opacity="0.08"/>`,
    '</linearGradient>',
    '</defs>',
    `<rect width="${MAT_W}" height="${MAT_H}" fill="url(#w)"/>`,
    `<rect width="${MAT_W}" height="${MAT_H}" fill="url(#s)"/>`,
  ];
  // Motifs on a jittered grid, so they spread evenly without lining up; two elements alternate.
  const cols = 7;
  const rows = 5;
  const cw = MAT_W / cols;
  const rh = MAT_H / rows;
  const kinds = els.length > 0 ? els : (['bloom'] as Element[]);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const e = kinds[(row + col) % kinds.length]!;
      const colour = ELEMENT_INFO[e].colors[0];
      const x = (col + 0.2 + rand() * 0.6) * cw;
      const y = (row + 0.2 + rand() * 0.6) * rh;
      const s = 9 + rand() * 9;
      const r = Math.floor(rand() * 360);
      const o = 0.1 + rand() * 0.08;
      parts.push(`<g opacity="${f(o)}">${motif(e, x, y, s, r, colour)}</g>`);
    }
  }
  // The edge of the mat toward the pond: a fine double line.
  const edge = side === 'enemy' ? MAT_H - 3 : 3;
  const edge2 = side === 'enemy' ? MAT_H - 7 : 7;
  parts.push(
    `<path d="M0 ${edge}H${MAT_W}" stroke="${a}" stroke-opacity="0.22" stroke-width="1"/>`,
    `<path d="M0 ${edge2}H${MAT_W}" stroke="${b}" stroke-opacity="0.12" stroke-width="0.6" stroke-dasharray="2 5"/>`,
    '</svg>',
  );
  return parts.join('');
}

/** The pond strip behind the phase bar: a band of water with ripple lines and two lily pads. */
export function pondStripSvg(): string {
  const lines: string[] = [];
  for (let i = 0; i < 6; i += 1) {
    const y = 22 + i * 12;
    const x0 = (i * 53) % 90;
    lines.push(`<path d="M${x0} ${y}q20-4 40 0t40 0" stroke="#a6ece6" stroke-opacity="${f(0.16 + (i % 3) * 0.05)}" stroke-width="1.1" fill="none" stroke-linecap="round"/>`);
    lines.push(`<path d="M${x0 + 140} ${y + 5}q16-3 32 0t32 0" stroke="#a6ece6" stroke-opacity="${f(0.12 + (i % 2) * 0.06)}" stroke-width="1" fill="none" stroke-linecap="round"/>`);
  }
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 100" preserveAspectRatio="none">',
    ...lines,
    // Lily pads at the ends of the tile (each with its notch).
    '<path d="M20 74a14 6 0 1 0 0.1 0Z" fill="#2f6f5e" fill-opacity="0.35"/>',
    '<path d="M20 74l9 -2l-2 5Z" fill="#14112c" fill-opacity="0.6"/>',
    '<path d="M236 30a11 4.6 0 1 0 0.1 0Z" fill="#2f6f5e" fill-opacity="0.3"/>',
    '</svg>',
  ].join('');
}

const urls = new Map<string, string>();

function toUrl(svg: string): string {
  return `url("data:image/svg+xml;charset=utf-8,${svg.replace(/[\n\r%#<>"{}|\\^`]/gu, (ch) => encodeURIComponent(ch))}")`;
}

/** The CSS `url(...)` of a side's mat (memoized). */
export function playmatUrl(side: PlayerId, elements: readonly Element[]): string {
  const key = `${side}:${matElements(elements).join('+')}`;
  let u = urls.get(key);
  if (!u) {
    u = toUrl(playmatSvg(side, elements));
    urls.set(key, u);
  }
  return u;
}

/** The CSS `url(...)` of the pond strip (memoized). */
export function pondStripUrl(): string {
  let u = urls.get('pond');
  if (!u) {
    u = toUrl(pondStripSvg());
    urls.set('pond', u);
  }
  return u;
}

/**
 * Where the mats meet: the middle of the phase bar, in px from the top of the board (null
 * when the bar is not laid out).
 */
export function matSplit(board: { top: number; height: number }, bar: { top: number; height: number } | null): number | null {
  if (!bar || bar.height === 0 || board.height === 0) return null;
  const y = bar.top - board.top + bar.height / 2;
  return Math.round(Math.max(0, Math.min(board.height, y)));
}
