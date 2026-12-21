/** The Gourd Half-Full (Bloom Spur talisman): a bottle gourd with a cork and a red cord, a cup beside it holding the other half. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'bd_the_gourd_half_full',
  version: 1,
  scale: 1.35,
  top: -44,
  draw(k) {
    let o = '';
    const skin = k.lg([[0, '#f6e6a0'], [0.5, '#d8b050'], [1, '#7a5a20']], 0.1, 0, 0.9, 1);
    // the gourd: a small top bulb and a big bottom bulb
    o += k.P('M-4,-34C-12,-34 -14,-24 -10,-16C-6,-10 -26,-4 -26,18C-26,36 -14,44 0,44C14,44 26,36 26,18C26,-4 6,-10 10,-16C14,-24 12,-34 4,-34Z', skin, k.inked());
    // the half that's full: a cool band seen through the gourd's side
    o += k.P('M-25,22C-24,36 -12,43 0,43C12,43 24,36 25,22C14,26 -14,26 -25,22Z', '#4fb0c0', ' opacity=".35"');
    o += k.S('M-25,22C-14,26 14,26 25,22', '#e8ffff', 1, ' opacity=".7"');
    // cork and leaf
    o += k.P('M-4,-34L-3,-42H3L4,-34Z', k.mat('wood', 0, 0, 1, 0), k.inked(1));
    o += k.leaf(2, -40, 16, -46, 6);
    // the red cord at the waist, with a tassel
    o += k.S('M-10,-14C-4,-11 4,-11 10,-14', '#c8302a', 2.6);
    o += k.S('M8,-13C12,-6 12,2 10,8M10,8l-2,6M10,8l1,6M10,8l3,5', '#c8302a', 1.4);
    // a little sake cup beside it, with the other half
    o += k.P('M22,34L24,44H36L38,34Z', k.mat('bone', 0, 0, 1, 1), k.inked(1.1));
    o += k.E(30, 34, 8, 2.2, '#4fb0c0', k.inked(0.9));
    o += k.rim('M-24,10C-24,0 -18,-8 -10,-12', 1.4);
    o += k.coreShadow('M14,-4C24,4 26,24 18,38C16,24 18,10 14,-4Z', 0.22);
    o += k.E(-14, 6, 3.5, 6, '#ffffff', ' opacity=".4"');
    return o;
  },
};
