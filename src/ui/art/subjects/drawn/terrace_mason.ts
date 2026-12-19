/** Mason Two-Stones (Stone): a stocky mason in a headband and apron, a squared stone held up in each hand, a mallet at his belt. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'terrace_mason',
  version: 1,
  scale: 1.15,
  top: -48,
  draw(k) {
    let o = '';
    const coat = k.lg([[0, '#a8b0c0'], [0.5, '#5a6478'], [1, '#262c3a']], 0.15, 0, 0.85, 1);
    const block = (x: number, y: number, w: number, h: number) =>
      k.P(`M${x - w},${y - h}H${x + w}V${y + h}H${x - w}Z`, k.mat('stone', 0, 0, 1, 1), k.inked(1.4)) +
      k.P(`M${x - w},${y - h}L${x - w + 4},${y - h - 4}H${x + w + 4}L${x + w},${y - h}Z`, '#e8e2d8', k.inked(1)) +
      k.P(`M${x + w},${y - h}L${x + w + 4},${y - h - 4}V${y + h - 4}L${x + w},${y + h}Z`, '#7a726a', k.inked(1)) +
      k.S(`M${x - w + 3},${y}h${w}`, '#7a726a', 0.8);
    // legs and the short coat
    o += k.limb([[-8, 24], [-10, 42]], 9, 8, '#3a3446') + k.limb([[8, 24], [10, 42]], 9, 8, '#3a3446');
    o += k.E(-11, 43, 6, 2.4, '#5a4a3a', k.inked(1)) + k.E(11, 43, 6, 2.4, '#5a4a3a', k.inked(1));
    o += k.P('M-22,-14C-26,4 -22,24 -18,30H18C22,24 26,4 22,-14C10,-20 -10,-20 -22,-14Z', coat, k.inked(1.7));
    // the apron and the mallet
    o += k.P('M-12,0H12L14,30H-14Z', k.tones('#b89a70'), k.inked(1.2));
    o += k.P('M-22,4H22V9H-22Z', '#7a3424', k.inked(1));
    o += k.S('M16,8L22,26', k.ink, 3) + k.S('M16,8L22,26', '#c89058', 1.8);
    o += k.P('M17,24L27,20L30,27L20,31Z', k.mat('wood', 0, 0, 1, 1), k.inked(1));
    o += k.coreShadow('M14,-14C24,-8 24,14 18,30H12C18,14 18,-4 14,-14Z', 0.2);
    // arms up, a stone in each hand
    o += k.limb([[-18, -12], [-28, -18], [-30, -30]], 9, 7, coat, SKIN.tan, 4);
    o += k.limb([[18, -12], [28, -18], [30, -30]], 9, 7, coat, SKIN.tan, 4);
    o += block(-31, -38, 10, 7) + block(30, -38, 10, 7);
    // the head, a touch left, a white headband
    o += k.head(-3, -24, 9.5, SKIN.tan, { eyes: 'smile', mouth: 'grin' });
    o += k.P('M-12.6,-29C-6,-32 2,-32 6.6,-29L6,-26C0,-28 -6,-28 -12,-26Z', '#f2ecdc', k.inked(0.8));
    o += k.P('M6,-28l6,-3l-1,5Z', '#f2ecdc', k.inked(0.7));
    o += k.S('M-10,-15C-6,-12 0,-12 4,-15', '#3a2418', 1.4);
    o += k.rim('M-23,-10C-25,6 -22,22 -18,29', 1.3);
    return o;
  },
};
