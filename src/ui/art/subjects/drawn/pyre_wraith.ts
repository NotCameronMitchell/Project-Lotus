/** The Unsnuffed (Shade and Ember): a wraith of smoke and ash whose head is a candle flame that will not go out, its long smoky body streaming behind it. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'pyre_wraith',
  version: 1,
  scale: 1.15,
  top: -54,
  floats: true,
  draw(k) {
    let o = '';
    const smoke = k.lg([[0, '#8a7a9a'], [0.5, '#3a2e4a'], [1, '#100a18']], 0.15, 0, 0.85, 1);
    // the smoke trail, streaming off to the shade side
    o += k.P('M-10,-10C-18,6 -12,22 0,30C12,38 30,32 40,40C30,26 20,30 14,18C10,8 14,-4 10,-12Z', smoke, k.inked(1.5));
    o += k.S('M0,30C10,36 24,34 34,38M4,18C10,24 18,24 26,28', '#8a7a9a', 1, ' opacity=".6"');
    // the shoulders and grasping arms of ash
    o += k.P('M-18,-14C-14,-22 14,-22 18,-14C14,-8 -14,-8 -18,-14Z', smoke, k.inked(1.4));
    o += k.limb([[-14, -14], [-26, -6], [-34, -14]], 6, 3.4, smoke);
    o += k.S('M-34,-14l-4,-4M-34,-14l-5,0M-34,-14l-3,3', k.ink, 1.4);
    o += k.limb([[14, -14], [24, -4], [28, 4]], 6, 3.4, smoke);
    // the head: a wax stub with a flame that will not go out, eyes in the wax
    o += k.P('M-10,-18V-36C-10,-40 8,-40 8,-36V-18Z', k.lg([[0, '#fffaf0'], [0.6, '#e8dcc0'], [1, '#8a7a6a']], 0, 0, 1, 0), k.inked(1.4));
    o += k.P('M-10,-36C-10,-32 -8,-30 -8,-26C-6,-30 -6,-34 -4,-36Z', '#fffaf0', k.inked(0.7));
    o += k.E(-5, -28, 1.8, 2.4, '#ff6a2a', k.inked(0.6)) + k.E(3, -28, 1.8, 2.4, '#ff6a2a', k.inked(0.6));
    o += k.glowDisc(-1, -46, 12, '#ffb040', 0.55, 3);
    o += k.flame(-1, -38, 18, 8);
    o += k.S('M-1,-38V-41', '#2a1a14', 1.2);
    o += k.rim('M-17,-14C-16,-18 -12,-20 -8,-20', 1.2);
    return o;
  },
};
