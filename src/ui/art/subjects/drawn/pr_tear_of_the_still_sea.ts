/** Tear of the Still Sea (mythic talisman): a faceted sea-blue tear of crystal held point-up in a silver claw, a calm sea inside. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'pr_tear_of_the_still_sea',
  version: 1,
  scale: 1.25,
  top: -48,
  draw(k) {
    let o = '';
    // the silver stand: a round foot and three claws
    o += k.E(0, 40, 20, 5, k.mat('silver', 0, 0, 1, 1), k.inked(1.2));
    o += k.P('M-8,38C-6,32 -4,28 -4,24H4C4,28 6,32 8,38Z', k.mat('silver', 0, 0, 1, 0), k.inked(1.1));
    // glow
    o += k.E(0, -4, 26, 32, k.rg([[0, '#d8ffff', 0.8], [1, '#8ff0ff', 0]]));
    // the tear: point up, round below
    const tear = 'M0,-46C6,-32 20,-14 20,4C20,18 11,26 0,26C-11,26 -20,18 -20,4C-20,-14 -6,-32 0,-46Z';
    o += k.P(tear, k.lg([[0, '#e8ffff'], [0.45, '#7ad8f0'], [1, '#1a5a8a']], 0.2, 0, 0.8, 1), k.inked(1.6));
    // facets
    o += k.P('M0,-46L-8,-4L0,8Z', '#ffffff', ' opacity=".35"');
    o += k.P('M0,-46L8,-4L0,8Z', '#5ab8e0', ' opacity=".35"');
    o += k.P('M-20,4L-8,-4L0,8L-10,22Z', '#c8f8ff', ' opacity=".35"');
    o += k.P('M20,4L8,-4L0,8L10,22Z', '#1a4a7a', ' opacity=".3"');
    o += k.S('M0,-46L-8,-4L0,8L8,-4ZM-8,-4L-20,4M8,-4L20,4M0,8L-10,22M0,8L10,22', '#e8ffff', 0.7, ' opacity=".7"');
    // the still sea within: a flat horizon and a small moon
    o += k.S('M-14,12H14M-10,16H10', '#e8ffff', 1, ' opacity=".8"');
    o += k.C(4, 4, 2.4, '#fffbe0', ' opacity=".9"');
    // claws over the tear
    for (const [x, cx] of [
      [-16, -12],
      [16, 12],
    ] as const) {
      o += k.P(`M${cx * 0.3},24C${cx},22 ${x},16 ${x},10C${x + Math.sign(x) * 2},16 ${cx + Math.sign(x) * 2},24 ${cx * 0.5},28Z`, k.mat('silver', 0, 0, 1, 1), k.inked(1));
    }
    o += k.P('M-3,26C-2,20 2,20 3,26Z', k.mat('silver', 0, 0, 1, 1), k.inked(0.8));
    o += k.rim('M-18,-2C-16,-16 -8,-30 -2,-40', 1.4);
    o += k.C(-8, -18, 1.6, '#ffffff');
    return o;
  },
};
