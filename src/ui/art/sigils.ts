/**
 * Shrine sigils (plan 7.2 step 5): the shrine's emblem replaces the orb emoji. A sigil
 * is a carved medallion: a metal rim with studs, a recessed face, and the element's
 * mark from the game's own icon set (components/icons) cut into it and lit from
 * inside. A dual shrine shows its two medallions overlapping, the first element in
 * front on the left. A colourless shrine shows the energy glint.
 *
 * Main chunk (shrines render before the art-subjects chunk arrives, and the icon paths
 * are already in the main bundle), no filters, no random numbers.
 */
import { ELEMENT_INFO, type Element } from '../../engine/types';
import { ICONS, ICON_STROKE, ICON_TINT, type IconDef } from '../components/icons/iconData';
import { mix, tone } from './color';
import { type Svg, f } from './svg';

interface SigilStyle {
  /** the scene's ink (keylines) */
  ink: string;
  /** the scene's light (the rim's highlight) */
  light: string;
}

/** The rim metal per element: gold for warm elements, silver for cool ones. */
const RIM: Record<Element | 'none', 'gold' | 'silver'> = {
  bloom: 'gold',
  tide: 'silver',
  shade: 'silver',
  ember: 'gold',
  stone: 'gold',
  none: 'silver',
};
const METAL = {
  gold: ['#fff2b0', '#e0b050', '#8a5a1a'],
  silver: ['#ffffff', '#c8cce0', '#5a5e78'],
} as const;

/** One medallion of radius r at (x, y) for an element (or none). */
function medallion(s: Svg, x: number, y: number, r: number, el: Element | 'none', st: SigilStyle): string {
  const [light, deep] = el === 'none' ? (['#e8e0ff', '#6a5a9a'] as const) : ELEMENT_INFO[el].colors;
  const metal = METAL[RIM[el]];
  const ring = s.linear([
    [0, metal[0]],
    [0.5, metal[1]],
    [1, metal[2]],
  ], 0.2, 0, 0.8, 1);
  const face = s.radial([
    [0, mix(light, '#ffffff', 0.35)],
    [0.55, mix(light, deep, 0.45)],
    [1, tone(deep, -0.45)],
  ], 0.42, 0.4, 0.62);
  const halo = s.radial([
    [0, light, 0.55],
    [0.6, light, 0.18],
    [1, light, 0],
  ]);
  let o = `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 1.6)}" fill="${halo}"/>`;
  // rim, then the recessed face
  o += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${ring}" stroke="${st.ink}" stroke-width="${f(Math.max(1, r * 0.06))}"/>`;
  o += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 0.8)}" fill="${face}" stroke="${tone(metal[2], -0.3)}" stroke-width="${f(r * 0.04)}"/>`;
  // eight studs on the rim (round dots: zero-length strokes with round caps)
  let studs = '';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    studs += `M${f(x + Math.cos(a) * r * 0.9)},${f(y + Math.sin(a) * r * 0.9)}h0`;
  }
  o += `<path d="${studs}" stroke="${metal[0]}" stroke-width="${f(r * 0.1)}" stroke-linecap="round"/>`;
  // the mark, cut into the face and lit from inside
  const icon: IconDef = ICONS[el === 'none' ? 'energy' : el];
  const k = (r * 1.12) / 24;
  const t = `translate(${f(x - 12 * k)} ${f(y - 12 * k)}) scale(${f(Math.round(k * 1000) / 1000)})`;
  const sw = ICON_STROKE * 1.15;
  const glowLine = mix(light, '#ffffff', 0.7);
  // the outline is defined once and used twice (a dark cut, then the lit line), to keep the card small
  const id = s.id();
  let mark = '';
  if (icon.s) s.def(`<path id="${id}" d="${icon.s}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`);
  if (icon.t) mark += icon.t === icon.s ? `<use href="#${id}" fill="${light}" opacity="${f(ICON_TINT + 0.25)}"/>` : `<path d="${icon.t}" fill="${light}" opacity="${f(ICON_TINT + 0.25)}"/>`;
  if (icon.s) mark += `<use href="#${id}" stroke="${tone(deep, -0.5)}" stroke-width="${f(sw + 1.4)}" opacity=".55"/><use href="#${id}" stroke="${glowLine}" stroke-width="${f(sw)}"/>`;
  if (icon.f) mark += `<path d="${icon.f}" fill="${glowLine}"/>`;
  o += `<g transform="${t}">${mark}</g>`;
  // the rim's highlight on the lit upper left
  o += `<path d="M${f(x - r * 0.86)},${f(y + r * 0.1)}A${f(r * 0.87)},${f(r * 0.87)} 0 0,1 ${f(x + r * 0.1)},${f(y - r * 0.86)}" fill="none" stroke="${st.light}" stroke-width="${f(r * 0.06)}" stroke-linecap="round" opacity=".8"/>`;
  return o;
}

/**
 * The sigil for a shrine of `elements` (none, one or two) centred on (x, y), about
 * `r` in radius (a dual sigil is wider). Returns the markup; draws no random numbers.
 */
export function shrineSigil(s: Svg, x: number, y: number, r: number, elements: readonly Element[], st: SigilStyle): string {
  const [a, b] = elements;
  if (!a) return medallion(s, x, y, r, 'none', st);
  if (!b) return medallion(s, x, y, r, a, st);
  const r2 = r * 0.8;
  // the second element behind on the right, the first in front on the left
  return medallion(s, x + r2 * 0.62, y + r2 * 0.08, r2, b, st) + medallion(s, x - r2 * 0.62, y - r2 * 0.08, r2, a, st);
}
