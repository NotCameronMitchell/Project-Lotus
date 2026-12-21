/**
 * The integration pass (plan 7.2 step 1, tuned for Apple emoji per 7.4).
 *
 * Every card that shows an emoji subject gets the same cheap treatment, with no
 * noise or edge filters (blurs only, the cheapest filter on WebKit):
 * - a dimmer halo behind the subject;
 * - a colour grade toward the scene's ambient light (at most 20%);
 * - a cast shadow projected away from the scene's light;
 * - a rim light on the side facing the light, only when that side is away from
 *   the emoji's own highlight (upper left), at most 40%;
 * - a thin keyline in the element's ink (60%), an outline of the glyph's alpha;
 * - grass and particles drawn over the subject's feet;
 * - a subject size from the card's cost and power/toughness, set from the em size
 *   with a 0.92 factor; a big spirit is pressed into the room under the cost pips
 *   and may reach past their line by 8% of its height at most (P8-ART-01).
 *
 * Apple Color Emoji is glossy and fills more of its em box than Noto or Twemoji,
 * which this sandbox renders. The caps below are the ones that look right on both
 * of those, so Apple (between them in shape, beyond them in gloss) stays inside.
 */
import type { Rng } from '../../engine/rng';
import type { CardDef } from '../../engine/types';
import { mix, tone } from './color';
import type { Palette } from './palettes';
import { H, W } from './scenery';
import { Svg, f } from './svg';

/** The calibration caps of plan 7.4. Tests pin every filter the pass writes to these. */
export const CAPS = {
  /** Rim light opacity, at most. */
  rimOpacity: 0.4,
  /** Colour grade strength, at most (a multiply toward the scene colour). */
  grade: 0.2,
  /** Keyline width at md, in CSS px. */
  keylinePx: 0.6,
  /** Keyline opacity (in the element's ink). */
  keylineOpacity: 0.6,
  /** Glyph em size = subject size × this. */
  emFactor: 0.92,
  /** A big spirit may reach above the head line (HEAD_LINE) by this share of its height, at most. */
  overflow: 0.08,
} as const;

/** The emoji font stack (7.4): Apple first, so iOS never falls back to a text glyph. */
export const EMOJI_FONT_STACK = `'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji'`;

const VS16 = '\uFE0F';

/** The subject string with emoji presentation forced: it always ends in VS16 (U+FE0F). */
export function emojiPresentation(glyph: string): string {
  return glyph.endsWith(VS16) ? glyph : glyph + VS16;
}

// ---------------------------------------------------------------------------
// The reference frame
// ---------------------------------------------------------------------------

/**
 * Scene units per CSS px in the md art window. The scene is 320 units wide and a
 * standard md face (150 px) shows all of it in a window about 140 px wide.
 */
export const MD_UNITS_PER_PX = W / 140;

/**
 * The top of the md reference window in scene units: a window of aspect 1.91
 * (49cqw tall, 93.6cqw wide) crops the 4:3 scene to 167.5 units of height, placed
 * at `object-position: 50% 68%`. Taller windows (plan LR-11) show more sky.
 */
export const FRAME_TOP = Math.round((H - W / 1.91) * 0.68);

/**
 * The cost pips' band at the top of the md window, in scene units (P8-ART-01). On a
 * 150 px face the pip row covers about the top 0.3 of the window's 168 units, from the
 * right edge to the middle (three discs) or further. Its line is the "frame" a big
 * spirit breaks: a head above it sits under the pips, and a short window (art-short)
 * that shows the subject's top would show the pips on its face.
 */
export const PIP_BAND = 50;

/** The line a spirit's head stays under, by at most CAPS.overflow of its height (scene y). */
export const HEAD_LINE = FRAME_TOP + PIP_BAND;

/**
 * The md cost-pip row in scene units (P9-ART-02), measured on 150 px full-art faces, the
 * smallest md, where a 20 px disc is widest in scene units. The discs end at x 301 and sit
 * 46 units apart. Their scene y moves with the window: from 60 (the standard window) down
 * to 162 (an art-short window that grew). A drawn spirit's head stays `clear` units left
 * of the row.
 */
export const MD_PIPS = { right: 301, step: 46, top: 60, bottom: 162, clear: 6 } as const;

/** How many discs CostPips draws for a cost: the number, then one per element pip (a free card may show its 0). */
export function pipCount(cost: CardDef['cost']): number {
  return Math.max(1, (cost.generic > 0 ? 1 : 0) + cost.pips.length);
}

