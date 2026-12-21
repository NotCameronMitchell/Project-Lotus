/** Doorstone of Welcome (talisman): a squat standing stone with a little arched door carved in it, warm light inside, a straw rope with paper streamers across its brow and moss at its feet. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ta_doorstone_of_welcome',
  version: 1,
  scale: 1.15,
  top: -40,
  draw(k) {
    let o = '';
    // the stone
    o += k.P('M-30,44C-34,20 -32,-20 -20,-34C-8,-42 10,-42 22,-34C32,-20 34,20 30,44Z', k.mat('stone', 0.2, 0, 0.8, 1), k.inked(1.8));
    o += k.coreShadow('M18,-34C30,-20 32,20 28,44H16C22,20 22,-14 18,-34Z', 0.22);
    o += k.S('M-26,10C-22,14 -24,22 -20,26M22,-6C18,0 22,8 18,12', '#625a54', 0.9, ' opacity=".6"');
    // the carved door: a deep arch, lit from within
    o += k.P('M-12,44V2C-12,-12 12,-12 12,2V44Z', '#3a2a26', k.inked(1.4));
    o += k.P('M-9,44V3C-9,-8 9,-8 9,3V44Z', k.rg([[0, '#fff2c0'], [0.6, '#ffc060'], [1, '#b8602a']], 0.5, 0.75, 0.7));
    o += k.S('M0,-6V44M-9,18H9', '#7a3a1a', 1.2, ' opacity=".55"');
    o += k.S('M-12,2C-12,-12 12,-12 12,2', '#e8e2d8', 1, ' opacity=".6"');
    // a step of moss and a tiny pair of sandals left outside
    o += k.P('M-22,44C-18,38 18,38 22,44Z', k.mat('leaf', 0, 0, 0.6, 1), k.inked(1.1));
    o += k.E(-18, 42, 3, 1.4, '#c8a070', k.inked(0.6)) + k.E(-12, 42.5, 3, 1.4, '#c8a070', k.inked(0.6));
    // the straw rope across the brow, and two white zigzag streamers
    o += k.S('M-30,-20C-14,-12 14,-12 30,-20', k.ink, 6) + k.S('M-30,-20C-14,-12 14,-12 30,-20', '#d8b870', 4.4);
    o += k.S('M-24,-17l3,2M-16,-14.5l3,2M-8,-13l3,2M0,-12.5l3,2M8,-13l3,2M16,-14.5l3,2', '#8a6a2a', 0.9);
    for (const x of [-16, 14]) o += k.P(`M${x},-14h5l-3,5h4l-3,5h4l-3,5h-5l3,-5h-4l3,-5h-4Z`, '#ffffff', k.inked(0.6));
    o += k.rim('M-31,30C-34,0 -30,-24 -20,-33', 1.6);
    return o;
  },
};
