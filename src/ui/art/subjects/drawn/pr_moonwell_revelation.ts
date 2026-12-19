/** Moonwell Revelation (mythic rite): an open book whose pages pour moonlight upward, a crescent waiting in the beam. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'pr_moonwell_revelation',
  version: 1,
  scale: 1.5,
  top: -46,
  floats: true,
  draw(k) {
    let o = '';
    // the beam of moonlight
    o += k.P('M-22,10L-14,-46H14L22,10Z', k.lg([[0, '#e8f0ff', 0.15], [1, '#ffffff', 0.85]], 0, 0, 0, 1));
    // the crescent in the beam
    o += k.P('M4,-42a12,12 0 1,0 0,24a9,12 0 1,1 0,-24z', k.lg([[0, '#ffffff'], [1, '#c8d0ff']], 0, 0, 1, 1), k.inked(1.1));
    // the book: cover, then two page blocks curving from the spine
    o += k.P('M-40,26L-38,12H38L40,26L2,32H-2Z', k.lg([[0, '#4a3a8a'], [1, '#1e1640']], 0, 0, 0, 1), k.inked(1.5));
    o += k.P('M0,28C-10,22 -24,20 -36,22L-34,6C-22,4 -10,6 0,12Z', k.lg([[0, '#fffaf0'], [1, '#d8ccb0']], 0, 0, 1, 1), k.inked(1.3));
    o += k.P('M0,28C10,22 24,20 36,22L34,6C22,4 10,6 0,12Z', k.lg([[0, '#f4ecd8'], [1, '#b8aa88']], 0, 0, 1, 1), k.inked(1.3));
    // lines of a hand-drawn chart (no letters): waves and dots
    o += k.S('M-28,12q3,-2 6,0t6,0t6,0M-28,17q3,-2 6,0t6,0M8,12q3,-2 6,0t6,0t6,0M8,17q3,-2 6,0t6,0', '#8a7a9a', 0.9, ' opacity=".8"');
    o += k.C(22, 17, 1.4, '#6a5aa0');
    o += k.S('M0,12V28', '#8a7a5a', 1);
    // the gold page ribbon
    o += k.P('M4,26L6,40L8,36L10,40L9,26Z', '#e0a030', k.inked(0.8));
    // motes rising
    o += k.C(-6, -6, 1.4, '#ffffff') + k.C(8, -12, 1.1, '#ffffff') + k.C(-2, -28, 1, '#ffffff');
    o += k.rim('M-39,13L-35,7C-22,5 -10,7 -1,12', 1.1);
    return o;
  },
};
