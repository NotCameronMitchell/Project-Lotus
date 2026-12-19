/** Trailfinder’s Call (rite): a little clay bird-whistle with a painted wing, its low note rolling out into the ferns. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ec_bl_trailfinders_call',
  version: 2, // R2-ART-01: marks its main read, which the scene keeps clear of the cost pips
  scale: 1.35,
  top: -40,
  floats: true,
  head: [[-30, -28, 32, 22]],
  draw(k) {
    let o = '';
    // fern fronds behind
    const frond = (x0: number, y0: number, x1: number, y1: number, n: number) => {
      let d = `M${x0},${y0}Q${(x0 + x1) / 2 - 6},${(y0 + y1) / 2} ${x1},${y1}`;
      for (let i = 1; i <= n; i++) {
        const t = i / (n + 1);
        const x = x0 + (x1 - x0) * t;
        const y = y0 + (y1 - y0) * t;
        d += `M${x},${y}l-6,${-3 + t * 2}M${x},${y}l6,${-3 + t * 2}`;
      }
      return k.S(d, '#2f6a32', 3) + k.S(d, '#7ac060', 1.6);
    };
    o += frond(-26, 42, -36, 6, 5) + frond(26, 44, 34, 4, 5);
    // the note rolling out of the mouthpiece (left) and the voice hole
    o += k.S('M-32,-6C-38,0 -38,10 -32,16M-38,-12C-46,-2 -46,12 -38,22', '#f4ffd8', 1.4, ' opacity=".85"');
    o += k.S('M22,-26C28,-30 34,-30 38,-26M20,-34C28,-40 38,-40 44,-34', '#f4ffd8', 1.2, ' opacity=".75"');
    // the clay bird: round body, short tail as the mouthpiece
    const clay = k.lg([[0, '#f6c098'], [0.5, '#c87a4a'], [1, '#7a3a22']], 0.1, 0, 0.9, 1);
    o += k.P('M-30,6L-16,0C-16,-14 -4,-22 8,-20C14,-30 26,-28 26,-18C26,-12 22,-10 20,-8C26,4 20,20 4,22C-8,24 -16,18 -18,10L-30,12Z', clay, k.inked(1.6));
    // the cream belly
    o += k.P('M-12,12C-6,20 8,22 16,12C10,16 -4,16 -12,12Z', '#f8e8c8', k.inked(0.9));
    // the painted wing (the accent)
    o += k.P('M-6,-4C2,-12 16,-8 18,2C10,10 -2,8 -8,2Z', k.lg([[0, '#8ae4d4'], [0.5, '#2a9a8a'], [1, '#17585a']], 0, 0, 1, 1), k.inked(1.1));
    o += k.S('M-2,0C4,-4 10,-2 14,2M0,4C6,2 10,4 14,6', '#d8fff4', 0.8, ' opacity=".8"');
    // finger holes, beak, eye
    o += k.C(4, 14, 1.6, '#4a2014') + k.C(10, 13, 1.6, '#4a2014');
    o += k.P('M25,-20L32,-18L25,-15Z', k.mat('gold', 0, 0, 1, 1), k.inked(0.9));
    o += k.dotEye(18, -20, 1.9);
    o += k.coreShadow('M16,-6C22,4 18,16 4,20C12,14 16,6 16,-6Z', 0.22);
    o += k.rim('M-15,-2C-14,-12 -4,-19 6,-19', 1.3);
    return o;
  },
};
