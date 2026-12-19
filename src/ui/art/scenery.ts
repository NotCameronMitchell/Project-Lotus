/**
 * Drawing primitives for the procedural card art: sky bodies, distant
 * silhouettes, midground props, ground, atmosphere. Everything draws into an
 * Svg builder in a 320×240 scene (y grows downward; the horizon sits ~y 130–160).
 */
import type { Rng } from '../../engine/rng';
import { mix, tone } from './color';
import type { Palette } from './palettes';
import { Svg, f, polyPath, smooth } from './svg';

export const W = 320;
export const H = 240;

type Pt = [number, number];

export const rr = (rng: Rng, a: number, b: number): number => a + rng.next() * (b - a);
const chance = (rng: Rng, p: number): boolean => rng.next() < p;

/** Integer coordinate (for small details where sub-unit precision is invisible). */
export const fi = (v: number): string => String(Math.round(v));

/** Round-capped zero-length strokes draw dots very compactly: "Mx,yh0". */
function dots(list: Pt[]): string {
  return list.map(([x, y]) => `M${fi(x)},${fi(y)}h0`).join('');
}

// ---------------------------------------------------------------------------
// Sky
// ---------------------------------------------------------------------------

export function skyFill(s: Svg, p: Palette, horizon: number): void {
  const h = horizon / H;
  const fill = s.linear([
    [0, p.sky[0]],
    [h * 0.62, p.sky[1]],
    [h, p.sky[2]],
    [1, mix(p.sky[2], p.ground[0], 0.4)],
  ]);
  s.add(`<rect width="${W}" height="${H}" fill="${fill}"/>`);
}

export function starField(s: Svg, rng: Rng, n: number, maxY: number, color = '#ffffff', alpha = 1): void {
  const groups: Pt[][] = [[], [], []];
  for (let i = 0; i < n; i++) {
    const y = rr(rng, 2, maxY) * rr(rng, 0.35, 1);
    groups[rng.int(3)].push([rr(rng, 2, W - 2), y]);
  }
  const widths = [0.9, 1.5, 2.3];
  const ops = [0.55, 0.75, 0.95];
  groups.forEach((g, i) => {
    if (g.length) {
      s.add(
        `<path d="${dots(g)}" stroke="${color}" stroke-width="${widths[i]}" stroke-linecap="round" opacity="${f(ops[i] * alpha)}"/>`,
      );
    }
  });
  // a few twinkles
  const tw: Pt[] = [];
  for (let i = 0; i < 3; i++) tw.push([rr(rng, 10, W - 10), rr(rng, 6, maxY * 0.7)]);
  sparkles(s, tw, 4.5, color, 0.9 * alpha);
}

/** 4-point star sparkles. */
export function sparkles(s: Svg, at: Pt[], r: number, color: string, opacity = 1): void {
  if (!at.length) return;
  const k = r * 0.22;
  const tail = `q${f(k)},${f(r - k)} ${f(r)},${f(r)}q${f(k - r)},${f(k)} ${f(-r)},${f(r)}q${f(-k)},${f(k - r)} ${f(-r)},${f(-r)}q${f(r - k)},${f(-k)} ${f(r)},${f(-r)}z`;
  const d = at.map(([x, y]) => `M${f(x)},${f(y - r)}${tail}`).join('');
  s.add(`<path d="${d}" fill="${color}" opacity="${f(opacity)}"/>`);
}

export function sun(s: Svg, p: Palette, x: number, y: number, r: number, color?: string): void {
  const c = color ?? p.light;
  const halo = s.radial([
    [0, c, 0.85],
    [0.22, c, 0.45],
    [1, p.sky[2], 0],
  ]);
  s.add(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 4.2)}" fill="${halo}"/>`);
  const disc = s.radial([
    [0, '#ffffff'],
    [0.7, c],
    [1, tone(c, -0.08)],
  ], 0.45, 0.4, 0.6);
  s.add(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${disc}"/>`);
}

export function moon(s: Svg, rng: Rng, p: Palette, x: number, y: number, r: number, crescent: boolean): void {
  const c = mix(p.light, '#fffbe8', 0.5);
  const halo = s.radial([
    [0, c, 0.5],
    [0.35, c, 0.16],
    [1, c, 0],
  ]);
  s.add(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 3.6)}" fill="${halo}"/>`);
  if (crescent) {
    const a = rr(rng, -40, 40);
    s.add(
      `<path d="M${f(x)},${f(y - r)}A${f(r)},${f(r)} 0 0,0 ${f(x)},${f(y + r)}A${f(r * 0.55)},${f(r)} 0 0,1 ${f(x)},${f(y - r)}Z" fill="${c}" transform="rotate(${f(a)} ${f(x)} ${f(y)})"/>`,
    );
  } else {
    s.add(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${c}"/>`);
    const crater = tone(c, -0.12);
    s.add(
      `<g fill="${crater}" opacity=".7"><circle cx="${f(x - r * 0.3)}" cy="${f(y - r * 0.2)}" r="${f(r * 0.22)}"/><circle cx="${f(x + r * 0.35)}" cy="${f(y + r * 0.25)}" r="${f(r * 0.16)}"/><circle cx="${f(x + r * 0.05)}" cy="${f(y + r * 0.5)}" r="${f(r * 0.1)}"/></g>`,
    );
  }
}

/** Soft puffy cloud. */
export function cloud(s: Svg, rng: Rng, x: number, y: number, w: number, color: string, opacity: number): void {
  const n = 3 + rng.int(3);
  let c = `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(w / 2)}" ry="${f(w * 0.1)}"/>`;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const cx = x - w / 2 + w * t + rr(rng, -4, 4);
    const r = w * (0.12 + 0.12 * Math.sin(t * Math.PI)) * rr(rng, 0.8, 1.2);
    c += `<circle cx="${f(cx)}" cy="${f(y - r * 0.45)}" r="${f(r)}"/>`;
  }
  s.add(`<g fill="${color}" opacity="${f(opacity)}">${c}</g>`);
}

/** Long thin streaky clouds. */
export function cirrus(s: Svg, rng: Rng, n: number, maxY: number, color: string, opacity: number): void {
  let c = '';
  for (let i = 0; i < n; i++) {
    c += `<ellipse cx="${f(rr(rng, 0, W))}" cy="${f(rr(rng, 12, maxY))}" rx="${f(rr(rng, 30, 80))}" ry="${f(rr(rng, 1.5, 3.5))}"/>`;
  }
  s.add(`<g fill="${color}" opacity="${f(opacity)}">${c}</g>`);
}

/** Wavy bands of shifting color (mythic). */
export function aurora(s: Svg, rng: Rng, horizon: number): void {
  const grad = s.linear(
    [
      [0, '#7dffc4', 0],
      [0.2, '#7dffc4', 0.85],
      [0.45, '#6ad8ff', 0.8],
      [0.7, '#c08bff', 0.85],
      [0.9, '#ff8bd0', 0.7],
      [1, '#ff8bd0', 0],
    ],
    0,
    0,
    1,
    0,
  );
  const blur = s.blur(2.2);
  let d = '';
  for (let b = 0; b < 2; b++) {
    const y0 = rr(rng, 18, horizon * 0.42) + b * 16;
    const amp = rr(rng, 6, 14);
    const ph = rr(rng, 0, 6.28);
    const top: Pt[] = [];
    const bot: Pt[] = [];
    for (let x = -10; x <= W + 10; x += 30) {
      const y = y0 + Math.sin(x * 0.02 + ph) * amp;
      top.push([x, y - rr(rng, 10, 22)]);
      bot.push([x, y + 4]);
    }
    d += polyPath([...top, ...bot.reverse()]);
  }
  s.add(`<path d="${d}" fill="${grad}" opacity=".55" filter="${blur}"/>`);
}

