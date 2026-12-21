/** First Coin of the Mountain (mythic talisman): a great old coin standing in a wooden stand, a square hole through it and mountains on its face. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'pr_first_coin_of_the_mountain',
  version: 1,
  scale: 1.3,
  top: -44,
  draw(k) {
    let o = '';
    // the wooden stand
    o += k.P('M-26,44L-22,32H22L26,44Z', k.mat('wood', 0, 0, 1, 1), k.inked(1.4));
    o += k.trim('M-22,32H22', 1.2);
    // the coin's edge (a little depth) and face
    o += k.C(3, -4, 36, k.lg([[0, '#c8944a'], [1, '#4a2a14']], 0, 0, 1, 0), k.inked(1.6));
    o += k.C(0, -4, 36, k.mat('gold', 0.1, 0, 0.9, 1), k.inked(1.6));
    o += k.C(0, -4, 31, 'none', ` stroke="#a8782a" stroke-width="1.4"`);
    // the engraved range: three peaks with snow, below the hole
    o += k.P('M-26,14L-14,0L-6,8L4,-6L14,6L20,0L27,12C18,22 -18,22 -26,14Z', '#c8944a', ' stroke="#8a5a1a" stroke-width="1"');
    o += k.P('M-14,0L-11,4L-17,4ZM4,-6L8,-1L0,-1ZM20,0L22,3L18,3Z', '#fff6d0');
    // the square hole: you see the sky through it
    o += k.P('M-7,-27H7V-13H-7Z', k.lg([[0, '#bfe6ff'], [1, '#6aa8e0']], 0, 0, 0, 1), k.inked(1.3));
    o += k.S('M-7,-27H7V-13', '#8a5a1a', 1, ' opacity=".7"');
    // three studs around the hole
    o += k.C(0, -34, 1.8, '#fff2b0') + k.C(-14, -20, 1.8, '#fff2b0') + k.C(14, -20, 1.8, '#fff2b0');
    o += k.rim('M-33,-14C-30,-28 -18,-38 -2,-40', 1.8);
    o += k.coreShadow('M30,-16C36,4 26,26 6,31C20,20 28,4 30,-16Z', 0.18);
    return o;
  },
};
