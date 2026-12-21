/** Bonfire-Hearted Oni (Ember, mythic): a horned red ogre with flame hair and a bonfire burning in its chest, both fists up. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'ec_em_bonfire_hearted_oni',
  version: 2,
  scale: 1.1,
  top: -58,
  /** the head, horns included; it stays clear of the md cost pips (P9-ART-02) */
  head: [[-14, -54, 10, -17]],
  draw(k) {
    let o = '';
    const skin = k.tones(SKIN.oni, 0.15, 0, 0.85, 1);
    // flame hair behind the head
    o += k.flame(-18, -30, 22, 9) + k.flame(-6, -36, 26, 11) + k.flame(8, -32, 22, 9);
    // legs and baggy trousers
    o += k.P('M-20,22C-24,32 -24,40 -22,44H-6C-6,36 -6,28 -4,22ZM4,22C6,28 6,36 6,44H22C24,40 24,32 20,22Z', k.lg([[0, '#4a4a6a'], [1, '#1a1a2e']]), k.inked(1.3));
    o += k.P('M-24,44H-4L-6,40H-22ZM4,44H24L22,40H6Z', '#2a1a10');
    // torso, broad
    o += k.P('M-22,-14C-28,-6 -28,10 -22,24H22C28,10 28,-6 22,-14C14,-20 -14,-20 -22,-14Z', skin, k.inked());
    // sash
    o += k.P('M-23,14H23L22,24H-22Z', k.lg([[0, '#f0c860'], [1, '#8a5a1a']]), k.inked(1.1));
    o += k.S('M-20,19H20', '#5a3a10', 0.8, ' opacity=".7"');
    // the bonfire in the chest
    o += k.E(0, 0, 10, 10.5, '#2a0a06', k.inked(1.4));
    o += k.E(0, 1, 9, 9.5, k.rg([[0, '#ffe08a', 0.9], [1, '#ff5a1a', 0.2]]));
    o += k.S('M-6,7L6,3M-6,3L6,7', '#6a3418', 2.2);
    o += k.flame(0, 6, 13, 6);
    // arms, both fists up
    o += k.limb([[-22, -10], [-34, -2], [-36, -18]], 11, 9, skin);
    o += k.limb([[22, -10], [34, -2], [36, -18]], 11, 9, skin);
    for (const x of [-36, 36]) {
      o += k.C(x, -22, 6, skin, k.inked(1.2));
      o += k.S(`M${x - 3},-25h6M${x - 3},-22h6`, k.ink, 0.6, ' opacity=".6"');
      o += k.S(`M${x - 5},-12h10`, '#f0c860', 2.4);
    }
    // head: horns, brows, gold eyes, a grin with tusks
    o += k.P('M-12,-36C-14,-44 -12,-50 -8,-54C-8,-48 -6,-42 -4,-38Z', k.mat('bone', 0, 0, 1, 1), k.inked(1.1));
    o += k.P('M8,-36C10,-44 8,-50 4,-54C4,-48 2,-42 0,-38Z', k.mat('bone', 0, 0, 1, 1), k.inked(1.1));
    o += k.head(-2, -28, 11, SKIN.oni, { eyes: 'glow', eyeColor: '#ffd040', mouth: 'grin', blush: false });
    o += k.S('M-10,-30.5l5,1.6M6,-30.5l-5,1.6', k.ink, 1.8);
    o += k.P('M-6,-21.5l1,-4l1.4,4ZM2,-21.5l1,-4l1.4,4Z', '#fffbe8', k.inked(0.4));
    o += k.coreShadow('M14,-16C24,-10 26,6 22,22L14,22C18,8 18,-6 14,-16Z');
    o += k.rim('M-25,-8C-27,2 -26,12 -23,20M-12,-35C-13,-33 -13,-30 -13,-27', 1.3);
    return o;
  },
};