/** Fan of soft light beams from (x, y). */
export function rays(s: Svg, rng: Rng, x: number, y: number, color: string, n: number, opacity: number, spread = 1): void {
  const grad = s.linear([
    [0, color, 0.9],
    [1, color, 0],
  ]);
  let d = '';
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n - 0.5) * 2.2 * spread + rr(rng, -0.12, 0.12);
    const w = rr(rng, 0.04, 0.12);
    const len = rr(rng, 200, 300);
    const p1: Pt = [x + Math.sin(a - w) * len, y + Math.cos(a - w) * len];
    const p2: Pt = [x + Math.sin(a + w) * len, y + Math.cos(a + w) * len];
    d += polyPath([[x, y], p1, p2]);
  }
  s.add(`<path d="${d}" fill="${grad}" opacity="${f(opacity)}"/>`);
}

// ---------------------------------------------------------------------------
// Distant silhouettes
// ---------------------------------------------------------------------------

function closeBottom(points: Pt[]): string {
  const first = points[0];
  const last = points[points.length - 1];
  return `${smooth(points)}L${f(last[0])},${H}L${f(first[0])},${H}Z`;
}

export function mountains(
  s: Svg,
  rng: Rng,
  baseY: number,
  maxH: number,
  color: string,
  opts: { peaks?: number; jag?: number; snow?: string; ridgeLight?: string } = {},
): void {
  const n = opts.peaks ?? 3 + rng.int(3);
  const peaks = Array.from({ length: n }, () => ({ x: rr(rng, -30, W + 30), h: rr(rng, 0.45, 1) * maxH, w: rr(rng, 45, 115) }));
  const jag = opts.jag ?? maxH * 0.12;
  const points: Pt[] = [];
  for (let x = -10; x <= W + 10; x += 10) {
    let h = maxH * 0.08;
    for (const pk of peaks) {
      const t = 1 - Math.abs(x - pk.x) / pk.w;
      if (t > 0) h = Math.max(h, pk.h * Math.pow(t, 1.15));
    }
    points.push([x, baseY - h + rr(rng, -jag, jag) * 0.5]);
  }
  s.add(`<path d="${polyPath([[-10, H], ...points, [W + 10, H]])}" fill="${color}"/>`);
  if (opts.ridgeLight) {
    // a lit flank on one side of each peak
    let d = '';
    for (const pk of peaks) {
      const top = baseY - pk.h;
      d += polyPath([
        [pk.x, top],
        [pk.x - pk.w * 0.55, baseY - pk.h * 0.35],
        [pk.x - pk.w * 0.15, baseY - pk.h * 0.5],
      ]);
    }
    s.add(`<path d="${d}" fill="${opts.ridgeLight}" opacity=".18"/>`);
  }
  if (opts.snow) {
    let d = '';
    for (const pk of peaks) {
      if (pk.h < maxH * 0.62) continue;
      const top = baseY - pk.h;
      const dw = pk.w * 0.2;
      const dh = pk.h * 0.2;
      d += polyPath([
        [pk.x, top - 1],
        [pk.x + dw, top + dh],
        [pk.x + dw * 0.4, top + dh * 0.75],
        [pk.x, top + dh * 1.05],
        [pk.x - dw * 0.45, top + dh * 0.7],
        [pk.x - dw, top + dh],
      ]);
    }
    if (d) s.add(`<path d="${d}" fill="${opts.snow}" opacity=".85"/>`);
  }
}

export function hills(s: Svg, rng: Rng, baseY: number, amp: number, color: string): void {
  const f1 = rr(rng, 0.008, 0.02);
  const p1 = rr(rng, 0, 6.28);
  const f2 = rr(rng, 0.025, 0.045);
  const p2 = rr(rng, 0, 6.28);
  const points: Pt[] = [];
  for (let x = -10; x <= W + 10; x += 20) {
    points.push([x, baseY - amp * (0.5 + 0.38 * Math.sin(x * f1 + p1) + 0.16 * Math.sin(x * f2 + p2))]);
  }
  s.add(`<path d="${closeBottom(points)}" fill="${color}"/>`);
}

/** Thin towers and needle spires along the horizon (with lit windows). */
export function spires(s: Svg, rng: Rng, baseY: number, color: string, n: number, windows?: string): void {
  let d = '';
  const win: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const x = rr(rng, 8, W - 8);
    const w = rr(rng, 3, 8);
    const h = rr(rng, 26, 80);
    const top = baseY - h;
    const lean = rr(rng, -6, 6);
    d += `M${f(x - w)},${f(baseY)}L${f(x - w * 0.8 + lean * 0.4)},${f(top + h * 0.35)}L${f(x - w * 1.5 + lean * 0.6)},${f(top + h * 0.3)}L${f(x + lean)},${f(top - w * 2.2)}L${f(x + w * 1.5 + lean * 0.6)},${f(top + h * 0.3)}L${f(x + w * 0.8 + lean * 0.4)},${f(top + h * 0.35)}L${f(x + w)},${f(baseY)}Z`;
    if (windows) for (let k = 0; k < 2; k++) if (chance(rng, 0.6)) win.push([x + lean * 0.3, top + h * (0.45 + k * 0.2)]);
  }
  s.add(`<path d="${d}" fill="${color}"/>`);
  if (windows && win.length) s.add(`<path d="${dots(win)}" stroke="${windows}" stroke-width="2" stroke-linecap="round"/>`);
}

/** A multi-tier pagoda silhouette. */
export function pagoda(s: Svg, x: number, baseY: number, sc: number, color: string, tiers: number, windows?: string): void {
  let d = '';
  let y = baseY;
  let w = 22 * sc;
  const win: Pt[] = [];
  for (let t = 0; t < tiers; t++) {
    const bodyH = (t === 0 ? 12 : 8) * sc;
    d += polyPath([
      [x - w * 0.42, y],
      [x - w * 0.42, y - bodyH],
      [x + w * 0.42, y - bodyH],
      [x + w * 0.42, y],
    ]);
    if (windows) win.push([x, y - bodyH * 0.5]);
    y -= bodyH;
    const lift = 4 * sc;
    const roofH = 7 * sc;
    d += `M${f(x - w)},${f(y - lift)}Q${f(x - w * 0.7)},${f(y + 1)} ${f(x - w * 0.45)},${f(y)}L${f(x + w * 0.45)},${f(y)}Q${f(x + w * 0.7)},${f(y + 1)} ${f(x + w)},${f(y - lift)}L${f(x + w * 0.32)},${f(y - roofH)}L${f(x - w * 0.32)},${f(y - roofH)}Z`;
    y -= roofH;
    w *= 0.8;
  }
  d += `M${f(x - 1 * sc)},${f(y)}L${f(x)},${f(y - 14 * sc)}L${f(x + 1 * sc)},${f(y)}Z`;
  s.add(`<path d="${d}" fill="${color}"/>`);
  if (windows && win.length) s.add(`<path d="${dots(win)}" stroke="${windows}" stroke-width="${f(3 * sc)}" stroke-linecap="round" opacity=".9"/>`);
}

