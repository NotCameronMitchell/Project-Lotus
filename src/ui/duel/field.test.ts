import { describe, expect, it } from 'vitest';
import type { Keyword } from '../../engine';
import { edgeShift, focusStarts, inView, thicketAbove, tileKeywords } from './Field';

const KWS: Keyword[] = ['swift', 'drift', 'ward', 'thorns', 'venom', 'vigil', 'kindle'];

describe('tileKeywords', () => {
  it('shows up to 3 keywords in a column', () => {
    expect(tileKeywords(KWS.slice(0, 3), 60)).toEqual({ shown: KWS.slice(0, 3), more: 0, grid: false });
  });

  it('uses a 2-column grid for more, with a "+N" chip when they do not fit', () => {
    expect(tileKeywords(KWS.slice(0, 6), 100)).toEqual({ shown: KWS.slice(0, 6), more: 0, grid: true });
    expect(tileKeywords(KWS, 100)).toEqual({ shown: KWS.slice(0, 5), more: 2, grid: true });
    // Narrow tiles: 2x2 at most.
    expect(tileKeywords(KWS.slice(0, 4), 70)).toEqual({ shown: KWS.slice(0, 4), more: 0, grid: true });
    expect(tileKeywords(KWS.slice(0, 6), 70)).toEqual({ shown: KWS.slice(0, 3), more: 3, grid: true });
  });
});

describe('edgeShift (P4-PROD-03: a Thicket chip stays on screen)', () => {
  it('leaves a box that fits alone, and slides one that sticks out back inside', () => {
    expect(edgeShift(100, 200, 4, 386)).toBe(0);
    // The last tile of a row at 390: its centred chip would end at 395.
    expect(edgeShift(295, 395, 4, 386)).toBe(-9);
    // The first tile: it would start at -6.
    expect(edgeShift(-6, 94, 4, 356)).toBe(10);
  });

  it('a box wider than the room keeps its left edge in', () => {
    expect(edgeShift(-20, 400, 4, 356)).toBe(24);
  });
});

describe('focusStarts / inView (Drop 1 stop list: the attack step does not re-scroll the row)', () => {
  it('scrolls when a focus begins, or when the row begins to scroll', () => {
    expect(focusStarts({ key: '', scrolls: true }, 'a', true)).toBe(true);
    expect(focusStarts({ key: 'a', scrolls: false }, 'a', true)).toBe(true);
  });

  it('leaves the row alone while the focus set only changes (a tap adds or drops an attacker)', () => {
    expect(focusStarts({ key: 'a', scrolls: true }, 'a,b', true)).toBe(false);
    expect(focusStarts({ key: 'a,b', scrolls: true }, 'b', true)).toBe(false);
  });

  it('never scrolls with no focus or a row that fits', () => {
    expect(focusStarts({ key: '', scrolls: true }, '', true)).toBe(false);
    expect(focusStarts({ key: '', scrolls: false }, 'a', false)).toBe(false);
  });

  it('a tile is in view only when it shows whole (1 px of slack)', () => {
    const view = { left: 100, right: 300 };
    expect(inView(view, 100, 70)).toBe(true);
    expect(inView(view, 231, 70)).toBe(true);
    expect(inView(view, 240, 70)).toBe(false);
    expect(inView(view, 60, 70)).toBe(false);
  });
});

describe('thicketAbove (Drop 2 carry: an enemy Thicket off the phase bar at 360x640)', () => {
  const r = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
  const bar = r(8, 212, 352, 283);
  const below = r(90, 208, 170, 234);
  const above = r(90, 62, 170, 80);

  it('goes above when below would sit on the bar and the room above holds it', () => {
    expect(thicketAbove(below, above, bar, 58, [r(80, 84, 178, 208)])).toBe(true);
  });

  it('stays below when it clears the bar (390x844), or there is no bar', () => {
    expect(thicketAbove(r(90, 258, 170, 284), r(90, 100, 170, 118), r(8, 298, 382, 374), 62, [])).toBe(false);
    expect(thicketAbove(below, above, null, 58, [])).toBe(false);
  });

  it('stays below when his bar or another tile takes the room above', () => {
    expect(thicketAbove(below, above, bar, 70, [])).toBe(false);
    expect(thicketAbove(below, above, bar, 20, [r(80, 0, 178, 70)])).toBe(false);
  });
});
