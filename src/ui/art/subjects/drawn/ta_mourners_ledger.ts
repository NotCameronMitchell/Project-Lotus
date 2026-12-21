/** Mourner's Ledger (talisman): a thick stitch-bound book lying closed, a blank name slip on its cover, a grey ribbon and a white chrysanthemum laid on top. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ta_mourners_ledger',
  version: 1,
  scale: 1.25,
  top: -14,
  draw(k) {
    let o = '';
    const cover = k.lg([[0, '#6a6a9a'], [0.5, '#3a3a66'], [1, '#1a1a36']], 0, 0, 1, 1);
    // the page block (front) and the spine (left)
    o += k.P('M-18,34L38,24V32L-18,44Z', k.lg([[0, '#fffaf0'], [1, '#c8bca4']], 0, 0, 0, 1), k.inked(1.3));
    o += k.S('M-16,37L36,27.5M-16,40L36,30.5', '#b8a888', 0.5);
    o += k.P('M-40,12L-18,34V44L-40,22Z', k.lg([[0, '#4a4a7a'], [1, '#14142a']], 0, 0, 1, 0), k.inked(1.3));
    // the cover
    o += k.P('M-40,12L16,2L38,24L-18,34Z', cover, k.inked(1.6));
    // the stitching along the spine edge: four holes, white thread
    for (const t of [0.15, 0.38, 0.62, 0.85]) {
      const x = -40 + 22 * t + 5;
      const y = 12 + 22 * t - 1;
      o += k.S(`M${x - 6},${y + 1}L${x},${y}`, '#e8e2f0', 1.1);
    }
    o += k.S('M-35,11L-13,33', '#e8e2f0', 0.9);
    // the name slip: blank, as the names are not yet written
    o += k.P('M-22,10L-6,7L8,22L-8,25Z', '#f2ecdc', k.inked(0.8));
    // the ribbon, hanging off the front
    o += k.P('M10,26L14,25L16,40L13,37L10,41Z', '#a8a8b8', k.inked(0.8));
    // the chrysanthemum: rings of narrow white petals
    const cx = 14;
    const cy = 10;
    for (let ring = 0; ring < 2; ring++) {
      const n = ring ? 10 : 14;
      const r = ring ? 6 : 10;
      let d = '';
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + ring * 0.3;
        d += `M${(cx + Math.cos(a) * 2).toFixed(1)},${(cy + Math.sin(a) * 1.2).toFixed(1)}L${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r * 0.55).toFixed(1)}`;
      }
      if (!ring) o += k.S(d, k.ink, 4.4, ' opacity=".5"');
      o += k.S(d, ring ? '#ffffff' : '#e6e6ee', ring ? 2.6 : 3);
    }
    o += k.C(cx, cy, 2.6, '#f2e6a0', k.inked(0.6));
    o += k.S('M4,13C-2,18 -6,22 -12,22', '#4f9a4a', 1.2);
    o += k.leaf(-4, 19, -12, 16, 2.4);
    o += k.rim('M-40,12L16,2', 1.2, 0.6);
    return o;
  },
};
