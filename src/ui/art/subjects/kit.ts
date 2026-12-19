/**
 * The subject kit (plan 7.2 step 2): what every drawn subject draws with, so ~75
 * subjects by different hands read as one house style (see STYLE.md).
 *
 * Geometry: a 100-unit box, origin at the subject's centre, ground line at y = 44,
 * lit from the upper left. Shapes are SVG markup strings; gradients and filters go
 * into the scene's <defs> through the Kit (ids are unique per scene).
 *
 * Shared parts: eyes, leaves, flames, a spine generator for serpents and tails,
 * trims, and 3-tone materials. The core shadow and rim light helpers put the
 * scene's ink and light on every subject the same way.
 */
import { mix, tone } from '../color';
import type { Stop } from '../svg';
import { Svg, f } from '../svg';
import type { SubjectMeta } from './types';

export type Pt = readonly [number, number];

/** 3-tone materials (light, base, shade) shared by every subject. */
export const MATERIALS = {
  gold: ['#fff2b0', '#f0c860', '#a8782a'],
  bronze: ['#f6d690', '#c8944a', '#4a2a14'],
  silver: ['#ffffff', '#c8ccd8', '#6a6e80'],
  jade: ['#b8f0d0', '#4fb08a', '#1a5a44'],
  lacquer: ['#e05a46', '#a8322a', '#6a1a18'],
  wood: ['#b8664a', '#7a3424', '#3a160e'],
  stone: ['#d8d0c6', '#a39a90', '#625a54'],
  bone: ['#fffaf0', '#e8dcc0', '#b8a47a'],
  glaze: ['#8ae4d4', '#2a8a80', '#174a48'],
  water: ['#e8ffff', '#8ff0ff', '#2a8ab0'],
  ember: ['#fff6c0', '#ffc04a', '#b8281a'],
  petal: ['#ffd8e6', '#f38ab4', '#b03a6a'],
  leaf: ['#9ade7a', '#4f9a4a', '#22562c'],
} as const satisfies Record<string, readonly [string, string, string]>;

export type Material = keyof typeof MATERIALS;

/** Skin and hide tones for figures (base colours; `tones()` makes the 3-tone fill). */
export const SKIN = {
  fair: '#f6d2ae',
  warm: '#e8a878',
  tan: '#c27c4e',
  deep: '#8a5434',
  ghost: '#dfe8ff',
  ash: '#b8b0c8',
  oni: '#e0583e',
  moss: '#93b878',
  stone: '#b8aa98',
} as const;

/** How a figure's face looks (Kit.face). */
export interface FaceOpts {
  /** 'closed' arcs (calm), 'smile' (closed, curved up), 'open' dots, 'glow' lit eyes, 'none' */
  eyes?: 'closed' | 'smile' | 'open' | 'glow' | 'none';
  /** eye colour for 'glow' and 'open' */
  eyeColor?: string;
  mouth?: 'smile' | 'open' | 'flat' | 'grin' | 'none';
  blush?: boolean;
  /** eye spacing as a share of the head radius (default .42) */
  spread?: number;
}

/** A sampled spine: points, normals and a radius per point (serpents, tails, tentacles, vines). */
export interface Spine {
  pts: Array<[number, number]>;
  nor: Array<[number, number]>;
  rad: (i: number) => number;
  /** the edge at `s` = +1 or -1 times the radius × `scale`, pushed out by `off` */
  side: (s: 1 | -1, scale?: number, off?: number) => Array<[number, number]>;
  /** a closed band between two edges */
  band: (a: ReadonlyArray<Pt>, b: ReadonlyArray<Pt>) => string;
  /** the whole body outline (both edges) */
  outline: () => string;
}

const pathOf = (pts: ReadonlyArray<Pt>): string => 'M' + pts.map((p) => `${f(p[0])},${f(p[1])}`).join('L');

export class Kit {
  readonly ink: string;
  /** the scene's light (rim lights, catchlights) */
  readonly light: string;
  /** the scene's glow (eye glows, magic) */
  readonly glow: string;
  readonly meta: SubjectMeta;
  private readonly s: Svg;

  constructor(s: Svg, meta: SubjectMeta) {
    this.s = s;
    this.meta = meta;
    this.ink = meta.ink;
    this.light = meta.light;
    this.glow = meta.glow;
  }

  // -- defs -------------------------------------------------------------------

  /** Linear gradient; default direction upper left → lower right (the key light). */
  lg(list: readonly Stop[], x1 = 0.15, y1 = 0, x2 = 0.85, y2 = 1): string {
    return this.s.linear(list, x1, y1, x2, y2);
  }