/** The md cost-pip row's box (x0, y0, x1, y1) in scene units, at its widest and over every window. */
export function mdPipRow(def: CardDef): [number, number, number, number] {
  return [MD_PIPS.right - MD_PIPS.step * pipCount(def.cost), MD_PIPS.top, MD_PIPS.right, MD_PIPS.bottom];
}

/**
 * The cost-pip row a drawn rite keeps its main read clear of (R2-ART-01), in scene units.
 * Measured on the smallest faces that show pips over a rite's art: the compact md faces at
 * 360x640 (107 px wide, 18 px discs). There the discs end at x 310 and take 62 units each,
 * so three discs start at x 124 (on a 150 px face they start at 163: MD_PIPS). The row starts
 * about 9 units under the window's top and ends `band` units under it. A full window's top is
 * at most `top` (the standard md window), and a short window starts at the subject's focus
 * (its top less 8), so the row reaches down to max(top + band, subject top - 8 + band).
 */
export const RITE_PIPS = { right: 310, step: 62, top: 49, band: 64, clear: 10 } as const;

/** Where the rite pip row starts (scene x), by the card's cost. */
export function ritePipLeft(def: CardDef): number {
  return RITE_PIPS.right - RITE_PIPS.step * pipCount(def.cost);
}

/** How far down the rite pip row reaches (scene y), for a subject whose top is at `top`. */
export function ritePipBottom(top: number): number {
  return Math.max(RITE_PIPS.top, top - 8) + RITE_PIPS.band;
}

// ---------------------------------------------------------------------------
// Subject size
// ---------------------------------------------------------------------------

function manaValue(def: CardDef): number {
  return def.cost.generic + def.cost.pips.length;
}

/**
 * A spirit's "heft" in 0..1: 60% from power plus toughness (12 or more is full),
 * 40% from its cost (8 or more is full).
 */
export function spiritHeft(def: CardDef): number {
  const pt = Math.max(0, (def.power ?? 0) + (def.toughness ?? 0));
  const v = 0.6 * Math.min(1, pt / 12) + 0.4 * Math.min(1, manaValue(def) / 8);
  return Math.max(0, Math.min(1, v));
}

/** Smallest and largest spirit sizes (scene units, before the head-line fit). */
export const SPIRIT_SIZE = { min: 66, span: 140 } as const;

/**
 * Spirits up to this size keep their heft size. Bigger ones are pressed into the room
 * left under the head line, in order, so a 6/6 is still bigger than a 3/3 (P8-ART-01).
 */
export const SIZE_KNEE = 90;

/** Subject size (scene units) by type, cost and power/toughness: a 1/1 is small, a 6/6 breaks the frame. */
export function subjectSize(def: CardDef): number {
  const mv = Math.min(8, manaValue(def));
  switch (def.type) {
    case 'spirit': {
      let size = SPIRIT_SIZE.min + SPIRIT_SIZE.span * Math.pow(spiritHeft(def), 1.3);
      if (def.token) size *= 0.92;
      if (def.rarity === 'mythic') size += 6;
      return size;
    }
    // Rites, talismans and shrines keep v0.3.0's glyph size at low cost (78, 62 and 54
    // units of em) and grow a little with cost; the em is CAPS.emFactor × the size.
    case 'rite':
      return (78 + 3 * (mv - 2)) / CAPS.emFactor;
    case 'talisman':
      return (62 + 2 * mv) / CAPS.emFactor;
    default:
      return 54 / CAPS.emFactor;
  }
}

/**
 * The size at which an emoji spirit standing at `groundY` (raised by `lift`) reaches
 * above the head line by exactly the cap. The glyph spans `groundY - lift - 0.9 × size`
 * (top) to about the ground line.
 */
export function frameCapSize(groundY: number, lift: number): number {
  // top = groundY - lift - 0.9·size; allowed: top ≥ HEAD_LINE - overflow·em, em = emFactor·size
  return (groundY - lift - HEAD_LINE) / (0.9 - CAPS.overflow * CAPS.emFactor);
}

/** Share of the glyph's height above the head line (0 when it fits). */
export function frameOverflow(groundY: number, lift: number, size: number): number {
  const top = groundY - lift - 0.9 * size;
  return Math.max(0, HEAD_LINE - top) / (size * CAPS.emFactor);
}

/**
 * A spirit's size in a scene whose room allows `cap` at most (P8-ART-01). Sizes up to
 * SIZE_KNEE stay. Bigger ones ease toward the cap (a soft clip with slope 1 at the knee),
 * so a mid spirit keeps most of its size, the biggest come close to the cap, and heft
 * order is kept. When the room is below the knee (a high float), the cap simply holds.
 */
