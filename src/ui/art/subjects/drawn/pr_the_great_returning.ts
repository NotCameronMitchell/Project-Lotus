/** The Forgetting Sea (mythic rite): a waterspout spinning up from a whirlpool, carrying leaves and petals away. */
import { f } from '../../svg';
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'pr_the_great_returning',
  version: 1,
  scale: 1.2,
  top: -48,
  floats: true,
  draw(k) {
    let o = '';
    // the whirlpool at the base
    o += k.E(0, 32, 34, 10, k.rg([[0, '#0a3a5a'], [0.6, '#2a8ab0'], [1, '#8ff0ff']]), k.inked(1.4));
    o += k.S('M-26,32C-20,26 14,24 24,30C18,36 -12,38 -18,32C-12,28 8,28 12,32', '#e8ffff', 1.1, ' opacity=".8"');
    // the spout: a funnel, wide at the top, in bands
    const funnel = 'M-30,-44C-22,-36 -14,-20 -8,0C-6,10 -4,22 -2,30H2C4,22 6,10 8,0C14,-20 22,-36 30,-44C20,-48 -20,-48 -30,-44Z';
    o += k.P(funnel, k.lg([[0, '#e8ffff', 0.95], [0.5, '#8ff0ff', 0.85], [1, '#2a8ab0', 0.9]], 0, 0, 1, 0.4), k.inked(1.5));
    let bands = '';
    for (let i = 0; i < 6; i++) {
      const y = -40 + i * 12;
      const w = 28 - i * 4.6;
      bands += `M${f(-w)},${f(y)}Q0,${f(y + 5)} ${f(w)},${f(y - 2)}`;
    }
    o += k.S(bands, '#ffffff', 1.1, ' opacity=".8"');
    o += k.E(0, -44, 30, 5, '#d8ffff', k.inked(1.2));
    // things it carries off: leaves and petals spinning around it
    o += k.leaf(-34, -18, -26, -26, 4.5);
    o += k.leaf(26, -4, 34, -12, 4.5);
    o += k.E(-22, 8, 3, 2, '#f38ab4', ' transform="rotate(-30 -22 8)"' + k.inked(0.5));
    o += k.E(20, 16, 2.6, 1.8, '#f38ab4', ' transform="rotate(20 20 16)"' + k.inked(0.5));
    o += k.E(30, -30, 2.4, 1.6, '#ffd060', k.inked(0.5));
    // spray at the top
    o += k.C(-24, -50, 1.6, '#ffffff') + k.C(22, -52, 1.4, '#ffffff') + k.C(4, -52, 1.2, '#ffffff');
    o += k.rim('M-27,-41C-20,-32 -13,-18 -8,0', 1.2);
    return o;
  },
};
