/**
 * Procedural card illustrations. Each card gets a layered SVG scene seeded
 * from its id: sky and time of day, celestial bodies, distant silhouettes,
 * midground scenery, ground, the card's glyph as the subject (with aura, rim
 * light and shadow), keyword cues, rarity treatment and atmosphere.
 *
 * The scene is drawn once in a 320×240 space; variants only change the viewBox
 * ('portrait' is a tighter crop around the subject for small tiles).
 */
import { Rng } from '../../engine/rng';
import type { CardDef, Effect, Keyword } from '../../engine/types';
import { ELEMENT_INFO } from '../../engine/types';
import { mix, tone } from './color';
import {
  CAPS,
  EMOJI_FONT_STACK,
  HEAD_LINE,
  MD_PIPS,
  RITE_PIPS,
  ambientColor,
  castShadow,
  emojiPresentation,
  fitSpiritSize,
  frameCapSize,
  frontGrass,
  frontParticles,
  frontPetals,
  glyphFilter,
  gradeStrength,
  lightDir,
  mdPipRow,
  rimOpacity,
  ritePipBottom,
  ritePipLeft,
  subjectSize,
} from './integration';
import { BASE, resolvePalette } from './palettes';
import type { Palette, PaletteKey, Time } from './palettes';
import * as sc from './scenery';
import { H, W, rr } from './scenery';
import { riteMotifKind } from './motifs/kind';
import { shrineSigil } from './sigils';
import type { MotifPlace } from './motifs/types';
import { loadedSubject, subjectChunk } from './subjects/registry';
import type { HeadBox, SubjectDef } from './subjects/types';
import { Svg, esc, f, polyPath } from './svg';

export type ArtVariant = 'full' | 'portrait';

