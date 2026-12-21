/** Riding the Swell (rite): a leaf boat with a petal sail riding high on the face of a wave that curls over to the left, its back sloping away into the trough. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ti_riding_the_swell',
  version: 2, // R2-ART-04: the boat rides high on the face, above the motif's ring; the wave's back slopes into a foam trough
  scale: 1.4,
  top: -48,
  floats: true,
  // the boat and the curling lip over it (R2-ART-01)
  head: [
    [-40, -48, -4, -2],
  ],
  draw(k) {
    let o = '';
    // the wave: a steep face on the left under a lip that curls over, a long back sloping down to
    // the right into the trough, rising from a band of open sea
    const wave =
      'M-46,36C-42,26 -34,12 -31,-2C-28,-12 -27,-18 -30,-22C-32,-25 -35,-25 -38,-22' +
      'C-43,-30 -37,-45 -20,-48C-4,-50 12,-42 20,-28C28,-14 36,10 48,32C36,36 -30,38 -46,36Z';
    o += k.P(wave, k.lg([[0, '#c8fbff'], [0.35, '#5ad2e8'], [0.75, '#1f8ab4'], [1, '#13557e']], 0.15, 0, 0.85, 1), k.inked(1.7));
    // the hollow under the lip
    o += k.P('M-30,-22C-27,-18 -28,-10 -31,-2C-27,-6 -23,-14 -23,-20C-24,-24 -27,-25 -30,-22Z', '#0f4a70', ' opacity=".5"');
    o += k.coreShadow('M14,-36C24,-24 32,-4 44,26L36,30C30,8 24,-14 14,-36Z', 0.22);
    // streaks along the face and down the back
    o += k.S('M-40,28C-34,16 -30,4 -26,-8M-28,32C-22,20 -18,8 -16,-4M6,24C14,12 18,0 18,-14M22,22C26,14 28,8 30,2', '#e8ffff', 1, ' opacity=".55"');
    // foam along the lip and the crest
    o += k.P('M-38,-22C-43,-30 -37,-45 -20,-48C-4,-50 10,-44 18,-34C8,-40 -4,-42 -16,-41C-26,-40 -30,-34 -32,-28C-33,-25 -36,-24 -38,-22Z', '#ffffff', k.inked(1));
    o += k.C(-39, -18, 2.4, '#ffffff', k.inked(0.8)) + k.C(-41, -13, 1.6, '#ffffff', k.inked(0.6));
    // spray off the lip
    o += k.C(-45, -28, 1.6, '#ffffff') + k.C(-47, -20, 1.2, '#e8ffff') + k.C(-42, -40, 1.3, '#ffffff') + k.C(-48, -34, 1, '#e8ffff');
    // the open sea it rises from: a trough of darker water, foam where the wave meets it
    const sea = 'M-50,32C-40,28 -30,34 -18,31C-6,28 6,34 18,31C30,28 40,32 50,30';
    o += k.P(`${sea}C44,38 32,40 20,39C8,41 -4,39 -16,40C-28,41 -42,39 -50,32Z`, k.lg([[0, '#3aa8c8'], [0.6, '#1f7aa4', 0.8], [1, '#13557e', 0]], 0, 0, 0, 1));
    o += k.S(sea, k.ink, 1.4);
    o += k.S('M-48,32C-40,29 -32,34 -22,32M-12,31C-4,28 6,33 14,31M24,30C32,28 40,31 48,30', '#ffffff', 1.6, ' opacity=".9"');
    o += k.C(-30, 35, 1.2, '#ffffff', ' opacity=".8"') + k.C(4, 35, 1, '#ffffff', ' opacity=".8"') + k.C(34, 34, 1.1, '#ffffff', ' opacity=".8"');
    // the leaf boat high on the face under the lip, nose up, its petal sail full (the accent)
    let boat = '';
    boat += k.S('M1,-2V-24', '#6a4a2a', 1.5);
    boat += k.P('M2,-24C12,-20 15,-10 12,-3H2Z', k.mat('petal', 0, 0, 1, 1), k.inked(1.1));
    boat += k.P('M-16,0C-9,7 9,7 17,-1C7,-5 -7,-5 -16,0Z', k.mat('leaf', 0, 0, 0.4, 1), k.inked(1.3));
    boat += k.S('M-13,0C-4,2 7,2 15,-1', '#c8f0a0', 0.8, ' opacity=".85"');
    o += k.g('translate(-20 -12) rotate(-30)', boat);
    // the wake it cuts down the face
    o += k.S('M-12,-4C-16,4 -20,12 -24,20', '#ffffff', 1.2, ' opacity=".8"');
    o += k.rim('M-45,32C-40,22 -34,8 -31,-4', 1.3, 0.6);
    return o;
  },
};
