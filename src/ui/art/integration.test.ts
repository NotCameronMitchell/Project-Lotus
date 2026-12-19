import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CARDS } from '../../data/cards';
import type { CardDef } from '../../engine/types';
import { cardArtSvg } from './CardArt';
import {
  CAPS,
  EMOJI_FONT_STACK,
  FRAME_TOP,
  HEAD_LINE,
  KEYLINE_SD,
  MD_UNITS_PER_PX,
  PIP_BAND,
  SIZE_KNEE,
  emojiPresentation,
  fitSpiritSize,
  gradeMatrix,
  rimOpacity,
  spiritHeft,
  subjectSize,
} from './integration';
import { buildScene } from './scene';

// shrines show a drawn sigil (7.2 step 5), not an emoji
const SVGS = CARDS.filter((c) => c.type !== 'shrine').map((c) => [c, cardArtSvg(c)] as const);

/** The glyph filters of the integration pass (the ones with a keyline flood). */
function glyphFilters(svg: string): string[] {
  return [...svg.matchAll(/<filter id="[^"]+"[^>]*>(?:(?!<\/filter>).)*feFuncA type="linear" slope="5"(?:(?!<\/filter>).)*<\/filter>/g)].map((m) => m[0]);
}

describe('integration pass: the 7.4 caps', () => {
  it('pins the caps of the plan', () => {
    expect(CAPS).toEqual({ rimOpacity: 0.4, grade: 0.2, keylinePx: 0.6, keylineOpacity: 0.6, emFactor: 0.92, overflow: 0.08 });
    // the keyline blur is about 0.6 CSS px in the md window
    expect(KEYLINE_SD / MD_UNITS_PER_PX).toBeCloseTo(0.6, 2);
    // the md window (aspect 1.91 at 50% 68%) starts 49 units down the 320 × 240 scene
    expect(FRAME_TOP).toBe(49);
  });

  it('gives every emoji subject one glyph filter inside the caps', () => {
    let rims = 0;
    for (const [c, svg] of SVGS) {
      const filters = glyphFilters(svg);
      expect(filters.length, c.id).toBeGreaterThanOrEqual(1);
      for (const fl of filters) {
        // blurs only: no noise, no edge detection, no lighting filters
        expect(fl).not.toMatch(/feTurbulence|feConvolveMatrix|feDiffuseLighting|feSpecularLighting|feMorphology/);
        // keyline in ink at 60%
        expect(fl).toContain(`stdDeviation="${String(KEYLINE_SD).replace(/^0\./, '.')}"`);
        expect(fl).toMatch(/<feFlood flood-color="#[0-9a-f]{6}" flood-opacity="\.6"\/><feComposite in2="d" operator="in" result="k"\/>/);
        // grade: a diagonal multiply that keeps at least 80% of every channel
        const m = /type="matrix" values="([^"]+)" result="g"/.exec(fl);
        expect(m, c.id).not.toBeNull();
        const v = m![1].split(' ').map(Number);
        expect(v.length).toBe(20);
        for (const [i, x] of v.entries()) {
          if (i === 0 || i === 6 || i === 12) {
            expect(x).toBeGreaterThanOrEqual(1 - CAPS.grade - 1e-9);
            expect(x).toBeLessThanOrEqual(1);
          } else if (i === 18) expect(x).toBe(1);
          else expect(x).toBe(0);
        }
        // rim light: at most 40%
        const rim = /<feFlood flood-color="#[0-9a-f]{6}" flood-opacity="([.\d]+)"\/><feComposite in2="e"/.exec(fl);
        if (rim) {
          rims++;
          expect(Number(rim[1])).toBeLessThanOrEqual(CAPS.rimOpacity);
          expect(Number(rim[1])).toBeGreaterThan(0);
        }
      }
    }
    // the rim shows only where the light is right of the subject: some cards, not all
    expect(rims).toBeGreaterThan(SVGS.length * 0.15);
    expect(rims).toBeLessThan(SVGS.length * 0.85);
  });

  it('forces emoji presentation and the Apple-first font stack', () => {
    expect(emojiPresentation('🦊')).toBe('🦊\uFE0F');
    expect(emojiPresentation('❄\uFE0F')).toBe('❄\uFE0F');
    for (const [c, svg] of SVGS) {
      expect(svg, c.id).toContain(`<style>text{font-family:${EMOJI_FONT_STACK}}</style>`);
      const texts = [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
      expect(texts.length, c.id).toBeGreaterThan(0);
      for (const t of texts) expect(t.endsWith('\uFE0F'), `${c.id}: ${t}`).toBe(true);
      // the old per-element font attribute is gone (one rule for the picture)
      expect(svg).not.toContain('font-family="');
    }
  });

  it('keeps the rim off the side of the emoji’s own highlight (upper left)', () => {
    // light at or left of the subject: no rim
    expect(rimOpacity(160, 100)).toBe(0);
    expect(rimOpacity(160, 165)).toBe(0);
    // light well right of it: up to the cap
    expect(rimOpacity(100, 290)).toBe(CAPS.rimOpacity);
    expect(rimOpacity(100, 140)).toBeGreaterThan(0);
    expect(rimOpacity(100, 140)).toBeLessThan(CAPS.rimOpacity);
  });

  it('grades toward the tint without exceeding 20%', () => {
    expect(gradeMatrix('#ffffff', 0.5)).toBe('1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 1 0');
    expect(gradeMatrix('#000000', 0.5)).toBe('.8 0 0 0 0 0 .8 0 0 0 0 0 .8 0 0 0 0 0 1 0');
    expect(gradeMatrix('#000000', 0.1)).toBe('.9 0 0 0 0 0 .9 0 0 0 0 0 .9 0 0 0 0 0 1 0');
  });
});

