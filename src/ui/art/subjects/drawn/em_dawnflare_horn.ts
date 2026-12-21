/** Dawnflare Horn (talisman): a long curved horn bound in bronze, resting on a wooden rest, the light of dawn pouring out of its bell. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'em_dawnflare_horn',
  version: 1,
  scale: 1.2,
  top: -46,
  draw(k) {
    let o = '';
    // the dawn: rays fanning out of the bell
    o += k.glowDisc(24, -28, 22, '#ffd27a', 0.55, 3.4);
    for (let i = 0; i < 7; i++) {
      const a = -1.5 + i * 0.32;
      const x0 = 24 + Math.cos(a) * 10;
      const y0 = -28 + Math.sin(a) * 10;
      const x1 = 24 + Math.cos(a) * 24;
      const y1 = -28 + Math.sin(a) * 24;
      o += k.S(`M${x0.toFixed(1)},${y0.toFixed(1)}L${x1.toFixed(1)},${y1.toFixed(1)}`, i % 2 ? '#ffe9a8' : '#ffb04a', i % 2 ? 1.6 : 2.4, ' opacity=".85"');
    }
    // the rest: two wooden forks
    const wood = k.mat('wood', 0, 0, 1, 1);
    o += k.P('M-26,44L-22,18H-18L-14,44Z', wood, k.inked(1.1)) + k.P('M10,44L12,10H16L20,44Z', wood, k.inked(1.1));
    // the horn: wide at the bell (upper right), narrowing to the mouthpiece (lower left)
    const sp = k.spine([[22, -26], [10, -8], [-6, 6], [-24, 14], [-38, 8]], 12, 2.6, 10, 0.9);
    o += k.P(sp.outline(), k.lg([[0, '#fff2d8'], [0.5, '#e8c890'], [1, '#8a6a3a']], 0.2, 0, 0.8, 1), k.inked(1.6));
    o += k.coreShadow(sp.band(sp.side(-1), sp.side(-1, 0.3)), 0.25);
    // bronze bands along it
    for (const i of [8, 18, 30]) {
      const a = sp.side(1)[i];
      const b = sp.side(-1)[i];
      o += k.S(`M${a[0].toFixed(1)},${a[1].toFixed(1)}L${b[0].toFixed(1)},${b[1].toFixed(1)}`, '#4a2a14', 4.2) + k.S(`M${a[0].toFixed(1)},${a[1].toFixed(1)}L${b[0].toFixed(1)},${b[1].toFixed(1)}`, '#e0a858', 2.6);
    }
    // the bell's mouth, lit from inside
    o += k.E(23, -27, 12.5, 7, k.rg([[0, '#fffbe0'], [0.6, '#ffc04a'], [1, '#b8602a']]), k.inked(1.4) + ' transform="rotate(-38 23 -27)"');
    // the mouthpiece and a red cord
    o += k.C(-38, 8, 3, k.mat('bronze', 0, 0, 1, 1), k.inked(0.9));
    o += k.S('M-20,15C-22,24 -16,30 -10,28', '#a8322a', 1.4) + k.S('M-10,28l-1,6M-10,28l1,6M-10,28l2.4,5', '#c8423a', 1);
    o += k.rim(k.polyline(sp.side(1).slice(4, 30)), 1.4);
    return o;
  },
};
