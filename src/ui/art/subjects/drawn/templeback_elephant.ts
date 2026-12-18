/** Templeback Elephant (Stone): an elephant with a caparison and a small shrine on its back, facing left (ported from the art spike, 7.1). */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'templeback_elephant',
  version: 1,
  scale: 1.06,
  top: -63,
  draw(k) {
    let o = '';
    const skin = k.mat('stone', 0.2, 0, 0.6, 1);
    const farSkin = k.lg([[0, '#8a8178'], [1, '#4a443f']], 0, 0, 0, 1);
    const leg = (x: number, fill: string) =>
      k.P(`M${x},8L${x + 12},8L${x + 12.5},41Q${x + 6},45.5 ${x - 0.5},41Z`, fill, k.inked(1.5)) +
      k.S(`M${x + 2},26q4,1.6 8,0M${x + 2},30q4,1.6 8,0`, k.ink, 0.7, ' opacity=".45"') +
      k.S(`M${x + 1.5},42q1.5,-1.6 3,0M${x + 5},42.6q1.5,-1.6 3,0M${x + 8.5},42q1.5,-1.6 3,0`, '#f4ead8', 1);
    // far legs and tail
    o += leg(24, farSkin) + leg(-12, farSkin);
    o += k.S('M43,-2C50,4 50,14 47,22', '#6a625a', 2.2) + k.P('M45,21c2,0 4,3 3,6c-2,-1 -4,-3 -3,-6z', '#3a3430');
    // body and its core shadow
    o += k.P('M-20,-10C-6,-19 26,-19 40,-11C48,-4 49,12 42,20C34,26 -10,27 -20,20C-26,12 -26,-2 -20,-10Z', skin, k.inked());
    o += k.coreShadow('M38,-8C46,0 46,14 40,20C30,25 4,26 -10,24C10,20 34,16 38,-8Z', 0.22);
    // near legs
    o += leg(28, skin) + leg(-18, skin);
    // caparison with gold trim, beads and tassels
    const cap = 'M-13,-15C0,-20 22,-20 35,-14L36,7L31,12L27,7L22,12L17,7L12,12L7,7L2,12L-3,7L-8,12L-11,7L-14,9Z';
    o += k.P(cap, k.mat('lacquer', 0.2, 0, 0.5, 1), ' stroke="#f0c860" stroke-width="1.5" stroke-linejoin="round"');
    o += k.trim('M-11,2C2,-1 22,-1 35,2', 0.9);
    o += k.beads(-8, 4.6, 32, 4.6, 9, 0.9, '#ffe6a0');
    o += k.P('M11,-12l4,4l-4,4l-4,-4z', '#f0c860') + k.C(11, -8, 1.3, '#4fb0a0');
    for (const x of [-3, 7, 17, 27]) o += k.C(x, 13.5, 1.2, '#f0c860') + k.S(`M${x},12.4v-1.2`, '#f0c860', 0.6);
    // shrine on the back: base, lit interior with a bell, pillars, two roofs and a finial
    o += k.P('M-6,-24H26V-17H-6Z', k.lg([[0, '#7a5038'], [1, '#3a2018']], 0, 0, 0, 1), k.inked(1.2));
    o += k.S('M-6,-20H26', '#f0c860', 0.8);
    o += k.P('M-3,-38H24V-24H-3Z', '#2a1410');
    o += k.E(10.5, -31, 12, 8, k.rg([[0, '#ffe6a8', 0.95], [0.5, '#ffb347', 0.5], [1, '#ff8a3a', 0]]));
    o += k.P('M8,-30Q8,-35 10.5,-35Q13,-35 13,-30L14,-28.3H7Z', k.lg([[0, '#fff0b0'], [1, '#c89030']]), k.inked(0.6)) + k.C(10.5, -27.2, 0.9, '#7a5020');
    for (const x of [-4.5, 2.5, 16.5, 23]) o += k.P(`M${x},-38h2.6v14h-2.6z`, k.lg([[0, '#ff7a5a'], [1, '#a8281e']], 0, 0, 1, 0), k.inked(0.6));
    const roof = k.lg([[0, '#6a9a92'], [1, '#22403e']], 0, 0, 0, 1);
    o += k.P('M-13,-37Q-6,-37.5 -4,-40.5L25,-40.5Q27,-37.5 34,-37L26,-46H-5Z', roof, k.inked(1.2));
    o += k.S('M0,-38.5v-6M5,-38.5v-6.5M10.5,-38.5v-6.5M16,-38.5v-6.5M21,-38.5v-6', '#9cc8c0', 0.6, ' opacity=".7"');
    o += k.S('M-5,-46H26', '#f0c860', 1.1);
    o += k.P('M-3,-47.5Q1,-47.8 3,-50L18,-50Q20,-47.8 24,-47.5L17,-54H4Z', roof, k.inked(1));
    o += k.S('M10.5,-54V-60', '#f0c860', 1.2) + k.C(10.5, -61.2, 1.8, '#fff2b0', ' stroke="#c89030" stroke-width=".6"');
    o += k.C(10.5, -61.2, 4, '#ffe08a', ' opacity=".35"');
    o += k.C(-13, -37, 1, '#f0c860') + k.C(34, -37, 1, '#f0c860');
    // head and trunk
    const head =
      'M-18,-12C-24,-23 -42,-23 -47,-10C-50,-2 -48,6 -45,12C-43,20 -45,30 -50,36C-53,40 -50,45 -46,42C-44,40 -45,38 -43,36C-39,30 -37,22 -37,16C-36,10 -30,8 -22,8C-18,8 -16,2 -18,-12Z';
    o += k.P(head, k.lg([[0, '#e2dace'], [0.55, '#aaa196'], [1, '#6a625a']], 0.1, 0, 0.8, 1), k.inked());
    o += k.S('M-46,18q4.5,1.6 8.5,0M-46.5,23q4.5,1.6 8.5,0M-47.5,28q4.5,1.6 8,0M-48.5,33q4,1.4 7,0', k.ink, 0.8, ' opacity=".5"');
    // tusk
    o += k.P('M-37,10C-41,16 -48,18 -55,15C-50,14 -45,12 -41,7Z', k.mat('bone'), k.inked(1));
    // ear
    o += k.P('M-22,-14C-12,-23 3,-15 1,2C-1,14 -10,18 -19,12C-25,6 -27,-6 -22,-14Z', k.lg([[0, '#cfc4ba'], [1, '#7e746c']], 0.2, 0, 0.8, 1), k.inked());
    o += k.P('M-19,-9C-12,-14 -3,-8 -4,2C-5,9 -11,11 -16,8C-20,4 -21,-4 -19,-9Z', '#d8aea2', ' opacity=".55"');
    o += k.S('M-14,-6q3,4 0,10M-9,-7q3,5 0,11', '#8a6e66', 0.7, ' opacity=".6"');
    // eye and headdress
    o += k.E(-37.5, -6, 2.1, 1.5, '#1a1214') + k.C(-38.2, -6.6, 0.6, '#ffffff');
    o += k.S('M-41,-9q3.5,-2.2 7,0', k.ink, 0.8) + k.S('M-40,-2.5q2,1 4,0', k.ink, 0.5, ' opacity=".6"');
    o += k.S('M-46,-13Q-38,-9 -27,-15', '#f0c860', 1.1);
    o += k.P('M-37.5,-10.5l1.8,2.6l-1.8,2.6l-1.8,-2.6z', '#e05a46', ' stroke="#f0c860" stroke-width=".6"');
    // rim light on the top contour
    o += k.rim('M-44,-14C-38,-21 -26,-22 -20,-14');
    o += k.rim('M-9,-17C4,-20 24,-20 34,-15', 1.1, 0.6);
    return o;
  },
};
