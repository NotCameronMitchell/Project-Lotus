import { describe, expect, it } from 'vitest';
import { CARDS } from '../../data/cards';
import { ICONS } from '../components/icons/iconData';
import { cardArtSvg } from './CardArt';
import { buildScene } from './scene';
import { shrineSigil } from './sigils';
import { Svg } from './svg';

const shrines = CARDS.filter((c) => c.type === 'shrine');
const talismans = CARDS.filter((c) => c.type === 'talisman');
const style = { ink: '#141028', light: '#ffffff' };

describe('shrine sigils (7.2 step 5)', () => {
  it('replace the orb emoji on every shrine', () => {
    expect(shrines.length).toBeGreaterThanOrEqual(15);
    for (const c of shrines) {
      const scene = buildScene(c);
      expect(scene.subject.sigil, c.id).toBe(true);
      const svg = cardArtSvg(c);
      // no emoji text left in a shrine's art
      expect(svg, c.id).not.toContain('<text');
      expect(svg).not.toMatch(/NaN|undefined|Infinity/);
      for (const m of svg.matchAll(/url\(#([^)]+)\)/g)) expect(svg).toContain(`id="${m[1]}"`);
    }
  });

  it('cut each element mark in, one medallion per element (two for a dual shrine)', () => {
    for (const c of shrines) {
      const svg = cardArtSvg(c);
      for (const el of c.elements) expect(svg, `${c.id} ${el}`).toContain(ICONS[el].s);
      const marks = (svg.match(/<g transform="translate\([^)]*\) scale\([^)]*\)"><(?:path|use) /g) ?? []).length;
      expect(marks, c.id).toBeGreaterThanOrEqual(c.elements.length);
    }
  });

  it('are deterministic, draw no random numbers, and use no filters', () => {
    const draw = (els: Parameters<typeof shrineSigil>[4]) => {
      const s = new Svg();
      s.add(shrineSigil(s, 160, 120, 30, els, style));
      return s.render('0 0 320 240');
    };
    const a = draw(['tide', 'ember']);
    expect(draw(['tide', 'ember'])).toBe(a);
    expect(a).not.toContain('filter=');
    // the first element sits in front: its mark is used last
    const idOf = (d: string) => new RegExp(`<path id="([^"]+)" d="${d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`).exec(a)![1];
    expect(a.lastIndexOf(`#${idOf(ICONS.tide.s)}"`)).toBeGreaterThan(a.lastIndexOf(`#${idOf(ICONS.ember.s)}"`));
    expect(draw([])).toContain(ICONS.energy.s);
  });
});

describe('talisman still life (AU-05)', () => {
  it('sets every talisman on a table, without the old pedestal or spotlight', () => {
    for (const c of talismans) {
      const svg = cardArtSvg(c);
      expect(svg).not.toMatch(/NaN|undefined|Infinity/);
      const scene = buildScene(c);
      // the object stands on the table top, above the ground line
      expect(scene.subject.ground, c.id).toBeGreaterThan(scene.subject.top);
    }
  });
});