export function volcano(s: Svg, rng: Rng, x: number, baseY: number, w: number, h: number, color: string, glow: string): void {
  const top = baseY - h;
  const cw = w * 0.16;
  s.add(
    `<path d="M${f(x - w)},${f(baseY)}Q${f(x - w * 0.45)},${f(baseY - h * 0.35)} ${f(x - cw)},${f(top)}L${f(x - cw * 0.4)},${f(top + 3)}L${f(x + cw * 0.3)},${f(top + 1)}L${f(x + cw)},${f(top)}Q${f(x + w * 0.45)},${f(baseY - h * 0.35)} ${f(x + w)},${f(baseY)}Z" fill="${color}"/>`,
  );
  const g = s.radial([
    [0, glow, 0.95],
    [0.4, glow, 0.45],
    [1, glow, 0],
  ]);
  s.add(`<ellipse cx="${f(x)}" cy="${f(top)}" rx="${f(cw * 3.2)}" ry="${f(cw * 2.2)}" fill="${g}"/>`);
  let d = '';
  for (let i = 0; i < 3; i++) {
    const sx = x + rr(rng, -cw * 0.8, cw * 0.8);
    const ex = sx + rr(rng, -w * 0.35, w * 0.35);
    d += `M${f(sx)},${f(top + 2)}Q${f((sx + ex) / 2 + rr(rng, -6, 6))},${f(top + h * 0.4)} ${f(ex)},${f(top + h * rr(rng, 0.55, 0.9))}`;
  }
  s.add(`<path d="${d}" stroke="${glow}" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".85"/>`);
  // smoke plume
  let smoke = '';
  let px = x;
  let py = top - 6;
  for (let i = 0; i < 5; i++) {
    const r = 5 + i * 3.2;
    smoke += `<circle cx="${f(px)}" cy="${f(py)}" r="${f(r)}"/>`;
    px += rr(rng, 2, 8);
    py -= r * 0.9;
  }
  s.add(`<g fill="${tone(color, 0.15)}" opacity=".45">${smoke}</g>`);
}

export function mesas(s: Svg, rng: Rng, baseY: number, color: string, n: number, strata: string): void {
  let d = '';
  let lines = '';
  for (let i = 0; i < n; i++) {
    const x = rr(rng, 0, W);
    const w = rr(rng, 26, 60);
    const h = rr(rng, 18, 48);
    const top = baseY - h;
    d += polyPath([
      [x - w, baseY],
      [x - w * 0.82, top + h * 0.45],
      [x - w * 0.7, top + h * 0.2],
      [x - w * 0.58, top],
      [x + w * 0.55, top],
      [x + w * 0.68, top + h * 0.22],
      [x + w * 0.85, top + h * 0.5],
      [x + w, baseY],
    ]);
    for (let k = 1; k <= 2; k++) {
      const ly = top + h * 0.22 * k + 2;
      lines += `M${f(x - w * (0.66 + 0.08 * k))},${f(ly)}H${f(x + w * (0.64 + 0.08 * k))}`;
    }
  }
  s.add(`<path d="${d}" fill="${color}"/>`);
  s.add(`<path d="${lines}" stroke="${strata}" stroke-width="1.2" opacity=".35"/>`);
}

/** Tall sea stacks and small islands on the horizon. */
export function seaStacks(s: Svg, rng: Rng, baseY: number, color: string, n: number, tree: string): void {
  let d = '';
  let trees = '';
  for (let i = 0; i < n; i++) {
    const x = rr(rng, 10, W - 10);
    const w = rr(rng, 6, 16);
    const h = rr(rng, 14, 46);
    d += `M${f(x - w)},${f(baseY)}L${f(x - w * 0.7)},${f(baseY - h * 0.6)}L${f(x - w * 0.55)},${f(baseY - h)}Q${f(x)},${f(baseY - h - 4)} ${f(x + w * 0.5)},${f(baseY - h)}L${f(x + w * 0.75)},${f(baseY - h * 0.5)}L${f(x + w)},${f(baseY)}Z`;
    if (chance(rng, 0.6)) trees += `<ellipse cx="${f(x + rr(rng, -3, 3))}" cy="${f(baseY - h - 3)}" rx="${f(w * 0.7)}" ry="3.5"/>`;
  }
  s.add(`<path d="${d}" fill="${color}"/>`);
  if (trees) s.add(`<g fill="${tree}">${trees}</g>`);
}

// ---------------------------------------------------------------------------
// Midground props (x, y = foot of the prop; sc = scale)
// ---------------------------------------------------------------------------

export function cherryTree(s: Svg, rng: Rng, x: number, y: number, sc: number, p: Palette): void {
  const h = 70 * sc;
  const lean = rr(rng, -14, 14) * sc;
  const tx = x + lean;
  const ty = y - h;
  s.add(
    `<path d="M${f(x - 5 * sc)},${f(y)}C${f(x - 2 * sc)},${f(y - h * 0.4)} ${f(tx - 6 * sc)},${f(ty + h * 0.3)} ${f(tx - 1.5 * sc)},${f(ty)}L${f(tx + 1.5 * sc)},${f(ty)}C${f(tx + 2 * sc)},${f(ty + h * 0.35)} ${f(x + 4 * sc)},${f(y - h * 0.4)} ${f(x + 6 * sc)},${f(y)}Z" fill="${p.wood}"/>`,
  );
  const ends: Pt[] = [];
  let br = '';
  for (let i = 0; i < 4; i++) {
    const a = rr(rng, -2.4, -0.7) + (i % 2 ? 0 : -0.4) + (i - 1.5) * 0.35;
    const len = rr(rng, 22, 36) * sc;
    const bx = tx + Math.cos(a) * len * (i % 2 ? 1 : -1) * 0.9;
    const by = ty + h * rr(rng, 0.05, 0.3) + Math.sin(a) * len * 0.6;
    const sx = tx;
    const sy = ty + h * rr(rng, 0.1, 0.3);
    br += `M${f(sx)},${f(sy)}Q${f((sx + bx) / 2)},${f(by + 6 * sc)} ${f(bx)},${f(by)}`;
    ends.push([bx, by]);
  }
  ends.push([tx, ty - 6 * sc]);
  s.add(`<path d="${br}" stroke="${p.wood}" stroke-width="${f(2.6 * sc)}" fill="none" stroke-linecap="round"/>`);
  const pinks = p.flowers.slice(0, 3);
  const under = mix(pinks[0], p.wood, 0.35);
  const back: Pt[] = [];
  const front: Pt[][] = pinks.map(() => []);
  const tiny: Pt[] = [];
  for (const [ex, ey] of ends) {
    for (let k = 0; k < 3; k++) {
      const cx = ex + rr(rng, -9, 9) * sc;
      const cy = ey + rr(rng, -7, 5) * sc;
      back.push([cx, cy + 2 * sc]);
      front[rng.int(pinks.length)].push([cx - 1.5 * sc, cy - 1 * sc]);
      tiny.push([cx + rr(rng, -6, 6) * sc, cy + rr(rng, -6, 4) * sc]);
    }
  }
  s.add(`<path d="${dots(back)}" stroke="${under}" stroke-width="${f(19 * sc)}" stroke-linecap="round"/>`);
  front.forEach((g, i) => {
    if (g.length) s.add(`<path d="${dots(g)}" stroke="${pinks[i]}" stroke-width="${f(13 * sc)}" stroke-linecap="round"/>`);
  });
  s.add(`<path d="${dots(tiny)}" stroke="#ffffff" stroke-width="${f(2.4 * sc)}" stroke-linecap="round" opacity=".7"/>`);
}

export function willow(s: Svg, rng: Rng, x: number, y: number, sc: number, p: Palette): void {
  const h = 64 * sc;
  const ty = y - h;
  s.add(
    `<path d="M${f(x - 6 * sc)},${f(y)}Q${f(x - 2 * sc)},${f(y - h * 0.5)} ${f(x - 3 * sc)},${f(ty)}L${f(x + 3 * sc)},${f(ty)}Q${f(x + 2 * sc)},${f(y - h * 0.5)} ${f(x + 6 * sc)},${f(y)}Z" fill="${p.wood}"/>`,
  );
  s.add(`<ellipse cx="${f(x)}" cy="${f(ty + 2 * sc)}" rx="${f(30 * sc)}" ry="${f(13 * sc)}" fill="${p.foliage[0]}"/>`);
  let d = '';
  for (let i = 0; i < 14; i++) {
    const dx = rr(rng, -30, 30) * sc;
    const len = rr(rng, 30, 58) * sc;
    const sx = x + dx;
    const sy = ty + rr(rng, -4, 6) * sc;
    d += `M${f(sx)},${f(sy)}Q${f(sx + dx * 0.35)},${f(sy + len * 0.5)} ${f(sx + dx * 0.2)},${f(sy + len)}`;
  }
  s.add(`<path d="${d}" stroke="${p.foliage[1]}" stroke-width="${f(2 * sc)}" fill="none" stroke-linecap="round" opacity=".9"/>`);
  s.add(`<path d="${d}" stroke="${p.foliage[2]}" stroke-width="${f(0.8 * sc)}" fill="none" stroke-linecap="round" opacity=".7" transform="translate(${f(1.2 * sc)} 0)"/>`);
}

