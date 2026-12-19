/** The Bell That Says Wait (Tide Spur talisman): a verdigris bell with a wave band, hung in a bamboo frame, one note ringing out. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'bd_the_bell_that_says_wait',
  version: 1,
  scale: 1.35,
  top: -44,
  draw(k) {
    let o = '';
    const bamboo = k.lg([[0, '#d8e8a0'], [1, '#6a8a3a']], 0, 0, 1, 0);
    // the bamboo frame
    o += k.P('M-30,44V-34H-25V44ZM25,44V-34H30V44Z', bamboo, k.inked(1.2));
    o += k.P('M-34,-38H34V-32H-34Z', bamboo, k.inked(1.2));
    o += k.S('M-30,-6H-25M-30,22H-25M25,-6H30M25,22H30M-14,-38V-32M14,-38V-32', '#4a6a2a', 1);
    o += k.S('M0,-32V-26', '#5a3a22', 2);
    // the bell, verdigris bronze
    const bell = 'M-16,16C-16,-4 -14,-22 0,-26C14,-22 16,-4 16,16C20,18 20,22 16,22H-16C-20,22 -20,18 -16,16Z';
    o += k.P(bell, k.lg([[0, '#b8f0d8'], [0.45, '#4fb08a'], [1, '#174a3a']], 0.1, 0, 0.9, 1), k.inked(1.5));
    o += k.S('M-15,6q3.75,-3 7.5,0t7.5,0t7.5,0t7.5,0', '#e8fff4', 1.1, ' opacity=".85"');
    o += k.S('M-16,14H16', '#0e3a2a', 1, ' opacity=".6"');
    o += k.C(0, 26, 3, k.mat('bronze', 0, 0, 1, 1), k.inked(0.9));
    // the note ringing out: rings on both sides
    o += k.S('M-20,-8C-24,-2 -24,6 -20,12M-26,-12C-32,-4 -32,10 -26,16', '#e8ffff', 1.2, ' opacity=".8"');
    o += k.S('M20,-8C24,-2 24,6 20,12', '#e8ffff', 1.2, ' opacity=".8"');
    o += k.rim('M-14,10C-14,-6 -11,-18 -3,-23', 1.3);
    return o;
  },
};
