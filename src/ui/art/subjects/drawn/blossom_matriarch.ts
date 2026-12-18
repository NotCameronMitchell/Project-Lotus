/** Blossom Matriarch (Bloom): a humming flower spirit holding two buds, her children (ported from the art spike, 7.1). */
import { f } from '../../svg';
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'blossom_matriarch',
  version: 1,
  scale: 1.12,
  top: -56,
  draw(k) {
    let o = '';
    const bud = (x: number, y: number, a: number) =>
      k.g(
        `translate(${x} ${y}) rotate(${a})`,
        k.P('M0,-9C4,-6 4.5,-1 0,2C-4.5,-1 -4,-6 0,-9Z', k.lg([[0, '#ffd6e6'], [1, '#d0507e']]), k.inked(1)) +
          k.P('M-3.6,0C-2,3 2,3 3.6,0L0,4Z', '#4f9a4a', k.inked(0.7)) +
          k.S('M-1,-6q-1,3 0,6', '#ffffff', 0.6, ' opacity=".6"'),
      );
    // roots and stem
    o += k.S('M-2,42C-8,43 -14,41 -18,44M2,42C8,44 14,42 19,44M0,42C-3,44 -5,46 -8,47M1,42C4,45 6,46 9,47', '#5a3a2c', 1.6);
    o += k.P('M-3.5,44C-4.5,30 -3.5,16 -2.5,2L2.5,2C3.5,16 4.5,30 3.5,44Z', k.lg([[0, '#7ac060'], [1, '#2a5a2a']], 0, 0, 1, 0), k.inked(1.2));
    o += k.leaf(-1, 40, -14, 30, 5) + k.leaf(1, 38, 13, 28, 5);
    // leaf arms holding buds
    o += k.leaf(-2, 8, -40, -4, 10) + k.leaf(2, 8, 40, -6, 10);
    o += bud(-41, -8, -20) + bud(41, -10, 18);
    // the hum: faint rings of sound
    o += k.S('M-46,-34q-5,8 0,16M-52,-38q-7,12 0,24M46,-34q5,8 0,16M52,-38q7,12 0,24', '#fff2b0', 1.1, ' opacity=".55"');
    // petals, outer then inner
    const cy = -22;
    const petal = (a: number, len: number, w: number, fill: string, vein: string) =>
      k.g(
        `translate(0 ${cy}) rotate(${a})`,
        k.P(
          `M0,0C${f(w)},${f(-len * 0.3)} ${f(w * 0.85)},${f(-len * 0.92)} ${f(w * 0.25)},${f(-len)}Q0,${f(-len * 0.94)} ${f(-w * 0.25)},${f(-len)}C${f(-w * 0.85)},${f(-len * 0.92)} ${f(-w)},${f(-len * 0.3)} 0,0Z`,
          fill,
          k.inked(1.2),
        ) + k.S(`M0,-2V${f(-len * 0.8)}M0,-4L${f(w * 0.35)},${f(-len * 0.7)}M0,-4L${f(-w * 0.35)},${f(-len * 0.7)}`, vein, 0.7, ' opacity=".55"'),
      );
    const outer = k.mat('petal', 0.5, 0, 0.5, 1);
    const inner = k.lg([[0, '#fff6fa'], [0.6, '#ffc4da'], [1, '#e070a0']], 0.5, 0, 0.5, 1);
    for (const a of [-150, -105, -60, -15, 30, 75, 120, 165]) o += petal(a, 31, 17, outer, '#fff0f6');
    for (const a of [-128, -82, -38, 8, 52, 98, 143, 188]) o += petal(a, 22, 12, inner, '#ffffff');
    // core shadow under the bloom
    o += k.E(6, cy + 12, 20, 7, k.ink, ' opacity=".14"');
    // face
    o += k.C(0, cy, 11, k.rg([[0, '#fffbe8'], [0.65, '#ffe6a6'], [1, '#e0a850']], 0.42, 0.4, 0.6), k.inked(1.2));
    o += k.S('M-6,-23q2.5,1.9 4.8,0M1.2,-23q2.5,1.9 4.8,0', k.ink, 1);
    o += k.S('M-2.2,-17.6q2.2,1.5 4.4,0', '#a04a5a', 0.9);
    o += k.C(-6, -19.6, 1.8, '#ff9ab8', ' opacity=".5"') + k.C(6, -19.6, 1.8, '#ff9ab8', ' opacity=".5"');
    // stamen tiara
    let st = '';
    let dots = '';
    for (let i = 0; i < 9; i++) {
      const a = (-160 + i * 17.5) * (Math.PI / 180);
      const r = i % 2 ? 17 : 20;
      const x = Math.cos(a) * r;
      const y = cy - 4 + Math.sin(a) * r * 0.9;
      st += `M${f(Math.cos(a) * 9)},${f(cy - 4 + Math.sin(a) * 8)}Q${f(x * 0.7)},${f(y + 3)} ${f(x)},${f(y)}`;
      dots += k.C(x, y, 3.2, '#ffe27a', ' opacity=".35"') + k.C(x, y, 1.5, '#ffe27a', ' stroke="#b8862a" stroke-width=".5"');
    }
    o += k.S(st, '#f6d070', 0.9) + dots;
    // dew drop
    o += k.C(-22, -30, 2, '#e8fbff', ` opacity=".9" stroke="${k.ink}" stroke-width=".4"`) + k.C(-22.6, -30.7, 0.6, '#ffffff');
    // rim light along the upper-left petals
    o += k.rim('M-26,-40C-22,-48 -12,-53 -4,-53', 1.3, 0.9);
    return o;
  },
};
