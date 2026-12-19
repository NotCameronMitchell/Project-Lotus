/** Moonless Errand (rite): an old scroll map half unrolled, a red path winding over hills to a glowing end, under the dark ring of a new moon. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ec_sh_moonless_errand',
  version: 2, // R2-ART-01: marks its main read, which the scene keeps clear of the cost pips
  scale: 1.4,
  top: -46,
  floats: true,
  head: [[-34, -18, 32, 36], [-30, -42, -10, -22]],
  draw(k) {
    let o = '';
    // the new moon: no light of its own, only a thin rim
    o += k.C(-20, -32, 10, k.rg([[0, '#6a6890'], [1, '#4a4870']], 0.35, 0.35, 0.7), k.inked(1));
    o += k.P('M-29,-36C-28,-42 -22,-44 -18,-43C-24,-40 -27,-36 -28,-30Z', '#f4f0ff', ' opacity=".9"');
    o += k.C(-4, -40, 1.1, '#ffffff') + k.C(-36, -22, 1, '#ffffff');
    // the map paper, tilted, unrolled from the right-hand roll
    const paper = k.lg([[0, '#fffaf0'], [0.6, '#f0dcb4'], [1, '#c8a878']], 0, 0, 1, 1);
    o += k.P('M-34,-12L22,-18L26,30L-30,36Z', paper, k.inked(1.4));
    o += k.S('M-34,-12L-30,36', '#b89868', 1, ' opacity=".7"');
    // hills, trees and water drawn on it
    o += k.P('M-26,6L-20,-4L-14,6ZM-18,8L-12,0L-6,8Z', k.tones('#8a9a78'), k.inked(0.8));
    o += k.P('M8,20L14,10L20,20Z', k.tones('#8a9a78'), k.inked(0.8));
    o += k.C(-8, 26, 2, '#5a8a5a') + k.C(-4, 28, 1.6, '#5a8a5a') + k.C(2, 0, 1.8, '#5a8a5a') + k.C(6, -2, 1.4, '#5a8a5a');
    o += k.P('M-26,22C-20,20 -16,24 -20,28C-24,30 -28,26 -26,22Z', k.tones('#7ab0c8'), k.inked(0.7));
    // the red path, winding (the accent), to the glowing end
    o += k.S('M-22,30C-12,24 -16,14 -6,12C4,10 0,2 8,-2C14,-6 10,-10 14,-12', '#c8302a', 1.6, ' stroke-dasharray="2.6 2"');
    o += k.C(14, -12, 5, k.rg([[0, '#fff6c0', 0.95], [0.5, '#ffd060', 0.5], [1, '#ffd060', 0]]));
    o += k.C(14, -12, 1.8, '#fff2a0', k.inked(0.6));
    // the roll on the right
    o += k.P('M20,-22C24,-24 28,-22 28,-18L32,30C32,34 26,36 24,32L20,-18C20,-20 20,-21 20,-22Z', k.mat('bone', 0, 0, 1, 0), k.inked(1.3));
    o += k.E(24, -20, 4, 3, '#d8c8a0', k.inked(0.9));
    o += k.S('M23,-8L27,22', '#8a5a3a', 1.4);
    o += k.rim('M-33,-10L-29,34', 1.2, 0.6);
    return o;
  },
};
