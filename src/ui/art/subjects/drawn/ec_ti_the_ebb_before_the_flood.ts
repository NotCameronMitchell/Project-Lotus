/** The Ebb Before the Flood (Tide, mythic rite): a crescent moon drawing a great wave back toward it on a silver thread. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ec_ti_the_ebb_before_the_flood',
  version: 1,
  scale: 1.2,
  top: -46,
  floats: true,
  draw(k) {
    let o = '';
    // the crescent, upper left
    o += k.C(-20, -28, 20, k.rg([[0, '#fff8e0', 0.6], [1, '#fff8e0', 0]]));
    o += k.P('M-14,-44a17,17 0 1,0 0,32a12,16 0 1,1 0,-32z', k.lg([[0, '#ffffff'], [1, '#d8e0ff']], 0, 0, 1, 1), k.inked(1.4));
    // the silver thread from the moon to the wave's crest
    o += k.S('M-12,-20C0,-18 10,-12 16,-4', '#e8f0ff', 1.2, ' stroke-dasharray="2 2"');
    // the wave, drawn back and up, curling toward the moon
    const wave = 'M-38,36C-30,22 -12,14 4,12C14,10 22,4 22,-4C22,-10 16,-12 12,-8C18,-16 30,-14 32,-2C34,14 26,30 38,36Z';
    o += k.P(wave, k.lg([[0, '#e8ffff'], [0.4, '#8ff0ff'], [1, '#1a5a8a']], 0, 0, 1, 1), k.inked(1.6));
    o += k.S('M-30,30C-20,22 -6,18 6,17C18,16 28,10 28,0M-20,34C-10,28 4,26 14,25', '#e8ffff', 1.1, ' opacity=".8"');
    // foam on the crest
    o += k.C(14, -10, 2.4, '#ffffff', k.inked(0.6)) + k.C(19, -12, 2, '#ffffff', k.inked(0.6)) + k.C(24, -10, 1.6, '#ffffff', k.inked(0.6));
    // the bared sand left by the ebb
    o += k.P('M-40,40C-20,36 20,36 40,40V44H-40Z', k.lg([[0, '#f0dcb0'], [1, '#b89a68']], 0, 0, 0, 1), k.inked(1.2));
    o += k.C(-20, 41, 1.6, '#f38ab4') + k.C(10, 42, 1.3, '#ffffff');
    o += k.rim('M-36,32C-28,20 -12,14 2,12', 1.2);
    return o;
  },
};
