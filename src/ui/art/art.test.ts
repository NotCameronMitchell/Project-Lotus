import { describe, expect, it } from 'vitest';
import { CARDS } from '../../data/cards';
import { cardArtSvg, cardArtUrl, clearCardArtCache } from './CardArt';

describe('procedural card art', () => {
  it('renders every card quickly, compactly and deterministically', () => {
    clearCardArtCache();
    const t0 = performance.now();
    const sizes = CARDS.map((c) => {
      const full = cardArtSvg(c);
      cardArtSvg(c, 'portrait');
      return full.length;
    });
    const ms = performance.now() - t0;
    const avg = sizes.reduce((a, b) => a + b, 0) / sizes.length;
    const max = Math.max(...sizes);
    console.log(`[art] ${CARDS.length} cards in ${ms.toFixed(0)} ms, avg ${(avg / 1024).toFixed(1)} KB, max ${(max / 1024).toFixed(1)} KB`);
    // Generous bounds for slow CI machines; typical desktop numbers are far lower.
    // The integration pass (WP-11: grade, keyline, rim, cast shadow, front grass)
    // adds about 1 KB per card over v0.3.0's 9.6 KB average and 14.4 KB max; the
    // largest cards are now the dual shrines, with two sigils and their approach (AU-05).
    expect(ms).toBeLessThan(1500);
    expect(avg).toBeLessThan(11 * 1024);
    expect(max).toBeLessThan(18.5 * 1024);

    const again = cardArtSvg(CARDS[0]);
    clearCardArtCache();
    expect(cardArtSvg(CARDS[0])).toBe(again);
  });

  it('gives every card a different illustration', () => {
    const seen = new Set(CARDS.map((c) => cardArtSvg(c)));
    expect(seen.size).toBe(CARDS.length);
  });

  it('produces well-formed SVG and data URLs', () => {
    for (const c of CARDS) {
      for (const variant of ['full', 'portrait'] as const) {
        const svg = cardArtSvg(c, variant);
        expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="')).toBe(true);
        expect(svg.endsWith('</svg>')).toBe(true);
        expect(svg).not.toMatch(/NaN|undefined|Infinity/);
        // ids are referenced only if defined
        for (const m of svg.matchAll(/url\(#([^)]+)\)/g)) expect(svg).toContain(`id="${m[1]}"`);
        const url = cardArtUrl(c, variant);
        expect(url.startsWith('data:image/svg+xml;charset=utf-8,%3Csvg')).toBe(true);
        expect(url).not.toMatch(/[<>#"\n]/);
      }
    }
  });
});
