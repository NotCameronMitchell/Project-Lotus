/** Call of the Mountain Path (rite): a steep crag with a stair path winding up it to a lit lantern waiting at the top. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'st_call_of_the_mountain_path',
  version: 2, // R2-ART-01: marks its main read, which the scene keeps clear of the cost pips
  scale: 1.35,
  top: -46,
  floats: true,
  head: [[-8, -48, 12, -26]],
  draw(k) {
    let o = '';
    // the crag
    const crag = 'M-42,42C-34,30 -28,12 -20,4C-16,-8 -10,-20 -6,-30L2,-34L10,-30C14,-18 20,-6 26,4C32,16 38,30 42,42Z';
    o += k.P(crag, k.mat('stone', 0.1, 0, 0.9, 1), k.inked(1.7));
    o += k.coreShadow('M10,-30C14,-18 20,-6 26,4C32,16 38,30 42,42H22C22,28 16,10 10,-30Z', 0.26);
    // ledges and cracks
    o += k.S('M-30,24L-20,22M22,14L30,16M-18,0L-10,2M-26,36L-14,34M18,32L28,34', k.ink, 1, ' opacity=".45"');
    // pine tufts on the slopes
    const pine = (x: number, y: number, s: number) => k.P(`M${x},${y - 8 * s}L${x + 5 * s},${y}H${x - 5 * s}Z`, k.tones('#3f7a44'), k.inked(0.9));
    o += pine(-28, 30, 1) + pine(-34, 38, 0.8) + pine(30, 26, 0.9) + pine(24, 38, 1.1) + pine(-16, 12, 0.7);
    // the stair path winding up
    const path = 'M-4,42L12,30L-10,18L8,6L-6,-8L4,-22';
    o += k.S(path, k.ink, 4.4) + k.S(path, '#efe2c4', 3);
    o += k.S('M-1,40l2,1.4M6,34l2,1.4M3,26l-2,1.4M-4,22l-2,1.4M0,12l2,1.4M2,2l-2,1.4M-2,-4l-2,1.4M0,-16l2,1.4', '#9a8a70', 0.9);
    // the lantern waiting at the top
    o += k.glowDisc(2, -40, 9, '#ffc860', 0.55, 2.6);
    o += k.S('M2,-34V-38', k.ink, 1.2);
    o += k.P('M-2,-44H6L7,-40H-3Z', k.mat('wood', 0, 0, 1, 1), k.inked(0.9));
    o += k.P('M-1.6,-40H5.6V-35H-1.6Z', k.rg([[0, '#fffbe0'], [0.6, '#ffd060'], [1, '#e08a2a']]), k.inked(0.8));
    o += k.rim('M-40,40C-32,28 -26,12 -18,2C-14,-10 -9,-22 -5,-30', 1.4);
    return o;
  },
};
