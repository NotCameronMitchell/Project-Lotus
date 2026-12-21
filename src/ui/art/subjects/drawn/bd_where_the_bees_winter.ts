/** Where the Bees Winter (Bloom Spur): a sleepy hollow-log spirit with snow on its brow, humming, bees drifting from its knot-hole mouth. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'bd_where_the_bees_winter',
  version: 1,
  scale: 1.05,
  top: -40,
  draw(k) {
    let o = '';
    const bark = k.lg([[0, '#b8845a'], [0.5, '#7a4a2a'], [1, '#3a1e10']], 0.1, 0, 0.9, 1);
    // the log body, upright, roots at the base
    o += k.P('M-28,44C-30,30 -30,-10 -26,-28C-14,-34 14,-34 26,-28C30,-10 30,30 28,44Z', bark, k.inked());
    o += k.S('M-34,44C-30,40 -28,36 -27,30M34,44C30,40 28,36 27,30M-4,44C-4,40 -2,38 0,36', '#4a2a14', 2.2);
    // the cut top: rings, and a cap of snow
    o += k.E(0, -29, 26, 7, k.lg([[0, '#f0d0a0'], [1, '#c09060']]), k.inked(1.3));
    o += k.E(0, -29, 17, 4.4, 'none', ' stroke="#a87a4a" stroke-width=".8"') + k.E(0, -29, 8, 2.2, 'none', ' stroke="#a87a4a" stroke-width=".8"');
    o += k.P('M-26,-30C-20,-38 -8,-40 2,-38C12,-40 22,-36 26,-30C20,-28 14,-31 8,-28C2,-31 -6,-28 -12,-31C-18,-28 -22,-30 -26,-30Z', '#ffffff', k.inked(1));
    // bark furrows
    o += k.S('M-20,-18C-22,0 -20,20 -22,38M18,-16C20,4 18,22 20,38M-8,24C-10,30 -8,36 -10,42', '#3a1e10', 1.1, ' opacity=".55"');
    // moss
    o += k.P('M-28,20C-22,16 -16,20 -14,26C-20,24 -26,26 -29,30Z', k.mat('leaf', 0, 0, 1, 1), k.inked(0.8));
    // sleepy face: closed eyes, a round knot-hole mouth that hums
    o += k.S('M-14,-10q4,3 8,0M6,-10q4,3 8,0', k.ink, 1.4);
    o += k.C(-12, -4, 2.4, '#ff8a6a', ' opacity=".35"') + k.C(12, -4, 2.4, '#ff8a6a', ' opacity=".35"');
    o += k.E(0, 6, 6, 7, '#1e0e06', k.inked(1.2));
    o += k.E(0, 7, 3.6, 4.2, k.rg([[0, '#ffd060', 0.9], [1, '#ff9a20', 0]]));
    // bees drifting out on a hum line
    o += k.S('M4,4C12,-2 20,2 26,-6C30,-12 36,-10 40,-16', '#ffe08a', 0.9, ' stroke-dasharray="1.6 2" opacity=".9"');
    for (const [x, y] of [
      [16, -1],
      [30, -10],
      [40, -18],
    ] as const) {
      o += k.E(x - 1, y - 2.4, 2.2, 1.6, '#ffffff', ' opacity=".85"' + k.inked(0.4));
      o += k.E(x, y, 2.8, 2, '#ffc020', k.inked(0.6));
      o += k.S(`M${x - 0.6},${y - 1.8}v3.6M${x + 1},${y - 1.6}v3.2`, '#3a2010', 0.7);
    }
    o += k.coreShadow('M16,-26C24,-10 26,20 24,44H14C18,20 18,-6 16,-26Z', 0.25);
    o += k.rim('M-26,-24C-28,-8 -28,14 -27,30', 1.3);
    return o;
  },
};
