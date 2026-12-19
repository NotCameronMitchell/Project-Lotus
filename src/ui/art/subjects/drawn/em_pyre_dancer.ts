/** Pyre Dancer (Ember): a dancer on one foot, arms raised, two long ribbons of fire swirling around her as she turns. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'em_pyre_dancer',
  version: 1,
  scale: 1.15,
  top: -54,
  draw(k) {
    let o = '';
    const robe = k.lg([[0, '#ffd27a'], [0.45, '#ff7a3a'], [1, '#8a1a1a']], 0.15, 0, 0.85, 1);
    const ribbon = k.lg([[0, '#fff6c0'], [0.4, '#ffb040'], [1, '#d83a1a']], 0, 0, 1, 1);
    // the far ribbon, behind her
    o += k.S('M14,-36C34,-30 40,-6 24,6C10,16 28,30 40,32', k.ink, 5.4, ' opacity=".7"') + k.S('M14,-36C34,-30 40,-6 24,6C10,16 28,30 40,32', ribbon, 3.6);
    // the standing leg and the lifted one
    o += k.limb([[0, 16], [-2, 42]], 6, 5, k.tones(SKIN.warm));
    o += k.limb([[4, 16], [16, 24], [12, 32]], 6, 5, k.tones(SKIN.warm));
    // the skirt, spinning out
    o += k.P('M-8,-6C-14,4 -26,14 -30,22C-20,18 -12,26 -4,20C4,28 12,20 20,24C26,26 30,20 28,16C20,10 12,2 8,-6Z', robe, k.inked(1.5));
    o += k.S('M-24,19C-16,16 -10,22 -4,18C4,24 12,18 20,22', '#ffe9a8', 1, ' opacity=".8"');
    // the bodice
    o += k.P('M-8,-22C-10,-14 -8,-8 -8,-4H8C8,-8 10,-14 8,-22C2,-24 -2,-24 -8,-22Z', k.tones('#b8322a'), k.inked(1.4));
    o += k.P('M-9,-6H9V-2H-9Z', '#f0c860', k.inked(0.8));
    // arms raised, each trailing a ribbon
    o += k.limb([[-6, -20], [-16, -30], [-18, -44]], 5, 4, k.tones(SKIN.warm), SKIN.warm, 2.6);
    o += k.limb([[6, -20], [12, -32], [14, -38]], 5, 4, k.tones(SKIN.warm), SKIN.warm, 2.6);
    o += k.S('M-18,-44C-34,-46 -44,-30 -36,-16C-30,-6 -42,6 -46,14', k.ink, 5.4, ' opacity=".7"') + k.S('M-18,-44C-34,-46 -44,-30 -36,-16C-30,-6 -42,6 -46,14', ribbon, 3.6);
    o += k.flame(-46, 18, 9, 4) + k.flame(40, 36, 9, 4);
    // the head, turned up, hair in a bun with a red flower
    o += k.head(-2, -30, 7.5, SKIN.warm, { eyes: 'closed', mouth: 'smile' });
    o += k.P('M-9.6,-32C-10,-40 6,-40 5.6,-32C2,-36 -6,-36 -9.6,-32Z', '#2a1418', k.inked(0.9));
    o += k.C(4, -38, 4, '#2a1418', k.inked(0.9));
    o += k.C(7, -36, 2.4, '#e0402a', k.inked(0.6)) + k.C(7, -36, 0.9, '#ffe08a');
    o += k.rim('M-28,20C-24,12 -14,4 -9,-4', 1.2);
    return o;
  },
};
