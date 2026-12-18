/** Tidecrown Serpent (Tide): a coiled sea dragon with a crown of tide-glass, a pearl in one claw (ported from the art spike, 7.1). */
import { f } from '../../svg';
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'tidecrown_serpent',
  version: 1,
  scale: 1.1,
  top: -50,
  draw(k) {
    let o = '';
    // the body along a spine (the kit's spine generator), head at the start
    const sp = k.spine(
      [
        [-14, -16],
        [0, -10],
        [14, 0],
        [12, 14],
        [-6, 18],
        [-24, 24],
        [-22, 38],
        [0, 40],
        [20, 34],
        [34, 22],
        [36, 10],
      ],
      10.5,
      0.9,
    );
    const { pts, nor, rad } = sp;
    const n = pts.length;
    // dorsal fins along the outer side
    let fins = '';
    for (let i = 6; i < n * 0.55; i += 5) {
      const r = rad(i);
      const [nx, ny] = nor[i];
      const a = pts[i];
      const b = pts[Math.min(n - 1, i + 4)];
      fins += `M${f(a[0] - nx * r)},${f(a[1] - ny * r)}L${f((a[0] + b[0]) / 2 - nx * (r + 2 + r * 0.35))},${f((a[1] + b[1]) / 2 - ny * (r + 2 + r * 0.35))}L${f(b[0] - nx * rad(i + 4))},${f(b[1] - ny * rad(i + 4))}Z`;
    }
    o += k.P(fins, k.lg([[0, '#d8fffb', 0.95], [1, '#4fc8d8', 0.9]]), k.inked(1));
    o += k.P(sp.outline(), k.lg([[0, '#6ad8e0'], [0.45, '#2a8ab0'], [1, '#0e3a64']], 0.1, 0, 0.9, 1), k.inked(1.7));
    // belly plates
    const b0 = sp.side(1, 0.92);
    const b1 = sp.side(1, 0.25);
    o += k.P(sp.band(b0, b1), k.lg([[0, '#f0fff6'], [1, '#9ee0cc']]));
    let plates = '';
    for (let i = 2; i < n - 4; i += 3) plates += `M${f(b0[i][0])},${f(b0[i][1])}L${f(b1[i][0])},${f(b1[i][1])}`;
    o += k.S(plates, '#5aa89a', 0.7, ' opacity=".8"');
    // scales: small arcs in two rows
    let sc = '';
    for (const off of [-0.35, -0.72]) {
      for (let i = 3; i < n - 8; i += 3) {
        const r = rad(i);
        if (r < 2.5) continue;
        const [nx, ny] = nor[i];
        const p = pts[i];
        const q = pts[i + 2];
        const tx = (q[0] - p[0]) / 2;
        const ty = (q[1] - p[1]) / 2;
        const cx = p[0] + nx * r * off;
        const cy = p[1] + ny * r * off;
        const s2 = r * 0.3;
        sc += `M${f(cx - nx * s2)},${f(cy - ny * s2)}Q${f(cx + tx * 1.4)},${f(cy + ty * 1.4)} ${f(cx + nx * s2)},${f(cy + ny * s2)}`;
      }
    }
    o += k.S(sc, '#9ef0f4', 0.8, ' opacity=".65"');
    // rim along the outer edge
    o += k.rim(k.polyline(sp.side(-1, 0.75).slice(0, n - 12)), 1.2, 0.55);
    // legs: the front one clutches a pearl
    const legAt = (i: number, dir: number) => {
      const p = pts[i];
      const [nx, ny] = nor[i];
      const r = rad(i);
      const x = p[0] + nx * r * 0.7;
      const y = p[1] + ny * r * 0.7;
      const fx = x + nx * 9 + dir * 3;
      const fy = y + ny * 9;
      const d = `M${f(x)},${f(y)}Q${f(x + nx * 6 - dir * 3)},${f(y + ny * 6)} ${f(fx)},${f(fy)}`;
      return k.S(d, '#1e6a90', 3.4) + k.S(d, '#3aa0c0', 2) + k.S(`M${f(fx)},${f(fy)}l-2.5,2.5M${f(fx)},${f(fy)}l0,3.4M${f(fx)},${f(fy)}l2.5,2.5`, '#f4f0d8', 1);
    };
    o += legAt(18, 1) + legAt(46, -1);
    {
      const p = pts[18];
      const [nx, ny] = nor[18];
      const r = rad(18);
      const x = p[0] + nx * (r * 0.7 + 12) + 1;
      const y = p[1] + ny * (r * 0.7 + 12);
      o += k.glowDisc(x, y, 7, '#e8fbff', 0.6, 2.2) + k.C(x, y, 3.6, k.rg([[0, '#ffffff'], [0.6, '#d8f8ff'], [1, '#7ac8e0']], 0.38, 0.35, 0.65), k.inked(0.7));
    }
    // the head at the spine's start, facing up and left
    let h = '';
    h += k.P('M2,-7C8,-14 14,-12 20,-18C18,-10 22,-6 26,-6C20,-2 16,2 20,8C12,6 6,6 2,5Z', k.lg([[0, '#d8fffb'], [1, '#3ab8c8']]), k.inked(1)); // mane
    h += k.P('M-4,3L-23,4C-27,5 -27,8.5 -23,9.5L-5,9Z', k.lg([[0, '#2a8ab0'], [1, '#0e3a64']], 0, 0, 0, 1), k.inked(1.2)); // lower jaw
    h += k.P('M-6,4.5L-21,5.2L-20,8.2L-7,8Z', '#7a1a2a');
    h += k.P('M2,-6C-5,-12 -16,-12 -22,-8L-30,-6C-33.5,-5 -33.5,-0.5 -30,0.5L-20,2C-14,3 -6,4.5 2,6Z', k.lg([[0, '#7ae4ea'], [0.5, '#2a92b6'], [1, '#104470']], 0.2, 0, 0.6, 1), k.inked(1.5));
    let teeth = '';
    for (let x = -26; x < -8; x += 3.4) teeth += `M${f(x)},${f(2.2 + (x + 26) * 0.12)}l1.4,2.6l1.4,-2.4z`;
    h += k.P(teeth, '#ffffff');
    h += k.S('M-22,-8C-16,-6 -10,-6 -4,-8', '#a8f4f8', 0.9, ' opacity=".8"');
    h += k.P('M-17,-6.5Q-13.5,-9.5 -10,-6.5Q-13.5,-4.5 -17,-6.5Z', '#fff6b0', k.inked(0.8)) + k.E(-13.5, -6.6, 0.7, 1.4, '#1a1000');
    h += k.S('M-18.5,-9Q-13.5,-12.5 -8.5,-9', '#0e3a64', 1.4);
    h += k.C(-31, -3.4, 0.7, '#0e3a64');
    h += k.S('M-31,-3C-38,-9 -44,-4 -52,-12', '#ffe9b8', 1.1) + k.S('M-29,0C-36,7 -44,4 -52,11', '#ffe9b8', 1.1); // whiskers
    h += k.S('M-7,-10C-2,-16 4,-19 12,-24M2,-17L4,-23', '#6a5a3a', 3.6) + k.S('M-7,-10C-2,-16 4,-19 12,-24M2,-17L4,-23', '#f4ead0', 2.2); // horns
    // crown of tide-glass spikes
    const glass = k.lg([[0, '#ffffff', 0.95], [0.5, '#c8f8ff', 0.7], [1, '#5ad0e8', 0.55]], 0.3, 0, 0.7, 1);
    for (const [x0, y0, x1, y1] of [
      [-19, -10, -23, -21],
      [-15, -11, -16, -27],
      [-10, -11.5, -8, -29],
      [-5, -11, -1, -24],
    ] as const) {
      h += k.P(`M${f(x0 - 2.4)},${f(y0)}L${f(x1)},${f(y1)}L${f(x0 + 2.4)},${f(y0)}Z`, glass, ' stroke="#ffffff" stroke-width=".8" stroke-linejoin="round"');
      h += k.S(`M${f(x0 + 0.3)},${f(y0 - 1)}L${f(x1 + 0.2)},${f(y1 + 3)}`, '#ffffff', 0.6, ' opacity=".8"');
    }
    h += k.S('M-22,-10Q-12,-13.5 -3,-10.5', '#e8fbff', 1.4);
    h += k.C(-8, -29, 3.6, '#ffffff', ' opacity=".5"') + k.P('M-8,-33l.8,3.2l3.2,.8l-3.2,.8l-.8,3.2l-.8,-3.2l-3.2,-.8l3.2,-.8z', '#ffffff');
    o += k.g(`translate(${f(pts[0][0])} ${f(pts[0][1])}) rotate(-25)`, h);
    // spray falling from the coils
    for (const [x, y, r] of [
      [-26, 30, 1.2],
      [-22, 46, 0.9],
      [-30, 40, 0.7],
      [36, 16, 0.8],
      [40, 26, 1],
      [6, 47, 0.8],
    ] as const) {
      o += k.C(x, y, r, '#e8fbff', ' opacity=".9"');
    }
    return o;
  },
};