describe('integration pass: subject scale', () => {
  const spirit = (power: number, toughness: number, generic: number, extra: Partial<CardDef> = {}): CardDef =>
    ({ ...CARDS.find((c) => c.type === 'spirit' && !c.token)!, power, toughness, cost: { generic, pips: [] }, rarity: 'common', token: undefined, ...extra }) as CardDef;

  it('makes a 1/1 small and a 6/6 big (heft from power, toughness and cost)', () => {
    const small = subjectSize(spirit(1, 1, 1));
    const mid = subjectSize(spirit(3, 3, 3));
    const big = subjectSize(spirit(6, 6, 6));
    expect(small).toBeLessThan(80);
    expect(mid).toBeGreaterThan(small);
    expect(big).toBeGreaterThan(mid);
    expect(spiritHeft(spirit(9, 9, 12))).toBe(1);
    expect(spiritHeft(spirit(0, 0, 0))).toBe(0);
    // tokens a little smaller, mythics a little bigger
    expect(subjectSize(spirit(2, 2, 2, { token: true }))).toBeLessThan(subjectSize(spirit(2, 2, 2)));
    expect(subjectSize(spirit(2, 2, 2, { rarity: 'mythic' }))).toBeGreaterThan(subjectSize(spirit(2, 2, 2)));
  });

  it('grows with heft across the real spirits, and big ones reach past the pip line by at most 8%', () => {
    const spirits = CARDS.filter((c) => c.type === 'spirit' && !c.token && c.rarity !== 'mythic' && !(c.keywords ?? []).includes('dread'));
    const rows = spirits.map((c) => ({ heft: spiritHeft(c), size: subjectSize(c) }));
    rows.sort((a, b) => a.heft - b.heft);
    for (let i = 1; i < rows.length; i++) expect(rows[i].size).toBeGreaterThanOrEqual(rows[i - 1].size - 1e-9);
    let breaking = 0;
    for (const c of CARDS) {
      const { subject } = buildScene(c);
      expect(subject.overflow, c.id).toBeLessThanOrEqual(CAPS.overflow + 1e-9);
      if (subject.overflow > 0) breaking++;
    }
    expect(breaking).toBeGreaterThan(0);
  });

  // P8-ART-01: big spirits lost their heads to the cost pips and to short windows.
  it('keeps every spirit’s head under the cost pips (the head line)', () => {
    expect(HEAD_LINE).toBe(FRAME_TOP + PIP_BAND);
    // the pip row covers about the top 0.3 of the md window's 168 units
    expect(PIP_BAND).toBeGreaterThanOrEqual(0.3 * 160);
    const ems: number[] = [];
    for (const c of CARDS) {
      if (c.type !== 'spirit') continue;
      const { subject } = buildScene(c);
      const height = subject.drawn ? subject.ground - subject.top : subject.size * CAPS.emFactor;
      expect(subject.top, c.id).toBeGreaterThanOrEqual(HEAD_LINE - CAPS.overflow * height - 1e-6);
      ems.push(subject.size * CAPS.emFactor);
    }
    // still a clear range: the biggest spirit is well over half again the smallest
    expect(Math.max(...ems) / Math.min(...ems)).toBeGreaterThan(1.6);
  });

  it('presses big spirits into the room in heft order', () => {
    for (const cap of [80, 100, 117, 132]) {
      let last = 0;
      for (let size = 60; size <= 220; size += 2) {
        const v = fitSpiritSize(size, cap);
        expect(v).toBeLessThanOrEqual(cap + 1e-9);
        expect(v).toBeGreaterThanOrEqual(last - 1e-9);
        if (size <= SIZE_KNEE && size <= cap) expect(v).toBe(size);
        last = v;
      }
    }
  });

  it('fits every spirit in the compact window (about 216 of 320 units across)', () => {
    for (const c of CARDS) {
      if (c.type !== 'spirit') continue;
      const { subject } = buildScene(c);
      // the emoji's ink runs a little past its em box: allow 5%
      const half = (subject.width * 1.05) / 2;
      expect(subject.x - half, c.id).toBeGreaterThanOrEqual(52);
      expect(subject.x + half, c.id).toBeLessThanOrEqual(268);
    }
  });

  it('shows the head in the art-short and art-shorter windows at md', () => {
    // card.css moves a short window up to --art-top (scene units, 0.2925cqw each in a
    // 93.6cqw window), never down from its 68% placement
    const css = readFileSync(new URL('../components/card.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.card\.art-short \.card-art > \.card-art-img\.art-full,\s*\.card\.art-shorter \.card-art > \.card-art-img\.art-full \{\s*object-position: 50% max\(68%, calc\(var\(--art-top, 999\) \* -0\.2925cqw\)\);/);
    expect(93.6 / 320).toBeCloseTo(0.2925, 6);
    // md at 150 px and wider: art-short is 30cqw tall, art-shorter 15cqw (93.6cqw wide)
    for (const tall of [30, 15]) {
      const shown = (320 * tall) / 93.6;
      const placed = 0.68 * (240 - shown);
      for (const c of CARDS) {
        if (c.type !== 'spirit') continue;
        const { subject } = buildScene(c);
        const windowTop = Math.min(placed, subject.focus);
        expect(windowTop, `${c.id} at ${tall}cqw`).toBeLessThanOrEqual(subject.top);
        // the window never shows past the scene's bottom
        expect(windowTop + shown).toBeLessThanOrEqual(240);
      }
    }
  });

  it('keeps the sm crop around every subject', () => {
    for (const c of CARDS) {
      const scene = buildScene(c);
      const [x, y, w, h] = scene.portrait;
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x + w).toBeLessThanOrEqual(320 + 1e-6);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y + h).toBeLessThanOrEqual(240 + 1e-6);
      expect(Math.abs(w / h - 176 / 196)).toBeLessThan(0.01);
      const { top, ground } = scene.subject;
      // most of the subject is inside the crop
      const shown = Math.min(ground, y + h) - Math.max(top, y);
      expect(shown / (ground - top), c.id).toBeGreaterThan(0.85);
    }
  });
});
