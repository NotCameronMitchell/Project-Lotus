/** Madam Whirl (Tide): a sea-woman with long teal hair rising from a whirlpool, one hand raised and turning, spinning a new current into the air. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'whirlpool_adept',
  version: 1,
  scale: 1.15,
  top: -54,
  draw(k) {
    let o = '';
    const hair = k.lg([[0, '#8af0e0'], [0.5, '#2a9a9a'], [1, '#0e4a58']], 0.2, 0, 0.8, 1);
    const robe = k.lg([[0, '#b8f0ff'], [0.5, '#3a8ac8'], [1, '#14305a']], 0.15, 0, 0.85, 1);
    // the whirlpool she rises from
    o += k.E(0, 36, 40, 9, k.lg([[0, '#8ff0ff'], [1, '#1a5a8a']], 0, 0, 0, 1), k.inked(1.2));
    o += k.S('M-30,36C-26,30 22,29 28,35C24,41 -20,42 -22,37C-18,33 14,32 16,36C12,39 -8,39 -8,36', '#e8ffff', 1.3);
    // long hair falling behind
    o += k.P('M-14,-30C-24,-20 -22,0 -26,16C-20,12 -16,20 -10,14C-12,0 -8,-14 -6,-22Z', hair, k.inked(1.2));
    o += k.P('M8,-30C18,-18 16,4 20,22C14,18 10,24 6,18C8,4 4,-12 2,-22Z', hair, k.inked(1.2));
    // the body, rising out of the water
    o += k.P('M-12,34C-14,20 -14,2 -8,-10H8C14,2 14,20 12,34Z', robe, k.inked(1.6));
    o += k.S('M-10,10C-4,14 4,14 10,10M-11,22C-4,26 4,26 11,22', '#b8f0ff', 0.9, ' opacity=".7"');
    o += k.coreShadow('M6,-8C12,4 14,20 12,34H6C10,20 10,4 6,-8Z', 0.22);
    // the low arm, trailing in the water
    o += k.limb([[8, -6], [18, 6], [22, 20]], 5.4, 4.4, robe, SKIN.fair, 2.8);
    // the high arm, turning a current in the air
    o += k.limb([[-8, -6], [-20, -16], [-24, -32]], 5.4, 4.4, robe, SKIN.fair, 2.8);
    o += k.S('M-24,-36C-34,-36 -38,-46 -30,-50C-22,-54 -14,-46 -20,-40C-24,-36 -30,-42 -26,-44', '#c8fbff', 2.2, ' opacity=".95"');
    o += k.S('M-36,-44C-42,-38 -40,-28 -34,-24', '#8ae4f0', 1.4, ' opacity=".8"');
    o += k.C(-40, -50, 1.4, '#e8ffff') + k.C(-14, -52, 1.1, '#e8ffff');
    // the head, left of centre, hair framing it, a shell comb
    o += k.head(-3, -22, 8, SKIN.fair, { eyes: 'smile', mouth: 'smile' });
    o += k.P('M-11.6,-24C-12,-34 6,-34 5.6,-24C2,-30 -8,-30 -11.6,-24Z', hair, k.inked(1));
    o += k.P('M1,-32C1,-36 7,-36 7,-32Z', k.lg([[0, '#fff0f6'], [1, '#e8a8c0']], 0, 0, 0, 1), k.inked(0.7));
    o += k.rim('M-13,30C-14,16 -13,2 -8,-8', 1.3);
    return o;
  },
};