export function pine(s: Svg, rng: Rng, x: number, y: number, sc: number, color: string, snow?: string): void {
  const h = rr(rng, 48, 70) * sc;
  let d = `M${f(x - 1.6 * sc)},${f(y)}L${f(x - 1.6 * sc)},${f(y - h * 0.3)}L${f(x + 1.6 * sc)},${f(y - h * 0.3)}L${f(x + 1.6 * sc)},${f(y)}Z`;
  const tiers = 4;
  for (let t = 0; t < tiers; t++) {
    const by = y - h * (0.18 + t * 0.2);
    const w = (16 - t * 3.2) * sc;
    const ty = by - h * 0.34;
    d += `M${f(x - w)},${f(by)}L${f(x - w * 0.35)},${f(by - 3 * sc)}L${f(x)},${f(ty)}L${f(x + w * 0.35)},${f(by - 3 * sc)}L${f(x + w)},${f(by)}Q${f(x)},${f(by - 4 * sc)} ${f(x - w)},${f(by)}Z`;
  }
  s.add(`<path d="${d}" fill="${color}"/>`);
  if (snow) {
    let sd = '';
    for (let t = 0; t < tiers; t++) {
      const by = y - h * (0.18 + t * 0.2);
      const ty = by - h * 0.34;
      sd += `M${f(x)},${f(ty)}L${f(x + 3 * sc)},${f(ty + 6 * sc)}L${f(x - 3 * sc)},${f(ty + 6 * sc)}Z`;
    }
    s.add(`<path d="${sd}" fill="${snow}" opacity=".8"/>`);
  }
}

/** A rounded flowering shrub. */
export function bush(s: Svg, rng: Rng, x: number, y: number, sc: number, p: Palette): void {
  const leaves: Pt[] = [];
  const light: Pt[] = [];
  const n = 4 + rng.int(3);
  for (let i = 0; i < n; i++) {
    // a mound: wide at the bottom, a few crowns on top
    const t = (i / (n - 1)) * Math.PI;
    const bx = x - Math.cos(t) * 13 * sc + rr(rng, -2, 2);
    const by = y - 6 * sc - Math.sin(t) * 9 * sc + rr(rng, -1.5, 1.5);
    leaves.push([bx, by]);
    light.push([bx - 2 * sc, by - 3 * sc]);
  }
  leaves.push([x, y - 8 * sc]);
  s.add(`<path d="${dots(leaves)}" stroke="${p.foliage[0]}" stroke-width="${f(17 * sc)}" stroke-linecap="round"/>`);
  s.add(`<path d="${dots(light)}" stroke="${p.foliage[1]}" stroke-width="${f(10 * sc)}" stroke-linecap="round"/>`);
  const fl: Pt[] = [];
  for (let i = 0; i < 6; i++) fl.push([x + rr(rng, -n * 4, n * 4) * sc, y - rr(rng, 6, 20) * sc]);
  s.add(`<path d="${dots(fl)}" stroke="${rng.pick(p.flowers)}" stroke-width="${f(3.2 * sc)}" stroke-linecap="round"/>`);
}

export function bamboo(s: Svg, rng: Rng, x: number, y: number, h: number, p: Palette): void {
  const n = 2 + rng.int(3);
  let stalks = '';
  let nodes = '';
  let leaves = '';
  for (let i = 0; i < n; i++) {
    const sx = x + i * rr(rng, 5, 9) - n * 3;
    const sh = h * rr(rng, 0.7, 1.05);
    const w = rr(rng, 1.8, 2.6);
    stalks += `M${f(sx - w)},${f(y)}L${f(sx - w * 0.8)},${f(y - sh)}L${f(sx + w * 0.8)},${f(y - sh)}L${f(sx + w)},${f(y)}Z`;
    for (let ny = y - 12; ny > y - sh; ny -= rr(rng, 11, 16)) nodes += `M${f(sx - w)},${f(ny)}h${f(w * 2)}`;
    for (let k = 0; k < 3; k++) {
      const ly = y - sh * rr(rng, 0.45, 1);
      const dir = chance(rng, 0.5) ? 1 : -1;
      // tapered leaf: two quadratic curves out to the tip and back
      const a = (rr(rng, 15, 40) * Math.PI) / 180;
      const dx = Math.round(dir * Math.cos(a) * 14);
      const dy = Math.round(dir * Math.sin(a) * 14);
      const nx = Math.round(-dy / 5);
      const ny = Math.round(dx / 5);
      leaves += `M${fi(sx)},${fi(ly)}q${fi(dx / 2 + nx)},${fi(dy / 2 + ny)} ${dx},${dy}q${fi(-dx / 2 - nx)},${fi(-dy / 2 - ny)} ${-dx},${-dy}`;
    }
  }
  s.add(`<path d="${stalks}" fill="${p.foliage[1]}"/>`);
  s.add(`<path d="${nodes}" stroke="${p.foliage[0]}" stroke-width="1"/>`);
  s.add(`<path d="${leaves}" fill="${p.foliage[2]}" opacity=".9"/>`);
}

/** Bare, gnarled tree (shade/ember). */
export function deadTree(s: Svg, rng: Rng, x: number, y: number, sc: number, color: string): void {
  const levels: string[] = ['', '', '', ''];
  const maxDepth = sc < 0.7 ? 2 : 3;
  const grow = (bx: number, by: number, a: number, len: number, depth: number) => {
    const ex = Math.round(bx + Math.cos(a) * len);
    const ey = Math.round(by + Math.sin(a) * len);
    bx = Math.round(bx);
    by = Math.round(by);
    const mx = (ex - bx) / 2 + rr(rng, -4, 4) * sc;
    const my = (ey - by) / 2 + rr(rng, -3, 3) * sc;
    levels[depth] += `M${bx},${by}q${fi(mx)},${fi(my)} ${ex - bx},${ey - by}`;
    if (depth < maxDepth) {
      const k = depth === 0 ? 3 : 2;
      for (let i = 0; i < k; i++) grow(ex, ey, a + rr(rng, -0.75, 0.75), len * rr(rng, 0.55, 0.75), depth + 1);
    }
  };
  grow(x, y, -Math.PI / 2 + rr(rng, -0.2, 0.2), 30 * sc, 0);
  const widths = [5, 3, 1.8, 1];
  levels.forEach((d, i) => {
    if (d) s.add(`<path d="${d}" stroke="${color}" stroke-width="${f(widths[i] * sc)}" fill="none" stroke-linecap="round"/>`);
  });
}

export function reeds(s: Svg, rng: Rng, x: number, y: number, n: number, color: string, tips: string): void {
  let d = '';
  let tails = '';
  for (let i = 0; i < n; i++) {
    const sx = x + rr(rng, -10, 10);
    const h = rr(rng, 18, 38);
    const bend = rr(rng, -6, 6);
    d += `M${f(sx)},${f(y)}Q${f(sx + bend * 0.3)},${f(y - h * 0.5)} ${f(sx + bend)},${f(y - h)}`;
    if (chance(rng, 0.55)) tails += `<ellipse cx="${f(sx + bend * 0.92)}" cy="${f(y - h * 0.86)}" rx="1.7" ry="4.5" transform="rotate(${f(bend * 2)} ${f(sx + bend)} ${f(y - h)})"/>`;
  }
  s.add(`<path d="${d}" stroke="${color}" stroke-width="1.3" fill="none" stroke-linecap="round"/>`);
  if (tails) s.add(`<g fill="${tips}">${tails}</g>`);
}

