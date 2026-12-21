import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CARDS } from '../../../data/cards';
import { cardArtSvg, clearCardArtCache } from '../CardArt';
import { CAPS, MD_PIPS, RITE_PIPS, mdPipRow, pipCount, ritePipBottom, ritePipLeft } from '../integration';
import { buildScene } from '../scene';
import { Svg } from '../svg';
import { Kit, MATERIALS } from './kit';
import * as CHUNK from './art-subjects';
import { ALL_TARGETS, DEFERRED, SUBJECT_TARGETS, V03X_STOP_LIST } from './targets';
import { SUBJECT_VERSIONS, hasDrawnSubject, loadSubjects, loadedSubject, onSubjectsLoaded, setSubjectChunk, subjectsLoaded } from './registry';

const byId = new Map(CARDS.map((c) => [c.id, c]));
const ids = Object.keys(SUBJECT_VERSIONS);

function useChunk(): void {
  setSubjectChunk({ SUBJECTS: CHUNK.SUBJECTS, MOTIFS: CHUNK.MOTIFS, makeKit: CHUNK.makeKit });
  clearCardArtCache();
}

afterEach(() => {
  setSubjectChunk(null);
  clearCardArtCache();
});

describe('subject registry', () => {
  it('lists exactly the subjects in the chunk, at the same versions', () => {
    expect(Object.keys(CHUNK.SUBJECTS).sort()).toEqual([...ids].sort());
    for (const [id, def] of Object.entries(CHUNK.SUBJECTS)) {
      expect(def.id).toBe(id);
      expect(def.version).toBe(SUBJECT_VERSIONS[id]);
      expect(Number.isInteger(def.version) && def.version >= 1).toBe(true);
    }
  });

  it('only names real cards', () => {
    for (const id of ids) expect(byId.has(id), id).toBe(true);
    expect(hasDrawnSubject('sh_hushwing_owl')).toBe(true);
    expect(hasDrawnSubject('ember_fox_that_does_not_exist')).toBe(false);
    expect(hasDrawnSubject('toString')).toBe(false);
  });

  it('starts without the chunk and tells listeners once it arrives', async () => {
    expect(subjectsLoaded()).toBe(false);
    expect(loadedSubject('sh_hushwing_owl')).toBeUndefined();
    let calls = 0;
    onSubjectsLoaded(() => calls++);
    const mod = await loadSubjects();
    expect(mod).not.toBeNull();
    expect(subjectsLoaded()).toBe(true);
    expect(calls).toBe(1);
    expect(loadedSubject('sh_hushwing_owl')?.id).toBe('sh_hushwing_owl');
    // already loaded: called right away
    onSubjectsLoaded(() => calls++);
    expect(calls).toBe(2);
  });
});

