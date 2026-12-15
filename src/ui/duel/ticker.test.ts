import { describe, expect, it } from 'vitest';
import type { NoticeFx } from './fx';
import { pickTicker } from './Ticker';

const n = (id: number, delay = 0): NoticeFx => ({ id, text: `notice ${id}`, delay });

describe('LR-07 ticker', () => {
  it('shows the notice that started last; the ones it replaced count as "+N more"', () => {
    const list = [n(1), n(2, 300), n(3, 600)];
    const starts = new Map([
      [1, 1000],
      [2, 1300],
      [3, 1600],
    ]);
    expect(pickTicker(list, starts, new Set(), 999).current).toBeNull();
    expect(pickTicker(list, starts, new Set(), 1000)).toMatchObject({ current: list[0], more: 0 });
    const at = pickTicker(list, starts, new Set(), 1700);
    expect(at.current).toBe(list[2]);
    expect(at.more).toBe(2);
    expect(at.replaced).toEqual([1, 2]);
  });

  it('a replaced notice never comes back when the newer one ends first', () => {
    const list = [n(1)];
    const starts = new Map([[1, 1000]]);
    expect(pickTicker(list, starts, new Set([1]), 2000).current).toBeNull();
  });
});
