/** The Thousand-Year Crane (Stone, mythic): an old crane standing on one leg, with moss and a pine sprig grown on its back. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ec_st_thousand_year_crane',
  version: 2,
  scale: 1.14,
  top: -52,
  /** the head, crown and beak included; it stays clear of the md cost pips (P9-ART-02) */
  head: [[-32, -51, -6, -40]],
  draw(k) {
    let o = '';
    const white = k.lg([[0, '#ffffff'], [0.6, '#eef0f4'], [1, '#a8b0c0']], 0.2, 0, 0.8, 1);
    const black = k.lg([[0, '#4a4a5a'], [1, '#14141e']], 0, 0, 1, 1);
    // legs: one down, one tucked
    o += k.S('M6,14L4,30L5,44', '#3a3440', 2.6);
    o += k.S('M1,44h8M5,44l-4,-2', '#3a3440', 1.6);
    o += k.S('M12,14L16,22L8,26', '#3a3440', 2.4);
    // drooping black tail plumes
    o += k.P('M14,4C24,8 32,16 34,28C28,22 24,20 20,20C24,24 26,30 24,36C18,28 12,22 8,14Z', black, k.inked(1.3));
    // the body
    o += k.P('M-12,-8C-6,-16 10,-16 22,-8C30,-2 30,8 22,14C12,20 -2,18 -10,10C-16,4 -16,-2 -12,-8Z', white, k.inked());
    // wing feathers
    o += k.S('M0,-6C8,-6 16,-2 22,4M2,0C10,0 16,4 20,9M4,6C10,8 14,10 16,13', '#b8bccc', 1.1);
    // the neck in black, curving up to the head on the left
    o += k.P('M-10,-6C-14,-14 -18,-24 -16,-34C-15,-40 -12,-44 -8,-44C-8,-40 -10,-34 -10,-28C-10,-20 -4,-12 -2,-8Z', black, k.inked(1.3));
    // head: white with a red crown, a long beak
    o += k.E(-12, -45, 6, 5, white, k.inked(1.2));
    o += k.E(-11, -49, 3.2, 2, '#e02a2a', k.inked(0.6));
    o += k.P('M-17,-46L-32,-42L-17,-43Z', k.lg([[0, '#e8d8a0'], [1, '#8a7040']]), k.inked(0.9));
    o += k.C(-13.5, -46, 1.1, '#1a1a1a');
    o += k.C(-13.8, -46.4, 0.4, '#ffffff');
    // moss and a small pine on its back, its age
    o += k.P('M-4,-12C2,-16 12,-16 18,-10C14,-12 6,-12 -4,-10Z', k.mat('leaf', 0, 0, 1, 1), k.inked(0.8));
    o += k.S('M8,-14C8,-20 10,-24 12,-28', '#5a3a22', 1.6);
    for (const [x, y, w] of [
      [12, -28, 8],
      [10, -23, 10],
      [9, -18, 11],
    ] as const) {
      o += k.P(`M${x - w / 2},${y + 1}Q${x},${y - 4} ${x + w / 2},${y + 1}Q${x},${y - 1} ${x - w / 2},${y + 1}Z`, k.mat('jade', 0, 0, 1, 1), k.inked(0.7));
    }
    o += k.C(16, -12, 1, '#c8e8a0') + k.C(2, -13, 0.9, '#c8e8a0');
    o += k.coreShadow('M14,-8C24,-4 26,8 18,14C12,16 6,16 2,14C12,10 18,2 14,-8Z', 0.22);
    o += k.rim('M-14,-4C-12,-10 -6,-14 2,-15M-17,-40C-16,-44 -13,-48 -9,-49', 1.3);
    return o;
  },
};