describe('subject targets (7.2 step 3)', () => {
  it('name real cards, and the mythic list is every mythic', () => {
    for (const id of ALL_TARGETS) expect(byId.has(id), id).toBe(true);
    const mythics = CARDS.filter((c) => c.rarity === 'mythic').map((c) => c.id);
    expect([...SUBJECT_TARGETS.mythic].sort()).toEqual(mythics.sort());
  });

  it('are drawn, except the ones the time-box deferred (listed by name)', () => {
    const missing = ALL_TARGETS.filter((id) => !hasDrawnSubject(id));
    expect(missing.sort()).toEqual([...DEFERRED].sort());
  });

  it('never leave a mythic on its emoji once the chunk is in', () => {
    useChunk();
    for (const id of SUBJECT_TARGETS.mythic) {
      expect(DEFERRED).not.toContain(id);
      expect(buildScene(byId.get(id)!).subject.drawn, id).toBe(true);
    }
  });

  it('never leave a listed rite on its emoji once the chunk is in (the iPhone list)', () => {
    // the 21 rites of the Drop 2 stop list, Veil of River Mist, Deepwell Insight and Oath of the Terraces
    expect(SUBJECT_TARGETS.rite.length).toBe(24);
    expect(new Set(SUBJECT_TARGETS.rite).size).toBe(24);
    const glyphs = new Set<string>();
    for (const id of SUBJECT_TARGETS.rite) {
      const def = byId.get(id)!;
      expect(def.type, id).toBe('rite');
      expect(SUBJECT_VERSIONS[id], id).toBeGreaterThanOrEqual(1);
      expect(DEFERRED).not.toContain(id);
      glyphs.add(def.glyph.replace(/\uFE0F/g, ''));
      // before the chunk: the emoji stands in (never blank)
      expect(cardArtSvg(def), id).toContain('<text');
    }
    useChunk();
    for (const id of SUBJECT_TARGETS.rite) {
      const def = byId.get(id)!;
      const scene = buildScene(def);
      expect(scene.subject.drawn, id).toBe(true);
      expect(scene.subject.motif, id).toBe(true);
      for (const variant of ['full', 'portrait'] as const) expect(cardArtSvg(def, variant), `${id} ${variant}`).not.toContain('<text');
    }
    // no other rite slips in on one of these emoji without a drawing
    for (const def of CARDS) {
      if (def.type !== 'rite' || !glyphs.has(def.glyph.replace(/\uFE0F/g, ''))) continue;
      expect(hasDrawnSubject(def.id), `${def.id} shows ${def.glyph}`).toBe(true);
    }
  });

  it('name the cards still on a face, UI-symbol or modern emoji for v0.3.x (R2-ART-03)', () => {
    const stop = Object.keys(V03X_STOP_LIST);
    expect(stop.length).toBe(22);
    const glyphs = new Set<string>();
    for (const id of stop) {
      const def = byId.get(id);
      expect(def, id).toBeDefined();
      expect(hasDrawnSubject(id), `${id} is drawn: take it off the list`).toBe(false);
      expect(ALL_TARGETS).not.toContain(id);
      glyphs.add(def!.glyph.replace(/\uFE0F/g, ''));
    }
    // the faces and UI symbols the review named are all on it
    for (const id of ['bd_the_bell_left_unrung', 'ec_ti_deepwater_lullaby', 'elder_solcinder', 'ta_drowsing_moon_charm', 'sh_moonless_banquet']) expect(stop).toContain(id);
    // no other undrawn card shows one of these emoji (a shrine shows its sigils, not its glyph)
    for (const def of CARDS) {
      if (!glyphs.has(def.glyph.replace(/\uFE0F/g, '')) || hasDrawnSubject(def.id) || !cardArtSvg(def, 'full').includes('<text')) continue;
      expect(stop, `${def.id} shows ${def.glyph}`).toContain(def.id);
    }
  });

  it('list every undrawn card whose art shows a square picture tile or a comic symbol (CONTENT-01)', () => {
    useChunk();
    // square picture tiles (a framed scene: sunrise, night sky, fireworks, moon viewing, shooting
    // star, city views) and comic or UI symbols (thought bubble, diamond with a dot, crash, sweat
    // drops, dash): a picture inside the card's own scene
    const DENY = [
      0x1f301, 0x1f303, 0x1f304, 0x1f305, 0x1f306, 0x1f307, 0x1f309, 0x1f30c, 0x1f320, 0x1f386, 0x1f387, 0x1f391, 0x1f4a0, 0x1f4a5, 0x1f4a6,
      0x1f4a8, 0x1f4ad,
    ];
    const stop = Object.keys(V03X_STOP_LIST);
    const shown: string[] = [];
    for (const def of CARDS) {
      if (![...def.glyph].some((ch) => DENY.includes(ch.codePointAt(0)!))) continue;
      if (!cardArtSvg(def, 'full').includes('<text')) continue; // drawn: the emoji never shows
      shown.push(def.id);
      expect(stop, `${def.id} shows ${def.glyph}`).toContain(def.id);
    }
    expect(shown.length).toBe(12);
  });
});

