/** Grandmother Neverfell (Bloom, mythic): a round old woman in a moss shawl, roots for a hem, a flowering branch for a staff. */
import { f } from '../../svg';
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'ec_bl_grandmother_neverfell',
  version: 2,
  scale: 1.1,
  top: -46,
  /** the head, bun and blossom pin included; it stays clear of the md cost pips (P9-ART-02) */
  head: [[-17, -47, 5, -15]],
  draw(k) {
    let o = '';
    const dress = k.lg([[0, '#c88aa8'], [0.5, '#8a4a6a'], [1, '#3e1a32']], 0.15, 0, 0.85, 1);
    // roots spreading from the hem into the ground (she does not fall)
    o += k.S('M-26,42C-34,44 -40,42 -46,45M-14,43C-16,45 -22,46 -24,48M18,43C24,45 30,44 38,46M28,42C34,40 40,41 46,43', '#6a4a2a', 2.6);
    o += k.S('M-26,42C-34,44 -40,42 -46,45M18,43C24,45 30,44 38,46', '#a8784a', 1, ' opacity=".7"');
    // the staff: a branch with leaves and a blossom
    o += k.S('M-34,44C-32,20 -36,0 -30,-24', '#5a3a1e', 4) + k.S('M-34,44C-32,20 -36,0 -30,-24', '#a8784a', 1.6);
    o += k.leaf(-31, -22, -40, -32, 4.6) + k.leaf(-30, -24, -22, -34, 4.4) + k.leaf(-33, 4, -42, -2, 4);
    let petals = '';
    for (let j = 0; j < 5; j++) {
      const a = (j / 5) * Math.PI * 2;
      petals += k.C(-31 + Math.cos(a) * 3.2, -30 + Math.sin(a) * 3.2, 2.8, '#ffc0d8', k.inked(0.6));
    }
    o += petals + k.C(-31, -30, 1.8, '#ffd84a');
    // the dress: round and low
    o += k.robe(-12, 18, 30, dress, { flare: 0.9, wave: true });
    o += k.S('M-26,34Q0,38 26,34', '#f0c8d8', 1.2, ' opacity=".7"');
    // apron
    o += k.P('M-10,2C-12,14 -12,30 -8,40L12,40C14,30 14,14 10,2Z', k.lg([[0, '#f6ecd8'], [1, '#c8b08a']]), k.inked(1.1));
    // moss shawl with a leaf edge over the shoulders
    let edge = 'M-22,-10';
    for (let i = 0; i <= 8; i++) edge += `Q${f(-20 + i * 5.2)},${f(6 + (i % 2) * 4)} ${f(-17.6 + i * 5.2)},${f(2 + Math.abs(i - 4) * -0.6)}`;
    o += k.P(edge + 'L22,-10C14,-16 -14,-16 -22,-10Z', k.lg([[0, '#b8e090'], [0.5, '#5a9a4a'], [1, '#23502a']]), k.inked(1.2));
    o += k.S('M-14,-6q2,3 4,0M-2,-4q2,3 4,0M10,-6q2,3 4,0', '#d8f6b0', 0.9, ' opacity=".8"');
    // hands: one on the staff, one at the apron
    o += k.limb([[-16, -6], [-24, 2], [-31, 0]], 7, 5.5, k.tones('#a85a7a'), SKIN.warm, 3.4);
    o += k.C(4, 6, 3.4, k.tones(SKIN.warm), k.inked(1));
    // head: white hair in a bun with a blossom pin, closed smiling eyes
    o += k.C(-6, -40, 6.5, k.lg([[0, '#ffffff'], [1, '#c8c0c8']]), k.inked(1.2));
    o += k.head(-6, -26, 10.5, SKIN.warm, { eyes: 'smile', mouth: 'smile' });
    o += k.P('M-16.5,-28C-17,-36 -12,-38.5 -6,-38.5C0,-38.5 5,-36 4.5,-28C2,-33 -2,-34.5 -6,-34.5C-10,-34.5 -14,-33 -16.5,-28Z', k.lg([[0, '#ffffff'], [1, '#c8c0d0']]), k.inked(1));
    o += k.C(1, -44, 2.6, '#ff8ab0', k.inked(0.6)) + k.C(1, -44, 1, '#ffd84a');
    o += k.S('M-10,-21.5q1.2,1 2.4,0M-4.4,-21.5q1.2,1 2.4,0', k.ink, 0.5, ' opacity=".4"');
    o += k.rim('M-28,4C-30,16 -30,28 -29,40', 1.3);
    return o;
  },
};
