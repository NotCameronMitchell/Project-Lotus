/**
 * WP-19's duel helpers: the playmat and pond strip (AU-09), the card back (AU-11), the low-life
 * alarm (AF-14) and the page-hidden pause of the ambient loops.
 */
import { describe, expect, it } from 'vitest';
import type { SpiritView } from '../../engine';
import { BACK_H, BACK_W, cardBackSvg, cardBackUrl, petalPath as backPetal } from '../components/CardBack';
import { ICON_NAMES } from '../components/icons/iconData';
import { syncPageHidden } from '../feel';
import { HEARTBEAT_GAIN, LOW_LIFE, boardPower, isCracked, lifeAlarm } from './lowLife';
import { MAT_H, MAT_W, matElements, matSplit, playmatSvg, playmatUrl, pondStripSvg, seeded } from './playmat';

describe('the playmat and the pond strip (AU-09)', () => {
  it('shows up to two different elements, in order', () => {
    expect(matElements(['ember', 'ember', 'tide', 'stone'])).toEqual(['ember', 'tide']);
    expect(matElements([])).toEqual([]);
    expect(matElements(undefined)).toEqual([]);
  });

  it('draws the same mat every time for a side and its elements', () => {
    const a = playmatSvg('player', ['bloom', 'tide']);
    expect(playmatSvg('player', ['bloom', 'tide'])).toBe(a);
    expect(playmatSvg('enemy', ['bloom', 'tide'])).not.toBe(a);
    expect(playmatSvg('player', ['ember'])).not.toBe(a);
    expect(a).toContain(`viewBox="0 0 ${MAT_W} ${MAT_H}"`);
    expect(a).toContain('preserveAspectRatio');
    // An original drawing: shapes only, no image or text.
    expect(a).not.toMatch(/<image|<text|href=/);
    expect(playmatUrl('player', ['bloom', 'tide'])).toBe(playmatUrl('player', ['bloom', 'tide']));
    expect(playmatUrl('player', ['bloom', 'tide'])).toMatch(/^url\("data:image\/svg\+xml/);
    expect(pondStripSvg()).toContain('<svg');
  });

  it('a seeded source repeats', () => {
    const r1 = seeded(42);
    const r2 = seeded(42);
    const xs = Array.from({ length: 5 }, () => r1());
    expect(Array.from({ length: 5 }, () => r2())).toEqual(xs);
    for (const x of xs) expect(x >= 0 && x < 1).toBe(true);
  });

  it('meets at the middle of the phase bar, kept inside the board', () => {
    expect(matSplit({ top: 60, height: 500 }, { top: 300, height: 80 })).toBe(280);
    expect(matSplit({ top: 60, height: 500 }, null)).toBeNull();
    expect(matSplit({ top: 60, height: 100 }, { top: 300, height: 80 })).toBe(100);
  });
});

describe('the card back (AU-11)', () => {
  it('is one original drawing, the same each time, at the card shape', () => {
    const svg = cardBackSvg();
    expect(cardBackSvg()).toBe(svg);
    expect(svg).toContain(`viewBox="0 0 ${BACK_W} ${BACK_H}"`);
    expect(svg).not.toMatch(/<image|<text|href=/);
    expect(cardBackUrl()).toMatch(/^data:image\/svg\+xml/);
    expect(BACK_H / BACK_W).toBeCloseTo(1.4, 1);
  });

  it('draws each petal as a closed path', () => {
    const d = backPetal(10, 40, 8);
    expect(d.startsWith('M')).toBe(true);
    expect(d.trim().endsWith('Z')).toBe(true);
  });
});

describe('the low-life alarm (AF-14)', () => {
  const view = (power: number, keywords: string[] = []) => ({ power, keywords }) as unknown as SpiritView;

  it('sums the power his spirits could swing with', () => {
    expect(boardPower([view(3), view(2), view(0), view(-1)])).toBe(5);
    expect(boardPower([view(4, ['rooted']), view(1)])).toBe(1);
  });

  it('cracks the heart at 5 life or less, and sounds low, then lethal', () => {
    expect(LOW_LIFE).toBe(5);
    expect(isCracked(5)).toBe(true);
    expect(isCracked(6)).toBe(false);
    expect(isCracked(0)).toBe(false);
    expect(lifeAlarm(12, 20, false, false)).toBe('off');
    expect(lifeAlarm(4, 2, false, false)).toBe('low');
    expect(lifeAlarm(4, 5, false, false)).toBe('lethal');
    expect(lifeAlarm(12, 0, true, false)).toBe('lethal');
    expect(lifeAlarm(4, 5, false, true)).toBe('off');
    expect(lifeAlarm(0, 5, false, false)).toBe('off');
    expect(HEARTBEAT_GAIN.low).toBeLessThan(HEARTBEAT_GAIN.lethal);
  });
});

describe('icons and the page-hidden pause', () => {
  it('has the new icons: sunrise, moon and the cracked heart', () => {
    for (const n of ['sunrise', 'moon', 'lifeCracked']) expect(ICON_NAMES as readonly string[]).toContain(n);
  });

  it('marks the root while the page is hidden, so ambient loops pause', () => {
    const cls = new Set<string>();
    const documentElement = { classList: { toggle: (c: string, on?: boolean) => (on ? cls.add(c) : cls.delete(c), !!on) } } as unknown as HTMLElement;
    expect(syncPageHidden({ visibilityState: 'hidden', documentElement })).toBe(true);
    expect(cls.has('page-hidden')).toBe(true);
    expect(syncPageHidden({ visibilityState: 'visible', documentElement })).toBe(false);
    expect(cls.has('page-hidden')).toBe(false);
    expect(syncPageHidden(undefined)).toBe(false);
  });
});
