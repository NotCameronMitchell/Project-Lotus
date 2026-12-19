/** Gnawed Memory (rite): a half-unrolled scroll with a bite taken out of its painted golden sun, and the pale moth that ate it, crumbs of light falling. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ec_sh_gnawed_memory',
  version: 1,
  scale: 1.4,
  top: -44,
  floats: true,
  draw(k) {
    let o = '';
    const paper = k.lg([[0, '#fffaf0'], [0.6, '#efe2c4'], [1, '#c8b48a']], 0, 0, 1, 1);
    // the paper, unrolled to the right, its far edge gnawed into scallops
    const sheet = 'M-26,-14L26,-22C29,-18 25,-14 28,-10C31,-6 26,-2 29,2C32,6 27,10 30,14L-22,24Z';
    o += k.P(sheet, paper, k.inked(1.4));
    o += k.coreShadow('M-22,24L30,14C27,16 20,18 -18,22Z', 0.18);
    // the painting on it: hills and a golden sun with a bite out of it (the accent)
    o += k.P('M-14,14C-8,4 -2,2 4,8C8,2 14,0 20,6L22,12L-16,18Z', k.tones('#8ab0a0'), k.inked(0.8) + ' opacity=".9"');
    o += k.P('M6,-12A8,8 0 1 0 14,-2C10,-2 10,-6 12,-8C9,-9 9,-12 6,-12Z', k.rg([[0, '#fff6c0'], [0.6, '#ffd04a'], [1, '#e8902a']], 0.4, 0.4, 0.7), k.inked(1));
    // the rolled end on the left
    o += k.P('M-30,-18C-34,-18 -36,-14 -34,-10L-26,28C-24,32 -18,30 -18,26L-24,-14C-24,-18 -27,-18 -30,-18Z', k.mat('bone', 0, 0, 1, 0), k.inked(1.4));
    o += k.E(-29, -14, 3.6, 4.2, '#d8c8a0', k.inked(1));
    o += k.S('M-27,-6L-22,22', '#a8322a', 1.6);
    // crumbs of light falling from the bite
    o += k.C(16, 22, 1.4, '#ffe08a') + k.C(22, 30, 1.1, '#ffd04a') + k.C(12, 32, 0.9, '#fff2b0') + k.C(26, 38, 1, '#ffe08a');
    // the moth at the bite, pale
    let moth = '';
    const wing = k.lg([[0, '#ffffff'], [0.6, '#e4dcf0'], [1, '#a89cc0']], 0, 0, 1, 1);
    moth += k.P('M0,0C-10,-14 -22,-12 -20,-2C-18,4 -8,4 0,2Z', wing, k.inked(1.1));
    moth += k.P('M0,2C-8,6 -14,14 -8,16C-2,16 0,8 0,2Z', wing, k.inked(1));
    moth += k.P('M0,0C10,-14 22,-12 20,-2C18,4 8,4 0,2Z', wing, k.inked(1.1));
    moth += k.P('M0,2C8,6 14,14 8,16C2,16 0,8 0,2Z', wing, k.inked(1));
    moth += k.C(-12, -4, 2.2, '#b8a8d8', ' opacity=".8"') + k.C(12, -4, 2.2, '#b8a8d8', ' opacity=".8"');
    moth += k.E(0, 4, 2.6, 8, k.tones('#c8bcd8'), k.inked(1));
    moth += k.S('M-1,-3C-4,-10 -8,-12 -10,-12M1,-3C4,-10 8,-12 10,-12', k.ink, 0.9);
    o += k.g('translate(24 -26) rotate(-12) scale(.9)', moth);
    o += k.rim('M-24,-12L24,-20', 1.1, 0.7);
    return o;
  },
};
