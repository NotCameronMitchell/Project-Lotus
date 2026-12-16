import { describe, expect, it } from 'vitest';
import { TITLE_FLOOR_PX, titleShrinkSizes } from './titleFit';

describe('the phase title shrinks to fit, never under the 12 px floor (5.2, LR-01)', () => {
  it('at 390 (15 px) it may try 14, 13 and 12 px', () => {
    expect(titleShrinkSizes(15)).toEqual([14, 13, 12]);
  });

  it('at 360 (14 px) it stops at 12 px: no 11 px title (the P6b gate 360 smoke failure)', () => {
    expect(TITLE_FLOOR_PX).toBe(12);
    expect(titleShrinkSizes(14)).toEqual([13, 12]);
  });

  it('a title already at the floor does not shrink', () => {
    expect(titleShrinkSizes(12)).toEqual([]);
    expect(titleShrinkSizes(12.5)).toEqual([]);
    for (const base of [12, 13, 14, 15, 16]) for (const px of titleShrinkSizes(base)) expect(px).toBeGreaterThanOrEqual(TITLE_FLOOR_PX);
  });
});