describe('drawn subjects', () => {
  beforeEach(useChunk);

  it('replace the emoji, deterministically, as well-formed SVG', () => {
    for (const id of ids) {
      const def = byId.get(id)!;
      for (const variant of ['full', 'portrait'] as const) {
        const svg = cardArtSvg(def, variant);
        expect(svg.endsWith('</svg>')).toBe(true);
        expect(svg).not.toMatch(/NaN|undefined|Infinity/);
        for (const m of svg.matchAll(/url\(#([^)]+)\)/g)) expect(svg).toContain(`id="${m[1]}"`);
        expect(cardArtSvg(def, variant)).toBe(svg);
      }
      // no emoji left: the subject is drawn, and a phantom's after-images reuse the drawing
      expect(buildScene(def).subject.drawn).toBe(true);
      expect(cardArtSvg(def), id).not.toContain('<text');
      for (const m of cardArtSvg(def).matchAll(/<use href="#([^"]+)"/g)) expect(cardArtSvg(def)).toContain(`<g id="${m[1]}"`);
    }
  });

  it('differ from the emoji art they replace and stay a reasonable size', () => {
    for (const id of ids) {
      const def = byId.get(id)!;
      const drawn = cardArtSvg(def);
      setSubjectChunk(null);
      const emoji = cardArtSvg(def);
      useChunk();
      expect(drawn).not.toBe(emoji);
      expect(drawn.length).toBeLessThan(48 * 1024);
    }
  });

  it('reach past the pip line (HEAD_LINE) by at most 8% and keep the sm crop around them', () => {
    for (const id of ids) {
      const scene = buildScene(byId.get(id)!);
      expect(scene.subject.overflow).toBeLessThanOrEqual(CAPS.overflow + 1e-9);
      const [, y, , h] = scene.portrait;
      // the crop shows the subject's top (a little cut is allowed for the tallest) and its feet
      expect(y).toBeLessThanOrEqual(scene.subject.top + 0.1 * (scene.subject.ground - scene.subject.top));
      expect(y + h).toBeGreaterThanOrEqual(scene.subject.ground - 2);
      // and its width keeps every marked head (a spirit's heads, a rite's main read: R2-ART-05)
      const [x, , w] = scene.portrait;
      for (const head of scene.subject.heads ?? []) {
        expect(head[0], `${id}: head ${head.map(Math.round).join(',')} in the sm crop from x ${Math.round(x)}`).toBeGreaterThanOrEqual(x - 1);
        expect(head[2], `${id}: head ${head.map(Math.round).join(',')} in the sm crop to x ${Math.round(x + w)}`).toBeLessThanOrEqual(x + w + 1);
      }
    }
  });

  it('dress Pebblefist Initiate in its own idiom, not a famous fighter (P9-ART-03)', () => {
    const svg = cardArtSvg(byId.get('st_pebblefist_initiate')!);
    // no red headband, no white training gi, no speed streaks
    expect(svg).not.toContain('#c8322a');
    expect(svg).not.toContain('#e0dcd0');
    expect(SUBJECT_VERSIONS.st_pebblefist_initiate).toBeGreaterThanOrEqual(2);
    expect(CHUNK.SUBJECTS.st_pebblefist_initiate?.version).toBe(SUBJECT_VERSIONS.st_pebblefist_initiate);
  });

  it("keep every mythic spirit's head clear of the md cost pips (P9-ART-02)", () => {
    const spirits = ids.map((id) => byId.get(id)!).filter((d) => d.rarity === 'mythic' && d.type === 'spirit');
    expect(spirits.length).toBe(8);
    for (const def of spirits) {
      const marked = CHUNK.SUBJECTS[def.id]?.head ?? [];
      expect(marked.length, `${def.id} marks its heads`).toBeGreaterThan(0);
      const scene = buildScene(def);
      const heads = scene.subject.heads!;
      expect(heads.length).toBe(marked.length);
      const [x0, y0, x1, y1] = mdPipRow(def);
      // the subject group's own translate and scale (its scale is printed to 0.1, so within 3 units)
      const g = [...scene.svg.render('0 0 320 240').matchAll(/<g transform="translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+) ([-\d.]+)\)">/g)].pop()!;
      const [tx, ty, ax, ay] = g.slice(1, 5).map(Number);
      heads.forEach((head, i) => {
        const clear = head[2] <= x0 - MD_PIPS.clear || head[0] >= x1 || head[3] < y0 || head[1] > y1;
        expect(clear, `${def.id}: head ${head.map(Math.round).join(',')} vs pips ${[x0, y0, x1, y1].join(',')}`).toBe(true);
        expect(head[0], `${def.id} stays in the picture`).toBeGreaterThanOrEqual(0);
        // the box is where the drawing is
        const h = marked[i]!;
        const xs = [tx + h[0] * ax, tx + h[2] * ax].sort((a, b) => a - b);
        for (const [got, want] of [
          [head[0], xs[0]],
          [head[2], xs[1]],
          [head[1], ty + h[1] * ay],
        ])
          expect(Math.abs(got - want), def.id).toBeLessThan(3);
      });
    }
    // the Nesting Guardian marks its three dolls' heads one by one
    expect(CHUNK.SUBJECTS.ec_mu_lacquered_nesting_guardian?.head?.length).toBe(3);
    // the model is the measured row: three discs on a 150 px face start at x 163
    expect(pipCount({ generic: 3, pips: ['bloom', 'bloom'] })).toBe(3);
    expect(mdPipRow(byId.get('pr_gardenmother_peacock')!)[0]).toBe(163);
    expect(SUBJECT_VERSIONS.pr_lamp_bound_bargainer).toBeGreaterThanOrEqual(2);
  });

  it("keep every drawn rite's main read clear of the cost pips on the smallest faces (R2-ART-01)", () => {
    const rites = SUBJECT_TARGETS.rite.map((id) => byId.get(id)!);
    expect(rites.length).toBe(24);
    for (const def of rites) {
      const marked = CHUNK.SUBJECTS[def.id]?.head ?? [];
      expect(marked.length, `${def.id} marks its main read`).toBeGreaterThan(0);
      const scene = buildScene(def);
      const heads = scene.subject.heads!;
      expect(heads.length).toBe(marked.length);
      const left = ritePipLeft(def) - RITE_PIPS.clear;
      const bottom = ritePipBottom(scene.subject.top);
      const g = [...scene.svg.render('0 0 320 240').matchAll(/<g (?:id="[^"]*" )?transform="translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+) ([-\d.]+)\)">/g)].pop()!;
      const [tx, ty, ax, ay] = g.slice(1, 5).map(Number);
      heads.forEach((head, i) => {
        const clear = head[2] <= left || head[1] >= bottom;
        expect(clear, `${def.id}: main read ${head.map(Math.round).join(',')} vs pips from x ${left}, down to y ${Math.round(bottom)}`).toBe(true);
        expect(head[0], `${def.id} stays in the picture`).toBeGreaterThanOrEqual(0);
        // the box is where the drawing is
        const h = marked[i]!;
        const xs = [tx + h[0] * ax, tx + h[2] * ax].sort((a, b) => a - b);
        for (const [got, want] of [
          [head[0], xs[0]],
          [head[2], xs[1]],
          [head[1], ty + h[1] * ay],
        ])
          expect(Math.abs(got - want), def.id).toBeLessThan(3);
      });
    }
    // the model is the measured row on the compact md face at 360x640 (107 px): three discs start at x 124
    expect(ritePipLeft(byId.get('ec_bl_hornblast_of_the_wild')!)).toBe(124);
    // the rites the review found under the pips, and the six redrawn ones, moved past their first version
    for (const id of ['ec_bl_hornblast_of_the_wild', 'st_oath_of_ten_thousand_stones', 'em_cinderstorm_revel', 'bd_mouth_of_the_koi', 'ec_sh_blackpetal_kiss', 'ti_riding_the_swell', 'seal_of_stillness', 'ec_sh_gnawed_memory', 'oath_of_the_terraces'])
      expect(SUBJECT_VERSIONS[id], id).toBeGreaterThanOrEqual(2);
  });

  it('draw with the element ink, never pure black outlines', () => {
    for (const id of ids) {
      const svg = cardArtSvg(byId.get(id)!);
      expect(svg).not.toMatch(/stroke="#000(000)?"/);
    }
  });
});

describe('dark subjects on night scenes (WP-20)', () => {
  const night = { el: 'shade' as const, ink: '#141028', light: '#e8e0ff', glow: '#c8a8ff', foliage: ['#22562c', '#4f9a4a', '#9ade7a'] as [string, string, string], particles: ['#ffffff'], dark: 1 };

  it('cap the back rim at 40% (7.4) and draw it in the scene light', () => {
    const k = CHUNK.makeKit(new Svg(), night);
    expect(k.backRim('M0,0L10,10')).toContain('opacity=".4"');
    expect(k.backRim('M0,0L10,10', 1, 0.9)).toContain('opacity=".4"');
    expect(k.backRim('M0,0L10,10', 1, 0.3)).toContain('opacity=".3"');
    expect(k.backRim('M0,0L10,10')).toContain(`stroke="${night.light}"`);
    expect(Kit.BACK_RIM_MAX).toBe(0.4);
  });

  it('draw a halo as a gradient that fades to nothing, with no blur', () => {
    const s = new Svg();
    const halo = CHUNK.makeKit(s, night).halo(0, 0, 20, 30);
    expect(halo).toMatch(/^<ellipse [^>]*fill="url\(#[^)]+\)"\/>$/);
    expect(halo).not.toContain('filter');
    const doc = s.render('0 0 10 10');
    expect(doc).toMatch(/<radialGradient[^>]*>.*stop-opacity="0"\/><\/radialGradient>/);
  });

  it('bump the redrawn subjects past their first version', () => {
    // the subjects WP-20 lifted (the review's dark-on-dark list and the bench's part 5)
    for (const id of ['sh_pale_lantern_drinker', 'sh_restless_revenant', 'hollow_reaper', 'pactbound_shadow', 'bd_the_wick_trimmer', 'ec_sh_dusk_debt_collector', 'ec_sh_barrowlight_necromancer', 'mu_gourdflame_specter', 'sh_masquer_of_stolen_dreams', 'sh_mournscarab', 'sh_hushwing_owl', 'em_flameblade_duelist', 'bd_okuma_sells_fireworks']) {
      expect(SUBJECT_VERSIONS[id], id).toBeGreaterThanOrEqual(2);
      expect(CHUNK.SUBJECTS[id].version, id).toBe(SUBJECT_VERSIONS[id]);
    }
    expect(SUBJECT_VERSIONS.ec_sh_umbravore_the_lantern_eater).toBeGreaterThanOrEqual(3);
  });

  it("draw the Lamp-Bound Bargainer as its own lamp spirit, not a famous film's (CONTENT-06)", () => {
    // v2 had a purple-skinned, topknotted smoke spirit with folded arms over a gold sauce-boat
    // oil lamp; v3 is a hooded ink-wash spirit over a celadon lamp-censer, one hand open in offer
    expect(SUBJECT_VERSIONS.pr_lamp_bound_bargainer).toBe(3);
    expect(CHUNK.SUBJECTS.pr_lamp_bound_bargainer.version).toBe(3);
    const s = new Svg();
    const body = CHUNK.SUBJECTS.pr_lamp_bound_bargainer.draw(CHUNK.makeKit(s, night));
    const doc = s.render('0 0 10 10') + body;
    expect(doc).not.toContain('#a88ae0');
    for (const tone of MATERIALS.bronze) expect(doc).not.toContain(tone);
    expect(doc).toContain(MATERIALS.glaze[1]);
  });

  it('keep the dark figures dark and lift the rest above the near-black they had', () => {
    // a dark cloth's darkest stop stays at L* 9 or more (it was 3-6), so the scene's night can still be told from it
    const darkest = (svg: string): number => {
      const lum = (hex: string): number => {
        const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
        return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y;
      };
      return Math.min(...[...svg.matchAll(/<stop offset="1" stop-color="(#[0-9a-f]{6})"/g)].map((m) => lum(m[1])));
    };
    for (const id of ['sh_pale_lantern_drinker', 'hollow_reaper', 'bd_the_wick_trimmer', 'ec_sh_dusk_debt_collector', 'ec_sh_barrowlight_necromancer', 'mu_gourdflame_specter', 'sh_masquer_of_stolen_dreams']) {
      const s = new Svg();
      const body = CHUNK.SUBJECTS[id].draw(CHUNK.makeKit(s, night));
      expect(body.length, id).toBeGreaterThan(0);
      expect(darkest(s.render('0 0 10 10')), id).toBeGreaterThanOrEqual(9);
    }
  });
});
