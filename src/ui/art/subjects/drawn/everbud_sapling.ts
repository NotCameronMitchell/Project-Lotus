/** Bigger by Tomorrow (Bloom Spur retrofit): a young bamboo-shoot spirit stretching up beside a notched growth stake. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'everbud_sapling',
  version: 1,
  scale: 1.1,
  top: -54,
  draw(k) {
    let o = '';
    const shoot = k.lg([[0, '#d8f6a0'], [0.5, '#7ac04a'], [1, '#2a6a2a']], 0.1, 0, 0.9, 1);
    // the growth stake with notches (marks only, no numbers)
    o += k.P('M24,44V-40H30V44Z', k.mat('wood', 0, 0, 1, 0), k.inked(1.2));
    o += k.S('M24,-30h4M24,-18h4M24,-6h4M24,6h4M24,18h4M24,30h4', '#3a160e', 1.2);
    o += k.S('M18,-36h18', '#f0c860', 1.6);
    // roots and a soil mound
    o += k.P('M-26,44C-22,36 -10,34 0,34C10,34 22,36 26,44Z', k.lg([[0, '#8a5a3a'], [1, '#3a2010']], 0, 0, 0, 1), k.inked(1.2));
    // the shoot body: segmented, a little face on it
    o += k.P('M-12,36C-14,10 -12,-20 -6,-40C-4,-46 4,-46 6,-40C12,-20 14,10 12,36Z', shoot, k.inked());
    o += k.S('M-12,18C-4,20 4,20 12,18M-12,-2C-4,0 4,0 12,-2M-9,-22C-3,-20 3,-20 9,-22', '#2a6a2a', 1.3);
    o += k.S('M-12,18C-4,16 4,16 12,18M-12,-2C-4,-4 4,-4 12,-2', '#e8ffc0', 0.8, ' opacity=".7"');
    // sheath leaves curling off it
    o += k.P('M-10,10C-20,4 -26,-6 -28,-16C-20,-10 -14,-4 -10,2Z', k.mat('leaf', 0, 0, 1, 1), k.inked(1.1));
    o += k.P('M8,-12C18,-18 22,-28 22,-36C14,-30 10,-24 7,-18Z', k.mat('leaf', 0, 0, 1, 1), k.inked(1.1));
    o += k.P('M-4,-42C-8,-50 -4,-56 2,-58C2,-52 4,-48 4,-42Z', k.mat('leaf', 0, 0, 1, 1), k.inked(1));
    // the face: eyes shut tight with effort, a small determined smile
    o += k.S('M-7,-10l3,1.4l-3,1.4M7,-10l-3,1.4l3,1.4', k.ink, 1.2);
    o += k.S('M-2.4,-4q2.4,1.8 4.8,0', k.ink, 1);
    o += k.C(-8, -5, 1.8, '#ff8a6a', ' opacity=".4"') + k.C(8, -5, 1.8, '#ff8a6a', ' opacity=".4"');
    // growing: little upward strokes
    o += k.S('M-18,-30v-6M-14,-40v-5M14,-44v-5', '#e8ffc0', 1.2, ' opacity=".85"');
    o += k.rim('M-11,30C-13,8 -11,-18 -6,-38', 1.3);
    return o;
  },
};
