/** Starpetal Offering (mythic rite): a rosette of star-pointed petals held up in a small offering bowl, glowing at the heart. */
import { f } from '../../svg';
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'pr_starpetal_offering',
  version: 1,
  scale: 1.2,
  top: -40,
  floats: true,
  draw(k) {
    let o = '';
    // the bowl
    o += k.P('M-22,22C-20,36 20,36 22,22Z', k.mat('lacquer', 0, 0, 1, 1), k.inked(1.4));
    o += k.E(0, 22, 22, 5, '#5a1414', k.inked(1.2));
    o += k.trim('M-20,28C-10,33 10,33 20,28', 1.2);
    // glow
    o += k.C(0, -6, 30, k.rg([[0, '#fff6d0', 0.85], [0.5, '#ffd8f0', 0.4], [1, '#ffd8f0', 0]]));
    // two rings of pointed petals: back ring pink, front ring gold
    const ring = (n: number, r0: number, r1: number, rot: number, fill: string, w: number) => {
      let d = '';
      for (let i = 0; i < n; i++) {
        const a = rot + (i / n) * Math.PI * 2;
        const tip = [Math.cos(a) * r1, -6 + Math.sin(a) * r1 * 0.92];
        const l = [Math.cos(a - w) * r0, -6 + Math.sin(a - w) * r0 * 0.92];
        const r = [Math.cos(a + w) * r0, -6 + Math.sin(a + w) * r0 * 0.92];
        d += `M${f(l[0])},${f(l[1])}L${f(tip[0])},${f(tip[1])}L${f(r[0])},${f(r[1])}Q0,-6 ${f(l[0])},${f(l[1])}Z`;
      }
      return k.P(d, fill, k.inked(1.1));
    };
    o += ring(8, 12, 34, Math.PI / 8, k.mat('petal', 0, 0, 1, 1), 0.32);
    o += ring(8, 10, 24, 0, k.mat('gold', 0, 0, 1, 1), 0.34);
    o += k.C(0, -6, 8, k.rg([[0, '#ffffff'], [0.5, '#fff0a0'], [1, '#f0a030']]), k.inked(1));
    o += k.S('M0,-12v12M-6,-6h12', '#ffffff', 0.9, ' opacity=".9"');
    return o;
  },
};
