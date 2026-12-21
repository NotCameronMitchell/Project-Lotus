/** Moonsinger of the Deep (Tide, mythic): a silver dolphin arched in song, a crescent on its brow, its song in rings. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'pr_moonsinger_of_the_deep',
  version: 2,
  scale: 1.22,
  top: -42,
  /** the head: the front of the body, from snout to brow; it stays clear of the md cost pips (P9-ART-02) */
  head: [[-50, -28, -18, 5]],
  floats: true,
  draw(k) {
    let o = '';
    // the song: rings spreading from the mouth
    o += k.S('M-54,-10q-5,7 0,14M-60,-14q-8,11 0,22M-66,-18q-10,15 0,30', '#e8fbff', 1.4, ' opacity=".8"');
    for (const [x, y, r] of [
      [-50, -22, 1.6],
      [-58, 6, 1.2],
      [-44, -28, 1],
    ] as const)
      o += k.C(x, y, r, '#ffffff', k.inked(0.4));
    // fins behind
    o += k.P('M-2,-27C2,-37 8,-41 13,-41C10,-35 10,-29 12,-24Z', k.lg([[0, '#b8d8f8'], [1, '#2a4a7a']]), k.inked(1.2));
    // body, arched, facing left
    const body =
      'M-48,1C-46,-6 -41,-12 -33,-15C-21,-26 1,-30 18,-22C28,-17 34,-10 38,-3L47,-11C48,-4 45,2 41,5L48,14C42,15 37,12 33,7C24,0 14,-2 2,-1C-12,1 -24,4 -35,5C-41,5 -46,4 -48,1Z';
    o += k.P(body, k.lg([[0, '#f0f8ff'], [0.45, '#86b4e0'], [1, '#2a4a7a']], 0.3, 0, 0.6, 1), k.inked());
    // pale belly
    o += k.P('M-44,2C-34,2 -18,-2 0,-3C12,-3 22,-1 30,4C20,1 8,1 -4,2C-18,4 -32,6 -44,2Z', '#f4fbff', ' opacity=".85"');
    // flipper
    o += k.P('M-18,2C-20,10 -16,16 -9,19C-11,12 -9,6 -7,1Z', k.lg([[0, '#a8c8f0'], [1, '#2a4a7a']]), k.inked(1.1));
    // the crescent on the brow
    o += k.P('M-26,-21A5,5 0 1,0 -20,-13A3.6,3.6 0 1,1 -26,-21Z', '#fff6c8', k.inked(0.6));
    o += k.C(-23, -17, 6, '#fff6c8', ' opacity=".25"');
    // eye closed in song, mouth open
    o += k.S('M-35,-9q2.4,2 4.8,0', k.ink, 1.1);
    o += k.S('M-48,1L-40,1.5', k.ink, 1);
    o += k.C(-31, -4, 1.8, '#ff9ab0', ' opacity=".4"');
    // core shadow and rim
    o += k.coreShadow('M10,-4C20,-4 28,0 33,7C26,6 18,3 10,2Z', 0.3);
    o += k.rim('M-44,-6C-40,-12 -34,-14 -30,-16C-20,-24 -4,-28 10,-26', 1.4);
    return o;
  },
};