export function fitSpiritSize(size: number, cap: number): number {
  if (size <= SIZE_KNEE || cap <= SIZE_KNEE) return Math.min(size, cap);
  const room = cap - SIZE_KNEE;
  return cap - room * Math.exp(-(size - SIZE_KNEE) / room);
}

// ---------------------------------------------------------------------------
// Light, grade, rim, keyline
// ---------------------------------------------------------------------------

/** Unit vector from the subject toward the scene's light. */
export function lightDir(x: number, y: number, lightX: number, lightY: number): [number, number] {
  const dx = lightX - x;
  const dy = lightY - y;
  const l = Math.hypot(dx, dy) || 1;
  return [dx / l, dy / l];
}

/**
 * Rim light opacity: full cap only when the light is clearly to the right of the
 * subject (away from the emoji's own upper-left highlight), none when it is on
 * the left, a ramp in between.
 */
export function rimOpacity(x: number, lightX: number): number {
  const t = Math.max(0, Math.min(1, (lightX - x - 10) / 50));
  return Math.round(CAPS.rimOpacity * t * 100) / 100;
}

/** The scene's ambient colour for the grade: the light mixed into the mid sky, darker at night. */
export function ambientColor(p: Palette): string {
  return tone(mix(p.sky[1], p.light, 0.45), -0.3 * p.dark);
}

/** Grade strength by time of day: stronger at night, never above the cap. */
export function gradeStrength(p: Palette): number {
  return Math.min(CAPS.grade, 0.11 + 0.09 * p.dark);
}

