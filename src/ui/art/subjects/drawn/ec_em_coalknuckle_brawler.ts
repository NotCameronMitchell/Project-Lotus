/** Coalknuckle Brawler (Ember): a stocky brawler with a broad grin, his fists wrapped in cloth and glowing like coals, raised in a guard. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'ec_em_coalknuckle_brawler',
  version: 1,
  scale: 1.15,
  top: -46,
  draw(k) {
    let o = '';
    const skin = SKIN.tan;
    const pants = k.lg([[0, '#6a5a4a'], [1, '#2a2018']], 0, 0, 1, 1);
    const coal = (x: number, y: number, r: number) =>
      k.C(x, y, r * 1.5, '#ff8a3a', ' opacity=".35"') +
      k.C(x, y, r, k.rg([[0, '#4a3a3a'], [0.7, '#1a1214'], [1, '#0a0608']], 0.4, 0.4, 0.6), k.inked(1.2)) +
      k.S(`M${x - r * 0.7},${y + r * 0.1}L${x - r * 0.1},${y - r * 0.05}L${x + r * 0.3},${y - r * 0.6}M${x - r * 0.1},${y - r * 0.05}L${x + r * 0.2},${y + r * 0.55}M${x + r * 0.2},${y + r * 0.15}L${x + r * 0.65},${y + r * 0.05}`, '#ffb04a', 1.1);
    // legs, planted wide
    o += k.P('M-18,12L-22,42H-8L-4,16ZM18,12L22,42H8L4,16Z', pants, k.inked(1.4));
    o += k.E(-15, 43, 8, 2.4, '#3a2418', k.inked(1)) + k.E(15, 43, 8, 2.4, '#3a2418', k.inked(1));
    // the broad bare torso and a sash
    o += k.P('M-20,-14C-24,-2 -20,10 -16,14H16C20,10 24,-2 20,-14C10,-20 -10,-20 -20,-14Z', k.tones(skin), k.inked(1.6));
    o += k.S('M-8,-8C-4,-6 4,-6 8,-8M0,-6V6', k.ink, 1, ' opacity=".5"');
    o += k.P('M-18,8H18L18,16H-18Z', '#c8322a', k.inked(1.1));
    o += k.P('M10,14l4,12l-5,-2l-3,4l-1,-12Z', '#c8322a', k.inked(0.9));
    o += k.coreShadow('M14,-14C22,-6 22,6 16,12H10C16,4 16,-6 14,-14Z', 0.22);
    // the arms up in a guard, fists of coal
    o += k.limb([[-18, -12], [-28, -2], [-22, -18]], 10, 8, k.tones(skin));
    o += k.limb([[18, -12], [28, -4], [20, -22]], 10, 8, k.tones(skin));
    o += k.S('M-26,-10l4,-4M-27,-6l5,-4M24,-12l-4,-4M26,-8l-5,-4', '#e8dcc0', 2.2);
    o += coal(-22, -22, 7) + coal(19, -26, 7);
    // the head between the fists, left of centre, a big grin
    o += k.head(-2, -26, 9, skin, { eyes: 'open', mouth: 'grin' });
    o += k.S('M-9,-31L-4,-29M5,-31L0,-29', k.ink, 1.3);
    o += k.P('M-11,-30C-12,-40 8,-42 8,-30C4,-36 -6,-36 -11,-30Z', '#1a1214', k.inked(0.9));
    o += k.rim('M-21,-10C-23,0 -20,8 -16,13', 1.3);
    return o;
  },
};

