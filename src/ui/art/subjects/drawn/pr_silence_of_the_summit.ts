/** Silence of the Summit (mythic rite): a mountain bell bound in cloth and rope under a snowy roof, so it cannot ring. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'pr_silence_of_the_summit',
  version: 1,
  scale: 1.2,
  top: -48,
  floats: true,
  draw(k) {
    let o = '';
    // the little roof and beam, snow on top
    o += k.P('M-38,-30L0,-44L38,-30L32,-26H-32Z', k.mat('wood', 0, 0, 0, 1), k.inked(1.4));
    o += k.P('M-38,-30L0,-44L38,-30C30,-34 18,-36 10,-34C4,-38 -6,-38 -10,-34C-20,-36 -30,-34 -38,-30Z', '#ffffff', k.inked(1));
    o += k.P('M-30,-26H30V-21H-30Z', k.mat('wood', 0, 0, 0, 1), k.inked(1.2));
    o += k.S('M0,-21V-14', '#5a3a22', 2.2);
    // the bell
    const bell = 'M-18,26C-18,6 -16,-14 0,-14C16,-14 18,6 18,26C22,28 22,32 18,32H-18C-22,32 -22,28 -18,26Z';
    o += k.P(bell, k.mat('bronze', 0, 0, 1, 0.3), k.inked(1.6));
    o += k.S('M-17,20H17M-16,4H16', '#4a2a14', 1, ' opacity=".6"');
    // the cloth wrapped around it, tied with rope
    o += k.P('M-19,-2C-8,2 8,2 19,-2L20,14C8,18 -8,18 -20,14Z', k.lg([[0, '#f4f0e8'], [1, '#b8b0a0']], 0, 0, 1, 1), k.inked(1.3));
    o += k.S('M-12,0C-10,6 -10,12 -12,16M4,2C6,8 6,12 4,17', '#9a9080', 0.8, ' opacity=".8"');
    o += k.S('M-20,7C-8,11 8,11 20,7', '#c8402a', 2.4);
    o += k.P('M-2,9C-8,14 -10,20 -8,24L-5,22C-6,18 -4,14 -1,11ZM2,9C6,14 8,20 6,24L4,22C4,18 2,14 1,11Z', '#c8402a', k.inked(0.7));
    o += k.C(0, 9.4, 2.4, '#c8402a', k.inked(0.7));
    // falling snow
    o += k.C(-30, -6, 1.6, '#ffffff') + k.C(28, 2, 1.4, '#ffffff') + k.C(-26, 18, 1.2, '#ffffff') + k.C(30, 22, 1.6, '#ffffff');
    o += k.rim('M-17,22C-17,6 -15,-10 -4,-13', 1.3);
    return o;
  },
};