/** Floating pads with a few lotus blossoms. */
export function lotusPads(s: Svg, rng: Rng, cx: number, cy: number, n: number, p: Palette): void {
  let pads = '';
  const blooms: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const x = cx + rr(rng, -34, 34);
    const y = cy + rr(rng, -5, 8);
    const rx = rr(rng, 7, 13) * (0.75 + (y - cy + 5) / 30);
    pads += `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(rx * 0.3)}"/>`;
    if (chance(rng, 0.35)) blooms.push([x, y - 1]);
  }
  s.add(`<g fill="${p.foliage[1]}" stroke="${p.foliage[0]}" stroke-width=".8">${pads}</g>`);
  for (const [x, y] of blooms) lotusFlower(s, x, y, 0.55, p.flowers[0], p.flowers[2] ?? '#fff');
}

export function lotusFlower(s: Svg, x: number, y: number, sc: number, color: string, tip: string): void {
  let d = '';
  for (const a of [-58, -30, 0, 30, 58]) {
    d += `<path d="M0,0Q-5,-7 0,-15Q5,-7 0,0Z" transform="translate(${f(x)} ${f(y)}) rotate(${a}) scale(${f(sc)})"/>`;
  }
  s.add(`<g fill="${color}" stroke="${tip}" stroke-width=".6">${d}</g>`);
}

export function crystals(s: Svg, rng: Rng, x: number, y: number, sc: number, colors: string[]): void {
  const n = 3 + rng.int(3);
  const color = rng.pick(colors);
  const glow = s.radial([
    [0, color, 0.55],
    [1, color, 0],
  ]);
  s.add(`<ellipse cx="${f(x)}" cy="${f(y - 14 * sc)}" rx="${f(32 * sc)}" ry="${f(26 * sc)}" fill="${glow}"/>`);
  let lit = '';
  let dark = '';
  for (let i = 0; i < n; i++) {
    const w = rr(rng, 4, 8) * sc;
    const h = rr(rng, 14, 34) * sc * (i === 0 ? 1.3 : 1);
    const cx = x + (i === 0 ? 0 : rr(rng, -14, 14) * sc);
    const a = i === 0 ? rr(rng, -8, 8) : rr(rng, -38, 38);
    const tr = ` transform="rotate(${f(a)} ${f(cx)} ${f(y)})"`;
    lit += `<path d="M${f(cx - w)},${f(y)}L${f(cx - w)},${f(y - h)}L${f(cx)},${f(y - h - w * 1.6)}L${f(cx)},${f(y)}Z"${tr}/>`;
    dark += `<path d="M${f(cx)},${f(y)}L${f(cx)},${f(y - h - w * 1.6)}L${f(cx + w)},${f(y - h)}L${f(cx + w)},${f(y)}Z"${tr}/>`;
  }
  s.add(`<g fill="${tone(color, -0.35)}" opacity=".95">${dark}</g><g fill="${tone(color, 0.25)}" opacity=".95">${lit}</g>`);
  sparkles(s, [[x + rr(rng, -6, 6) * sc, y - 30 * sc]], 4 * sc, '#ffffff', 0.9);
}

export function pillar(s: Svg, x: number, y: number, w: number, h: number, color: string, broken: boolean, rngv: number): void {
  const light = tone(color, 0.18);
  const dark = tone(color, -0.25);
  let d = `M${f(x - w * 0.7)},${f(y)}h${f(w * 1.4)}v-4h${f(-w * 1.4)}Z`;
  if (broken) {
    d += `M${f(x - w / 2)},${f(y - 4)}L${f(x - w / 2)},${f(y - h * 0.8)}L${f(x - w * 0.1)},${f(y - h * (0.86 + rngv * 0.1))}L${f(x + w * 0.15)},${f(y - h * 0.78)}L${f(x + w / 2)},${f(y - h * 0.9)}L${f(x + w / 2)},${f(y - 4)}Z`;
  } else {
    d += `M${f(x - w / 2)},${f(y - 4)}V${f(y - h + 6)}h${f(w)}V${f(y - 4)}Z`;
    d += `M${f(x - w * 0.75)},${f(y - h + 6)}h${f(w * 1.5)}v-4h${f(-w * 1.5)}Z`;
  }
  s.add(`<path d="${d}" fill="${color}"/>`);
  const top = broken ? y - h * 0.78 : y - h + 6;
  s.add(
    `<path d="M${f(x - w * 0.18)},${f(y - 5)}V${f(top)}M${f(x + w * 0.18)},${f(y - 5)}V${f(top)}" stroke="${dark}" stroke-width="${f(w * 0.08)}"/>`,
  );
  s.add(`<path d="M${f(x - w / 2)},${f(y - 4)}V${f(top)}" stroke="${light}" stroke-width="${f(w * 0.14)}" opacity=".6"/>`);
}

/** A gate of two posts and a sweeping lintel. */
export function gate(s: Svg, x: number, y: number, w: number, h: number, color: string): void {
  const post = w * 0.07;
  const top = y - h;
  const lift = h * 0.1;
  const d =
    `M${f(x - w * 0.36 - post)},${f(y)}L${f(x - w * 0.34 - post)},${f(top + 6)}h${f(post * 2)}L${f(x - w * 0.36 + post)},${f(y)}Z` +
    `M${f(x + w * 0.36 - post)},${f(y)}L${f(x + w * 0.34 - post)},${f(top + 6)}h${f(post * 2)}L${f(x + w * 0.36 + post)},${f(y)}Z` +
    `M${f(x - w / 2)},${f(top - lift)}Q${f(x)},${f(top + lift * 0.6)} ${f(x + w / 2)},${f(top - lift)}L${f(x + w * 0.46)},${f(top + 4)}Q${f(x)},${f(top + 6 + lift * 0.4)} ${f(x - w * 0.46)},${f(top + 4)}Z` +
    `M${f(x - w * 0.42)},${f(top + h * 0.2)}h${f(w * 0.84)}v${f(h * 0.06)}h${f(-w * 0.84)}Z` +
    `M${f(x - post * 0.6)},${f(top + 5)}h${f(post * 1.2)}v${f(h * 0.16)}h${f(-post * 1.2)}Z`;
  s.add(`<path d="${d}" fill="${color}"/>`);
  s.add(
    `<path d="M${f(x - w / 2)},${f(top - lift)}Q${f(x)},${f(top + lift * 0.6)} ${f(x + w / 2)},${f(top - lift)}" stroke="${tone(color, -0.45)}" stroke-width="${f(Math.max(1, h * 0.04))}" fill="none"/>`,
  );
}

