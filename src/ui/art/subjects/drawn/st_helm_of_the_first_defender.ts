/** Helm of the First Defender (talisman): an old riveted iron helm with a flared neck guard of layered plates and a gold mountain crest, resting on the table. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'st_helm_of_the_first_defender',
  version: 1,
  scale: 1.2,
  top: -40,
  draw(k) {
    let o = '';
    const iron = k.lg([[0, '#8a96a8'], [0.45, '#4a5466'], [1, '#1a2030']], 0.15, 0, 0.85, 1);
    const lame = k.lg([[0, '#6a7488'], [1, '#262c3a']], 0, 0, 1, 1);
    // the neck guard: three flaring tiers, laced
    o += k.P('M-36,40C-30,32 30,32 36,40L38,44H-38Z', lame, k.inked(1.4));
    o += k.P('M-32,30C-26,22 26,22 32,30L35,38C20,32 -20,32 -35,38Z', lame, k.inked(1.4));
    o += k.P('M-28,20C-22,12 22,12 28,20L31,28C18,22 -18,22 -31,28Z', lame, k.inked(1.4));
    for (const x of [-20, -8, 4, 16]) o += k.S(`M${x},22V42`, '#c8322a', 1.4, ' stroke-dasharray="2.4 2.2"');
    // the bowl
    o += k.P('M-26,16C-28,-14 -14,-30 0,-30C14,-30 28,-14 26,16Z', iron, k.inked(1.8));
    for (const x of [-16, -6, 6, 16]) o += k.S(`M${x * 0.2},-30C${x * 0.9},-20 ${x * 1.2},-4 ${x * 1.4},16`, '#1a2030', 1, ' opacity=".55"');
    for (const [x, y] of [[-18, 2], [-10, -12], [0, -18], [10, -12], [18, 2], [-14, 12], [14, 12]] as const) o += k.C(x, y, 1.3, '#c8ccd8', k.inked(0.4));
    // the brim and brow peak
    o += k.P('M-30,16C-20,10 20,10 30,16L26,22C14,17 -14,17 -26,22Z', k.mat('bronze', 0, 0, 1, 1), k.inked(1.3));
    // the crest: a gold disc on the brow with two horns sweeping up and out
    o += k.P('M-3,8C-14,4 -24,-8 -26,-26C-20,-14 -12,-6 -1,-2ZM3,8C14,4 24,-8 26,-26C20,-14 12,-6 1,-2Z', k.mat('gold', 0.2, 0, 0.8, 1), k.inked(1.1));
    o += k.C(0, 4, 6.5, k.mat('gold', 0.1, 0, 0.9, 1), k.inked(1.2));
    o += k.P('M-3.6,6L0,-0.4L3.6,6Z', '#a8782a');
    o += k.rim('M-24,6C-26,-14 -14,-26 -2,-29', 1.8);
    o += k.coreShadow('M14,-24C24,-14 26,2 24,12L16,12C20,0 20,-14 14,-24Z', 0.2);
    return o;
  },
};