  rg(list: readonly Stop[], cx = 0.5, cy = 0.5, r = 0.5, fx?: number, fy?: number): string {
    return this.s.radial(list, cx, cy, r, fx, fy);
  }

  /** A gaussian blur with a wide filter region (glows). Use sparingly: blurs are the costly part. */
  blur(sd: number): string {
    const id = this.s.id();
    this.s.def(`<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${f(sd)}"/></filter>`);
    return `url(#${id})`;
  }

  /** A 3-tone material fill (light, base, shade), lit from the upper left. */
  mat(name: Material, x1 = 0.15, y1 = 0, x2 = 0.85, y2 = 1): string {
    const [a, b, c] = MATERIALS[name];
    return this.lg([[0, a], [0.5, b], [1, c]], x1, y1, x2, y2);
  }

  /** A 3-tone fill from one base colour (light = base lifted, shade = base toward the ink). */
  tones(base: string, x1 = 0.15, y1 = 0, x2 = 0.85, y2 = 1): string {
    return this.lg([[0, tone(base, 0.45)], [0.5, base], [1, mix(base, this.ink, 0.55)]], x1, y1, x2, y2);
  }

  // -- shapes -----------------------------------------------------------------

  P(d: string, fill: string, extra = ''): string {
    return `<path d="${d}" fill="${fill}"${extra}/>`;
  }

  S(d: string, stroke: string, w: number, extra = ''): string {
    return `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${f(w)}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
  }

  C(x: number, y: number, r: number, fill: string, extra = ''): string {
    return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${fill}"${extra}/>`;
  }

  E(x: number, y: number, rx: number, ry: number, fill: string, extra = ''): string {
    return `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" fill="${fill}"${extra}/>`;
  }

  /** The house keyline: a stroke in the element's ink (default 1.7 units). */
  inked(w = 1.7): string {
    return ` stroke="${this.ink}" stroke-width="${f(w)}" stroke-linejoin="round"`;
  }

  /** A group with a transform. */
  g(transform: string, body: string): string {
    return `<g transform="${transform}">${body}</g>`;
  }

  // -- light ------------------------------------------------------------------

  /** The core shadow: a shape on the side away from the light, in ink at 28%. */
  coreShadow(d: string, opacity = 0.28): string {
    return this.P(d, this.ink, ` opacity="${f(opacity)}"`);
  }

  /** A rim light along the lit (upper-left) contour, in the scene's light. */
  rim(d: string, w = 1.4, opacity = 0.85): string {
    return this.S(d, this.light, w, ` opacity="${f(opacity)}"`);
  }

  /** The most a back rim may show (7.4: rim light at most 40%, so it never reads as gloss). */
  static readonly BACK_RIM_MAX = 0.4;

  /**
   * A back rim: a thin line of the scene's light along the contour on the shade side,
   * at 40% at most. It keeps a dark subject's edge on a dark scene (WP-20).
   */
  backRim(d: string, w = 1.2, opacity = Kit.BACK_RIM_MAX): string {
    return this.S(d, this.light, w, ` opacity="${f(Math.min(opacity, Kit.BACK_RIM_MAX))}"`);
  }

  /**
   * A halo: a soft ellipse of the scene's light behind a dark mass, fading to nothing
   * at its edge. A radial gradient, not a blur, so it costs no raster time (WP-20).
   */
  halo(x: number, y: number, rx: number, ry: number, opacity = 0.3, color = this.light): string {
    return this.E(x, y, rx, ry, this.rg([[0, color, opacity], [0.55, color, opacity * 0.45], [1, color, 0]]));
  }

  /** A soft glow disc (one blur). */
  glowDisc(x: number, y: number, r: number, color = this.glow, opacity = 0.35, sd = 2.4): string {
    return this.C(x, y, r, color, ` opacity="${f(opacity)}" filter="${this.blur(sd)}"`);
  }

  // -- shared parts -----------------------------------------------------------

  /**
   * An eye: an optional glow, an iris in three tones, a pupil (round or slit) and
   * two catchlights. `iris` = [light, base, shade].
   */
  eye(x: number, y: number, r: number, opts: { iris?: readonly [string, string, string]; glow?: string; pupil?: 'round' | 'slit'; ring?: number } = {}): string {
    const [a, b, c] = opts.iris ?? ['#a8fff2', '#2fb8b0', '#0f4a58'];
    let o = '';
    if (opts.glow) o += this.C(x, y, r * 1.4, opts.glow, ` opacity=".35" filter="${this.blur(r * 0.3)}"`);
    o += this.C(x, y, r, this.rg([[0, '#ffffff'], [0.3, a], [0.75, b], [1, c]], 0.45, 0.45, 0.55), ` stroke="${this.ink}" stroke-width="${f(opts.ring ?? r * 0.17)}"`);
    o += opts.pupil === 'slit' ? this.E(x, y, r * 0.22, r * 0.75, '#07040f') : this.C(x, y, r * 0.47, '#07040f');
    o += this.C(x - r * 0.31, y - r * 0.33, r * 0.23, '#ffffff');
    o += this.C(x + r * 0.26, y + r * 0.28, r * 0.1, '#ffffff', ' opacity=".8"');
    return o;
  }