export function glowAt(s: Svg, x: number, y: number, r: number, color: string, opacity = 1): void {
  const g = s.radial([
    [0, color, 0.9],
    [0.3, color, 0.4],
    [1, color, 0],
  ]);
  s.add(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${g}" opacity="${f(opacity)}"/>`);
}

export function stoneLantern(s: Svg, x: number, y: number, sc: number, color: string, light: string): void {
  glowAt(s, x, y - 25 * sc, 22 * sc, light, 0.9);
  const d =
    `M${f(x - 8 * sc)},${f(y)}h${f(16 * sc)}v${f(-4 * sc)}h${f(-16 * sc)}Z` +
    `M${f(x - 3 * sc)},${f(y - 4 * sc)}h${f(6 * sc)}v${f(-14 * sc)}h${f(-6 * sc)}Z` +
    `M${f(x - 7 * sc)},${f(y - 18 * sc)}h${f(14 * sc)}v${f(-3 * sc)}h${f(-14 * sc)}Z` +
    `M${f(x - 6 * sc)},${f(y - 21 * sc)}h${f(2.5 * sc)}v${f(-9 * sc)}h${f(-2.5 * sc)}Z` +
    `M${f(x + 3.5 * sc)},${f(y - 21 * sc)}h${f(2.5 * sc)}v${f(-9 * sc)}h${f(-2.5 * sc)}Z` +
    `M${f(x - 12 * sc)},${f(y - 29 * sc)}Q${f(x)},${f(y - 33 * sc)} ${f(x + 12 * sc)},${f(y - 29 * sc)}L${f(x + 4 * sc)},${f(y - 37 * sc)}h${f(-8 * sc)}Z` +
    `M${f(x - 1.5 * sc)},${f(y - 37 * sc)}h${f(3 * sc)}v${f(-4 * sc)}h${f(-3 * sc)}Z`;
  s.add(`<rect x="${f(x - 3.5 * sc)}" y="${f(y - 30 * sc)}" width="${f(7 * sc)}" height="${f(9 * sc)}" fill="${light}"/>`);
  s.add(`<path d="${d}" fill="${color}"/>`);
}

export function paperLantern(s: Svg, x: number, y: number, sc: number, color: string, line?: string): void {
  glowAt(s, x, y, 20 * sc, color, 0.85);
  if (line) s.add(`<path d="M${f(x)},${f(y - 9 * sc)}V${f(y - 40 * sc)}" stroke="${line}" stroke-width=".8"/>`);
  const body = s.radial([
    [0, '#fff6d0'],
    [0.6, color],
    [1, tone(color, -0.3)],
  ]);
  s.add(`<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(7 * sc)}" ry="${f(9 * sc)}" fill="${body}"/>`);
  s.add(
    `<path d="M${f(x - 3 * sc)},${f(y - 8.5 * sc)}h${f(6 * sc)}M${f(x - 3 * sc)},${f(y + 8.5 * sc)}h${f(6 * sc)}" stroke="#2a1a14" stroke-width="${f(1.6 * sc)}"/>`,
  );
}

export function cairn(s: Svg, rng: Rng, x: number, y: number, sc: number, color: string): void {
  let c = '';
  let cy = y;
  let w = 12 * sc;
  const n = 3 + rng.int(3);
  for (let i = 0; i < n; i++) {
    const h = w * rr(rng, 0.45, 0.6);
    const fill = tone(color, rr(rng, -0.15, 0.15));
    c += `<ellipse cx="${f(x + rr(rng, -1.5, 1.5) * sc)}" cy="${f(cy - h / 2)}" rx="${f(w)}" ry="${f(h / 2)}" fill="${fill}"/>`;
    cy -= h * 0.88;
    w *= rr(rng, 0.68, 0.82);
  }
  s.add(c);
}

export function arch(s: Svg, x: number, y: number, w: number, h: number, color: string): void {
  const t = w * 0.18;
  const d = `M${f(x - w / 2)},${f(y)}V${f(y - h + w / 2)}A${f(w / 2)},${f(w / 2)} 0 0,1 ${f(x + w / 2)},${f(y - h + w / 2)}V${f(y)}h${f(-t)}V${f(y - h + w / 2)}A${f(w / 2 - t)},${f(w / 2 - t)} 0 0,0 ${f(x - w / 2 + t)},${f(y - h + w / 2)}V${f(y)}Z`;
  s.add(`<path d="${d}" fill="${color}"/>`);
}

export function monolith(s: Svg, rng: Rng, x: number, y: number, w: number, h: number, color: string, runes: string): void {
  s.add(
    `<path d="M${f(x - w / 2)},${f(y)}L${f(x - w * 0.42)},${f(y - h)}L${f(x + w * 0.3)},${f(y - h - 3)}L${f(x + w / 2)},${f(y)}Z" fill="${color}"/>`,
  );
  s.add(`<path d="M${f(x + w * 0.1)},${f(y)}L${f(x + w * 0.2)},${f(y - h)}L${f(x + w * 0.3)},${f(y - h - 3)}L${f(x + w / 2)},${f(y)}Z" fill="#000" opacity=".22"/>`);
  let d = '';
  for (let i = 0; i < 3; i++) {
    const ry = y - h * (0.3 + i * 0.2);
    const rx = x - w * 0.1;
    d += chance(rng, 0.5) ? `M${f(rx - 2)},${f(ry)}l2,-4l2,4` : `M${f(rx)},${f(ry - 4)}v5M${f(rx - 2)},${f(ry - 2)}h4`;
  }
  s.add(`<path d="${d}" stroke="${runes}" stroke-width="1" fill="none" opacity=".9"/>`);
}

export function mushrooms(s: Svg, rng: Rng, x: number, y: number, sc: number, cap: string, glow: string): void {
  const n = 2 + rng.int(3);
  glowAt(s, x, y - 8 * sc, 22 * sc, glow, 0.7);
  let stems = '';
  let caps = '';
  const spots: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const mx = x + rr(rng, -12, 12) * sc;
    const h = rr(rng, 6, 16) * sc;
    const r = rr(rng, 4, 9) * sc;
    stems += `M${f(mx - r * 0.18)},${f(y)}L${f(mx - r * 0.14)},${f(y - h)}h${f(r * 0.28)}L${f(mx + r * 0.18)},${f(y)}Z`;
    caps += `M${f(mx - r)},${f(y - h)}Q${f(mx - r)},${f(y - h - r * 1.1)} ${f(mx)},${f(y - h - r * 1.05)}Q${f(mx + r)},${f(y - h - r * 1.1)} ${f(mx + r)},${f(y - h)}Q${f(mx)},${f(y - h + r * 0.3)} ${f(mx - r)},${f(y - h)}Z`;
    spots.push([mx - r * 0.4, y - h - r * 0.5], [mx + r * 0.3, y - h - r * 0.7]);
  }
  s.add(`<path d="${stems}" fill="#e8e0f0" opacity=".85"/>`);
  s.add(`<path d="${caps}" fill="${cap}"/>`);
  s.add(`<path d="${dots(spots)}" stroke="${glow}" stroke-width="${f(1.8 * sc)}" stroke-linecap="round"/>`);
}

export function kelp(s: Svg, rng: Rng, x: number, y: number, h: number, color: string): void {
  let d = '';
  for (let i = 0; i < 3; i++) {
    const sx = x + rr(rng, -8, 8);
    const amp = rr(rng, 3, 7);
    const pts: Pt[] = [];
    for (let k = 0; k <= 6; k++) pts.push([sx + Math.sin(k * 1.3 + i) * amp, y - (h * k) / 6]);
    d += smooth(pts);
  }
  s.add(`<path d="${d}" stroke="${color}" stroke-width="3" fill="none" stroke-linecap="round" opacity=".9"/>`);
}

export function coral(s: Svg, rng: Rng, x: number, y: number, sc: number, color: string): void {
  let d = '';
  const grow = (bx: number, by: number, a: number, len: number, depth: number) => {
    const ex = bx + Math.cos(a) * len;
    const ey = by + Math.sin(a) * len;
    d += `M${f(bx)},${f(by)}L${f(ex)},${f(ey)}`;
    if (depth < 3) {
      grow(ex, ey, a - rr(rng, 0.25, 0.6), len * 0.72, depth + 1);
      grow(ex, ey, a + rr(rng, 0.25, 0.6), len * 0.72, depth + 1);
    }
  };
  grow(x, y, -Math.PI / 2, 12 * sc, 0);
  s.add(`<path d="${d}" stroke="${color}" stroke-width="${f(2.6 * sc)}" fill="none" stroke-linecap="round"/>`);
}

