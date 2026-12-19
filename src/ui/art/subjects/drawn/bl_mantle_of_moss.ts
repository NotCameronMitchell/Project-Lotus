/** Mantle of Moss (rite): a hooded cloak grown of moss and fern, fastened with a wooden toggle, small white flowers in its folds. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'bl_mantle_of_moss',
  version: 2, // R2-ART-01: marks its main read, which the scene keeps clear of the cost pips
  scale: 1.35,
  top: -46,
  floats: true,
  head: [[-16, -47, 16, -20]],
  draw(k) {
    let o = '';
    const moss = k.lg([[0, '#b8e88a'], [0.5, '#5fa64a'], [1, '#2f6a32']], 0.1, 0, 0.9, 1);
    // the inside of the cloak, deeper green (not black: STYLE rule 8)
    o += k.P('M-8,-22C-12,0 -12,24 -8,40H10C12,24 12,0 8,-22Z', k.lg([[0, '#3a7a3c'], [1, '#2a5a30']], 0, 0, 0, 1), k.inked(1.2));
    // the cloak, falling from the shoulders to a ragged hem of hanging moss
    o += k.P(
      'M-8,-24C-18,-22 -26,-16 -28,-6C-32,10 -34,28 -36,40L-30,37L-25,42L-19,38L-13,42L-8,38L-6,-10C-6,-16 -7,-20 -8,-24Z' +
        'M8,-24C18,-22 26,-16 28,-6C32,10 34,28 36,40L30,37L25,42L19,38L13,42L8,38L6,-10C6,-16 7,-20 8,-24Z',
      moss,
      k.inked(1.6),
    );
    o += k.coreShadow('M14,-18C24,-12 30,10 34,38L28,37C26,16 22,-4 14,-18Z', 0.22);
    // the hood
    o += k.P('M-14,-24C-16,-38 -6,-46 2,-46C10,-46 18,-38 14,-24C8,-28 -8,-28 -14,-24Z', moss, k.inked(1.5));
    o += k.P('M-9,-26C-8,-36 8,-36 9,-26C4,-28 -4,-28 -9,-26Z', '#2e6232', k.inked(1));
    // moss tufts and fern fronds
    o += k.S('M-26,0q2,-2 4,0t4,0M-30,18q2,-2 4,0t4,0M22,4q2,-2 4,0t4,0M24,22q2,-2 4,0t4,0M-4,-40q2,-2 4,0t4,0', '#d8f8a8', 1, ' opacity=".8"');
    o += k.leaf(-22, 30, -30, 12, 3.4, k.tones('#4f9a4a'));
    o += k.leaf(24, 28, 31, 10, 3.4, k.tones('#4f9a4a'));
    // the toggle at the neck
    o += k.S('M-7,-20H7', '#6a4a2a', 1.4);
    o += k.P('M-5,-22H5V-18H-5Z', k.mat('wood', 0, 0, 1, 1), k.inked(0.9));
    // small white flowers (the accent: one pink heart among them)
    const flower = (x: number, y: number, c = '#ffffff') => k.C(x - 1.6, y, 1.5, c) + k.C(x + 1.6, y, 1.5, c) + k.C(x, y - 1.6, 1.5, c) + k.C(x, y + 1.6, 1.5, c) + k.C(x, y, 1, '#ffd84a');
    o += flower(-20, -8) + flower(-26, 26) + flower(20, 14) + flower(12, -16, '#ffb8d8') + flower(28, 32);
    o += k.rim('M-27,-6C-31,10 -33,26 -35,38', 1.4);
    o += k.rim('M-14,-26C-15,-38 -6,-44 1,-45', 1.2);
    return o;
  },
};
