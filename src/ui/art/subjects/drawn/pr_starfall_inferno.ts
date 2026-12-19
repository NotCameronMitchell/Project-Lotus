/** Starfall Inferno (mythic rite): a burning star falling from the upper left, its flaming tail behind it, embers scattering. */
import { f } from '../../svg';
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'pr_starfall_inferno',
  version: 1,
  scale: 1.35,
  top: -46,
  floats: true,
  draw(k) {
    let o = '';
    // the tail, three tongues of flame from the upper left
    o += k.P('M-44,-44C-26,-34 -2,-12 14,4C18,14 8,22 -2,16C-16,2 -32,-24 -44,-44Z', k.lg([[0, '#ff6a3a', 0.2], [0.5, '#ff8a3a', 0.9], [1, '#ffc04a', 1]], 0, 0, 1, 1));
    o += k.P('M-30,-46C-16,-30 4,-12 16,0L8,8C-6,-6 -20,-28 -30,-46Z', k.lg([[0, '#ffe08a', 0.2], [1, '#fff6c0', 1]], 0, 0, 1, 1));
    o += k.P('M-46,-26C-30,-18 -10,-4 4,10L-2,14C-16,2 -32,-12 -46,-26Z', k.lg([[0, '#ff4a2a', 0.2], [1, '#ff6a3a', 0.95]], 0, 0, 1, 1));
    // the star head, five points, white hot inside
    let d = '';
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i / 10) * Math.PI * 2 + 0.3;
      const r = i % 2 ? 10 : 22;
      d += (i ? 'L' : 'M') + `${f(10 + Math.cos(a) * r)},${f(10 + Math.sin(a) * r)}`;
    }
    o += k.C(10, 10, 30, k.rg([[0, '#fff6c0', 0.9], [0.5, '#ffb040', 0.5], [1, '#ff6a3a', 0]]));
    o += k.P(d + 'Z', k.mat('ember', 0, 0, 1, 1), k.inked(1.4));
    o += k.C(10, 10, 6, '#ffffff', ' opacity=".9"');
    // embers falling ahead
    o += k.C(32, 30, 2, '#ffc04a') + k.C(24, 38, 1.4, '#ff8a3a') + k.C(36, 18, 1.2, '#ffe08a') + k.C(4, 34, 1.4, '#ffc04a');
    return o;
  },
};