export function basalt(s: Svg, rng: Rng, x: number, y: number, n: number, color: string): void {
  let d = '';
  let tops = '';
  for (let i = 0; i < n; i++) {
    const cx = x + (i - n / 2) * 9;
    const h = rr(rng, 14, 44);
    d += `M${f(cx - 4.5)},${f(y)}V${f(y - h)}h9V${f(y)}Z`;
    tops += `M${f(cx - 4.5)},${f(y - h)}l2.5,-2.5h4l2.5,2.5Z`;
  }
  s.add(`<path d="${d}" fill="${color}"/><path d="${tops}" fill="${tone(color, 0.25)}"/>`);
  s.add(`<path d="${d}" fill="none" stroke="${tone(color, -0.6)}" stroke-width=".8" opacity=".45"/>`);
}

export function rocks(s: Svg, rng: Rng, x: number, y: number, n: number, color: string): void {
  let c = '';
  for (let i = 0; i < n; i++) {
    const rx = rr(rng, 4, 11);
    const cx = x + rr(rng, -16, 16);
    c += `<ellipse cx="${f(cx)}" cy="${f(y - rx * 0.25)}" rx="${f(rx)}" ry="${f(rx * 0.55)}" fill="${tone(color, rr(rng, -0.15, 0.1))}"/>`;
  }
  s.add(c);
  s.add(`<ellipse cx="${f(x)}" cy="${f(y)}" rx="20" ry="2.5" fill="#000" opacity=".2"/>`);
}

/** A line of distant tree tops (round crowns or pointed pines) sitting on baseY. */
export function treeLine(s: Svg, rng: Rng, baseY: number, color: string, pines: boolean, x0 = -10, x1 = W + 10): void {
  let d = `M${fi(x0)},${fi(baseY + 12)}V${fi(baseY)}`;
  let x = x0;
  while (x < x1) {
    if (pines) {
      const w = rr(rng, 3, 6);
      const h = rr(rng, 6, 15);
      d += `l${f(w)},${f(-h)}l${f(w)},${f(h)}`;
      x += w * 2;
    } else {
      const r = rr(rng, 3, 7);
      d += `a${f(r)},${f(r * 0.9)} 0 0,1 ${f(r * 2)},0`;
      x += r * 2;
    }
  }
  d += `V${fi(baseY + 12)}Z`;
  s.add(`<path d="${d}" fill="${color}"/>`);
}

/** Small flying birds (day skies). */
export function birds(s: Svg, rng: Rng, n: number, maxY: number, color: string): void {
  let d = '';
  const x0 = rr(rng, 30, 250);
  const y0 = rr(rng, 20, maxY);
  for (let i = 0; i < n; i++) {
    const w = rr(rng, 2.5, 4.5);
    d += `M${fi(x0 + i * rr(rng, 9, 16))},${fi(y0 + rr(rng, -8, 8))}q${f(w / 2)},${f(-w * 0.6)} ${f(w)},0q${f(w / 2)},${f(-w * 0.6)} ${f(w)},0`;
  }
  s.add(`<path d="${d}" stroke="${color}" stroke-width="1" fill="none" opacity=".7"/>`);
}

/** Lighter and darker patches that give the ground some texture. */
export function groundPatches(s: Svg, rng: Rng, y0: number, n: number, light: string, dark: string): void {
  let a = '';
  let b = '';
  for (let i = 0; i < n; i++) {
    const y = rr(rng, y0 + 4, H);
    const t = (y - y0) / (H - y0);
    const e = `<ellipse cx="${fi(rr(rng, 0, W))}" cy="${fi(y)}" rx="${fi(10 + t * 40)}" ry="${f(2 + t * 6)}"/>`;
    if (i % 2) a += e;
    else b += e;
  }
  s.add(`<g fill="${light}" opacity=".16">${a}</g><g fill="${dark}" opacity=".18">${b}</g>`);
}

/** A winding footpath from the bottom edge to (x, y), or stepping stones. */
export function footpath(s: Svg, rng: Rng, x: number, y: number, color: string, stones: boolean): void {
  if (stones) {
    let c = '';
    let px = x + rr(rng, -10, 10);
    for (let py = y + 6, k = 0; py < H + 6; k++) {
      const t = (py - y) / (H - y);
      const rx = 4 + t * 14;
      c += `<ellipse cx="${fi(px)}" cy="${fi(py)}" rx="${f(rx)}" ry="${f(rx * 0.35)}"/>`;
      py += 5 + t * 12;
      px += (k % 2 ? 1 : -1) * (4 + t * 10);
    }
    s.add(`<g fill="${color}" opacity=".85">${c}</g>`);
    return;
  }
  const bend = rr(rng, -50, 50);
  const ex = x + bend * 1.4;
  const d = `M${fi(x - 6)},${fi(y)}Q${fi(x + bend - 20)},${fi((y + H) / 2)} ${fi(ex - 34)},${H + 2}H${fi(ex + 34)}Q${fi(x + bend + 20)},${fi((y + H) / 2)} ${fi(x + 6)},${fi(y)}Z`;
  s.add(`<path d="${d}" fill="${color}" opacity=".5"/>`);
}

/** Dark out-of-focus foreground shapes in the bottom corners (depth). */
export function fgFrame(s: Svg, rng: Rng, color: string, kind: 'leaves' | 'rocks' | 'reeds'): void {
  const sides = rng.next() < 0.5 ? [-1, 1] : [rng.next() < 0.5 ? -1 : 1];
  for (const side of sides) {
    const x0 = side < 0 ? 0 : W;
    if (kind === 'rocks') {
      const rx = rr(rng, 26, 44);
      s.add(`<ellipse cx="${fi(x0 - side * rx * 0.3)}" cy="${fi(H + 4)}" rx="${fi(rx)}" ry="${fi(rx * 0.55)}" fill="${color}"/>`);
    } else if (kind === 'reeds') {
      let d = '';
      for (let i = 0; i < 6; i++) {
        const x = x0 - side * rr(rng, 2, 30);
        const h = rr(rng, 34, 70);
        d += `M${fi(x)},${H + 2}q${fi(-side * 4)},${fi(-h / 2)} ${fi(-side * rr(rng, 2, 14))},${fi(-h)}`;
      }
      s.add(`<path d="${d}" stroke="${color}" stroke-width="3" fill="none" stroke-linecap="round"/>`);
    } else {
      const items: Array<[number, number, number, number, string]> = [];
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI / 2 + side * -rr(rng, 0.2, 1.1);
        const len = rr(rng, 22, 40);
        items.push([x0 - side * rr(rng, 0, 22), H + 6, Math.cos(a) * len, Math.sin(a) * len, color]);
      }
      capsules(s, items, 9);
    }
  }
}

// ---------------------------------------------------------------------------
// Ground & foreground
// ---------------------------------------------------------------------------

export function groundPlane(s: Svg, rng: Rng, p: Palette, y: number): void {
  const pts: Pt[] = [];
  const ph = rr(rng, 0, 6.28);
  for (let x = -10; x <= W + 10; x += 30) pts.push([x, y + Math.sin(x * 0.03 + ph) * 3 + rr(rng, -1.5, 1.5)]);
  const fill = s.linear([
    [0, p.ground[0]],
    [1, p.ground[1]],
  ]);
  s.add(`<path d="${closeBottom(pts)}" fill="${fill}"/>`);
  s.add(`<path d="${smooth(pts)}" stroke="${tone(p.ground[0], 0.3)}" stroke-width="1.2" fill="none" opacity=".45"/>`);
}

/** Water from the horizon down, with glinting lines. */
export function waterPlane(s: Svg, rng: Rng, p: Palette, y: number, glint: string): void {
  const fill = s.linear([
    [0, mix(p.sky[2], p.ground[0], 0.35)],
    [0.3, p.ground[0]],
    [1, p.ground[1]],
  ]);
  s.add(`<rect y="${f(y)}" width="${W}" height="${f(H - y)}" fill="${fill}"/>`);
  let d = '';
  for (let i = 0; i < 14; i++) {
    const t = rr(rng, 0, 1);
    const ly = y + 2 + t * t * (H - y);
    const len = 6 + t * 40;
    const lx = rr(rng, -10, W);
    d += `M${f(lx)},${f(ly)}h${f(len)}`;
  }
  s.add(`<path d="${d}" stroke="${glint}" stroke-width="1" opacity=".35" stroke-linecap="round"/>`);
}