function rgb01(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/**
 * The grade as a colour matrix: a multiply toward `tint` at `strength`, so each
 * channel keeps at least 1 − strength of its value. The tint is normalised (its
 * brightest channel is 1) before the night darkening, so the hue carries over.
 */
export function gradeMatrix(tint: string, strength: number): string {
  const g = Math.max(0, Math.min(CAPS.grade, strength));
  const [r, gg, b] = rgb01(tint);
  const k = (v: number) => String(Math.round((1 - g + g * v) * 1000) / 1000).replace(/^0\./, '.');
  return `${k(r)} 0 0 0 0 0 ${k(gg)} 0 0 0 0 0 ${k(b)} 0 0 0 0 0 1 0`;
}

/** Keyline blur in scene units: the outline's half-intensity width is about CAPS.keylinePx at md. */
export const KEYLINE_SD = Math.round(CAPS.keylinePx * MD_UNITS_PER_PX * 100) / 100;

export interface GlyphFilterOptions {
  ink: string;
  light: string;
  tint: string;
  grade: number;
  /** 0 → no rim light */
  rim: number;
  /** rim band offset toward the light (scene units) */
  rimDx: number;
  rimDy: number;
}

/**
 * One filter for an emoji subject: keyline (blurred alpha, sharpened, in ink at 60%),
 * the graded glyph, and the rim band on the light side. One blur, no noise.
 */
export function glyphFilter(s: Svg, o: GlyphFilterOptions): string {
  const id = s.id();
  const rim =
    o.rim > 0
      ? `<feOffset in="SourceAlpha" dx="${f(-o.rimDx)}" dy="${f(-o.rimDy)}" result="o"/>` +
        `<feComposite in="SourceAlpha" in2="o" operator="out" result="e"/>` +
        `<feFlood flood-color="${o.light}" flood-opacity="${f2(Math.min(CAPS.rimOpacity, o.rim))}"/><feComposite in2="e" operator="in" result="r"/>`
      : '';
  s.def(
    `<filter id="${id}" x="-15%" y="-15%" width="130%" height="130%" color-interpolation-filters="sRGB">` +
      `<feGaussianBlur in="SourceAlpha" stdDeviation="${f2(KEYLINE_SD)}" result="b"/>` +
      `<feComponentTransfer in="b" result="d"><feFuncA type="linear" slope="5" intercept="-.3"/></feComponentTransfer>` +
      `<feFlood flood-color="${o.ink}" flood-opacity="${f2(CAPS.keylineOpacity)}"/><feComposite in2="d" operator="in" result="k"/>` +
      `<feColorMatrix in="SourceGraphic" type="matrix" values="${gradeMatrix(o.tint, o.grade)}" result="g"/>` +
      rim +
      `<feMerge><feMergeNode in="k"/><feMergeNode in="g"/>${rim ? '<feMergeNode in="r"/>' : ''}</feMerge></filter>`,
  );
  return `url(#${id})`;
}

/** Two-decimal number for filter attributes. */
function f2(v: number): string {
  const r = Math.round(v * 100) / 100;
  return String(r).replace(/^0\./, '.');
}

// ---------------------------------------------------------------------------
// Cast shadow
// ---------------------------------------------------------------------------

/**
 * A silhouette filter (ink, blurred) for cast shadows. Returns `url(#id)`.
 * `sd` is the blur in the subject's own units.
 */
export function silhouetteFilter(s: Svg, ink: string, sd: number): string {
  const id = s.id();
  s.def(
    `<filter id="${id}" x="-30%" y="-30%" width="160%" height="160%"><feFlood flood-color="${ink}"/>` +
      `<feComposite in2="SourceAlpha" operator="in"/><feGaussianBlur stdDeviation="${f2(sd)}"/></filter>`,
  );
  return `url(#${id})`;
}

/**
 * The subject's silhouette laid flat on the ground at `groundY`, sheared away from
 * the light (`lx`, the light direction's x). `markup` is the subject as drawn.
 */
export function castShadow(s: Svg, markup: string, groundY: number, lx: number, ink: string, sd: number, floating: boolean): void {
  const k = -lx * 1.2;
  const flat = floating ? 0.16 : 0.3;
  const filter = silhouetteFilter(s, ink, sd);
  s.add(
    `<g transform="matrix(1 0 ${f2(-k)} ${f2(flat)} ${f(k * groundY)} ${f((1 - flat) * groundY)})" opacity="${floating ? '.26' : '.5'}">` +
      `<g filter="${filter}">${markup}</g></g>`,
  );
}

// ---------------------------------------------------------------------------
// Foreground over the subject's feet
// ---------------------------------------------------------------------------

/** Round-capped zero-length strokes draw dots compactly: "Mx,yh0". */
function dots(list: ReadonlyArray<readonly [number, number]>): string {
  return list.map(([x, y]) => `M${f(x)},${f(y)}h0`).join('');
}

/** Grass blades in front of the subject's base (round-capped strokes, grouped by colour). */
export function frontGrass(s: Svg, rng: Rng, cx: number, gy: number, half: number, colors: string[], n: number, hMin: number, hMax: number): void {
  const paths = colors.map(() => '');
  for (let i = 0; i < n; i++) {
    const x = cx + (rng.next() * 2 - 1) * half;
    const h = hMin + rng.next() * (hMax - hMin);
    const lean = (rng.next() * 2 - 1) * h * 0.35;
    const y0 = gy + 1 + rng.next() * 5;
    paths[rng.int(colors.length)] += `M${f(x)},${f(y0)}q${f(lean * 0.3)},${f(-h * 0.6)} ${f(lean)},${f(-h)}`;
  }
  paths.forEach((d, i) => {
    if (d) s.add(`<path d="${d}" stroke="${colors[i]}" stroke-width="1.5" fill="none" stroke-linecap="round"/>`);
  });
}

/** Small glowing particles drawn over the subject (embers, motes, spray, sparks). */
export function frontParticles(s: Svg, rng: Rng, box: [number, number, number, number], colors: string[], n: number, rMin: number, rMax: number): void {
  const groups = colors.map((): Array<[number, number]> => []);
  for (let i = 0; i < n; i++) {
    groups[rng.int(colors.length)].push([box[0] + rng.next() * (box[2] - box[0]), box[1] + rng.next() * (box[3] - box[1])]);
  }
  const r = (rMin + rMax) / 2;
  groups.forEach((g, i) => {
    if (!g.length) return;
    const d = dots(g);
    s.add(`<path d="${d}" stroke="${colors[i]}" stroke-width="${f(r * 5)}" stroke-linecap="round" opacity=".22"/><path d="${d}" stroke="${colors[i]}" stroke-width="${f(r * 2)}" stroke-linecap="round"/>`);
  });
}

/** Falling petals over the subject (bloom): round-capped capsules. */
export function frontPetals(s: Svg, rng: Rng, box: [number, number, number, number], colors: string[], n: number): void {
  const groups = colors.map(() => '');
  for (let i = 0; i < n; i++) {
    const x = box[0] + rng.next() * (box[2] - box[0]);
    const y = box[1] + rng.next() * (box[3] - box[1]);
    const a = rng.next() * Math.PI;
    const len = 1.8 + rng.next() * 1.2;
    groups[rng.int(colors.length)] += `M${f(x)},${f(y)}l${f(Math.cos(a) * len)},${f(Math.sin(a) * len)}`;
  }
  groups.forEach((d, i) => {
    if (d) s.add(`<path d="${d}" stroke="${colors[i]}" stroke-width="2.6" stroke-linecap="round" opacity=".92"/>`);
  });
}
