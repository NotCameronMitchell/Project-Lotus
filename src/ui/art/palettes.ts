/** Element palettes for the procedural card art. */
import type { Element } from '../../engine/types';
import { mix, shift, tone } from './color';

export type Time = 'dawn' | 'day' | 'dusk' | 'night';
export type PaletteKey = Element | 'none';

export interface BasePalette {
  /** top, middle, horizon colors of the sky per time of day */
  sky: Record<Time, [string, string, string]>;
  timeWeights: Record<Time, number>;
  /** silhouette color of the nearest distant layer (farther layers fade into the horizon) */
  land: string;
  ground: [string, string];
  foliage: [string, string, string];
  flowers: string[];
  /** aura / magic glow */
  accent: string;
  /** rim light, sun */
  light: string;
  particles: string[];
  wood: string;
  rock: string;
  /** built things: gates, lanterns, roofs */
  lacquer: string;
  /** the element's ink: keylines and core shadows on subjects (plan 7.2, 7.4) */
  ink: string;
}

export const BASE: Record<PaletteKey, BasePalette> = {
  bloom: {
    sky: {
      dawn: ['#5d74b8', '#e6a2c4', '#ffe0b8'],
      day: ['#5fb4e0', '#b8e4e4', '#fde6ef'],
      dusk: ['#363c8a', '#c46a9e', '#ffb68c'],
      night: ['#0e1a3c', '#283c6c', '#6a5a8e'],
    },
    timeWeights: { dawn: 3, day: 4, dusk: 2, night: 1 },
    land: '#3f7350',
    ground: ['#6fae5a', '#2c5a32'],
    foliage: ['#2f6b3a', '#4f9a4a', '#86cf6e'],
    flowers: ['#f7a8c8', '#ffd1e3', '#fff3f8', '#ffe27a', '#e889b6'],
    accent: '#ffc6e0',
    light: '#fff6d8',
    particles: ['#ffc2dc', '#ffe3ef', '#f79cc4'],
    wood: '#5a3a2c',
    rock: '#8c8a7a',
    lacquer: '#d8453a',
    ink: '#24331f',
  },
  tide: {
    sky: {
      dawn: ['#3b5ea8', '#a2b8e4', '#ffdcc8'],
      day: ['#2f94d8', '#8ad4f0', '#dcf6ff'],
      dusk: ['#1c336e', '#6a5ea8', '#f2a47c'],
      night: ['#06132c', '#0f2d58', '#1e5c84'],
    },
    timeWeights: { dawn: 2, day: 4, dusk: 2, night: 3 },
    land: '#1f4f78',
    ground: ['#2a7fb8', '#0b3456'],
    foliage: ['#1f6a5e', '#2f8f74', '#6fd0a8'],
    flowers: ['#ffd1e3', '#f7f3ff', '#a8e8ff'],
    accent: '#8ff0ff',
    light: '#e8fbff',
    particles: ['#d8f6ff', '#a8e8ff', '#ffffff'],
    wood: '#4a3a30',
    rock: '#4f6a78',
    lacquer: '#2f8c8a',
    ink: '#0a2238',
  },
  shade: {
    sky: {
      dawn: ['#120c22', '#3a2a5e', '#b07aa0'],
      day: ['#1c1530', '#4b3a74', '#8d7ab8'],
      dusk: ['#140a26', '#3b1d55', '#9a4a7c'],
      night: ['#07040f', '#1d1238', '#3c2565'],
    },
    timeWeights: { dawn: 1, day: 1, dusk: 3, night: 5 },
    land: '#1a1030',
    ground: ['#3a2a58', '#0e0818'],
    foliage: ['#2b2046', '#43306a', '#6b4f9a'],
    flowers: ['#b48cff', '#6fe0d6', '#e0c8ff'],
    accent: '#c9a8ff',
    light: '#e8dcff',
    particles: ['#c9a8ff', '#8ff0e6', '#f0e0ff'],
    wood: '#2a2030',
    rock: '#3a3448',
    lacquer: '#3a2a50',
    ink: '#120a24',
  },
  ember: {
    sky: {
      dawn: ['#5a1e3a', '#e0603a', '#ffc070'],
      day: ['#d8683a', '#f6b26b', '#ffe4a8'],
      dusk: ['#4a0f1e', '#b8322a', '#ff9a3c'],
      night: ['#12050a', '#3d0c12', '#8a2414'],
    },
    timeWeights: { dawn: 2, day: 2, dusk: 4, night: 3 },
    land: '#3a1410',
    ground: ['#5a2414', '#1c0805'],
    foliage: ['#3a1a12', '#5a2a18', '#8a4a20'],
    flowers: ['#ffb347', '#ff6a3a', '#ffe08a'],
    accent: '#ffb347',
    light: '#fff0c0',
    particles: ['#ffb347', '#ffd86a', '#ff6a3a'],
    wood: '#2a1410',
    rock: '#4a2a22',
    lacquer: '#c83a22',
    ink: '#2a0a06',
  },
  stone: {
    sky: {
      dawn: ['#5a74b0', '#d0a8a0', '#f8d8b0'],
      day: ['#5f9fd0', '#b8d8e6', '#f4ead2'],
      dusk: ['#3e4678', '#c0806a', '#f4b880'],
      night: ['#111726', '#2a3446', '#566476'],
    },
    timeWeights: { dawn: 3, day: 4, dusk: 3, night: 1 },
    land: '#6a5a5a',
    ground: ['#b09470', '#5a4634'],
    foliage: ['#4f6a48', '#6f8a5a', '#a8b87a'],
    flowers: ['#ffe9b8', '#d8e0e8', '#c8a8e8'],
    accent: '#ffe9b8',
    light: '#fff8e8',
    particles: ['#fff2d0', '#e8e0d0', '#ffe9b8'],
    wood: '#4a3a2c',
    rock: '#8a8478',
    lacquer: '#8a6a4a',
    ink: '#2a2028',
  },
  none: {
    sky: {
      dawn: ['#3a3660', '#9a8ab8', '#f0d8c8'],
      day: ['#8890c0', '#cac6e4', '#f4eee6'],
      dusk: ['#2a2848', '#7a6a9a', '#d8b0a0'],
      night: ['#0e0c1e', '#24204a', '#4c4672'],
    },
    timeWeights: { dawn: 2, day: 2, dusk: 3, night: 3 },
    land: '#2e2a4a',
    ground: ['#6a6488', '#2a2540'],
    foliage: ['#3a4a5a', '#5a6a7a', '#9ab0c0'],
    flowers: ['#e8e0ff', '#ffe9b8', '#b8f0ff'],
    accent: '#e8e0ff',
    light: '#ffffff',
    particles: ['#ffffff', '#e8e0ff', '#ffe9b8'],
    wood: '#3a3040',
    rock: '#6a6478',
    lacquer: '#8a7ab0',
    ink: '#141028',
  },
};