  /** A leaf from (x0, y0) to (x1, y1), `w` wide, with a midrib and side veins. */
  leaf(x0: number, y0: number, x1: number, y1: number, w: number, fill = this.mat('leaf', 0, 0, 0.6, 1), vein = '#c8f0a0'): string {
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const l = Math.hypot(dx, dy) || 1;
    const nx = -dy / l;
    const ny = dx / l;
    const body = this.P(
      `M${f(x0)},${f(y0)}Q${f(mx + nx * w)},${f(my + ny * w)} ${f(x1)},${f(y1)}Q${f(mx - nx * w)},${f(my - ny * w)} ${f(x0)},${f(y0)}Z`,
      fill,
      this.inked(1.3),
    );
    let veins = `M${f(x0)},${f(y0)}L${f(x1)},${f(y1)}`;
    for (let t = 0.25; t < 0.9; t += 0.2) {
      const px = x0 + dx * t;
      const py = y0 + dy * t;
      veins += `M${f(px)},${f(py)}l${f(dx * 0.12 + nx * w * 0.45)},${f(dy * 0.12 + ny * w * 0.45)}`;
      veins += `M${f(px)},${f(py)}l${f(dx * 0.12 - nx * w * 0.45)},${f(dy * 0.12 - ny * w * 0.45)}`;
    }
    return body + this.S(veins, vein, 0.7, ' opacity=".7"');
  }

  /** A flame standing on (x, y), `h` tall: an outer tongue in ember tones and a pale core. */
  flame(x: number, y: number, h: number, w = h * 0.42): string {
    const outer = `M${f(x)},${f(y - h)}C${f(x + w * 0.5)},${f(y - h * 0.62)} ${f(x + w)},${f(y - h * 0.35)} ${f(x + w * 0.62)},${f(y - h * 0.05)}Q${f(x)},${f(y + h * 0.12)} ${f(x - w * 0.62)},${f(y - h * 0.05)}C${f(x - w)},${f(y - h * 0.35)} ${f(x - w * 0.3)},${f(y - h * 0.55)} ${f(x)},${f(y - h)}Z`;
    const core = `M${f(x)},${f(y - h * 0.62)}C${f(x + w * 0.4)},${f(y - h * 0.35)} ${f(x + w * 0.42)},${f(y - h * 0.12)} ${f(x)},${f(y - h * 0.04)}C${f(x - w * 0.42)},${f(y - h * 0.12)} ${f(x - w * 0.3)},${f(y - h * 0.38)} ${f(x)},${f(y - h * 0.62)}Z`;
    return this.P(outer, this.mat('ember', 0.5, 0, 0.5, 1), this.inked(Math.max(0.6, h * 0.05))) + this.P(core, '#fffbe0', ' opacity=".9"');
  }

