import { describe, expect, it } from 'vitest';
import type { Keyword } from '../../engine';
import { tileKeywords } from './Field';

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
