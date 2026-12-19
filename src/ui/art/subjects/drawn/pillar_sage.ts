/** Pillar Sage (Stone): an old sage with a long white beard sitting cross-legged on top of a weathered stone pillar, eyes shut, a little moss and a bird beside him. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'pillar_sage',
  version: 1,
  scale: 1.1,
  top: -56,
  draw(k) {
    let o = '';
    const robe = k.lg([[0, '#d8d0c0'], [0.5, '#8a8270'], [1, '#3a362e']], 0.15, 0, 0.85, 1);
    // the pillar
    o += k.P('M-18,44V-6H18V44Z', k.mat('stone', 0.1, 0, 0.9, 0), k.inked(1.7));
    o += k.P('M-22,-12H22V-4H-22Z', k.mat('stone', 0, 0, 1, 1), k.inked(1.4));
    o += k.S('M-10,4L-6,12L-10,20M8,24L4,30L8,38', '#625a54', 0.9, ' opacity=".7"');
    o += k.P('M-18,30C-14,26 -8,28 -6,32C-10,30 -14,32 -18,34Z', k.mat('leaf', 0, 0, 0.6, 1), k.inked(0.8));
    o += k.coreShadow('M10,-4H18V44H10Z', 0.2);
    // the crossed legs and the robe's lap
    o += k.P('M-22,-12C-24,-18 -14,-22 0,-22C14,-22 24,-18 22,-12Z', robe, k.inked(1.4));
    // the body
    o += k.P('M-12,-20C-14,-34 -8,-40 0,-40C8,-40 14,-34 12,-20Z', robe, k.inked(1.5));
    // hands resting together in the lap
    o += k.E(0, -18, 5, 2.6, k.tones(SKIN.tan), k.inked(0.9));
    // the head, a touch left, with a long white beard and bushy brows
    o += k.head(-2, -46, 7.5, SKIN.tan, { eyes: 'closed', mouth: 'none' });
    o += k.P('M-8,-42C-10,-34 -6,-26 -2,-22C2,-26 6,-34 4,-42C0,-40 -4,-40 -8,-42Z', '#f6f2ea', k.inked(0.9));
    o += k.S('M-8,-49l3,-1M0,-50l3,1', '#f6f2ea', 1.6);
    // a small bird on the capital, on the shade side
    o += k.E(18, -15, 4, 3, k.tones('#8a6a5a'), k.inked(0.8));
    o += k.C(21, -18, 2.4, k.tones('#8a6a5a'), k.inked(0.8));
    o += k.P('M23,-18l2.4,0.6l-2.4,0.8Z', '#f0c860');
    o += k.C(21.4, -18.6, 0.6, k.ink);
    o += k.rim('M-17,40V-4', 1.4);
    return o;
  },
};
