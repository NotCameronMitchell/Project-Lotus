/** The Bridge-Sitter (Stone Spur): an old man in a straw cape sitting on the rail of a small stone bridge, watching, a lantern by his side. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'bd_the_bridge_sitter',
  version: 1,
  scale: 1.15,
  top: -46,
  draw(k) {
    let o = '';
    const stone = k.mat('stone', 0, 0, 1, 1);
    // the arched bridge
    o += k.P('M-46,44C-40,22 -20,10 0,10C20,10 40,22 46,44H36C32,30 18,22 0,22C-18,22 -32,30 -36,44Z', stone, k.inked(1.5));
    o += k.S('M-38,34L-30,36M-26,22L-22,28M-10,14L-8,22M10,14L8,22M26,22L22,28M38,34L30,36', '#625a54', 1, ' opacity=".7"');
    o += k.P('M-44,10C-36,0 -18,-6 0,-6C18,-6 36,0 44,10V16C36,6 18,0 0,0C-18,0 -36,6 -44,16Z', stone, k.inked(1.3));
    o += k.P('M-44,10V16H-38V6ZM38,6V16H44V10Z', k.mat('stone', 0, 0, 1, 0), k.inked(1));
    // the lantern beside him
    o += k.S('M22,-6V-12', '#3a2a1a', 1.2);
    o += k.P('M18,-12H26L27,-22H17Z', k.lg([[0, '#fff0b0'], [1, '#ffb040']], 0, 0, 1, 0), k.inked(1));
    o += k.P('M16,-22H28L22,-26Z', '#3a2a1a');
    o += k.glowDisc(22, -17, 8, '#ffd060', 0.4, 2);
    // the old man, seated on the rail, legs hanging over
    o += k.limb([[-6, -6], [-8, 4], [-10, 14]], 6, 5, k.tones('#5a5a6a'));
    o += k.limb([[2, -6], [2, 4], [0, 14]], 6, 5, k.tones('#5a5a6a'));
    o += k.P('M-12,14H-6V17H-13ZM-3,14H3V17H-4Z', '#3a2a1a');
    // straw cape over a blue robe
    o += k.P('M-14,-8C-16,-18 -12,-30 -2,-30C8,-30 12,-18 10,-8Z', k.lg([[0, '#5a7ab8'], [1, '#1e2a4a']]), k.inked(1.3));
    o += k.P('M-16,-6C-18,-16 -14,-30 -2,-32C10,-30 14,-16 12,-6C6,-10 -10,-10 -16,-6Z', k.lg([[0, '#f0dca0'], [0.5, '#c8a060'], [1, '#7a5a2a']]), k.inked(1.3));
    o += k.S('M-12,-12l-1,4M-8,-14l-1,5M-4,-14v5M0,-14v5M4,-14l1,5M8,-12l1,4', '#7a5a2a', 0.9);
    // head: bald, white brows and a long beard, eyes half shut
    o += k.head(-2, -36, 8, SKIN.warm, { eyes: 'closed', mouth: 'none', blush: false });
    o += k.P('M-7,-32C-8,-24 -4,-16 -2,-14C0,-16 4,-24 3,-32C0,-30 -4,-30 -7,-32Z', '#f4f4f8', k.inked(0.9));
    o += k.S('M-8,-37.5l3,-1M4,-37.5l-3,-1', '#f4f4f8', 1.6);
    o += k.rim('M-10,-40C-9,-43 -6,-45 -3,-45M-42,12C-34,4 -18,-2 -4,-4', 1.2);
    return o;
  },
};