/** Glittering column of reflected light on water. */
export function reflectionPath(s: Svg, rng: Rng, x: number, y: number, color: string): void {
  let d = '';
  for (let ly = y + 2; ly < H; ly += rr(rng, 3, 7)) {
    const t = (ly - y) / (H - y);
    const w = 4 + t * 26;
    d += `M${f(x - w / 2 + rr(rng, -w * 0.4, w * 0.4))},${f(ly)}h${f(w * rr(rng, 0.3, 0.8))}`;
  }
  s.add(`<path d="${d}" stroke="${color}" stroke-width="1.4" opacity=".6" stroke-linecap="round"/>`);
}

/** Grass blades along a band; avoid = x range kept clearer (subject). */
export function grass(s: Svg, rng: Rng, y0: number, y1: number, n: number, colors: string[], avoid?: [number, number]): void {
  const paths = colors.map(() => '');
  for (let i = 0; i < n; i++) {
    let x = rr(rng, -4, W + 4);
    if (avoid && x > avoid[0] && x < avoid[1] && chance(rng, 0.7)) x = chance(rng, 0.5) ? avoid[0] - rr(rng, 0, 20) : avoid[1] + rr(rng, 0, 20);
    const y = rr(rng, y0, y1);
    const t = (y - y0) / Math.max(1, y1 - y0);
    const h = 5 + t * 9 + rr(rng, 0, 5);
    const b = rr(rng, -4, 4);
    const k = rng.int(colors.length);
    paths[k] += `M${fi(x)},${fi(y)}q${f(b * 0.3)},${fi(-h * 0.6)} ${fi(b)},${fi(-h)}`;
  }
  paths.forEach((d, i) => {
    if (d) s.add(`<path d="${d}" stroke="${colors[i]}" stroke-width="1.3" fill="none" stroke-linecap="round"/>`);
  });
}

export function flowerDots(s: Svg, rng: Rng, y0: number, y1: number, n: number, colors: string[]): void {
  const groups: Pt[][] = colors.map(() => []);
  for (let i = 0; i < n; i++) groups[rng.int(colors.length)].push([rr(rng, 0, W), rr(rng, y0, y1)]);
  groups.forEach((g, i) => {
    if (g.length) s.add(`<path d="${dots(g)}" stroke="${colors[i]}" stroke-width="2.6" stroke-linecap="round"/>`);
  });
}

/** Wide soft band of fog. */
export function mist(s: Svg, y: number, h: number, color: string, opacity: number, x = W / 2, w = W * 0.75): void {
  const g = s.radial([
    [0, color, 0.85],
    [1, color, 0],
  ]);
  s.add(`<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(w)}" ry="${f(h)}" fill="${g}" opacity="${f(opacity)}"/>`);
}

// ---------------------------------------------------------------------------
// Particles
// ---------------------------------------------------------------------------

/** Capsule strokes ("Mx,yl dx,dy" with round caps): compact petals and leaves, grouped by color. */
export function capsules(s: Svg, items: Array<[number, number, number, number, string]>, width: number, opacity = 1): void {
  const groups = new Map<string, string>();
  for (const [x, y, dx, dy, color] of items) groups.set(color, (groups.get(color) ?? '') + `M${fi(x)},${fi(y)}l${f(dx)},${f(dy)}`);
  for (const [color, d] of groups) {
    s.add(`<path d="${d}" stroke="${color}" stroke-width="${f(width)}" stroke-linecap="round" fill="none"${opacity < 1 ? ` opacity="${f(opacity)}"` : ''}/>`);
  }
}

export function petals(s: Svg, rng: Rng, n: number, colors: string[], leaf = false): void {
  const items: Array<[number, number, number, number, string]> = [];
  for (let i = 0; i < n; i++) {
    const a = rr(rng, 0, Math.PI);
    const len = leaf ? rr(rng, 2.5, 4) : rr(rng, 1.4, 2.6);
    items.push([rr(rng, 0, W), rr(rng, 0, H - 10), Math.cos(a) * len, Math.sin(a) * len, rng.pick(colors)]);
  }
  capsules(s, items, leaf ? 2.4 : 2, 0.9);
}

export function embers(s: Svg, rng: Rng, n: number, colors: string[], y0 = 40, y1 = H): void {
  const groups: Pt[][] = [[], []];
  let streaks = '';
  for (let i = 0; i < n; i++) {
    const x = rr(rng, 0, W);
    const y = rr(rng, y0, y1);
    groups[rng.int(2)].push([x, y]);
    if (chance(rng, 0.3)) streaks += `M${f(x)},${f(y)}l${f(rr(rng, -3, 3))},${f(-rr(rng, 4, 9))}`;
  }
  const g = s.radial([
    [0, colors[0], 0.8],
    [1, colors[0], 0],
  ]);
  let halos = '';
  for (const [x, y] of groups[0].slice(0, 5)) halos += `<circle cx="${f(x)}" cy="${f(y)}" r="5"/>`;
  s.add(`<g fill="${g}">${halos}</g>`);
  s.add(`<path d="${dots(groups[0])}" stroke="${colors[1] ?? colors[0]}" stroke-width="2.2" stroke-linecap="round"/>`);
  s.add(`<path d="${dots(groups[1])}" stroke="${colors[2] ?? colors[0]}" stroke-width="1.4" stroke-linecap="round"/>`);
  if (streaks) s.add(`<path d="${streaks}" stroke="${colors[0]}" stroke-width=".9" stroke-linecap="round" opacity=".7"/>`);
}

export function bubbles(s: Svg, rng: Rng, n: number, color: string, y0 = 30, y1 = H, x0 = 0, x1 = W): void {
  let c = '';
  const hl: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const x = rr(rng, x0, x1);
    const y = rr(rng, y0, y1);
    const r = rr(rng, 1.5, 4.5);
    c += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}"/>`;
    hl.push([x - r * 0.35, y - r * 0.35]);
  }
  s.add(`<g fill="${color}" fill-opacity=".12" stroke="${color}" stroke-width=".8" stroke-opacity=".8">${c}</g>`);
  s.add(`<path d="${dots(hl)}" stroke="#fff" stroke-width="1.1" stroke-linecap="round" opacity=".9"/>`);
}

export function fireflies(s: Svg, rng: Rng, n: number, color: string, y0 = 40, y1 = H - 20): void {
  const g = s.radial([
    [0, color, 0.9],
    [0.35, color, 0.35],
    [1, color, 0],
  ]);
  let c = '';
  const cores: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const x = rr(rng, 0, W);
    const y = rr(rng, y0, y1);
    c += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(rr(rng, 3.5, 6))}"/>`;
    cores.push([x, y]);
  }
  s.add(`<g fill="${g}">${c}</g>`);
  s.add(`<path d="${dots(cores)}" stroke="#fffbe0" stroke-width="1.4" stroke-linecap="round"/>`);
}

export function motes(s: Svg, rng: Rng, n: number, color: string, opacity = 0.7, y0 = 0, y1 = H): void {
  const list: Pt[] = [];
  for (let i = 0; i < n; i++) list.push([rr(rng, 0, W), rr(rng, y0, y1)]);
  s.add(`<path d="${dots(list)}" stroke="${color}" stroke-width="1.3" stroke-linecap="round" opacity="${f(opacity)}"/>`);
}

/** Soft dark edges. */
export function vignette(s: Svg, strength: number, color = '#000000'): void {
  const g = s.radial([
    [0, color, 0],
    [0.62, color, 0],
    [1, color, strength],
  ], 0.5, 0.45, 0.72);
  s.add(`<rect width="${W}" height="${H}" fill="${g}"/>`);
}
