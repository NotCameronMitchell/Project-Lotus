/** Nightshade Anointing (rite): a sprig of nightshade, a violet star-flower and two glossy berries, three green drops of venom falling from the lowest. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'sh_nightshade_anointing',
  version: 2, // R2-ART-01: marks its main read, which the scene keeps clear of the cost pips
  scale: 1.45,
  top: -44,
  floats: true,
  head: [[-26, -46, 2, -16], [8, -10, 30, 10]],
  draw(k) {
    let o = '';
    // the stem, rising and arching over to the right
    const stem = 'M-20,40C-24,14 -16,-18 4,-24C16,-27 22,-18 20,-8';
    o += k.S(stem, k.ink, 4) + k.S(stem, '#6a9a5a', 2.6);
    // two leaves (mid green, lifted for the night)
    o += k.leaf(-21, 24, -38, 10, 6, k.tones('#5a9a52'));
    o += k.leaf(-18, 4, -2, 14, 5, k.tones('#5a9a52'));
    // the star flower: five violet points round a yellow cone
    let d = '';
    const [x, y, r] = [-12, -30, 14];
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 - 0.3 + (i * 2 * Math.PI) / 5;
      const b = a + Math.PI / 5;
      d += `${i ? 'L' : 'M'}${(x + Math.cos(a) * r).toFixed(1)},${(y + Math.sin(a) * r).toFixed(1)}L${(x + Math.cos(b) * r * 0.45).toFixed(1)},${(y + Math.sin(b) * r * 0.45).toFixed(1)}`;
    }
    o += k.S('M-12,-30C-8,-28 -4,-26 0,-24', k.ink, 2.4) + k.S('M-12,-30C-8,-28 -4,-26 0,-24', '#6a9a5a', 1.2);
    o += k.P(d + 'Z', k.lg([[0, '#ecd4ff'], [0.5, '#a878e8'], [1, '#6e40b0']], 0, 0, 1, 1), k.inked(1.3));
    o += k.S(`M${x},${y}L${x},${y - 10}M${x},${y}L${x + 9},${y - 3}M${x},${y}L${x - 9},${y - 3}`, '#f4e8ff', 0.8, ' opacity=".7"');
    o += k.P(`M${x - 3},${y + 2}L${x},${y - 6}L${x + 3},${y + 2}Z`, '#ffd84a', k.inked(0.8));
    // two berries hanging from the tip: one ripe (deep violet, glossy), one green
    o += k.C(14, -2, 5, k.rg([[0, '#d8f0a0'], [0.5, '#7ab04a'], [1, '#3a6a2a']], 0.35, 0.3, 0.7), k.inked(1.2));
    o += k.C(21, 2, 7.4, k.rg([[0, '#d0a8f0'], [0.35, '#7a48a0'], [1, '#4a2864']], 0.35, 0.3, 0.7), k.inked(1.4));
    o += k.C(18.4, -1, 2, '#ffffff', ' opacity=".85"');
    o += k.backRim('M27,0C28,5 25,9 21,10');
    o += k.P('M16,-9L20,-6L24,-9L22,-11L20,-9L18,-11Z', '#6a9a5a', k.inked(0.8));
    // three drops of venom falling (the accent)
    const drop = (x: number, y: number, r: number) =>
      k.P(`M${x},${y - r * 2}C${x + r},${y - r * 0.6} ${x + r},${y + r} ${x},${y + r}C${x - r},${y + r} ${x - r},${y - r * 0.6} ${x},${y - r * 2}Z`, k.rg([[0, '#f0ffb0'], [0.5, '#8aff4a'], [1, '#2aa83a']], 0.4, 0.4, 0.7), k.inked(0.9));
    o += drop(21, 17, 3) + drop(22, 28, 2.6) + drop(21, 38, 2.2);
    return o;
  },
};
