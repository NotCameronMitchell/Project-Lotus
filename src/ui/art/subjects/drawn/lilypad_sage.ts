/** Lilypad Sage (Bloom and Tide): a tiny sprite with dragonfly wings sitting on a lily pad beside a lotus bud, an old soul's beard on a small face. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'lilypad_sage',
  version: 1,
  scale: 1.25,
  top: -36,
  draw(k) {
    let o = '';
    const wing = k.lg([[0, '#ffffff'], [0.5, '#c8f0ff'], [1, '#8ab8e8']], 0, 0, 1, 1);
    // the pad on the water, and the lotus bud
    o += k.E(0, 38, 36, 6, k.mat('water', 0, 0, 1, 1), ' opacity=".6"');
    o += k.P('M-30,36C-30,28 30,28 30,36C30,42 -30,42 -30,36ZM4,34L12,28L2,28Z', k.mat('leaf', 0, 0, 0.6, 1), k.inked(1.4));
    o += k.S('M-16,34L0,32M-10,38L2,33M6,36L0,33', '#c8f0a0', 0.8, ' opacity=".7"');
    o += k.S('M24,32C24,24 22,18 24,12', '#4f9a4a', 1.6);
    o += k.P('M24,0C30,6 30,12 24,14C18,12 18,6 24,0Z', k.mat('petal', 0.2, 0, 0.8, 1), k.inked(1));
    o += k.S('M24,4C21,8 20,12 22,14M24,4C27,8 28,12 26,14', '#b03a6a', 0.6, ' opacity=".6"');
    // the wings, behind
    o += k.P('M2,-6C10,-22 26,-26 28,-18C26,-10 12,-6 2,-4Z', wing, k.inked(1) + ' fill-opacity=".85"');
    o += k.P('M2,-2C12,-8 24,-4 24,2C18,6 8,4 2,0Z', wing, k.inked(1) + ' fill-opacity=".85"');
    o += k.P('M-6,-6C-14,-22 -28,-24 -30,-16C-28,-8 -16,-6 -6,-4Z', wing, k.inked(1) + ' fill-opacity=".85"');
    o += k.S('M4,-6L22,-18M4,-2L20,0M-8,-6L-26,-16', '#8ab8e8', 0.6);
    // the sprite, sitting cross-legged
    const robe = k.lg([[0, '#c8f0b8'], [0.5, '#5aa86a'], [1, '#1a4a3a']], 0.15, 0, 0.85, 1);
    o += k.P('M-14,30C-16,24 -8,22 0,22C8,22 16,24 14,30Z', robe, k.inked(1.2));
    o += k.P('M-8,24C-10,12 -6,4 -2,2C4,2 8,12 6,24Z', robe, k.inked(1.3));
    o += k.E(-1, 20, 4, 2.2, k.tones(SKIN.fair), k.inked(0.8));
    // the head, left of centre, with a wispy white beard and a leaf cap
    o += k.head(-2, -6, 7, SKIN.fair, { eyes: 'closed', mouth: 'none' });
    o += k.P('M-7,-2C-8,4 -4,10 -1,12C2,10 4,4 3,-2C0,0 -4,0 -7,-2Z', '#f6f2ea', k.inked(0.8));
    o += k.leaf(-10, -10, 6, -16, 4);
    o += k.rim('M-9,-6C-8,-11 -4,-13 0,-13', 1);
    return o;
  },
};