  /**
   * A body along a Catmull-Rom spine through `ctrl`: radius `r0` at the start
   * (the head end) tapering to `r1` at the tail.
   */
  spine(ctrl: ReadonlyArray<Pt>, r0: number, r1: number, samples = 10, power = 0.85): Spine {
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < ctrl.length - 1; i++) {
      const p0 = ctrl[Math.max(0, i - 1)];
      const p1 = ctrl[i];
      const p2 = ctrl[i + 1];
      const p3 = ctrl[Math.min(ctrl.length - 1, i + 2)];
      for (let s = 0; s < samples; s++) {
        const t = s / samples;
        const t2 = t * t;
        const t3 = t2 * t;
        const at = (j: 0 | 1) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3);
        pts.push([at(0), at(1)]);
      }
    }
    const last = ctrl[ctrl.length - 1];
    pts.push([last[0], last[1]]);
    const n = pts.length;
    const rad = (i: number) => r1 + (r0 - r1) * Math.pow(1 - Math.min(n - 1, Math.max(0, i)) / (n - 1), power);
    const nor = pts.map((_, i): [number, number] => {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(n - 1, i + 1)];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const l = Math.hypot(dx, dy) || 1;
      return [-dy / l, dx / l];
    });
    const side = (s: 1 | -1, scale = 1, off = 0) =>
      pts.map((p, i): [number, number] => [p[0] + nor[i][0] * (rad(i) * scale * s + off * s), p[1] + nor[i][1] * (rad(i) * scale * s + off * s)]);
    const band = (a: ReadonlyArray<Pt>, b: ReadonlyArray<Pt>) => pathOf(a) + 'L' + b.slice().reverse().map((p) => `${f(p[0])},${f(p[1])}`).join('L') + 'Z';
    return { pts, nor, rad, side, band, outline: () => band(side(1), side(-1)) };
  }

  // -- figures ---------------------------------------------------------------

  /** A head: an egg of `skin` tones with a keyline, and a face (see FaceOpts). */
  head(x: number, y: number, r: number, skin: string, o: FaceOpts = {}): string {
    let h = this.E(x, y, r, r * 1.1, this.tones(skin, 0.2, 0, 0.8, 1), this.inked(Math.max(1, r * 0.13)));
    h += this.face(x, y, r, o);
    return h;
  }

  /** A face on a head of radius `r` centred on (x, y). */
  face(x: number, y: number, r: number, o: FaceOpts = {}): string {
    const sp = r * (o.spread ?? 0.42);
    const ey = y + r * 0.08;
    const w = r * 0.26;
    let h = '';
    switch (o.eyes ?? 'closed') {
      case 'closed':
        h += this.S(`M${f(x - sp - w)},${f(ey)}q${f(w)},${f(w * 0.75)} ${f(w * 2)},0M${f(x + sp - w)},${f(ey)}q${f(w)},${f(w * 0.75)} ${f(w * 2)},0`, this.ink, Math.max(0.7, r * 0.11));
        break;
      case 'smile':
        h += this.S(`M${f(x - sp - w)},${f(ey + w * 0.3)}q${f(w)},${f(-w)} ${f(w * 2)},0M${f(x + sp - w)},${f(ey + w * 0.3)}q${f(w)},${f(-w)} ${f(w * 2)},0`, this.ink, Math.max(0.7, r * 0.11));
        break;
      case 'open':
        for (const ex of [x - sp, x + sp]) {
          h += this.E(ex, ey, r * 0.15, r * 0.2, o.eyeColor ?? '#2a1a2e') + this.C(ex - r * 0.05, ey - r * 0.07, r * 0.06, '#ffffff');
        }
        break;
      case 'glow':
        for (const ex of [x - sp, x + sp]) h += this.E(ex, ey, r * 0.2, r * 0.13, o.eyeColor ?? '#ffe08a', ` stroke="${this.ink}" stroke-width="${f(r * 0.05)}"`) + this.C(ex, ey, r * 0.06, '#ffffff');
        break;
      case 'none':
        break;
    }
    if (o.blush !== false) h += this.C(x - sp - r * 0.05, ey + r * 0.32, r * 0.2, '#ff7a6a', ' opacity=".35"') + this.C(x + sp + r * 0.05, ey + r * 0.32, r * 0.2, '#ff7a6a', ' opacity=".35"');
    const my = y + r * 0.52;
    switch (o.mouth ?? 'smile') {
      case 'smile':
        h += this.S(`M${f(x - r * 0.18)},${f(my)}q${f(r * 0.18)},${f(r * 0.14)} ${f(r * 0.36)},0`, this.ink, Math.max(0.6, r * 0.09));
        break;
      case 'open':
        h += this.E(x, my + r * 0.04, r * 0.14, r * 0.17, '#6a1e24', ` stroke="${this.ink}" stroke-width="${f(r * 0.06)}"`);
        break;
      case 'flat':
        h += this.S(`M${f(x - r * 0.14)},${f(my)}h${f(r * 0.28)}`, this.ink, Math.max(0.6, r * 0.09));
        break;
      case 'grin':
        h += this.P(`M${f(x - r * 0.34)},${f(my - r * 0.06)}Q${f(x)},${f(my + r * 0.4)} ${f(x + r * 0.34)},${f(my - r * 0.06)}Z`, '#5a141c', this.inked(Math.max(0.6, r * 0.07))) + this.P(`M${f(x - r * 0.28)},${f(my - r * 0.04)}H${f(x + r * 0.28)}L${f(x + r * 0.2)},${f(my + r * 0.08)}H${f(x - r * 0.2)}Z`, '#ffffff');
        break;
      case 'none':
        break;
    }
    return h;
  }

  /**
   * A robe or body from the shoulders down to the hem: shoulders `sw` wide at y `top`,
   * hem `hw` wide at `hem` (default the ground line), with a keyline, a core shadow on
   * the right and a rim light on the left.
   */
  robe(top: number, sw: number, hw: number, fill: string, o: { hem?: number; neck?: number; flare?: number; trim?: string; wave?: boolean } = {}): string {
    const hem = o.hem ?? 44;
    const n = o.neck ?? sw * 0.35;
    const fl = o.flare ?? 0.5;
    const mid = top + (hem - top) * 0.45;
    const body =
      `M${f(-n)},${f(top - 2)}C${f(-sw * 0.8)},${f(top - 1)} ${f(-sw)},${f(top + 3)} ${f(-sw)},${f(top + 8)}C${f(-sw - (hw - sw) * fl * 0.3)},${f(mid)} ${f(-hw)},${f(hem - 10)} ${f(-hw)},${f(hem)}` +
      (o.wave ? this.waveHem(-hw, hw, hem) : `L${f(hw)},${f(hem)}`) +
      `C${f(hw)},${f(hem - 10)} ${f(sw + (hw - sw) * fl * 0.3)},${f(mid)} ${f(sw)},${f(top + 8)}C${f(sw)},${f(top + 3)} ${f(sw * 0.8)},${f(top - 1)} ${f(n)},${f(top - 2)}Z`;
    let o2 = this.P(body, fill, this.inked());
    o2 += this.coreShadow(`M${f(sw * 0.45)},${f(top + 4)}C${f(sw)},${f(top + 6)} ${f(hw * 0.95)},${f(hem - 14)} ${f(hw)},${f(hem)}L${f(hw * 0.55)},${f(hem)}C${f(hw * 0.6)},${f(mid)} ${f(sw * 0.6)},${f(top + 12)} ${f(sw * 0.45)},${f(top + 4)}Z`, 0.22);
    o2 += this.rim(`M${f(-sw + 1)},${f(top + 9)}C${f(-sw - (hw - sw) * fl * 0.3 + 1)},${f(mid)} ${f(-hw + 1.5)},${f(hem - 10)} ${f(-hw + 1.5)},${f(hem - 2)}`, 1.2, 0.7);
    if (o.trim) o2 += this.S(`M${f(-hw + 1)},${f(hem - 3)}L${f(hw - 1)},${f(hem - 3)}`, o.trim, 1.6) + this.S(`M${f(-n)},${f(top - 1)}Q0,${f(top + 8)} ${f(n)},${f(top - 1)}`, o.trim, 1.4);
    return o2;
  }

  /** A wavy hem from x0 to x1 at y (path continuation, no M). */
  waveHem(x0: number, x1: number, y: number, n = 5): string {
    let d = '';
    const step = (x1 - x0) / n;
    for (let i = 1; i <= n; i++) d += `Q${f(x0 + step * (i - 0.5))},${f(y + (i % 2 ? 2.6 : -1.4))} ${f(x0 + step * i)},${f(y)}`;
    return d;
  }

  /**
   * A limb (sleeve or leg) along the points, `w0` wide at the start tapering to `w1`,
   * with a hand (or paw) of `hand` tones at the end when given.
   */
  limb(pts: ReadonlyArray<Pt>, w0: number, w1: number, fill: string, hand?: string, handR = w1 * 0.62): string {
    const sp = this.spine(pts, w0 / 2, w1 / 2, 8, 1);
    let o = this.P(sp.outline(), fill, this.inked(1.2));
    if (hand) {
      const [x, y] = pts[pts.length - 1];
      o += this.C(x, y, handR, this.tones(hand), this.inked(1));
    }
    return o;
  }

  /** A simple almond eye with an iris and catchlight, for animals and masks (smaller than `eye`). */
  dotEye(x: number, y: number, r: number, iris = '#2a1a2e'): string {
    return this.E(x, y, r, r * 1.2, iris, this.inked(Math.max(0.5, r * 0.25))) + this.C(x - r * 0.3, y - r * 0.4, r * 0.35, '#ffffff');
  }

  /** A trim line (gold by default) along `d`. */
  trim(d: string, w = 1.1, color: string = MATERIALS.gold[1]): string {
    return this.S(d, color, w);
  }

  /** A row of beads (trim studs) along a straight line. */
  beads(x0: number, y0: number, x1: number, y1: number, n: number, r: number, color: string = MATERIALS.gold[0]): string {
    let o = '';
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1);
      o += this.C(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r, color);
    }
    return o;
  }

  /** A path through points (for scale rows, hatching and the like). */
  polyline(pts: ReadonlyArray<Pt>): string {
    return pathOf(pts);
  }
}

/** The kit for one subject in one scene. */
export function makeKit(s: Svg, meta: SubjectMeta): Kit {
  return new Kit(s, meta);
}
