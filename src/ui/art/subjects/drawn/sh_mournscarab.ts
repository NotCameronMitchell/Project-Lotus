/** Mournscarab (Shade Spur retrofit): a dark beetle whose shell carries black mourning rings, a pale grave-flower held in its jaws. */
import { f } from '../../svg';
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'sh_mournscarab',
  version: 2,
  scale: 1.15,
  top: -32,
  draw(k) {
    let o = '';
    const shell = k.lg([[0, '#9d8ccc'], [0.45, '#635088'], [1, '#3b2d57']], 0.15, 0, 0.85, 1);
    // legs
    let legs = '';
    for (const [x0, x1, y1] of [
      [-14, -30, 44],
      [-4, -20, 44],
      [8, 26, 44],
      [18, 36, 44],
    ] as const)
      legs += `M${x0},26L${(x0 + x1) / 2},${30}L${x1},${y1}`;
    o += k.S(legs, k.ink, 4.6) + k.S(legs, '#8a7aae', 2.6);
    // the shell: a dome, split down the middle, ringed
    o += k.P('M-30,26C-32,4 -18,-14 4,-14C24,-14 36,4 34,26Z', shell, k.inked());
    for (let i = 1; i <= 3; i++) {
      const r = i * 7;
      o += k.S(`M${f(4 - r * 1.3)},26C${f(4 - r * 1.3)},${f(26 - r)} ${f(4 + r * 1.3)},${f(26 - r)} ${f(4 + r * 1.3)},26`, '#0a0612', 2.2, ' opacity=".8"');
      o += k.S(`M${f(4 - r * 1.3)},25C${f(4 - r * 1.3)},${f(25 - r)} ${f(4 + r * 1.3)},${f(25 - r)} ${f(4 + r * 1.3)},25`, '#b8a8e8', 0.6, ' opacity=".5"');
    }
    o += k.S('M4,-14V26', '#0a0612', 1.4);
    // the head on the left with horns and a pale flower in its jaws
    o += k.E(-34, 18, 9, 8, shell, k.inked(1.4));
    o += k.S('M-38,12C-42,4 -40,-2 -36,-4M-32,11C-30,4 -26,2 -24,2', k.ink, 1.8);
    o += k.dotEye(-36, 16, 1.8, '#c8f0ff');
    o += k.S('M-42,22L-48,18', '#6a8a5a', 1.2);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      o += k.E(-50 + Math.cos(a) * 3, 16 + Math.sin(a) * 3, 2.6, 2, '#f4f0ff', k.inked(0.5));
    }
    o += k.C(-50, 16, 1.4, '#ffe8a0');
    // a soft ghost light from the rings
    o += k.E(4, 10, 22, 12, '#b8a8e8', ` opacity=".18" filter="${k.blur(4)}"`);
    o += k.rim('M-28,20C-28,4 -16,-10 2,-13', 1.4);
    o += k.backRim('M8,-13C24,-12 34,4 33,24', 1.4);
    return o;
  },
};