/** A resolved palette for one card (time of day applied, hue jittered, elements blended). */
export interface Palette {
  key: PaletteKey;
  time: Time;
  sky: [string, string, string];
  /** distant silhouettes: [far, middle, near] */
  layers: [string, string, string];
  ground: [string, string];
  foliage: [string, string, string];
  flowers: string[];
  accent: string;
  light: string;
  particles: string[];
  wood: string;
  rock: string;
  lacquer: string;
  /** keyline and core-shadow ink of the subject */
  ink: string;
  /** 0 (bright day) .. 1 (deep night): darkens near things */
  dark: number;
}

const DARKNESS: Record<Time, number> = { dawn: 0.25, day: 0, dusk: 0.4, night: 0.7 };

/**
 * Resolve a palette. `b` (second element) blends into the ground, foliage, accent and particles.
 * `hue` jitters every color a few degrees so cards of the same element still differ.
 */
export function resolvePalette(a: PaletteKey, b: PaletteKey | null, time: Time, hue: number): Palette {
  const pa = BASE[a];
  const pb = b ? BASE[b] : null;
  const j = (c: string) => shift(c, hue);
  const blend = (x: string, y: string | undefined, t: number) => (y ? mix(x, y, t) : x);
  const dark = DARKNESS[time];
  const [top, mid, hor] = pa.sky[time].map(j) as [string, string, string];
  const skyB = pb ? pb.sky[time] : null;
  const sky: [string, string, string] = skyB ? [top, mix(mid, skyB[1], 0.35), mix(hor, skyB[2], 0.45)] : [top, mid, hor];
  const land = tone(blend(j(pa.land), pb?.land, 0.3), -dark * 0.5);
  const layers: [string, string, string] = [mix(sky[2], land, 0.3), mix(sky[2], land, 0.58), mix(sky[1], land, 0.85)];
  const g0 = blend(j(pa.ground[0]), pb?.ground[0], 0.5);
  const g1 = blend(j(pa.ground[1]), pb?.ground[1], 0.5);
  const ground: [string, string] = [mix(tone(g0, -dark * 0.55), sky[2], 0.12), tone(g1, -dark * 0.5)];
  const fol = pa.foliage.map((c, i) => tone(blend(j(c), pb?.foliage[i], 0.45), -dark * 0.45)) as [string, string, string];
  return {
    key: a,
    time,
    sky,
    layers,
    ground,
    foliage: fol,
    flowers: pb ? [...pa.flowers.slice(0, 3), ...pb.flowers.slice(0, 2)] : pa.flowers,
    accent: blend(pa.accent, pb?.accent, 0.5),
    light: pa.light,
    particles: pb ? [...pa.particles.slice(0, 2), ...pb.particles.slice(0, 2)] : pa.particles,
    wood: tone(pa.wood, -dark * 0.4),
    rock: tone(blend(pa.rock, pb?.rock, 0.4), -dark * 0.45),
    lacquer: tone(blend(pa.lacquer, pb?.lacquer, 0.3), -dark * 0.35),
    ink: blend(pa.ink, pb?.ink, 0.3),
    dark,
  };
}
