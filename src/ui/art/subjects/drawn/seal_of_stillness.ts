/** Seal of Stillness (rite): a large red seal mark with a tortoise cut into it, roots taking hold at its foot, and the small jade seal just lifted off it. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'seal_of_stillness',
  version: 2, // R2-ART-05: the red mark is the picture, large and plain; the boxy stone block is gone
  scale: 1.3,
  top: -46,
  floats: true,
  // the red mark and the lifted seal (R2-ART-01)
  head: [
    [-23, -6, 23, 38],
    [-12, -46, 12, -14],
  ],
  draw(k) {
    let o = '';
    // the mark: a rounded square of red ink, its edge a little broken where the ink ran thin (the accent)
    const mark = 'M-17,-6H17C21,-6 23,-4 23,0V12L22,14L23,17V32C23,36 21,38 17,38H-4L-6,37L-8,38H-17C-21,38 -23,36 -23,32V4L-22,1L-23,-1C-23,-4 -21,-6 -17,-6Z';
    o += k.P(mark, k.lg([[0, '#ff6a50'], [0.5, '#e0342a'], [1, '#b01c18']], 0.1, 0, 0.9, 1), k.inked(1.5));
    // the cut border, left in paper colour
    const paper = '#ffe8d8';
    o += k.P('M-15,-1H15C17,-1 18,0 18,2V30C18,32 17,33 15,33H-15C-17,33 -18,32 -18,30V2C-18,0 -17,-1 -15,-1Z', 'none', ` stroke="${paper}" stroke-width="1.6" stroke-linejoin="round"`);
    // the tortoise cut into it, seen from above: head, four feet, tail and a shell of six plates
    o += k.E(0, 3.6, 2.6, 3, paper);
    o += k.E(-9, 9, 3, 2.2, paper, ' transform="rotate(-35 -9 9)"') + k.E(9, 9, 3, 2.2, paper, ' transform="rotate(35 9 9)"');
    o += k.E(-9, 25, 3, 2.2, paper, ' transform="rotate(35 -9 25)"') + k.E(9, 25, 3, 2.2, paper, ' transform="rotate(-35 9 25)"');
    o += k.P('M-1.4,28L0,31.5L1.4,28Z', paper);
    o += k.E(0, 17, 9, 10.5, paper);
    o += k.S('M0,10.6L-4.6,13.6V20.4L0,23.4L4.6,20.4V13.6ZM0,6.6V10.6M-4.6,13.6L-8.4,11.4M4.6,13.6L8.4,11.4M-4.6,20.4L-8.4,22.6M4.6,20.4L8.4,22.6M0,23.4V27.4', '#d02a22', 1.3);
    // a few specks where the ink missed the paper
    o += k.C(-14, 20, 0.9, paper, ' opacity=".8"') + k.C(13, 5, 0.7, paper, ' opacity=".8"') + k.C(-6, 31, 0.6, paper, ' opacity=".8"');
    o += k.coreShadow('M23,0V32C23,36 21,38 17,38H12C17,36 19,32 19,28V2C19,-2 21,-4 23,0Z', 0.18);
    o += k.rim('M-22,30V-1C-22,-4 -20,-5 -17,-5H12', 1.4);
    // roots taking hold at its foot (it gains Rooted)
    const roots =
      'M-18,38C-20,41 -24,41 -27,44M-22,40.6C-22,43 -21,45 -22,47M-10,38C-11,42 -14,44 -13,47M-3,38C-2,41 -4,44 -2,47' +
      'M5,38C6,41 4,43 6,46M12,38C14,41 17,41 19,44M16,40C16,43 18,45 17,47M20,38C23,40 26,40 28,42';
    o += k.S(roots, k.ink, 2) + k.S(roots, '#c8945a', 0.9);
    // the small jade seal just lifted off the mark, a tortoise on its back, red still on its face
    let seal = '';
    seal += k.P('M-9,-22C-9,-26 -6,-28 0,-28C6,-28 9,-26 9,-22V-15C9,-14 8,-13 7,-13H-7C-8,-13 -9,-14 -9,-15Z', k.mat('jade', 0.1, 0, 0.9, 1), k.inked(1.4));
    seal += k.P('M-8,-15.6H8V-14C8,-13.4 7.6,-13 7,-13H-7C-7.6,-13 -8,-13.4 -8,-14Z', '#d8302a');
    seal += k.P('M5,-31C8,-34 12,-33 12,-30C11,-28 8,-28 6,-29Z', k.tones('#5fbf98'), k.inked(0.9));
    seal += k.P('M-8,-28C-8,-36 -3,-40 1,-40C6,-40 9,-36 9,-28Z', k.mat('jade', 0.1, 0, 0.9, 1), k.inked(1.3));
    seal += k.S('M-4,-28L-3,-34L1,-37L5,-34L6,-28M-3,-34H5', '#1a5a44', 0.9, ' opacity=".7"');
    seal += k.coreShadow('M9,-22V-15C9,-14 8,-13 7,-13H4C6,-14 6,-16 6,-18V-24C6,-26 8,-26 9,-22Z', 0.25);
    seal += k.rim('M-8,-16V-23C-8,-26 -5,-27 -2,-27.5', 1.1);
    o += k.g('rotate(-10 0 -22)', seal);
    // two small lift marks either side
    o += k.S('M-16,-16C-18,-20 -18,-24 -16,-28M16,-16C18,-20 18,-24 16,-28', '#ffffff', 1.2, ' opacity=".75"');
    return o;
  },
};
