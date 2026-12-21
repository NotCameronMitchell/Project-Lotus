/** Gnawed Memory (rite): a hanging scroll of misty brushed peaks with a ragged bite taken out of its edge, through the tallest summit; the pale moth flutters off, crumbs of gold light falling. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ec_sh_gnawed_memory',
  version: 2, // R2-ART-05: a brushed ink landscape with a ragged bite, not a framed sun-and-hills icon
  scale: 1.35,
  top: -46,
  floats: true,
  // the bite and the moth leaving with it (R2-ART-01)
  head: [
    [-46, -42, -2, 10],
  ],
  draw(k) {
    let o = '';
    // the paper, hanging: its left edge gnawed into a deep ragged bite of small tooth marks
    const sheet =
      'M-16,-40H22V30H-16V6C-13,5 -12,3 -10,2C-7,1 -5,-1 -5,-4C-3,-6 -2,-9 -4,-11C-2,-13 -3,-16 -6,-17C-7,-20 -10,-21 -12,-22C-13,-24 -15,-25 -16,-25Z';
    o += k.P(sheet, k.lg([[0, '#fffaf0'], [0.6, '#f0e4c8'], [1, '#cdb88e']], 0, 0, 1, 1), k.inked(1.4));
    // the painting: brushed peaks in grey wash, mist between them, a near ridge, no keylines
    o += k.P('M22,-14C18,-18 14,-24 10,-22C6,-18 2,-10 -2,-6C2,-4 8,-2 22,0Z', '#9aa4aa', ' opacity=".55"');
    o += k.P('M-5,-4C-4,-8 -3,-10 -4,-11C-2,-13 -3,-16 -6,-17C-4,-24 -1,-30 2,-28C6,-24 8,-12 12,-4C16,4 20,8 22,10V22C10,20 -4,22 -10,18C-10,10 -8,4 -5,-4Z', k.lg([[0, '#5a6670'], [0.6, '#7a868c'], [1, '#c8ccc4']], 0, 0, 0.4, 1), ' opacity=".9"');
    o += k.S('M2,-28C4,-20 6,-10 4,0M-2,-12C-2,-4 0,4 -2,12', '#3a444c', 1.1, ' opacity=".6"');
    o += k.P('M-16,8C-6,4 8,6 22,4V14C8,16 -6,14 -16,16Z', '#ffffff', ' opacity=".75"');
    o += k.P('M-16,22C-8,16 4,18 22,16V30H-16Z', '#8a969a', ' opacity=".45"');
    o += k.P('M4,30C8,24 12,20 16,21C18,22 20,24 22,26V30Z', '#4a5660', ' opacity=".7"');
    // the rods top and bottom, dark wood with bronze ends, and the cord it hangs by
    o += k.S('M-14,-42L3,-49L20,-42', k.ink, 1.2);
    o += k.P('M-18,-44H24V-40H-18Z', k.mat('wood', 0, 0, 0, 1), k.inked(1.2));
    o += k.P('M-20,30H26V34H-20Z', k.mat('wood', 0, 0, 0, 1), k.inked(1.2));
    o += k.C(-21, 32, 2.6, k.mat('bronze', 0, 0, 1, 1), k.inked(0.9)) + k.C(27, 32, 2.6, k.mat('bronze', 0, 0, 1, 1), k.inked(0.9));
    o += k.coreShadow('M22,-40V30H16C18,10 18,-20 16,-40Z', 0.16);
    // the gnawed edge still glowing gold, and crumbs of gold light falling (the accent)
    o += k.S('M-16,6C-13,5 -12,3 -10,2C-7,1 -5,-1 -5,-4C-3,-6 -2,-9 -4,-11C-2,-13 -3,-16 -6,-17C-7,-20 -10,-21 -12,-22C-13,-24 -15,-25 -16,-25', '#ffc83a', 1.2, ' opacity=".9"');
    o += k.C(-18, 10, 1.6, '#ffd04a', k.inked(0.5)) + k.C(-23, 17, 1.2, '#ffe08a') + k.C(-19, 23, 1, '#ffd04a') + k.C(-26, 27, 1.1, '#ffe08a') + k.C(-22, 34, 0.8, '#fff2b0');
    // the moth fluttering off up and to the left, pale
    let moth = '';
    const wing = k.lg([[0, '#ffffff'], [0.6, '#e4dcf0'], [1, '#a89cc0']], 0, 0, 1, 1);
    moth += k.P('M0,0C-10,-14 -22,-12 -20,-2C-18,4 -8,4 0,2Z', wing, k.inked(1.1));
    moth += k.P('M0,2C-8,6 -14,14 -8,16C-2,16 0,8 0,2Z', wing, k.inked(1));
    moth += k.P('M0,0C10,-14 22,-12 20,-2C18,4 8,4 0,2Z', wing, k.inked(1.1));
    moth += k.P('M0,2C8,6 14,14 8,16C2,16 0,8 0,2Z', wing, k.inked(1));
    moth += k.C(-12, -4, 2.2, '#b8a8d8', ' opacity=".8"') + k.C(12, -4, 2.2, '#b8a8d8', ' opacity=".8"');
    moth += k.E(0, 4, 2.6, 8, k.tones('#c8bcd8'), k.inked(1));
    moth += k.S('M-1,-3C-4,-10 -8,-12 -10,-12M1,-3C4,-10 8,-12 10,-12', k.ink, 0.9);
    moth += k.C(0, -4, 1.8, '#ffd04a', k.inked(0.6));
    o += k.g('translate(-28 -28) rotate(-24) scale(.8)', moth);
    o += k.rim('M-14,-38H20', 1.1, 0.6);
    return o;
  },
};
