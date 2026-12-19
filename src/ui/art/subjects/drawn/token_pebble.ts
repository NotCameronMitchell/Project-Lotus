/** Pebble (token): a round river pebble that has woken up, with a moss cap, a sprout and a smaller pebble friend. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'token_pebble',
  version: 1,
  scale: 1.5,
  top: -14,
  draw(k) {
    let o = '';
    const stone = k.lg([[0, '#e8e2d8'], [0.45, '#a8a098'], [1, '#5a524c']], 0.2, 0, 0.8, 1);
    // the friend, behind on the shade side
    o += k.E(30, 37, 10, 7, stone, k.inked(1.3));
    o += k.dotEye(27, 37, 1.4) + k.dotEye(32, 37, 1.4);
    // the pebble
    o += k.E(-2, 22, 32, 22, stone, k.inked(1.8));
    o += k.coreShadow('M18,6C30,12 34,28 22,40C10,45 -6,45 -16,42C6,40 22,30 18,6Z', 0.22);
    // speckles and a pale quartz band
    o += k.S('M-30,24C-16,30 10,30 28,20', '#f2eee6', 2.2, ' opacity=".55"');
    for (const [x, y, r] of [[-20, 12, 1.2], [-8, 36, 1], [12, 34, 1.3], [22, 14, 0.9], [-26, 32, 0.8], [6, 8, 0.9]] as const) o += k.C(x, y, r, '#6a625a', ' opacity=".6"');
    // the face, left of centre
    o += k.face(-8, 22, 11, { eyes: 'closed', mouth: 'smile' });
    // the moss cap and a sprout
    o += k.P('M-22,4C-18,-4 -4,-6 6,-3C14,-1 16,4 12,6C4,2 -12,4 -22,4Z', k.mat('leaf', 0, 0, 0.6, 1), k.inked(1.2));
    o += k.S('M-2,-3C-3,-8 -2,-12 0,-14', '#4f9a4a', 1.4);
    o += k.leaf(0, -14, -9, -12, 3.2) + k.leaf(0, -14, 7, -16, 3);
    o += k.rim('M-31,18C-28,8 -18,2 -6,0', 1.6);
    return o;
  },
};