/** FNV-1a 32-bit hash of a string (stable seed per card id). */
export function hashString(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

interface Ctx {
  s: Svg;
  rng: Rng;
  p: Palette;
  def: CardDef;
  el: PaletteKey;
  el2: PaletteKey | null;
  horizon: number;
  /** top of the near ground plane (midground props stand just below it) */
  gy0: number;
  /** where the subject stands */
  groundY: number;
  sx: number;
  cy: number;
  size: number;
  /** how far a floating subject hovers above the ground line */
  lift: number;
  /** the subject's visible top and bottom (scene y), for the sm crop */
  top: number;
  bottom: number;
  /** a second random stream for the integration pass, so the scenery stays as v0.3.0 drew it */
  irng: Rng;
  /** the card's drawn subject, when the art-subjects chunk is loaded and has one */
  drawn: SubjectDef | undefined;
  lightX: number;
  lightY: number;
  water: boolean;
  underwater: boolean;
  interior: boolean;
  simple: boolean;
  floating: boolean;
  keywords: Keyword[];
  /** a rite drew its motif (the chunk is loaded) */
  motif?: boolean;
  /** a shrine drew its sigil */
  sigil?: boolean;
  /** the drawn subject's group id, when something (a phantom's after-images) reuses it */
  subjectRef?: string;
  /** a drawn rite's share of its size, when it shrank to keep its main read clear of the pips (R2-ART-01) */
  shrink: number;
  /** a drawn rite's own ground line (scene y), once it is drawn */
  drawnGround?: number;
}

type BiomeDraw = (c: Ctx) => void;

interface Biome {
  id: string;
  draw: BiomeDraw;
  /** the subject stands in water (reflection) */
  water?: boolean;
  underwater?: boolean;
  interior?: boolean;
  /** sky drawing is skipped (biome paints its own backdrop) */
  noSky?: boolean;
  /** usable for shrines/talismans (needs solid ground at the center) */
  solid?: boolean;
  /** relative pick weight (default 1) */
  weight?: number;
}

// ---------------------------------------------------------------------------
// Shared biome pieces
// ---------------------------------------------------------------------------

type Prop = (c: Ctx, x: number, y: number, k: number, side: -1 | 1) => void;

/** Props at the left and right thirds, never over the subject. */
function sides(c: Ctx, draw: (x: number, y: number, scale: number, side: -1 | 1) => void, both = true): void {
  const { rng } = c;
  const left = sc.rr(rng, 10, Math.max(14, c.sx - c.size * 0.75 - 16));
  const right = sc.rr(rng, Math.min(W - 14, c.sx + c.size * 0.75 + 16), W - 10);
  const first = rng.next() < 0.5;
  const y1 = c.gy0 + sc.rr(rng, 2, 10);
  const y2 = c.gy0 + sc.rr(rng, 2, 10);
  if (both || first) draw(left, y1, 0.75 + (y1 - c.horizon) / 120, -1);
  if (both || !first) draw(right, y2, 0.75 + (y2 - c.horizon) / 120, 1);
}

/** One random prop from the pool on each side (sometimes only one side). */
function props(c: Ctx, pool: Prop[], bothChance = 0.75): void {
  const left = c.rng.pick(pool);
  const right = c.rng.pick(pool);
  sides(c, (x, y, k, side) => (side < 0 ? left : right)(c, x, y, k, side), c.rng.next() < bothChance);
}

function farHills(c: Ctx, amp = 24): void {
  sc.hills(c.s, c.rng, c.horizon - 2, amp, c.p.layers[0]);
}

/** Middle hills, often with a band of distant trees peeking over them. */
function midHills(c: Ctx, amp = 16, trees: 'round' | 'pine' | null = null): void {
  if (trees && c.rng.next() < 0.7) {
    sc.treeLine(c.s, c.rng, c.horizon + sc.rr(c.rng, -2, 4), mix(c.p.layers[0], c.p.layers[1], 0.6), trees === 'pine');
  }
  sc.hills(c.s, c.rng, c.horizon + 8, amp, c.p.layers[1]);
}

function hazeBand(c: Ctx, y = c.horizon + 4, opacity = 0.55): void {
  sc.mist(c.s, y, 14, c.p.sky[2], opacity);
}

/** The near ground: plane, texture patches and sometimes a path to the subject. */
function ground(c: Ctx, path: 'path' | 'stones' | 'none' | 'any' = 'any'): void {
  const { s, rng, p } = c;
  sc.groundPlane(s, rng, p, c.gy0);
  sc.groundPatches(s, rng, c.gy0, 8, tone(p.ground[0], 0.35), tone(p.ground[1], -0.3));
  const kind = path === 'any' ? (rng.next() < 0.45 ? (rng.next() < 0.5 ? 'path' : 'stones') : 'none') : path;
  if (kind !== 'none' && !c.simple && c.def.type !== 'shrine') {
    sc.footpath(s, rng, c.sx, c.groundY + 2, mix(p.ground[0], kind === 'stones' ? p.rock : '#e8dcc0', 0.55), kind === 'stones');
  }
}

// prop pools ---------------------------------------------------------------

const cherry: Prop = (c, x, y, k) => sc.cherryTree(c.s, c.rng, x, y, k * 0.9, c.p);
const willow: Prop = (c, x, y, k) => sc.willow(c.s, c.rng, x, y, k, c.p);
const bamboo: Prop = (c, x, y) => sc.bamboo(c.s, c.rng, x, y + 4, sc.rr(c.rng, 80, 120), c.p);
const lantern =
  (light: string): Prop =>
  (c, x, y, k) =>
    sc.stoneLantern(c.s, x, y, k * 0.9, c.p.rock, light);
const paper =
  (color: string): Prop =>
  (c, x, y, k) =>
    sc.paperLantern(c.s, x, y - 34 * k, k, color, c.p.wood);
const bush: Prop = (c, x, y, k) => sc.bush(c.s, c.rng, x, y + 4, k, c.p);
const rockPile: Prop = (c, x, y) => sc.rocks(c.s, c.rng, x, y + 6, 4, c.p.rock);
const gateProp: Prop = (c, x, y, k) => sc.gate(c.s, x, y + 2, 44 * k, 40 * k, c.p.lacquer);
const pineProp: Prop = (c, x, y, k) => {
  sc.pine(c.s, c.rng, x, y, k, c.p.foliage[0], c.p.time === 'night' || c.el !== 'stone' ? undefined : '#f4f2ee');
  sc.pine(c.s, c.rng, x + 14 * k, y + 3, k * 0.75, c.p.foliage[0]);
};
const deadProp =
  (dark = 0): Prop =>
  (c, x, y, k) =>
    sc.deadTree(c.s, c.rng, x, y, k * 1.1, tone(c.p.layers[2], -dark));
const pillarProp: Prop = (c, x, y, k) => sc.pillar(c.s, x, y + 4, 11 * k, 60 * k, c.p.rock, c.rng.next() < 0.55, c.rng.next());
const crystalProp =
  (colors: string[]): Prop =>
  (c, x, y, k) =>
    sc.crystals(c.s, c.rng, x, y + 6, k, colors);
const cairnProp: Prop = (c, x, y, k) => sc.cairn(c.s, c.rng, x, y + 6, k, c.p.rock);
const mushroomProp: Prop = (c, x, y, k) => sc.mushrooms(c.s, c.rng, x, y + 6, k, '#6b4f9a', '#8ff0e6');
const monolithProp =
  (runes: string): Prop =>
  (c, x, y, k) =>
    sc.monolith(c.s, c.rng, x, y + 6, 14 * k, 44 * k, tone(c.p.rock, -0.2), runes);
const basaltProp: Prop = (c, x, y) => sc.basalt(c.s, c.rng, x, y + 4, 3 + c.rng.int(2), c.p.layers[2]);
const reedProp: Prop = (c, x, y) => sc.reeds(c.s, c.rng, x, y + 14, 7, c.p.foliage[0], c.p.wood);

const BLOOM_PROPS = [cherry, cherry, willow, bamboo, lantern('#ffe7a8'), bush, bush, gateProp];
const TIDE_PROPS = [reedProp, rockPile, lantern('#e8fbff'), paper('#8ff0ff')];
const SHADE_PROPS = [deadProp(0.3), deadProp(0.3), paper('#b48cff'), mushroomProp, pillarProp, monolithProp('#c9a8ff'), crystalProp(['#b48cff', '#8ff0e6'])];
const EMBER_PROPS = [basaltProp, deadProp(0.35), lantern('#ffb347'), rockPile, paper('#ff8a3a')];
const STONE_PROPS = [pineProp, pineProp, cairnProp, pillarProp, rockPile, crystalProp(['#a8e6ff', '#d1b3ff', '#ffe08a']), monolithProp('#ffe9b8')];

// ---------------------------------------------------------------------------
// Biomes per element
// ---------------------------------------------------------------------------

const BIOMES: Record<PaletteKey, Biome[]> = {
  bloom: [
    {
      id: 'meadow',
      solid: true,
      draw: (c) => {
        farHills(c, 30);
        hazeBand(c);
        midHills(c, 18, 'round');
        ground(c);
        props(c, BLOOM_PROPS, 0.6);
        sc.flowerDots(c.s, c.rng, c.gy0 + 6, H, 26, c.p.flowers);
      },
    },
    {
      id: 'temple',
      solid: true,
      draw: (c) => {
        sc.mountains(c.s, c.rng, c.horizon, 56, c.p.layers[0], { ridgeLight: c.p.light });
        hazeBand(c, c.horizon - 4);
        midHills(c, 22, 'round');
        sc.pagoda(c.s, sc.rr(c.rng, 40, 280), c.horizon + 2, 0.9, c.p.layers[2], 3 + c.rng.int(2), c.p.dark > 0.2 ? '#ffd68a' : undefined);
        ground(c, 'stones');
        props(c, BLOOM_PROPS);
      },
    },
    {
      id: 'bamboo',
      solid: true,
      draw: (c) => {
        farHills(c, 26);
        sc.gate(c.s, sc.rr(c.rng, 70, 250), c.horizon + 6, 40, 30, mix(c.p.lacquer, c.p.layers[1], 0.4));
        sc.mist(c.s, c.horizon + 6, 22, c.p.sky[2], 0.8);
        for (let i = 0; i < 3; i++) sc.bamboo(c.s, c.rng, sc.rr(c.rng, 0, W), c.horizon + 12, 60, { ...c.p, foliage: [c.p.layers[1], c.p.layers[1], c.p.layers[2]] });
        sc.mist(c.s, c.horizon + 16, 16, c.p.sky[2], 0.6);
        ground(c, 'path');
        sides(c, (x, y) => sc.bamboo(c.s, c.rng, x, y + 4, 110, c.p));
      },
    },
    {
      id: 'pond',
      water: true,
      draw: (c) => {
        farHills(c, 26);
        midHills(c, 12, 'round');
        sides(c, (x, _y, k) => sc.cherryTree(c.s, c.rng, x, c.horizon + 10, k * 0.6, c.p), c.rng.next() < 0.5);
        sc.waterPlane(c.s, c.rng, c.p, c.horizon + 10, c.p.light);
        sc.lotusPads(c.s, c.rng, sc.rr(c.rng, 50, 90), c.groundY + 10, 5, c.p);
        sc.lotusPads(c.s, c.rng, sc.rr(c.rng, 230, 270), c.groundY + 6, 4, c.p);
        sides(c, (x, y) => sc.reeds(c.s, c.rng, x, y + 20, 6, c.p.foliage[1], c.p.wood), false);
      },
    },
  ],
  tide: [
    {
      id: 'shore',
      solid: true,
      draw: (c) => {
        const { s, p, rng } = c;
        sc.seaStacks(s, rng, c.horizon + 1, p.layers[1], 1 + rng.int(3), p.layers[2]);
        sc.waterPlane(s, rng, p, c.horizon, '#ffffff');
        sc.reflectionPath(s, rng, c.lightX, c.horizon, p.light);
        const sand = s.linear([
          [0, mix('#e8d8a8', p.ground[0], 0.35)],
          [1, mix('#a08a60', p.ground[1], 0.5)],
        ]);
        const y = c.gy0 + 6;
        s.add(`<path d="M-10,${f(y + 4)}Q90,${f(y - 8)} 170,${f(y)}T330,${f(y - 2)}V240H-10Z" fill="${sand}"/>`);
        s.add(`<path d="M-10,${f(y + 4)}Q90,${f(y - 8)} 170,${f(y)}T330,${f(y - 2)}" stroke="#ffffff" stroke-width="1.6" fill="none" opacity=".55"/>`);
        sc.groundPatches(s, rng, y, 6, '#fff6dc', tone(p.ground[1], -0.2));
        props(c, [...TIDE_PROPS, gateProp]);
      },
    },
    {
      id: 'sea',
      water: true,
      draw: (c) => {
        sc.seaStacks(c.s, c.rng, c.horizon + 1, c.p.layers[1], 2 + c.rng.int(3), c.p.layers[2]);
        sc.waterPlane(c.s, c.rng, c.p, c.horizon, '#ffffff');
        sc.reflectionPath(c.s, c.rng, c.lightX, c.horizon, c.p.light);
        if (c.rng.next() < 0.45) sc.gate(c.s, sc.rr(c.rng, 30, 70) + (c.rng.next() < 0.5 ? 0 : 220), c.horizon + 30, 46, 40, c.p.lacquer);
        else sc.rocks(c.s, c.rng, c.rng.next() < 0.5 ? sc.rr(c.rng, 30, 80) : sc.rr(c.rng, 240, 290), c.horizon + 34, 4, c.p.rock);
        waveCrests(c);
      },
    },
    {
      id: 'lake',
      water: true,
      draw: (c) => {
        sc.mountains(c.s, c.rng, c.horizon, 50, c.p.layers[0], { snow: c.p.dark < 0.5 ? '#f4fbff' : undefined });
        hazeBand(c, c.horizon - 2, 0.7);
        sc.treeLine(c.s, c.rng, c.horizon - 2, c.p.layers[1], c.rng.next() < 0.6);
        sc.waterPlane(c.s, c.rng, c.p, c.horizon, c.p.light);
        sides(c, (x, y) => sc.reeds(c.s, c.rng, x, y + 16, 7, c.p.foliage[0], c.p.wood));
        sc.lotusPads(c.s, c.rng, c.sx + (c.rng.next() < 0.5 ? -80 : 80), c.groundY + 12, 5, c.p);
        if (c.rng.next() < 0.4) sc.paperLantern(c.s, sc.rr(c.rng, 40, 280), c.horizon + 20, 0.6, '#ffd68a');
      },
    },
    {
      id: 'deep',
      underwater: true,
      noSky: true,
      draw: (c) => {
        const { s, p, rng } = c;
        const fill = s.linear([
          [0, tone(p.light, -0.15)],
          [0.25, mix(p.sky[1], p.ground[0], 0.4)],
          [1, tone(p.ground[1], -0.3)],
        ]);
        s.add(`<rect width="${W}" height="${H}" fill="${fill}"/>`);
        sc.rays(s, rng, sc.rr(rng, 100, 220), -30, '#e8fbff', 6, 0.22, 0.7);
        sc.hills(s, rng, c.horizon + 10, 30, tone(p.layers[1], -0.2));
        sc.hills(s, rng, c.horizon + 24, 20, tone(p.layers[2], -0.25));
        const sand = s.linear([
          [0, mix('#d8c89a', p.ground[0], 0.5)],
          [1, mix('#8a7a5a', p.ground[1], 0.6)],
        ]);
        s.add(`<path d="M0,${f(c.gy0 + 6)}Q160,${f(c.gy0 - 6)} 320,${f(c.gy0 + 8)}V240H0Z" fill="${sand}"/>`);
        sc.groundPatches(s, rng, c.gy0 + 6, 6, '#fff6dc', tone(p.ground[1], -0.3));
        sides(c, (x, y, k, side) =>
          side < 0 ? sc.kelp(s, rng, x, y + 10, 90 * k, p.foliage[1]) : sc.coral(s, rng, x, y + 8, k * 1.2, rng.pick(['#ff8a9a', '#ffb36a', '#c58aff'])),
        );
        if (rng.next() < 0.6) sc.coral(s, rng, sc.rr(rng, 20, 300), H - 6, 1.4, rng.pick(['#ff8a9a', '#ffb36a', '#c58aff']));
        sc.bubbles(s, rng, 10, '#e8fbff');
      },
    },
    {
      id: 'falls',
      water: true,
      draw: (c) => {
        const { s, p, rng } = c;
        farHills(c, 20);
        const left = rng.next() < 0.5;
        const cx = left ? sc.rr(rng, 40, 80) : sc.rr(rng, 240, 280);
        const cliff = p.layers[2];
        s.add(
          `<path d="M${f(cx - 70)},240V${f(c.horizon - 70)}L${f(cx - 30)},${f(c.horizon - 80)}L${f(cx + 30)},${f(c.horizon - 76)}L${f(cx + 64)},${f(c.horizon - 50)}L${f(cx + 70)},240Z" fill="${cliff}"/>`,
        );
        sc.treeLine(s, rng, c.horizon - 76, cliff, true, cx - 34, cx + 30);
        const fall = s.linear([
          [0, '#ffffff', 0.95],
          [1, p.light, 0.55],
        ]);
        s.add(`<path d="M${f(cx - 14)},${f(c.horizon - 78)}h28L${f(cx + 20)},${f(c.horizon + 14)}h-40Z" fill="${fall}"/>`);
        s.add(
          `<path d="M${f(cx - 8)},${f(c.horizon - 74)}V${f(c.horizon + 10)}M${f(cx + 4)},${f(c.horizon - 74)}V${f(c.horizon + 12)}M${f(cx + 12)},${f(c.horizon - 70)}V${f(c.horizon + 8)}" stroke="${p.ground[0]}" stroke-width="1" opacity=".35"/>`,
        );
        sc.waterPlane(s, rng, p, c.horizon + 12, '#ffffff');
        sc.mist(s, c.horizon + 14, 14, '#ffffff', 0.7, cx, 50);
        sc.rocks(s, rng, left ? sc.rr(rng, 250, 290) : sc.rr(rng, 30, 70), c.groundY + 4, 4, p.rock);
      },
    },
  ],
  shade: [
    {
      id: 'spires',
      solid: true,
      draw: (c) => {
        sc.spires(c.s, c.rng, c.horizon + 2, c.p.layers[0], 4 + c.rng.int(4), '#c9a8ff');
        sc.mist(c.s, c.horizon + 2, 16, c.p.accent, 0.35);
        sc.mountains(c.s, c.rng, c.horizon + 14, 34, c.p.layers[1], { jag: 10 });
        ground(c);
        props(c, SHADE_PROPS);
      },
    },
    {
      id: 'deadwood',
      solid: true,
      draw: (c) => {
        farHills(c, 18);
        for (let i = 0; i < 4; i++) sc.deadTree(c.s, c.rng, sc.rr(c.rng, 0, W), c.horizon + 6, 0.55, c.p.layers[1]);
        sc.mist(c.s, c.horizon + 8, 18, c.p.accent, 0.4);
        ground(c, 'path');
        props(c, [deadProp(0.3), deadProp(0.3), paper('#b48cff'), mushroomProp]);
        sc.fireflies(c.s, c.rng, 6, '#8ff0e6', 60, c.groundY);
      },
    },
    {
      id: 'grotto',
      solid: true,
      weight: 0.7,
      noSky: true,
      draw: (c) => {
        const { s, p, rng } = c;
        const back = s.radial(
          [
            [0, mix(p.accent, p.sky[1], 0.5)],
            [0.5, p.sky[1]],
            [1, tone(p.sky[0], -0.4)],
          ],
          0.5,
          0.55,
          0.7,
        );
        s.add(`<rect width="${W}" height="${H}" fill="${back}"/>`);
        sc.spires(s, rng, c.horizon + 4, mix(p.layers[0], p.sky[1], 0.4), 3, '#8ff0e6');
        sc.hills(s, rng, c.horizon + 4, 18, p.layers[1]);
        ground(c);
        // cave mouth and stalactites
        const rock = tone(p.layers[2], -0.35);
        let d = `M0,0H${W}V${f(rr(rng, 26, 40))}`;
        for (let x = W; x > 0; x -= 16) d += `L${f(x - 8)},${f(rr(rng, 30, 64))}L${f(x - 16)},${f(rr(rng, 14, 34))}`;
        d += 'Z';
        s.add(`<path d="${d}" fill="${rock}"/>`);
        s.add(
          `<path d="M0,0V240H${f(rr(rng, 16, 34))}Q${f(rr(rng, 30, 50))},120 ${f(rr(rng, 10, 26))},0ZM320,0V240H${f(W - rr(rng, 16, 34))}Q${f(W - rr(rng, 30, 50))},120 ${f(W - rr(rng, 10, 26))},0Z" fill="${rock}"/>`,
        );
        props(c, [mushroomProp, crystalProp(['#b48cff', '#8ff0e6']), monolithProp('#8ff0e6')], 0.9);
      },
    },
    {
      id: 'moongate',
      solid: true,
      draw: (c) => {
        farHills(c, 20);
        midHills(c, 10, 'pine');
        sc.gate(c.s, sc.rr(c.rng, 90, 230), c.horizon + 10, 70, 56, tone(c.p.lacquer, -0.2));
        sc.mist(c.s, c.horizon + 10, 14, c.p.accent, 0.35);
        ground(c, 'stones');
        props(c, [pillarProp, pillarProp, paper('#b48cff'), monolithProp('#c9a8ff')]);
      },
    },
  ],
  ember: [
    {
      id: 'volcano',
      solid: true,
      draw: (c) => {
        sc.mountains(c.s, c.rng, c.horizon, 40, c.p.layers[0], { jag: 8 });
        sc.volcano(c.s, c.rng, sc.rr(c.rng, 60, 260), c.horizon + 6, sc.rr(c.rng, 70, 100), sc.rr(c.rng, 55, 80), c.p.layers[1], '#ff7a2a');
        sc.mist(c.s, c.horizon + 4, 12, '#ff9a4a', 0.35);
        ground(c, 'none');
        lavaRiver(c);
        props(c, [basaltProp, basaltProp, rockPile], 0.4);
      },
    },
    {
      id: 'badlands',
      solid: true,
      draw: (c) => {
        sc.mesas(c.s, c.rng, c.horizon + 2, c.p.layers[0], 3, c.p.light);
        sc.mist(c.s, c.horizon + 2, 10, c.p.sky[2], 0.6);
        sc.mesas(c.s, c.rng, c.horizon + 14, c.p.layers[1], 2, c.p.light);
        ground(c);
        props(c, EMBER_PROPS);
      },
    },
    {
      id: 'forge',
      solid: true,
      draw: (c) => {
        farHills(c, 16);
        for (let i = 0; i < 3; i++)
          sc.pagoda(c.s, 40 + i * 120 + sc.rr(c.rng, -30, 30), c.horizon + 6, sc.rr(c.rng, 0.6, 1), c.p.layers[1], 2 + c.rng.int(3), '#ffb347');
        sc.mist(c.s, c.horizon + 8, 14, '#ff8a3a', 0.4);
        ground(c, 'stones');
        props(c, [lantern('#ffb347'), lantern('#ffb347'), paper('#ff8a3a'), basaltProp]);
      },
    },
    {
      id: 'ashfield',
      solid: true,
      draw: (c) => {
        sc.mountains(c.s, c.rng, c.horizon, 30, c.p.layers[0], { jag: 6 });
        sc.mist(c.s, c.horizon, 18, '#ff6a2a', 0.45);
        for (let i = 0; i < 3; i++) sc.deadTree(c.s, c.rng, sc.rr(c.rng, 0, W), c.horizon + 8, 0.5, c.p.layers[1]);
        ground(c);
        props(c, [deadProp(0.3), deadProp(0.3), rockPile, basaltProp]);
        sc.motes(c.s, c.rng, 24, '#bfb0a8', 0.6);
      },
    },
  ],
  stone: [
    {
      id: 'peaks',
      solid: true,
      draw: (c) => {
        sc.mountains(c.s, c.rng, c.horizon - 4, 80, c.p.layers[0], { snow: '#f8f6f2', ridgeLight: c.p.light });
        hazeBand(c, c.horizon - 6, 0.6);
        sc.mountains(c.s, c.rng, c.horizon + 10, 42, c.p.layers[1], { snow: '#efece6' });
        sc.treeLine(c.s, c.rng, c.horizon + 12, mix(c.p.layers[1], c.p.foliage[0], 0.5), true);
        ground(c);
        props(c, STONE_PROPS);
      },
    },
    {
      id: 'canyon',
      solid: true,
      draw: (c) => {
        sc.mesas(c.s, c.rng, c.horizon, c.p.layers[0], 3, c.p.light);
        sc.arch(c.s, sc.rr(c.rng, 50, 270), c.horizon + 12, 46, 44, c.p.layers[1]);
        hazeBand(c, c.horizon + 8, 0.5);
        ground(c);
        props(c, [cairnProp, cairnProp, rockPile, monolithProp('#ffe9b8')]);
      },
    },
    {
      id: 'cavern',
      solid: true,
      weight: 0.55,
      noSky: true,
      draw: (c) => {
        const { s, p, rng } = c;
        const back = s.radial(
          [
            [0, mix('#ffe9b8', p.sky[1], 0.6)],
            [0.6, tone(p.layers[1], -0.2)],
            [1, tone(p.layers[2], -0.5)],
          ],
          0.5,
          0.5,
          0.7,
        );
        s.add(`<rect width="${W}" height="${H}" fill="${back}"/>`);
        sc.mountains(s, rng, c.horizon + 8, 40, tone(p.layers[1], -0.25), { jag: 14 });
        ground(c);
        const rock = tone(p.layers[2], -0.45);
        let d = 'M0,0H320V20';
        for (let x = W; x > 0; x -= 20) d += `L${f(x - 10)},${f(rr(rng, 28, 58))}L${f(x - 20)},${f(rr(rng, 14, 26))}`;
        s.add(`<path d="${d}Z" fill="${rock}"/>`);
        sides(c, (x, y, k) => sc.crystals(s, rng, x, y + 8, k * 1.1, ['#a8e6ff', '#d1b3ff', '#ffe08a']));
      },
    },
    {
      id: 'ruins',
      solid: true,
      draw: (c) => {
        farHills(c, 22);
        midHills(c, 12, 'round');
        sc.monolith(c.s, c.rng, sc.rr(c.rng, 60, 260), c.horizon + 8, 16, 46, c.p.layers[1], '#ffe9b8');
        hazeBand(c, c.horizon + 6, 0.45);
        ground(c, 'stones');
        props(c, [pillarProp, pillarProp, cairnProp, monolithProp('#ffe9b8')]);
      },
    },
  ],
  none: [
    {
      id: 'sanctum',
      solid: true,
      interior: true,
      noSky: true,
      draw: (c) => {
        const { s, p, rng } = c;
        const wall = s.linear([
          [0, tone(p.sky[0], -0.2)],
          [1, p.sky[1]],
        ]);
        s.add(`<rect width="${W}" height="${H}" fill="${wall}"/>`);
        // arched windows with sky light
        const win = s.linear([
          [0, mix(p.light, p.sky[2], 0.4)],
          [1, p.sky[1]],
        ]);
        for (const x of [60, 160, 260]) {
          s.add(`<path d="M${x - 18},${f(c.gy0)}V70A18,18 0 0,1 ${x + 18},70V${f(c.gy0)}Z" fill="${win}" opacity=".8"/>`);
          s.add(`<path d="M${x},52V${f(c.gy0)}M${x - 18},100H${x + 18}" stroke="${tone(p.sky[0], -0.3)}" stroke-width="2"/>`);
        }
        sc.rays(s, rng, 160, 40, p.light, 5, 0.12, 0.5);
        // tiled floor in perspective
        const floor = s.linear([
          [0, tone(p.ground[0], -0.1)],
          [1, p.ground[1]],
        ]);
        s.add(`<rect y="${f(c.gy0)}" width="${W}" height="${f(H - c.gy0)}" fill="${floor}"/>`);
        let d = '';
        for (let i = -6; i <= 6; i++) d += `M${f(160 + i * 14)},${f(c.gy0)}L${f(160 + i * 60)},240`;
        for (let y = c.gy0 + 6, k = 6; y < H; k *= 1.45, y += k) d += `M0,${f(y)}H320`;
        s.add(`<path d="${d}" stroke="${tone(p.ground[0], 0.25)}" stroke-width=".8" opacity=".35"/>`);
        sides(c, (x, y, k) => sc.pillar(s, x < 160 ? 18 : 302, y + 40, 22 * k, 220, p.rock, false, 0));
        sc.paperLantern(s, sc.rr(rng, 80, 120), 40, 0.9, '#ffd68a', '#2a2438');
        sc.paperLantern(s, sc.rr(rng, 200, 240), 46, 0.8, '#ffd68a', '#2a2438');
      },
    },
    {
      id: 'astral',
      solid: true,
      noSky: true,
      draw: (c) => {
        const { s, p, rng } = c;
        s.add(`<rect width="${W}" height="${H}" fill="${tone(p.sky[0], -0.3)}"/>`);
        for (let i = 0; i < 3; i++) {
          const hue = rng.pick(['#7a4aff', '#ff5ab0', '#3ad0ff', '#ffb347']);
          sc.mist(s, sc.rr(rng, 30, 160), sc.rr(rng, 30, 60), hue, 0.35, sc.rr(rng, 40, 280), sc.rr(rng, 60, 120));
        }
        sc.starField(s, rng, 60, H, '#ffffff');
        const pr = sc.rr(rng, 12, 22);
        const px = sc.rr(rng, 30, 290);
        const py = sc.rr(rng, 26, 70);
        const planet = s.radial([
          [0, tone(p.accent, 0.3)],
          [0.7, mix(p.accent, '#5a4a9a', 0.5)],
          [1, '#2a2048'],
        ], 0.35, 0.35, 0.75);
        s.add(`<circle cx="${f(px)}" cy="${f(py)}" r="${f(pr)}" fill="${planet}"/>`);
        s.add(`<ellipse cx="${f(px)}" cy="${f(py)}" rx="${f(pr * 1.9)}" ry="${f(pr * 0.45)}" fill="none" stroke="${p.light}" stroke-width="1.4" opacity=".6" transform="rotate(-18 ${f(px)} ${f(py)})"/>`);
        // floating island under the subject
        const isle = s.linear([
          [0, tone(p.rock, 0.1)],
          [1, tone(p.rock, -0.7)],
        ]);
        const islet = (x: number, y: number, w: number) => {
          s.add(
            `<path d="M${f(x - w)},${f(y)}Q${f(x - w * 0.8)},${f(y + w * 0.35)} ${f(x - w * 0.35)},${f(y + w * 0.5)}Q${f(x - w * 0.1)},${f(y + w * 0.95)} ${f(x + w * 0.05)},${f(y + w * 1.1)}Q${f(x + w * 0.3)},${f(y + w * 0.6)} ${f(x + w * 0.6)},${f(y + w * 0.4)}Q${f(x + w * 0.9)},${f(y + w * 0.25)} ${f(x + w)},${f(y)}Z" fill="${isle}"/>`,
          );
          s.add(`<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(w)}" ry="${f(w * 0.12)}" fill="${p.foliage[1]}"/>`);
          s.add(`<path d="M${f(x - w * 0.9)},${f(y - w * 0.04)}h${f(w * 1.8)}" stroke="${p.foliage[2]}" stroke-width="1.2" opacity=".7"/>`);
        };
        islet(c.sx, c.groundY + 2, 96);
        for (let i = 0; i < 2; i++) islet(i ? sc.rr(rng, 250, 300) : sc.rr(rng, 20, 70), sc.rr(rng, 90, 150), sc.rr(rng, 12, 20));
      },
    },
  ],
};

// ---------------------------------------------------------------------------
// Extra scenery that needs the context
// ---------------------------------------------------------------------------

function waveCrests(c: Ctx): void {
  const { s, rng } = c;
  let d = '';
  for (let i = 0; i < 4; i++) {
    const y = c.horizon + 30 + i * 18 + sc.rr(rng, -4, 4);
    const amp = 2 + i * 1.2;
    const len = 26 + i * 10;
    let x = sc.rr(rng, -len, 0);
    d += `M${f(x)},${f(y)}`;
    while (x < W + len) {
      d += `q${f(len / 4)},${f(-amp * 2)} ${f(len / 2)},0t${f(len / 2)},0`;
      x += len;
    }
  }
  s.add(`<path d="${d}" stroke="#ffffff" stroke-width="1.2" fill="none" opacity=".35"/>`);
}

function lavaRiver(c: Ctx): void {
  const { s, rng } = c;
  const left: Array<[number, number]> = [];
  const right: Array<[number, number]> = [];
  const side = rng.next() < 0.5 ? -1 : 1;
  let x = c.sx + side * sc.rr(rng, 40, 90);
  for (let y = c.gy0; y <= H + 4; y += 12) {
    const t = (y - c.gy0) / (H - c.gy0);
    const w = 2 + t * 22;
    x += sc.rr(rng, -10, 10) + side * t * 6;
    left.push([x - w, y]);
    right.push([x + w, y]);
  }
  const path = polyPath([...left, ...right.reverse()]);
  const fill = s.linear([
    [0, '#ffe08a'],
    [0.5, '#ff8a2a'],
    [1, '#d8341a'],
  ]);
  s.add(`<path d="${path}" fill="none" stroke="#ff6a1a" stroke-width="6" opacity=".35"/>`);
  s.add(`<path d="${path}" fill="${fill}"/>`);
}

// ---------------------------------------------------------------------------
// Subjects
// ---------------------------------------------------------------------------

/** The glyph as SVG text at em size `em`, centred on (x, y), with emoji presentation forced (7.4). */
function glyphText(c: Ctx, x: number, y: number, em: number, extra = ''): string {
  c.s.style(`text{font-family:${EMOJI_FONT_STACK}}`);
  return `<text x="${f(x)}" y="${f(y)}" font-size="${f(em)}" text-anchor="middle" dominant-baseline="central"${extra}>${esc(emojiPresentation(c.def.glyph))}</text>`;
}

function aura(c: Ctx, x: number, y: number, r: number, color: string, strength: number): void {
  const g = c.s.radial([
    [0, color, strength],
    [0.45, color, strength * 0.4],
    [1, color, 0],
  ]);
  c.s.add(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${g}"/>`);
}

function groundShadow(c: Ctx, x: number, y: number, rx: number, strength: number): void {
  const g = c.s.radial([
    [0, '#000000', strength],
    [1, '#000000', 0],
  ]);
  c.s.add(`<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(rx * 0.22)}" fill="${g}"/>`);
}

/** A reflection of `markup` in still water at the ground line, with ripples. */
function reflection(c: Ctx, markup: string, x: number, width: number): void {
  const g = c.s.blur(1.2);
  c.s.add(`<g transform="translate(0 ${f(2 * c.groundY)}) scale(1 -1)" opacity=".3" filter="${g}">${markup}</g>`);
  const ripple = tone(c.p.light, 0.2);
  c.s.add(
    `<g fill="none" stroke="${ripple}" stroke-width="1" opacity=".55"><ellipse cx="${f(x)}" cy="${f(c.groundY)}" rx="${f(width * 0.42)}" ry="${f(width * 0.07)}"/><ellipse cx="${f(x)}" cy="${f(c.groundY + 3)}" rx="${f(width * 0.62)}" ry="${f(width * 0.1)}" opacity=".6"/></g>`,
  );
}

/**
 * An emoji subject with the integration pass (7.2 step 1, 7.4): a cast shadow
 * (spirits only), the keyline, the grade and the rim light in one filter.
 */
function drawGlyph(c: Ctx, x: number, y: number, size: number, shadowGround: number | null): void {
  const em = size * CAPS.emFactor;
  const [lx, ly] = lightDir(x, y, c.lightX, c.lightY);
  const bare = glyphText(c, x, y, em);
  if (c.water && !c.floating && shadowGround !== null) reflection(c, bare, x, size);
  else if (shadowGround !== null) castShadow(c.s, bare, c.floating ? c.groundY + 6 : shadowGround, lx, c.p.ink, em * 0.03, c.floating);
  const rimD = Math.max(1.6, em * 0.028);
  const filter = glyphFilter(c.s, {
    ink: c.p.ink,
    light: c.p.light,
    tint: ambientColor(c.p),
    grade: gradeStrength(c.p),
    rim: rimOpacity(x, c.lightX),
    rimDx: Math.abs(lx) * rimD,
    rimDy: ly * rimD * 0.4,
  });
  c.s.add(glyphText(c, x, y, em, ` filter="${filter}"`));
}

/** The scene facts a drawn subject draws with. */
function subjectMeta(c: Ctx): import('./subjects/types').SubjectMeta {
  return { el: c.el, ink: c.p.ink, light: c.p.light, glow: c.p.accent, foliage: c.p.foliage, particles: c.p.particles, dark: c.p.dark };
}

/** A drawn subject's scale (scene units per subject unit) at subject size `size`. */
function drawnScale(subj: SubjectDef, size: number): number {
  return ((size * CAPS.emFactor) / 100) * (subj.scale ?? 1);
}

/** Which way a drawn subject faces at x: 1 as drawn (lit from the left), -1 mirrored (the light is on its right). */
function facing(x: number, lightX: number): 1 | -1 {
  return lightX > x + 8 ? -1 : 1;
}

type Box = [number, number, number, number];

/** One of a drawn subject's head boxes (SubjectDef.head) in scene units, standing on `ground` at x at scale k. */
function headBox(head: HeadBox, k: number, x: number, ground: number, lightX: number): Box {
  const flip = facing(x, lightX);
  const a = x + head[0] * k * flip;
  const b = x + head[2] * k * flip;
  return [Math.min(a, b), ground + (head[1] - 44) * k, Math.max(a, b), ground + (head[3] - 44) * k];
}

/** The most a spirit steps left to keep its head clear of the cost pips (scene units). */
const PIP_STEP_MAX = 40;

/**
 * Keep a drawn spirit's heads clear of the md cost pips (P9-ART-02). Returns the spirit's x
 * and the scene's light x. A head that reaches under the pip row (MD_PIPS) steps the spirit
 * left by the overlap. When facing the other way saves 8 units or more of that step, the
 * light moves to the other side of the sky instead, so the spirit is still lit from the side
 * it faces.
 */
function clearOfPips(def: CardDef, heads: readonly HeadBox[], k: number, sx: number, ground: number, lightX: number): [number, number] {
  const [x0, y0, , y1] = mdPipRow(def);
  const limit = x0 - MD_PIPS.clear;
  const place = (lx: number): number => {
    let x = sx;
    // a step left can turn the spirit (the light is then on its right), so settle again
    for (let i = 0; i < 3; i++) {
      let over = 0;
      for (const head of heads) {
        const box = headBox(head, k, x, ground, lx);
        if (box[3] >= y0 && box[1] <= y1) over = Math.max(over, box[2] - limit);
      }
      if (over <= 0) break;
      x = Math.max(sx - PIP_STEP_MAX, x - over);
    }
    return x;
  };
  const kept = place(lightX);
  const turned = place(W - lightX);
  return sx - turned <= sx - kept - 8 ? [turned, W - lightX] : [kept, lightX];
}

/** The most a drawn rite steps left to keep its main read clear of the cost pips (scene units). */
const RITE_STEP_MAX = 56;

/** The sizes a drawn rite may shrink to, in turn, when stepping left is not enough (R2-ART-01). */
const RITE_SHRINK = [1, 0.92, 0.85] as const;

interface RitePlace {
  x: number;
  lightX: number;
  shrink: number;
  /** where the drawing's middle floats (scene y) */
  cy: number;
  /** how far the main read still reaches under the pips (0 when clear) */
  over: number;
}

/**
 * Keep a drawn rite's main read (SubjectDef.head) clear of the cost pips on the smallest
 * faces (RITE_PIPS, R2-ART-01). The rite floats with its drawing's middle at cy. A box that
 * reaches under the pip row steps the rite left, by up to RITE_STEP_MAX; the light may move
 * to the other side of the sky when the mirrored drawing needs a shorter step (as for
 * spirits), or low into the left sky. When no step is enough, the drawing shrinks a step
 * at a time, its ground line kept, so it also sinks under the row on a full window.
 */
function riteClearOfPips(def: CardDef, subj: SubjectDef, size: number, sx: number, cy: number, lightX: number): RitePlace {
  const heads = subj.head ?? [];
  const span = 44 - (subj.top ?? -50);
  const k0 = drawnScale(subj, size);
  const ground = cy + (span / 2) * k0;
  const limit = ritePipLeft(def) - RITE_PIPS.clear;
  let best: RitePlace | null = null;
  for (const shrink of RITE_SHRINK) {
    const k = k0 * shrink;
    const bottom = ritePipBottom(ground - span * k);
    const overAt = (x: number, lx: number): number => {
      let over = 0;
      for (const head of heads) {
        const box = headBox(head, k, x, ground, lx);
        if (box[1] < bottom) over = Math.max(over, box[2] - limit);
      }
      return over;
    };
    const place = (lx: number): [number, number] => {
      let x = sx;
      // a step left can turn the drawing (the light is then on its right), so settle again
      for (let i = 0; i < 3; i++) {
        const over = overAt(x, lx);
        if (over <= 0) break;
        x = Math.max(sx - RITE_STEP_MAX, x - over);
      }
      return [x, Math.max(0, overAt(x, lx))];
    };
    // the light where it was, on the other side of the sky, or low in the left sky (where a
    // step far left still leaves the drawing lit from its left, as drawn)
    let [x, over] = place(lightX);
    let lx = lightX;
    for (const other of [W - lightX, 30 + (Math.min(lightX, W - lightX) - 30) * 0.4]) {
      const [ox, oOver] = place(other);
      if (oOver < over || (oOver === over && ox >= x + 8)) [x, over, lx] = [ox, oOver, other];
    }
    const here: RitePlace = { x, lightX: lx, shrink, cy: ground - (span / 2) * k, over };
    if (over <= 0) return here;
    if (!best || over < best.over) best = here;
  }
  return best!;
}

/**
 * A drawn subject (7.2 step 2) standing on `ground` at x: mirrored when the light is
 * on the right, with a cast shadow for spirits. Returns nothing; adds to the scene.
 */
function drawSubject(c: Ctx, subj: SubjectDef, x: number, ground: number, size: number, shadow: boolean): void {
  const chunk = subjectChunk();
  if (!chunk) return;
  const k = drawnScale(subj, size);
  const flip = facing(x, c.lightX);
  const body = subj.draw(chunk.makeKit(c.s, subjectMeta(c)));
  const group = `<g transform="translate(${f(x)} ${f(ground - 44 * k)}) scale(${f(Math.round(k * flip * 1000) / 1000)} ${f(Math.round(k * 1000) / 1000)})">${body}</g>`;
  const [lx] = lightDir(x, ground - 50 * k, c.lightX, c.lightY);
  if (c.water && !c.floating) reflection(c, group, x, size);
  else if (shadow) castShadow(c.s, group, c.floating ? c.groundY + 6 : ground, lx, c.p.ink, 1.2 / Math.max(0.2, k), c.floating || !!subj.floats);
  c.s.add(c.subjectRef ? group.replace('<g ', `<g id="${c.subjectRef}" `) : group);
}

/**
 * Grass and particles over the subject's feet (7.2 step 1): blades in front of the
 * base on solid ground, and a few element particles across the subject.
 */
function subjectFront(c: Ctx, x: number, ground: number, size: number): void {
  const { s, irng: rng, p } = c;
  const top = ground - size * 0.9;
  const box: [number, number, number, number] = [x - size * 0.5, top + size * 0.1, x + size * 0.5, ground];
  const onGround = !c.floating && !c.water && !c.underwater && !c.interior;
  const k = size / 100;
  if (onGround && c.el !== 'none') {
    const fol = p.foliage;
    const colors =
      c.el === 'ember'
        ? [tone(p.ground[1], -0.2), tone(fol[0], -0.1), fol[1]]
        : c.el === 'stone'
          ? [mix(fol[0], '#8a8a5a', 0.5), mix(fol[2], '#b8a870', 0.5), fol[1]]
          : [tone(fol[0], -0.15), fol[1], fol[2]];
    frontGrass(s, rng, x, ground, size * 0.42, colors, Math.round(10 + 8 * k), 4 + 3 * k, 9 + 6 * k);
  }
  switch (c.el) {
    case 'bloom':
      frontPetals(s, rng, box, p.flowers.slice(0, 3), 4);
      break;
    case 'ember':
      frontParticles(s, rng, [box[0], box[1] + size * 0.3, box[2], ground + 6], ['#ffb347', '#ffe08a', '#ff6a3a'], 6, 0.6, 1.3);
      break;
    case 'tide':
      frontParticles(s, rng, [box[0], ground - size * 0.35, box[2], ground + 2], ['#ffffff', '#d8f6ff'], c.water || c.underwater ? 8 : 5, 0.4, 1);
      break;
    case 'shade':
      frontParticles(s, rng, box, p.particles, 5, 0.6, 1.3);
      break;
    case 'stone':
      frontParticles(s, rng, box, ['#fff2d0', '#ffffff'], 5, 0.4, 0.9);
      break;
    default:
      frontParticles(s, rng, box, ['#ffffff', '#ffe9b8', p.accent], 5, 0.4, 1);
  }
}

function spiritSubject(c: Ctx): void {
  const { sx, cy, size } = c;
  const ground = c.groundY - c.lift;
  aura(c, sx, cy, size * 0.95, c.p.accent, c.def.rarity === 'mythic' ? 0.42 : 0.26);
  if (!c.water || c.floating) groundShadow(c, sx, c.groundY + 1, size * (c.floating ? 0.3 : 0.4), c.floating ? 0.22 : 0.4);
  if (c.drawn) drawSubject(c, c.drawn, sx, ground, size, true);
  else drawGlyph(c, sx, cy, size, ground);
  subjectFront(c, sx, ground, size);
}

const EFFECT_TINT: Partial<Record<Effect['kind'], string>> = {
  damage: '#ff8a4a',
  destroy: '#c58aff',
  drain: '#ff6a9a',
  heal: '#9dffb0',
  draw: '#8ad8ff',
  buff: '#ffe08a',
  summon: '#b8ff8a',
  bounce: '#8ff0ff',
  extraTurn: '#ffffff',
  wheel: '#d8c8ff',
  addEnergy: '#fff2a8',
};

/**
 * The rite's motif (7.2 step 4, AU-05): drawn by the lazy chunk on the sigil circle,
 * in a box with its origin at the circle's centre and a unit of size / 100. Adds what
 * goes behind the floating subject and returns what goes in front (or '' before the
 * chunk is in). It draws no random numbers, so the scenery stays where it was.
 */
function riteMotif(c: Ctx, color: string, cy0: number, rx: number, ry: number): string {
  const chunk = subjectChunk();
  const motif = chunk?.MOTIFS[riteMotifKind(c.def)];
  if (!chunk || !motif) return '';
  const u = c.size / 100;
  const place: MotifPlace = {
    color,
    bright: tone(color, 0.55),
    rx: rx / u,
    ry: ry / u,
    subjectY: (c.cy - cy0) / u,
    subjectR: 46,
    seed: (hashString(c.def.id) % 997) / 997,
  };
  const parts = motif.draw(chunk.makeKit(c.s, subjectMeta(c)), place);
  const open = `<g transform="translate(${f(c.sx)} ${f(cy0)}) scale(${f(Math.round(u * 1000) / 1000)})">`;
  if (parts.back) c.s.add(open + parts.back + '</g>');
  c.motif = true;
  return parts.front ? open + parts.front + '</g>' : '';
}

function riteSubject(c: Ctx): void {
  const { s, rng, sx } = c;
  const first = c.def.effects?.[0]?.kind;
  const tint = (first && EFFECT_TINT[first]) || c.p.accent;
  const color = mix(c.p.accent, tint, 0.55);
  const cy0 = c.groundY - 6;
  const rx = c.size * 0.95;
  const ry = rx * 0.27;
  // pillar of light
  const pillar = s.linear([
    [0, color, 0],
    [0.7, color, 0.35],
    [1, color, 0.6],
  ]);
  s.add(`<path d="M${f(sx - rx * 0.55)},${f(cy0)}L${f(sx - rx * 0.35)},0H${f(sx + rx * 0.35)}L${f(sx + rx * 0.55)},${f(cy0)}Z" fill="${pillar}"/>`);
  // glowing disc
  const disc = s.radial([
    [0, color, 0.55],
    [0.7, color, 0.18],
    [1, color, 0],
  ]);
  s.add(`<ellipse cx="${f(sx)}" cy="${f(cy0)}" rx="${f(rx * 1.25)}" ry="${f(ry * 1.4)}" fill="${disc}"/>`);
  // rings
  const ring = (k: number, w: number, o: number) =>
    `<ellipse cx="${f(sx)}" cy="${f(cy0)}" rx="${f(rx * k)}" ry="${f(ry * k)}" fill="none" stroke="${color}" stroke-width="${f(w)}" opacity="${f(o)}"/>`;
  s.add(ring(1, 6, 0.22) + ring(1, 1.6, 0.95) + ring(0.82, 0.9, 0.85) + ring(0.5, 1.1, 0.8));
  // star
  const n = 5 + rng.int(4);
  const step = n === 6 ? 2 : n === 8 ? 3 : 2;
  const rot = rng.next() * Math.PI;
  const at = (i: number): [number, number] => [sx + Math.cos(rot + (i * 2 * Math.PI) / n) * rx * 0.82, cy0 + Math.sin(rot + (i * 2 * Math.PI) / n) * ry * 0.82];
  let star = '';
  for (let i = 0; i < n; i++) {
    const a = at(i);
    const b = at(i + step);
    star += `M${f(a[0])},${f(a[1])}L${f(b[0])},${f(b[1])}`;
  }
  s.add(`<path d="${star}" stroke="${tone(color, 0.3)}" stroke-width=".9" opacity=".8"/>`);
  // runes between the rings
  let runes = '';
  const m = 14;
  for (let i = 0; i < m; i++) {
    const a = (i / m) * Math.PI * 2;
    const x = sx + Math.cos(a) * rx * 0.91;
    const y = cy0 + Math.sin(a) * ry * 0.91;
    const k = rng.int(4);
    runes +=
      `M${f(x - 1.5)},${f(y + 1)}` +
      (k === 0 ? 'l1.5,-2.5l1.5,2.5' : k === 1 ? 'm1.5,-2.6v3.2m-1.3,-1.6h2.6' : k === 2 ? 'm0,-2h2.8l-2.8,2h2.8' : 'm.3,-2.2l2.4,2.4m0,-2.4l-2.4,2.4');
  }
  s.add(`<path d="${runes}" stroke="${tone(color, 0.45)}" stroke-width=".9" fill="none"/>`);
  // the rite's motif on the circle (7.2 step 4), once the art-subjects chunk is in
  const front = riteMotif(c, color, cy0, rx, ry);
  // the floating subject: its drawing, or the integration-pass glyph
  aura(c, sx, c.cy, c.size * 1.05, color, 0.4);
  if (c.drawn) {
    const k = drawnScale(c.drawn, c.size * c.shrink);
    // the drawing's middle (between its top and its ground line) floats where the glyph would
    const ground = c.cy + ((44 - (c.drawn.top ?? -50)) / 2) * k;
    drawSubject(c, c.drawn, sx, ground, c.size * c.shrink, false);
    c.top = ground - (44 - (c.drawn.top ?? -50)) * k;
    c.drawnGround = ground;
  } else {
    drawGlyph(c, sx, c.cy, c.size, null);
    c.top = c.cy - c.size * 0.5;
  }
  if (front) s.add(front);
  // orbiting motes
  const orbit: Array<[number, number]> = [];
  for (let i = 0; i < 5; i++) {
    const a = rng.next() * Math.PI * 2;
    orbit.push([sx + Math.cos(a) * c.size * 0.75, c.cy + Math.sin(a) * c.size * 0.3 + c.size * 0.2]);
  }
  sc.sparkles(s, orbit, 3.2, tone(color, 0.5), 0.95);
}

/**
 * A talisman's still life (AU-05): the object set on a low lacquered table with a
 * cloth runner in the element's colour, a companion object or two that fit its
 * element, and a soft shaft of light from the scene's light side. Replaces the
 * marble pedestal and the spotlight. Draws no random numbers.
 */
function stillLife(c: Ctx, base: number): number {
  const { s, sx, p } = c;
  const top = base - 30;
  // the light, slanting in from the light's side
  const side = c.lightX < sx ? -1 : 1;
  const shaft = s.linear([
    [0, p.light, 0.32],
    [1, p.light, 0.04],
  ], side < 0 ? 0 : 1, 0, side < 0 ? 1 : 0, 1);
  s.add(`<path d="M${f(sx + side * 130)},0H${f(sx + side * 70)}L${f(sx - side * 46)},${f(base)}H${f(sx + side * 56)}Z" fill="${shaft}"/>`);
  groundShadow(c, sx, base + 1, 70, 0.5);
  // the table: legs, apron, top
  const wood = mix(p.wood, p.lacquer, 0.35);
  const topFill = s.linear([
    [0, tone(wood, 0.35)],
    [1, tone(wood, -0.15)],
  ]);
  const body = s.linear([
    [0, tone(wood, -0.1)],
    [1, tone(wood, -0.55)],
  ]);
  s.add(
    `<path d="M${f(sx - 54)},${f(top + 6)}h7l-2,${f(base - top - 6)}h-6ZM${f(sx + 47)},${f(top + 6)}h7l1,${f(base - top - 6)}h-6Z" fill="${body}"/>` +
      `<path d="M${f(sx - 58)},${f(top + 4)}h116v7h-116Z" fill="${body}"/>` +
      `<path d="M${f(sx - 62)},${f(top)}h124l-3,5h-118Z" fill="${topFill}"/>` +
      `<path d="M${f(sx - 61)},${f(top + 0.6)}h122" stroke="${tone(wood, 0.6)}" stroke-width=".9" opacity=".8"/>`,
  );
  // the runner, in the element's colour, hanging over the front edge
  const [ca, cb] = c.el === 'none' ? ['#e8e0ff', '#8a7ab0'] : ELEMENT_INFO[c.el].colors;
  const cloth = s.linear([
    [0, mix(ca, '#ffffff', 0.15)],
    [1, mix(cb, '#000000', 0.25)],
  ]);
  s.add(`<path d="M${f(sx - 22)},${f(top)}h44l-2,${f(18)}l-4,2l-4,-2l-4,2l-4,-2l-4,2l-4,-2l-4,2l-4,-2l-4,2l-4,-2Z" fill="${cloth}"/>`);
  s.add(`<path d="M${f(sx - 21)},${f(top + 12)}h42" stroke="${mix(ca, '#ffffff', 0.5)}" stroke-width="1" opacity=".7"/>`);
  // a companion on the far side from the light, a smaller one on the near side
  stillCompanion(c, sx - side * 44, top, 1);
  stillCompanion(c, sx + side * 46, top, 0.7);
  return top;
}

/** One small object on the talisman's table, chosen by element. */
function stillCompanion(c: Ctx, x: number, y: number, k: number): void {
  const { s, p } = c;
  const ink = p.ink;
  const line = `stroke="${ink}" stroke-width="${f(0.9 * k)}" stroke-linejoin="round"`;
  const ceramic = s.linear([
    [0, '#ffffff'],
    [1, '#b8b0c8'],
  ], 0, 0, 1, 0);
  switch (c.el) {
    case 'bloom': {
      // a bud vase with a sprig
      s.add(`<path d="M${f(x)},${f(y - 22 * k)}V${f(y - 40 * k)}M${f(x)},${f(y - 30 * k)}l${f(6 * k)},${f(-6 * k)}" stroke="${p.foliage[0]}" stroke-width="${f(1.2 * k)}"/>`);
      s.add(`<circle cx="${f(x)}" cy="${f(y - 41 * k)}" r="${f(3.4 * k)}" fill="${p.flowers[0]}" ${line}/><circle cx="${f(x + 6.5 * k)}" cy="${f(y - 37 * k)}" r="${f(2.4 * k)}" fill="${p.flowers[1] ?? p.flowers[0]}" ${line}/>`);
      s.add(`<path d="M${f(x - 2 * k)},${f(y - 22 * k)}C${f(x - 2 * k)},${f(y - 16 * k)} ${f(x - 7 * k)},${f(y - 12 * k)} ${f(x - 7 * k)},${f(y - 6 * k)}C${f(x - 7 * k)},${f(y - 1 * k)} ${f(x - 4 * k)},${f(y)} ${f(x)},${f(y)}C${f(x + 4 * k)},${f(y)} ${f(x + 7 * k)},${f(y - 1 * k)} ${f(x + 7 * k)},${f(y - 6 * k)}C${f(x + 7 * k)},${f(y - 12 * k)} ${f(x + 2 * k)},${f(y - 16 * k)} ${f(x + 2 * k)},${f(y - 22 * k)}Z" fill="${ceramic}" ${line}/>`);
      break;
    }
    case 'tide': {
      // a shallow bowl of water and a shell
      s.add(`<path d="M${f(x - 11 * k)},${f(y - 6 * k)}Q${f(x)},${f(y + 2 * k)} ${f(x + 11 * k)},${f(y - 6 * k)}Z" fill="${ceramic}" ${line}/>`);
      s.add(`<ellipse cx="${f(x)}" cy="${f(y - 6 * k)}" rx="${f(11 * k)}" ry="${f(2.4 * k)}" fill="${p.accent}" ${line}/>`);
      s.add(`<path d="M${f(x + 12 * k)},${f(y)}l${f(4 * k)},${f(-7 * k)}l${f(4 * k)},${f(7 * k)}Z" fill="#ffe2d8" ${line}/>`);
      break;
    }
    case 'shade': {
      // a candle on a dish
      s.add(`<ellipse cx="${f(x)}" cy="${f(y - 1 * k)}" rx="${f(8 * k)}" ry="${f(2 * k)}" fill="${tone(p.rock, -0.2)}" ${line}/>`);
      s.add(`<path d="M${f(x - 3 * k)},${f(y - 2 * k)}V${f(y - 18 * k)}h${f(6 * k)}V${f(y - 2 * k)}Z" fill="${ceramic}" ${line}/>`);
      sc.glowAt(s, x, y - 23 * k, 8 * k, '#ffd68a', 0.8);
      s.add(`<path d="M${f(x)},${f(y - 27 * k)}q${f(2.4 * k)},${f(4 * k)} 0,${f(6 * k)}q${f(-2.4 * k)},${f(-2 * k)} 0,${f(-6 * k)}Z" fill="#fff2c0"/>`);
      break;
    }
    case 'ember': {
      // an incense burner with a curl of smoke
      s.add(`<path d="M${f(x - 8 * k)},${f(y - 8 * k)}h${f(16 * k)}q0,${f(7 * k)} ${f(-8 * k)},${f(7 * k)}q${f(-8 * k)},0 ${f(-8 * k)},${f(-7 * k)}Z" fill="${tone(p.rock, -0.1)}" ${line}/>`);
      s.add(`<path d="M${f(x)},${f(y - 9 * k)}c${f(-4 * k)},${f(-6 * k)} ${f(4 * k)},${f(-10 * k)} 0,${f(-16 * k)}s${f(4 * k)},${f(-10 * k)} ${f(2 * k)},${f(-14 * k)}" fill="none" stroke="#ffffff" stroke-width="${f(1.2 * k)}" opacity=".55"/>`);
      s.add(`<circle cx="${f(x)}" cy="${f(y - 9 * k)}" r="${f(1.4 * k)}" fill="#ffb347"/>`);
      break;
    }
    case 'stone': {
      // a small stack of river stones
      s.add(`<ellipse cx="${f(x)}" cy="${f(y - 3 * k)}" rx="${f(9 * k)}" ry="${f(3.4 * k)}" fill="${tone(p.rock, 0.1)}" ${line}/><ellipse cx="${f(x + 1 * k)}" cy="${f(y - 9 * k)}" rx="${f(6.5 * k)}" ry="${f(3 * k)}" fill="${tone(p.rock, 0.25)}" ${line}/><ellipse cx="${f(x)}" cy="${f(y - 14 * k)}" rx="${f(4 * k)}" ry="${f(2.4 * k)}" fill="${tone(p.rock, 0.4)}" ${line}/>`);
      break;
    }
    default: {
      // a rolled scroll tied with a cord (blank: no writing)
      s.add(`<path d="M${f(x - 10 * k)},${f(y - 7 * k)}h${f(20 * k)}v${f(6 * k)}h${f(-20 * k)}Z" fill="#f4ecd8" ${line}/>`);
      s.add(`<path d="M${f(x)},${f(y - 7 * k)}v${f(6 * k)}" stroke="${p.lacquer}" stroke-width="${f(1.6 * k)}"/>`);
    }
  }
}

function talismanSubject(c: Ctx): void {
  const { s, sx, p, rng } = c;
  const base = c.groundY;
  const colTop = stillLife(c, base) + 1;
  const cy = colTop - 1 - c.size * 0.42;
  c.cy = cy;
  aura(c, sx, cy, c.size * 1.1, p.accent, 0.36);
  if (c.drawn) {
    drawSubject(c, c.drawn, sx, colTop - 1, c.size, false);
    c.top = colTop - 1 - (44 - (c.drawn.top ?? -50)) * drawnScale(c.drawn, c.size);
  } else {
    drawGlyph(c, sx, cy, c.size, null);
    c.top = cy - c.size * 0.5;
  }
  // energy orbs for producers
  const produces = c.def.produces ?? [];
  if (produces.length) {
    const ring = `<ellipse cx="${f(sx)}" cy="${f(cy + c.size * 0.1)}" rx="${f(c.size * 0.85)}" ry="${f(c.size * 0.22)}" fill="none" stroke="${p.light}" stroke-width=".8" opacity=".5"/>`;
    s.add(ring);
    const n = produces.length;
    produces.forEach((e, i) => {
      const a = Math.PI * (0.15 + (0.7 * (i + 0.5)) / n) + Math.PI;
      const ox = sx + Math.cos(a) * c.size * 0.85;
      const oy = cy + c.size * 0.1 + Math.sin(a) * c.size * 0.22;
      const col = ELEMENT_INFO[e].colors;
      const g = s.radial([
        [0, '#ffffff'],
        [0.4, col[0]],
        [1, col[1]],
      ], 0.4, 0.35, 0.6);
      sc.glowAt(s, ox, oy, 9, col[0], 0.9);
      s.add(`<circle cx="${f(ox)}" cy="${f(oy)}" r="4" fill="${g}"/>`);
    });
  }
  const shine: Array<[number, number]> = [];
  for (let i = 0; i < 3; i++) shine.push([sx + sc.rr(rng, -0.45, 0.45) * c.size, cy + sc.rr(rng, -0.45, 0.2) * c.size]);
  sc.sparkles(s, shine, 5, '#ffffff', 0.95);
}

/**
 * A shrine's approach (AU-05, shrines as vistas): a flagstone path from the bottom edge
 * up to the steps, narrowing with distance, and a lit stone lantern on each side. It
 * draws no random numbers, so the scenery around it stays where it was.
 */
function shrineApproach(c: Ctx, base: number, stone: string): void {
  const { s, sx, p } = c;
  if (c.water || c.underwater) return;
  const y0 = base;
  const y1 = H + 2;
  const w0 = 26;
  const w1 = 78;
  const fill = s.linear([
    [0, tone(stone, -0.05)],
    [1, tone(stone, -0.35)],
  ]);
  s.add(`<path d="M${f(sx - w0)},${f(y0)}L${f(sx - w1)},${f(y1)}H${f(sx + w1)}L${f(sx + w0)},${f(y0)}Z" fill="${fill}" opacity=".9"/>`);
  // joints: rows closer together toward the steps, and a staggered seam in each row
  let joints = '';
  let y = y0;
  for (let i = 0; y < y1; i++) {
    const t = (y - y0) / (y1 - y0);
    const step = 4 + 10 * t;
    const ny = Math.min(y1, y + step);
    const half = w0 + (w1 - w0) * ((ny - y0) / (y1 - y0));
    joints += `M${f(sx - half)},${f(ny)}H${f(sx + half)}`;
    const seam = (i % 2 ? 0.25 : -0.25) * half;
    joints += `M${f(sx + seam)},${f(y)}V${f(ny)}`;
    y = ny;
  }
  s.add(`<path d="${joints}" stroke="${tone(stone, -0.55)}" stroke-width=".8" opacity=".5"/>`);
  s.add(`<path d="M${f(sx - w0)},${f(y0)}L${f(sx - w1)},${f(y1)}M${f(sx + w0)},${f(y0)}L${f(sx + w1)},${f(y1)}" stroke="${tone(stone, 0.3)}" stroke-width="1" opacity=".5"/>`);
  // the lanterns, a step in front of the shrine
  const ly = base + 16;
  const lit = mix(p.light, '#ffd68a', 0.5);
  sc.stoneLantern(s, sx - 84, ly, 0.85, tone(stone, -0.2), lit);
  sc.stoneLantern(s, sx + 84, ly, 0.85, tone(stone, -0.2), lit);
}

function shrineSubject(c: Ctx): void {
  const { s, sx, p, rng } = c;
  const base = c.groundY;
  const style = rng.int(3);
  const wood = c.el === 'none' ? p.rock : mix(p.lacquer, p.wood, 0.25);
  const stone = p.rock;
  const glowCol = p.accent;
  // energy column
  const col = s.linear([
    [0, glowCol, 0],
    [1, glowCol, 0.45],
  ]);
  s.add(`<path d="M${f(sx - 20)},${f(base - 30)}L${f(sx - 8)},0H${f(sx + 8)}L${f(sx + 20)},${f(base - 30)}Z" fill="${col}"/>`);
  groundShadow(c, sx, base + 2, 70, 0.5);
  const stoneFill = s.linear([
    [0, tone(stone, 0.2)],
    [1, tone(stone, -0.3)],
  ]);
  // the vista (AU-05): a flagstone path leads in from the viewer to the steps, between two lit lanterns
  shrineApproach(c, base, stone);
  // steps
  s.add(`<path d="M${f(sx - 66)},${f(base)}h132v-6h-132ZM${f(sx - 56)},${f(base - 6)}h112v-6h-112Z" fill="${stoneFill}"/>`);
  let orbY: number;
  if (style === 0) {
    // roofed hall
    const top = base - 66;
    s.add(`<path d="M${f(sx - 40)},${f(base - 12)}h8V${f(top + 8)}h-8ZM${f(sx + 32)},${f(base - 12)}h8V${f(top + 8)}h-8Z" fill="${wood}"/>`);
    s.add(`<rect x="${f(sx - 32)}" y="${f(top + 8)}" width="64" height="${f(base - 12 - top - 8)}" fill="${tone(wood, -0.55)}" opacity=".75"/>`);
    s.add(
      `<path d="M${f(sx - 62)},${f(top + 2)}Q${f(sx - 44)},${f(top + 12)} ${f(sx - 36)},${f(top + 8)}H${f(sx + 36)}Q${f(sx + 44)},${f(top + 12)} ${f(sx + 62)},${f(top + 2)}L${f(sx + 30)},${f(top - 16)}H${f(sx - 30)}Z" fill="${tone(p.lacquer, -0.35)}"/>`,
    );
    s.add(`<path d="M${f(sx - 30)},${f(top - 16)}H${f(sx + 30)}" stroke="${tone(p.lacquer, 0.2)}" stroke-width="2"/>`);
    orbY = base - 38;
  } else if (style === 1) {
    sc.gate(s, sx, base - 12, 120, 84, wood);
    s.add(`<path d="M${f(sx - 18)},${f(base - 12)}h36v-16h-36Z" fill="${stoneFill}"/>`);
    orbY = base - 52;
  } else {
    // ring of standing stones
    for (const [dx, h] of [
      [-54, 34],
      [-34, 46],
      [34, 44],
      [54, 32],
    ] as const) {
      sc.monolith(s, rng, sx + dx, base - 12, 12, h, tone(stone, -0.1), glowCol);
    }
    s.add(`<path d="M${f(sx - 18)},${f(base - 12)}h36v-12h-36Z" fill="${stoneFill}"/>`);
    orbY = base - 46;
  }
  c.cy = orbY;
  aura(c, sx, orbY, 46, glowCol, 0.85);
  // the sigil (7.2 step 5): the shrine's carved emblem, in place of the orb emoji
  const r = c.size * 0.5;
  s.add(shrineSigil(s, sx, orbY, r, c.def.elements, { ink: c.p.ink, light: c.p.light }));
  c.top = orbY - 46;
  c.sigil = true;
}

// ---------------------------------------------------------------------------
// Keyword cues
// ---------------------------------------------------------------------------

function heart(x: number, y: number, r: number): string {
  return `M${f(x)},${f(y + r)}C${f(x - r * 1.6)},${f(y - r * 0.2)} ${f(x - r * 0.7)},${f(y - r * 1.3)} ${f(x)},${f(y - r * 0.4)}C${f(x + r * 0.7)},${f(y - r * 1.3)} ${f(x + r * 1.6)},${f(y - r * 0.2)} ${f(x)},${f(y + r)}Z`;
}

function keywordsBack(c: Ctx): void {
  const { s, rng, sx, cy, size } = c;
  for (const k of c.keywords) {
    if (k === 'drift' && c.underwater) {
      sc.bubbles(s, rng, 8, '#ffffff', cy, c.groundY, sx - size * 0.7, sx + size * 0.7);
    } else if (k === 'drift') {
      sc.cloud(s, rng, sx - size * 0.45, c.groundY - 4, size * 0.9, '#ffffff', 0.55);
      sc.cloud(s, rng, sx + size * 0.5, c.groundY - 10, size * 0.7, '#ffffff', 0.45);
    } else if (k === 'swift') {
      let d = '';
      for (let i = 0; i < 7; i++) {
        const y = cy + sc.rr(rng, -0.4, 0.4) * size;
        const len = sc.rr(rng, 30, 80);
        const x = sx - size * sc.rr(rng, 0.45, 0.7);
        d += `M${f(x)},${f(y)}h${f(-len)}`;
      }
      const g = s.linear([
        [0, c.p.light, 0],
        [1, c.p.light, 0.9],
      ], 0, 0, 1, 0);
      s.add(`<path d="${d}" stroke="${g}" stroke-width="2" stroke-linecap="round"/>`);
    } else if (k === 'vigil') {
      const hy = cy - size * 0.38;
      aura(c, sx, hy, size * 0.5, '#fff2b8', 0.55);
      s.add(`<ellipse cx="${f(sx)}" cy="${f(hy)}" rx="${f(size * 0.42)}" ry="${f(size * 0.42)}" fill="none" stroke="#ffe9a8" stroke-width="1.6" opacity=".75"/>`);
      s.add(`<ellipse cx="${f(sx)}" cy="${f(hy)}" rx="${f(size * 0.5)}" ry="${f(size * 0.5)}" fill="none" stroke="#ffe9a8" stroke-width=".7" stroke-dasharray="2 4" opacity=".6"/>`);
    } else if (k === 'everlasting') {
      // an unbroken golden ring around the whole body, studded with sparks
      const r = size * 0.66;
      aura(c, sx, cy, r * 1.2, '#fff0c0', 0.4);
      s.add(`<circle cx="${f(sx)}" cy="${f(cy)}" r="${f(r)}" fill="none" stroke="#ffe39a" stroke-width="2.2" opacity=".7"/>`);
      s.add(`<circle cx="${f(sx)}" cy="${f(cy)}" r="${f(r * 0.88)}" fill="none" stroke="#fff6d8" stroke-width="1" stroke-dasharray="1.5 5" opacity=".75"/>`);
      const at: Array<[number, number]> = [];
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI / 4 + sc.rr(rng, -0.15, 0.15);
        at.push([sx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
      sc.sparkles(s, at, 4, '#fffbe8', 0.9);
    } else if (k === 'phantom') {
      // fading after-images trailing the subject, in a pale veil
      sc.mist(s, cy, size * 0.45, '#e8f0ff', 0.35, sx - size * 0.3, size * 0.9);
      const dir = rng.next() < 0.5 ? -1 : 1;
      // a drawn subject trails copies of its drawing (one <use> each, drawn later under this id)
      const ref = c.drawn && subjectChunk() ? (c.subjectRef = s.id()) : null;
      for (const [dx, op] of [[0.46, 0.09], [0.26, 0.17]] as const) {
        s.add(
          ref
            ? `<g opacity="${f(op * 1.6)}"><use href="#${ref}" x="${f(dir * dx * size)}"/></g>`
            : `<g opacity="${f(op)}">${glyphText(c, sx + dir * dx * size, cy - size * 0.04, size * CAPS.emFactor)}</g>`,
        );
      }
    } else if (k === 'dread') {
      // a looming shadow with burning eyes above the subject
      const ey = cy - size * 0.72;
      const g = s.radial([
        [0, '#14061f', 0.75],
        [0.6, '#14061f', 0.35],
        [1, '#14061f', 0],
      ]);
      s.add(`<ellipse cx="${f(sx)}" cy="${f(ey + size * 0.2)}" rx="${f(size * 0.95)}" ry="${f(size * 0.75)}" fill="${g}"/>`);
      const dx = size * 0.2;
      sc.glowAt(s, sx - dx, ey, 12, '#ff3b3b', 0.85);
      sc.glowAt(s, sx + dx, ey, 12, '#ff3b3b', 0.85);
      s.add(`<path d="M${f(sx - dx - 6)},${f(ey + 1)}q6,-5 12,-1q-6,4 -12,1ZM${f(sx + dx + 6)},${f(ey + 1)}q-6,-5 -12,-1q6,4 12,1Z" fill="#fff0e8" stroke="#ff5a4a" stroke-width=".8"/>`);
    } else if (k === 'perennial') {
      // a wreath of new growth circling the subject: falling, then sprouting again
      const r = size * 0.7;
      const a0 = Math.PI * 0.8;
      const a1 = Math.PI * 2.2;
      const pt = (a: number): [number, number] => [sx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.9];
      const [x0, y0] = pt(a0);
      const [x1, y1] = pt(a1);
      s.add(`<path d="M${f(x0)},${f(y0)}A${f(r)},${f(r * 0.9)} 0 1,1 ${f(x1)},${f(y1)}" stroke="${c.p.foliage[0]}" stroke-width="2" fill="none" stroke-linecap="round" opacity=".85"/>`);
      const leaves: Array<[number, number, number, number, string]> = [];
      for (let i = 0; i <= 9; i++) {
        const a = a0 + ((a1 - a0) * i) / 9;
        const [x, y] = pt(a);
        const t = a + Math.PI / 2 + (i % 2 ? 0.6 : -0.6);
        leaves.push([x, y, Math.cos(t) * 6, Math.sin(t) * 6, c.p.foliage[1 + (i % 2)]]);
      }
      sc.capsules(s, leaves, 3.4);
      sc.sparkles(s, [[x1, y1]], 4, '#f4ffd8', 0.9);
    }
  }
}

function keywordsFront(c: Ctx): void {
  const { s, rng, sx, cy, size, p } = c;
  for (const k of c.keywords) {
    switch (k) {
      case 'drift': {
        let d = '';
        for (let i = 0; i < 3; i++) {
          const y = cy + sc.rr(rng, -0.3, 0.5) * size;
          const x = sc.rr(rng, 10, 120);
          d += `M${f(x)},${f(y)}q40,-10 80,0t60,-6`;
        }
        s.add(`<path d="${d}" stroke="#ffffff" stroke-width="1.2" fill="none" opacity=".5" stroke-linecap="round"/>`);
        break;
      }
      case 'venom': {
        sc.mist(s, c.groundY - 4, 16, '#9dff6a', 0.38, sx, size * 0.9);
        sc.mist(s, c.groundY - 14, 20, '#b06aff', 0.25, sx + size * 0.3, size * 0.6);
        sc.bubbles(s, rng, 6, '#b8ff7a', cy - size * 0.2, c.groundY, sx - size * 0.6, sx + size * 0.6);
        break;
      }
      case 'rooted': {
        let d = '';
        for (let i = 0; i < 6; i++) {
          const dir = i % 2 ? 1 : -1;
          const len = sc.rr(rng, 26, 60);
          const x0 = sx + dir * sc.rr(rng, 2, 14);
          d += `M${f(x0)},${f(c.groundY - 4)}q${f(dir * len * 0.4)},${f(sc.rr(rng, 2, 10))} ${f(dir * len)},${f(sc.rr(rng, 8, 26))}`;
        }
        const wood = mix(p.wood, '#8a5a3a', 0.4);
        s.add(`<path d="${d}" stroke="${wood}" stroke-width="3" fill="none" stroke-linecap="round"/>`);
        s.add(`<path d="${d}" stroke="${tone(wood, 0.35)}" stroke-width="1" fill="none" stroke-linecap="round" transform="translate(0 -1)"/>`);
        break;
      }
      case 'ward': {
        const rx = size * 0.72;
        const g = s.radial([
          [0, '#9ff3ff', 0],
          [0.8, '#9ff3ff', 0.08],
          [1, '#d8fbff', 0.4],
        ]);
        s.add(`<path d="M${f(sx - rx)},${f(c.groundY)}A${f(rx)},${f(rx * 1.05)} 0 0,1 ${f(sx + rx)},${f(c.groundY)}Z" fill="${g}" stroke="#bff6ff" stroke-width="1.2" stroke-opacity=".75"/>`);
        let hex = '';
        for (let i = 0; i < 4; i++) {
          const a = Math.PI * (1.15 + 0.23 * i + sc.rr(rng, -0.05, 0.05));
          const hx = sx + Math.cos(a) * rx * 0.86;
          const hy = c.groundY + Math.sin(a) * rx * 0.9;
          const r = 4;
          const h6: Array<[number, number]> = [];
          for (let j = 0; j < 6; j++) h6.push([hx + Math.cos((j * Math.PI) / 3) * r, hy + Math.sin((j * Math.PI) / 3) * r]);
          hex += polyPath(h6);
        }
        s.add(`<path d="${hex}" fill="none" stroke="#e8fdff" stroke-width=".8" opacity=".8"/>`);
        break;
      }
      case 'quickstrike': {
        let d = '';
        const spark: Array<[number, number]> = [];
        for (let i = 0; i < 2; i++) {
          const x = sx + sc.rr(rng, -0.6, 0.6) * size;
          const y = cy + sc.rr(rng, -0.5, 0.2) * size;
          const len = sc.rr(rng, 26, 44);
          d += `M${f(x - len / 2)},${f(y + len / 3)}Q${f(x)},${f(y + 2)} ${f(x + len / 2)},${f(y - len / 3)}Q${f(x)},${f(y - 2)} ${f(x - len / 2)},${f(y + len / 3)}Z`;
          spark.push([x + len / 2, y - len / 3]);
        }
        s.add(`<path d="${d}" fill="#ffffff" opacity=".85"/>`);
        sc.sparkles(s, spark, 5, '#ffffff', 1);
        break;
      }
      case 'canopy': {
        const leaves: Array<[number, number, number, number, string]> = [];
        for (const side of [-1, 1]) {
          const x0 = side < 0 ? -6 : W + 6;
          s.add(`<path d="M${f(x0)},${f(sc.rr(rng, 6, 16))}Q${f(x0 - side * 50)},${f(sc.rr(rng, 0, 10))} ${f(x0 - side * 96)},${f(sc.rr(rng, 22, 34))}" stroke="${p.wood}" stroke-width="3" fill="none"/>`);
          for (let i = 0; i < 13; i++) {
            const x = x0 - side * sc.rr(rng, 0, 100);
            const y = sc.rr(rng, -4, 30) + Math.abs(x - x0) * 0.12;
            const a = sc.rr(rng, 0, Math.PI);
            leaves.push([x, y, Math.cos(a) * 9, Math.sin(a) * 9, rng.pick(p.foliage)]);
          }
        }
        sc.capsules(s, leaves, 6.5);
        break;
      }
      case 'lifebond': {
        let d = '';
        for (let i = 0; i < 5; i++) d += heart(sx + sc.rr(rng, -0.75, 0.75) * size, cy + sc.rr(rng, -0.6, 0.3) * size, sc.rr(rng, 2.6, 4.4));
        sc.glowAt(s, sx, cy, size * 0.6, '#ff7aa8', 0.35);
        s.add(`<path d="${d}" fill="#ff7aa8" stroke="#ffe0ec" stroke-width=".7" opacity=".95"/>`);
        break;
      }
      case 'twinstrike': {
        // two crescent slashes crossing in front of the subject
        const x = sx + sc.rr(rng, -0.3, 0.3) * size;
        const y = cy + sc.rr(rng, -0.35, 0.05) * size;
        const len = sc.rr(rng, 50, 66);
        let d = '';
        for (const dir of [1, -1]) {
          const ax = x - (dir * len) / 2;
          const bx = x + (dir * len) / 2;
          const ay = y + len / 3;
          const by = y - len / 3;
          // lens-shaped blade: control points pushed apart across the slash
          const nx = (2 / Math.sqrt(13)) * 7;
          const ny = ((3 * dir) / Math.sqrt(13)) * 7;
          d += `M${f(ax)},${f(ay)}Q${f(x + nx)},${f(y + ny)} ${f(bx)},${f(by)}Q${f(x - nx)},${f(y - ny)} ${f(ax)},${f(ay)}Z`;
        }
        sc.glowAt(s, x, y, 16, '#fff2c8', 0.6);
        s.add(`<path d="${d}" fill="#ffffff" stroke="#ffe6a8" stroke-width=".6" opacity=".78"/>`);
        sc.sparkles(s, [[x + len / 2, y - len / 3], [x - len / 2, y - len / 3]], 5, '#ffffff', 1);
        break;
      }
      case 'thorns': {
        // thorny brambles curling up both sides of the subject
        let vine = '';
        let spikes = '';
        for (const side of [-1, 1]) {
          const x0 = sx + side * size * sc.rr(rng, 0.42, 0.55);
          const top = cy - size * sc.rr(rng, 0.05, 0.3);
          const pts: Array<[number, number]> = [];
          for (let i = 0; i <= 6; i++) {
            const t = i / 6;
            pts.push([x0 + side * Math.sin(t * Math.PI * 1.5) * size * 0.1, c.groundY + 2 - (c.groundY + 2 - top) * t]);
          }
          vine += `M${f(pts[0][0])},${f(pts[0][1])}` + pts.slice(1).map(([px, py]) => `L${f(px)},${f(py)}`).join('');
          for (let i = 1; i < 6; i++) {
            const [px, py] = pts[i];
            const out = i % 2 ? side : -side;
            spikes += polyPath([[px, py - 2.6], [px + out * 7, py - 4], [px, py + 2.6]]);
          }
        }
        const bramble = mix(p.wood, '#3d4a22', 0.5);
        s.add(`<path d="${vine}" stroke="${bramble}" stroke-width="3.2" fill="none" stroke-linejoin="round" stroke-linecap="round"/>`);
        s.add(`<path d="${spikes}" fill="${tone(bramble, -0.35)}"/>`);
        break;
      }
      case 'kindle': {
        // little candle flames floating around the subject
        const halo = s.radial([
          [0, '#ffb347', 0.7],
          [1, '#ffb347', 0],
        ]);
        let halos = '';
        let outer = '';
        let inner = '';
        const flame = (x: number, y: number, h: number): string =>
          `M${f(x)},${f(y - h)}Q${f(x + h * 0.55)},${f(y - h * 0.15)} ${f(x)},${f(y + h * 0.35)}Q${f(x - h * 0.55)},${f(y - h * 0.15)} ${f(x)},${f(y - h)}Z`;
        for (let i = 0; i < 4; i++) {
          const side = i % 2 ? 1 : -1;
          const x = sx + side * size * sc.rr(rng, 0.45, 0.75);
          const y = cy + sc.rr(rng, -0.6, 0.25) * size;
          const h = sc.rr(rng, 9, 13);
          halos += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(h * 1.8)}"/>`;
          outer += flame(x, y, h);
          inner += flame(x, y + h * 0.15, h * 0.5);
        }
        s.add(`<g fill="${halo}">${halos}</g>`);
        s.add(`<path d="${outer}" fill="#ff9a3c"/>`);
        s.add(`<path d="${inner}" fill="#fff1a8"/>`);
        break;
      }
      case 'overgrow': {
        let vines = '';
        let leaves = '';
        for (const side of [-1, 1]) {
          const x0 = side < 0 ? 4 : W - 4;
          let x = x0;
          let y = H + 4;
          vines += `M${f(x)},${f(y)}`;
          for (let i = 0; i < 5; i++) {
            const nx = x0 - side * sc.rr(rng, 4, 22);
            const ny = y - sc.rr(rng, 18, 30);
            vines += `Q${f(x - side * 14)},${f((y + ny) / 2)} ${f(nx)},${f(ny)}`;
            leaves += `<ellipse cx="${f(nx - side * 5)}" cy="${f(ny)}" rx="5.5" ry="2.4" transform="rotate(${f(side * -30)} ${f(nx)} ${f(ny)})"/>`;
            x = nx;
            y = ny;
          }
        }
        s.add(`<path d="${vines}" stroke="${p.foliage[0]}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`);
        s.add(`<g fill="${p.foliage[2]}">${leaves}</g>`);
        break;
      }
      default:
        break;
    }
  }
}

// ---------------------------------------------------------------------------
// Atmosphere per element
// ---------------------------------------------------------------------------

function atmosphere(c: Ctx, key: PaletteKey, n: number): void {
  const { s, rng, p } = c;
  if (n <= 0) return;
  switch (key) {
    case 'bloom':
      if (p.time === 'night' || p.time === 'dusk') sc.fireflies(s, rng, Math.ceil(n * 0.6), '#fff2a0');
      sc.petals(s, rng, n, p.flowers.slice(0, 3));
      break;
    case 'tide':
      if (c.underwater) sc.bubbles(s, rng, n, '#e8fbff');
      else if (rng.next() < 0.3) {
        let d = '';
        for (let i = 0; i < n * 2; i++) d += `M${f(sc.rr(rng, 0, W + 40))},${f(sc.rr(rng, -10, H))}l-5,12`;
        s.add(`<path d="${d}" stroke="#e8fbff" stroke-width=".8" opacity=".45"/>`);
      } else sc.motes(s, rng, n, '#e8fbff', 0.6);
      break;
    case 'shade':
      sc.motes(s, rng, n, '#c9a8ff', 0.75);
      if (rng.next() < 0.5) sc.fireflies(s, rng, Math.ceil(n * 0.4), '#8ff0e6');
      sc.mist(s, c.groundY + 10, 16, c.p.accent, 0.3);
      break;
    case 'ember':
      sc.embers(s, rng, n + 6, ['#ffb347', '#ffe08a', '#ff6a3a']);
      break;
    case 'stone':
      if (p.time !== 'day' && rng.next() < 0.4) sc.motes(s, rng, n * 2, '#ffffff', 0.8);
      else sc.motes(s, rng, n, '#fff2d0', 0.55);
      break;
    case 'none':
      sc.sparkles(
        s,
        Array.from({ length: Math.ceil(n / 3) }, () => [sc.rr(rng, 10, W - 10), sc.rr(rng, 10, H - 20)] as [number, number]),
        3,
        '#ffffff',
        0.8,
      );
      sc.motes(s, rng, n, p.accent, 0.6);
      break;
  }
}

function foreground(c: Ctx): void {
  const { s, rng, p } = c;
  if (c.underwater || c.interior || c.water) return;
  if (c.el === 'none' && !c.interior) return;
  const colors = [p.foliage[0], p.foliage[1], p.foliage[2]];
  const avoid: [number, number] = [c.sx - c.size * 0.3, c.sx + c.size * 0.3];
  sc.grass(s, rng, c.groundY - 2, H + 2, c.simple ? 14 : 34, colors, avoid);
  if (c.el === 'bloom' || c.el2 === 'bloom') sc.flowerDots(s, rng, c.groundY - 2, H, 10, p.flowers);
  if (c.el === 'stone' || c.el === 'ember') sc.rocks(s, rng, rng.next() < 0.5 ? sc.rr(rng, 14, 60) : sc.rr(rng, 260, 306), H - sc.rr(rng, 4, 14), 3, p.rock);
}

// ---------------------------------------------------------------------------
// Composition
// ---------------------------------------------------------------------------

const TIMES: Time[] = ['dawn', 'day', 'dusk', 'night'];

const ACCENT_VARIANTS: Record<PaletteKey, string[]> = {
  bloom: ['#fff2a0', '#b8ffb0', '#ffd0f0'],
  tide: ['#c8f7ff', '#a8b8ff', '#9dffd8'],
  shade: ['#8ff0e6', '#ff8ab0', '#ffd08a', '#9db8ff'],
  ember: ['#ffe08a', '#ff8a6a', '#ffd0a0'],
  stone: ['#c8e8ff', '#ffd8a8', '#e0d0ff'],
  none: ['#fff2c8', '#c8f0ff', '#ffd0f0'],
};

function pickBiome(def: CardDef, key: PaletteKey, rng: Rng): Biome {
  if (def.type === 'talisman' && key !== 'none' && rng.next() < 0.35) return BIOMES.none[0];
  let list = BIOMES[key];
  if (def.type === 'shrine' || def.type === 'talisman') list = list.filter((b) => b.solid);
  else if (def.type === 'rite') list = list.filter((b) => !b.underwater);
  if (!list.length) list = BIOMES[key];
  return rng.weighted(list, (b) => b.weight ?? 1);
}

/**
 * The sm crop (9:10) around the subject: tall enough for the whole subject with a
 * margin, so a big spirit is never cut on a board tile, and a small one still fills
 * a good share of it.
 */
function portraitCrop(c: Ctx): [number, number, number, number] {
  const top = Math.min(c.top, c.cy - c.size * 0.46);
  const bottom = Math.max(c.bottom, c.cy + c.size * 0.3);
  const span = bottom - top;
  const ph = Math.max(150, Math.min(H, span * 1.32));
  const pw = Math.min(W, ph * (176 / 196));
  const px = Math.max(0, Math.min(W - pw, c.sx - pw / 2));
  const py = Math.max(0, Math.min(H - ph, top - (ph - span) * 0.55));
  return [px, py, pw, ph];
}

/** Where the subject landed (the gallery's &strip labels and the art tests read it). */
export interface SubjectInfo {
  /** subject size in scene units (the emoji's em is CAPS.emFactor × this) */
  size: number;
  /** the subject's top and the line it stands on (scene y) */
  top: number;
  ground: number;
  /** the subject box's centre and width (scene x; the emoji's em box, or a drawing's) */
  x: number;
  width: number;
  /**
   * The scene y a short art window shows from, so the subject keeps its head: its top
   * (or a Looming shadow's eyes) less a margin, never below 0 (P8-ART-01). CardArt
   * hands it to card.css as `--art-top`.
   */
  focus: number;
  /** a drawn subject (7.2 step 2) rather than the integration-pass emoji */
  drawn: boolean;
  /** a rite whose motif is drawn on its circle (7.2 step 4) */
  motif: boolean;
  /** a shrine whose sigil replaces the orb emoji (7.2 step 5) */
  sigil: boolean;
  /** share of the subject's height above the head line (HEAD_LINE; 7.4 caps it at 8%) */
  overflow: number;
  /** a drawn spirit's head boxes, or a drawn rite's main read (x0, y0, x1, y1), in scene units, when its drawing marks them (P9-ART-02, R2-ART-01) */
  heads?: Box[];
}

export interface Scene {
  svg: Svg;
  /** Portrait crop (x, y, w, h) around the subject. */
  portrait: [number, number, number, number];
  subject: SubjectInfo;
}

export function buildScene(def: CardDef): Scene {
  const rng = new Rng(hashString(def.id));
  const el: PaletteKey = def.elements[0] ?? 'none';
  const el2: PaletteKey | null = def.elements[1] ?? null;
  const biome = pickBiome(def, el, rng);
  const time: Time = rng.weighted(TIMES, (t) => BASE[el].timeWeights[t]);
  const p = resolvePalette(el, el2, biome.interior ? 'dusk' : time, sc.rr(rng, -14, 14));
  // a few cards per element get an unusual glow color
  if (rng.next() < 0.3) p.accent = rng.pick(ACCENT_VARIANTS[el]);
  const s = new Svg();
  const keywords = [...(def.keywords ?? [])];
  const simple = !!def.token;

  const horizon = sc.rr(rng, 128, 154);
  const gy0 = horizon + sc.rr(rng, 14, 24);
  const groundY = sc.rr(rng, 196, 208);
  const floating = keywords.includes('drift') || biome.underwater === true;
  let sx = W / 2 + sc.rr(rng, -14, 14);
  // A floating spirit hovers (the same draws as v0.3.0, so the scenery stays where it was).
  const lift = floating ? sc.rr(rng, 14, 22) : 0;
  const drawn = loadedSubject(def.id);
  // Subject size by type, cost and power/toughness (7.2 step 1). A big spirit is pressed
  // into the room under the cost pips, so its head reaches past their line by at most 8%
  // of its height (7.4, P8-ART-01) and heft order is kept.
  let size = subjectSize(def);
  const dread = keywords.includes('dread');
  if (def.type === 'spirit') {
    let cap: number;
    if (drawn) {
      // a drawing is (44 - top) subject units tall at drawnScale per unit of size
      const perSize = (44 - (drawn.top ?? -50)) * drawnScale(drawn, 1);
      cap = (groundY - lift - HEAD_LINE) / (1 - CAPS.overflow) / perSize;
    } else {
      cap = frameCapSize(groundY, lift);
    }
    // Looming (dread) draws its shadow and eyes above the subject: the eyes stay under the line too.
    if (dread) cap = Math.min(cap, (groundY - lift - HEAD_LINE) / 1.16);
    size = fitSpiritSize(size, cap);
  }
  let cy = groundY - size * 0.44 - lift;
  if (def.type === 'rite') cy = groundY - size * 0.95;
  let lightX = sc.rr(rng, 30, 290);
  const lightY = sc.rr(rng, 26, horizon - 40);
  // a drawn spirit's head stays clear of the md cost pips (P9-ART-02): it steps left, or turns
  if (drawn?.head && def.type === 'spirit') [sx, lightX] = clearOfPips(def, drawn.head, drawnScale(drawn, size), sx, groundY - lift, lightX);
  // so does a drawn rite's main read, on the smallest faces (R2-ART-01): it steps left, turns or shrinks
  let shrink = 1;
  if (drawn?.head && def.type === 'rite') ({ x: sx, lightX, shrink, cy } = riteClearOfPips(def, drawn, size, sx, cy, lightX));
  const top = drawn && def.type === 'spirit' ? groundY - lift - (44 - (drawn.top ?? -50)) * drawnScale(drawn, size) : cy - size * 0.46;

  const c: Ctx = {
    s,
    rng,
    p,
    def,
    el,
    el2,
    horizon,
    gy0,
    groundY,
    sx,
    cy,
    size,
    lift,
    top,
    bottom: groundY + 6,
    irng: new Rng(hashString(def.id) ^ 0x5eed11),
    drawn,
    lightX,
    lightY,
    water: !!biome.water,
    underwater: !!biome.underwater,
    interior: !!biome.interior,
    simple,
    floating,
    keywords,
    shrink,
  };

  // 1. sky
  if (!biome.noSky) {
    sc.skyFill(s, p, horizon);
    const night = time === 'night';
    if (night || time === 'dusk' || el === 'shade') sc.starField(s, rng, night ? 34 : 16, horizon - 10, '#ffffff', night ? 1 : 0.6);
    if (def.rarity === 'mythic') sc.aurora(s, rng, horizon);
    if (night || (el === 'shade' && time !== 'day')) {
      sc.moon(s, rng, p, lightX, lightY, sc.rr(rng, 10, 18), rng.next() < 0.55);
      if (el === 'shade' && rng.next() < 0.4) sc.moon(s, rng, p, sc.rr(rng, 20, 300), sc.rr(rng, 16, 40), sc.rr(rng, 4, 7), true);
    } else if (time === 'day') {
      if (rng.next() < 0.75) sc.sun(s, p, lightX, lightY, sc.rr(rng, 9, 14));
      sc.cloud(s, rng, sc.rr(rng, 20, 300), sc.rr(rng, 20, horizon - 50), sc.rr(rng, 50, 90), '#ffffff', 0.7);
      if (rng.next() < 0.5) sc.birds(s, rng, 2 + rng.int(3), horizon - 50, tone(p.sky[0], -0.5));
      if (rng.next() < 0.6) sc.cloud(s, rng, sc.rr(rng, 20, 300), sc.rr(rng, 20, horizon - 40), sc.rr(rng, 40, 70), '#ffffff', 0.55);
    } else {
      // low sun at dawn / dusk
      c.lightY = horizon - sc.rr(rng, 6, 26);
      sc.sun(s, p, lightX, c.lightY, sc.rr(rng, 14, 22), mix(p.light, p.sky[2], 0.5));
      sc.cirrus(s, rng, 4, horizon - 20, mix(p.sky[2], '#ffffff', 0.3), 0.45);
    }
  }

  // 2–3. distant scenery, midground, ground (biome)
  biome.draw(c);

  // sun beams through the air
  if (!biome.noSky && (time === 'day' || time === 'dawn') && !simple && rng.next() < 0.55) {
    sc.rays(s, rng, c.lightX, c.lightY, p.light, 5, 0.12);
  }
  if (def.rarity === 'rare' || def.rarity === 'mythic') {
    sc.rays(s, rng, sx + sc.rr(rng, -40, 40), -30, def.rarity === 'mythic' ? '#ffe2f4' : '#ffd36a', 4 + rng.int(3), def.rarity === 'mythic' ? 0.16 : 0.2, 0.45);
  }
  if (el2 && !simple) sc.mist(s, c.gy0 + 4, 10, BASE[el2].accent, 0.3);

  // 4. subject
  keywordsBack(c);
  switch (def.type) {
    case 'rite':
      riteSubject(c);
      break;
    case 'talisman':
      talismanSubject(c);
      break;
    case 'shrine':
      shrineSubject(c);
      break;
    default:
      spiritSubject(c);
  }

  // 5. foreground & cues
  foreground(c);
  keywordsFront(c);
  if (!simple && !biome.interior && !biome.underwater && def.type !== 'shrine' && rng.next() < 0.5) {
    const kind = c.water ? 'reeds' : el === 'bloom' || el === 'tide' ? rng.pick(['leaves', 'leaves', 'rocks'] as const) : rng.pick(['rocks', 'leaves'] as const);
    sc.fgFrame(s, rng, tone(mix(p.ground[1], p.foliage[0], 0.5), -0.45), kind);
  }

  // 6. atmosphere
  const n = simple ? 5 : 12;
  atmosphere(c, el, n);
  if (el2) atmosphere(c, el2, Math.floor(n / 2));
  if (def.rarity === 'mythic') {
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < 6; i++) pts.push([sc.rr(rng, 16, W - 16), sc.rr(rng, 14, H - 30)]);
    ['#ffffff', '#ffd1f0', '#b8f4ff'].forEach((col, i) => sc.sparkles(s, pts.slice(i * 2, i * 2 + 2), 4.5, col, 0.95));
    sc.motes(s, rng, 10, '#fff4c8', 0.8);
  } else if (def.rarity === 'rare') {
    sc.motes(s, rng, 8, '#ffe08a', 0.8, 0, H * 0.7);
  }

  // 7. vignette
  sc.vignette(s, biome.interior || biome.noSky ? 0.6 : 0.42, tone(p.sky[0], -0.6));

  const ground = def.type === 'spirit' ? groundY - lift : c.groundY;
  // the visible height: a drawn subject's own, or the emoji's em box (Apple fills all of it)
  const height = Math.max(1, c.drawn ? ground - c.top : c.size * CAPS.emFactor);
  const width = c.size * CAPS.emFactor * (c.drawn?.scale ?? 1);
  // a Looming spirit's eyes (keywordsBack) sit above its top, with a glow of 12 units
  const eyes = dread && def.type === 'spirit' ? c.cy - c.size * 0.72 - 12 : c.top;
  return {
    svg: s,
    portrait: portraitCrop(c),
    subject: {
      size: c.size,
      top: c.top,
      ground,
      x: sx,
      width,
      focus: Math.max(0, Math.min(c.top, eyes) - 8),
      drawn: !!c.drawn,
      motif: !!c.motif,
      sigil: !!c.sigil,
      overflow: def.type === 'spirit' ? Math.max(0, HEAD_LINE - c.top) / height : 0,
      heads:
        c.drawn?.head && def.type === 'spirit'
          ? c.drawn.head.map((h) => headBox(h, drawnScale(c.drawn!, c.size), sx, ground, c.lightX))
          : c.drawn?.head && def.type === 'rite' && c.drawnGround !== undefined
            ? c.drawn.head.map((h) => headBox(h, drawnScale(c.drawn!, c.size * c.shrink), sx, c.drawnGround!, c.lightX))
            : undefined,
    },
  };
}

export function renderScene(scene: Scene, variant: ArtVariant): string {
  const vb = variant === 'portrait' ? scene.portrait.map((v) => f(v)).join(' ') : `0 0 ${W} ${H}`;
  return scene.svg.render(vb);
}
