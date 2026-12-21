/** Coralward Crab (Tide Spur retrofit): a sturdy crab with a branch of coral grown on its shell, both claws up to ward. */
import { f } from '../../svg';
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ti_coralward_crab',
  version: 1,
  scale: 1.15,
  top: -40,
  draw(k) {
    let o = '';
    const shell = k.lg([[0, '#ffb890'], [0.5, '#e0583e'], [1, '#7a1e14']], 0.15, 0, 0.85, 1);
    // legs, four a side
    let legs = '';
    for (let i = 0; i < 4; i++) {
      const y = 18 + i * 4;
      legs += `M${f(-20 + i * 2)},${f(y)}L${f(-34 + i * 1)},${f(y + 8)}L${f(-36 + i * 2)},${f(44)}M${f(20 - i * 2)},${f(y)}L${f(34 - i)},${f(y + 8)}L${f(36 - i * 2)},${f(44)}`;
    }
    o += k.S(legs, k.ink, 4) + k.S(legs, '#c8463a', 2.2);
    // the shell
    o += k.P('M-30,18C-32,0 -18,-12 0,-12C18,-12 32,0 30,18C22,28 -22,28 -30,18Z', shell, k.inked());
    o += k.S('M-20,14C-10,20 10,20 20,14', '#7a1e14', 1, ' opacity=".6"');
    // the coral, growing up from the shell
    const coral = k.lg([[0, '#ffd8e6'], [1, '#f07aa8']], 0, 0, 1, 1);
    o += k.S('M6,-10C6,-20 2,-26 4,-34M6,-20C12,-24 14,-30 12,-36M4,-26C-2,-28 -4,-32 -4,-38M12,-28C16,-28 18,-32 20,-34', k.ink, 5.4);
    o += k.S('M6,-10C6,-20 2,-26 4,-34M6,-20C12,-24 14,-30 12,-36M4,-26C-2,-28 -4,-32 -4,-38M12,-28C16,-28 18,-32 20,-34', coral, 3.4);
    o += k.C(4, -34, 2, '#ffd8e6') + k.C(12, -36, 2, '#ffd8e6') + k.C(-4, -38, 2, '#ffd8e6') + k.C(20, -34, 1.8, '#ffd8e6');
    // eye stalks and eyes
    o += k.S('M-8,-10L-10,-18M4,-10L4,-18', k.ink, 3) + k.S('M-8,-10L-10,-18M4,-10L4,-18', '#e0583e', 1.6);
    o += k.dotEye(-10, -20, 2.4) + k.dotEye(4, -20, 2.4);
    // claws up
    for (const s of [-1, 1] as const) {
      o += k.limb([[s * 26, 6], [s * 36, -2], [s * 36, -14]], 7, 6, shell);
      o += k.P(`M${s * 30},-14C${s * 28},-26 ${s * 40},-30 ${s * 44},-20L${s * 38},-18C${s * 38},-22 ${s * 34},-22 ${s * 34},-16Z`, shell, k.inked(1.3));
      o += k.P(`M${s * 30},-14C${s * 30},-20 ${s * 34},-24 ${s * 38},-24L${s * 36},-18Z`, '#ffb890', ' opacity=".5"');
    }
    o += k.S('M-10,6q2,2 4,0M6,6q2,2 4,0', '#ffd8c8', 1, ' opacity=".7"');
    o += k.rim('M-28,10C-28,0 -18,-10 -4,-11', 1.4);
    return o;
  },
};
