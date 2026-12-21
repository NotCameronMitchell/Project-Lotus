/** Oath of the Terraces (rite): a low hill ringed by three uneven paddies that follow its contours and mirror the sky, a path winding up across them, a farmer on it, a lantern lit near the top. */
import { f } from '../../svg';
import type { SubjectDef } from '../types';

/**
 * One paddy wrapping round the hill, seen from the front and a little above: its far edge and
 * its near lip both bow toward us (the lip more), so the water is a thin crescent; the earth
 * wall hangs under the lip. `tilt` lifts the right end, so no two paddies sit level.
 */
function paddy(xl: number, xr: number, y: number, tilt: number, sag: number, tread: number, wall: number): { water: string; wall: string; glint: string; rice: string } {
  const w = xr - xl;
  const yr = y - tilt;
  const at = (t: number, dy: number) => `${f(xl + w * t)},${f(y + (yr - y) * t + dy)}`;
  const lip = `M${f(xl)},${f(y)}C${at(0.3, sag + tread)} ${at(0.7, sag + tread)} ${f(xr)},${f(yr)}`;
  return {
    water: `${lip}C${at(0.7, sag)} ${at(0.3, sag)} ${f(xl)},${f(y)}Z`,
    wall: `${lip}C${at(0.7, sag + tread + wall)} ${at(0.3, sag + tread + wall)} ${f(xl)},${f(y)}Z`,
    glint: `M${at(0.3, sag * 0.75 + tread * 0.55)}C${at(0.4, sag * 0.75 + tread * 0.6)} ${at(0.5, sag * 0.75 + tread * 0.6)} ${at(0.6, sag * 0.75 + tread * 0.55)}`,
    rice: `M${at(0.1, sag * 0.35 + 0.6)}C${at(0.35, sag * 0.85 + 0.6)} ${at(0.65, sag * 0.85 + 0.6)} ${at(0.9, sag * 0.35 + 0.6)}`,
  };
}

export const subject: SubjectDef = {
  id: 'oath_of_the_terraces',
  version: 2, // R2-ART-05: a low hill with three uneven contour paddies, a winding path and a farmer, not a stacked cake
  scale: 1.3,
  top: -26,
  floats: true,
  // the hilltop with its lantern and the top paddy (R2-ART-01); the drawing is moved 6 left below, so this is too
  head: [
    [-30, -26, 16, 4],
  ],
  draw(k) {
    let o = '';
    // the hill: low and broad, a rounded top a little left of centre
    o += k.P('M-48,44C-44,28 -34,8 -20,-2C-10,-9 6,-11 18,-5C32,2 42,24 48,44Z', k.lg([[0, '#c8d890'], [0.5, '#7a9a4a'], [1, '#4a6a34']], 0.1, 0, 0.9, 1), k.inked(1.7));
    o += k.coreShadow('M18,-5C32,2 42,24 48,44H38C36,24 30,6 18,-5Z', 0.22);
    // three paddies, each wrapping the hill at its own height and lean
    const water = k.lg([[0, '#ffffff'], [0.45, '#b8ecf4'], [1, '#6ab8c8']], 0, 0, 1, 1);
    const earth = k.lg([[0, '#b08a5a'], [1, '#6a4a2a']], 0, 0, 0, 1);
    for (const [xl, xr, y, tilt, sag, tread, wall] of [
      [-18, 20, -3, 1, 3, 3.5, 2.2],
      [-29, 32, 13, -2, 5, 5, 3],
      [-41, 42, 30, 2, 6, 6, 3.4],
    ] as const) {
      const p = paddy(xl, xr, y, tilt, sag, tread, wall);
      o += k.P(p.wall, earth, k.inked(1));
      o += k.P(p.water, water, k.inked(1.1));
      o += k.S(p.rice, '#3f8a3a', 1.6, ' stroke-dasharray="1 1.8"');
      o += k.S(p.glint, '#ffffff', 1.1, ' opacity=".9"');
    }
    // the path, winding up across the paddies on the left to the lantern
    const path = 'M-30,44C-38,40 -36,34 -28,32C-20,30 -34,24 -28,20C-22,16 -16,14 -20,8C-24,2 -14,0 -16,-4C-17,-7 -14,-9 -12,-10';
    o += k.S(path, k.ink, 3) + k.S(path, '#d8bc84', 1.8);
    // the farmer climbing it: a broad straw hat, a blue coat, a bundle of seedlings on the back
    o += k.P('M-27,26L-27.6,19H-22.4L-22,26Z', '#3a5a98', k.inked(0.8));
    o += k.E(-27.4, 19.6, 2.2, 2.6, k.tones('#7ac060'), k.inked(0.7));
    o += k.C(-24.6, 17.4, 1.8, '#f0c8a0', k.inked(0.7));
    o += k.P('M-29.6,16.4L-24.6,12.8L-19.6,16.4Z', '#f4d478', k.inked(0.8));
    // the small stone lantern where the path ends near the top, lit (the accent)
    o += k.C(-12, -18, 9, k.rg([[0, '#fff2b0', 0.85], [0.6, '#ffd060', 0.3], [1, '#ffd060', 0]]));
    o += k.P('M-14,-10H-10V-14H-14Z', k.mat('stone', 0, 0, 1, 0), k.inked(0.8));
    o += k.P('M-16,-14H-8V-20H-16Z', k.mat('stone', 0, 0, 1, 0), k.inked(0.8));
    o += k.P('M-14.4,-15.2H-9.6V-18.8H-14.4Z', '#ffd060');
    o += k.P('M-18,-20L-12,-25L-6,-20Z', k.mat('stone', 0, 0, 1, 1), k.inked(0.9));
    o += k.rim('M-46,36C-41,24 -33,8 -20,-1C-11,-7 0,-9 8,-8', 1.3);
    // sit it a little to the left, so the hilltop clears the cost pips on the smallest faces
    return k.g('translate(-6 0)', o);
  },
};
