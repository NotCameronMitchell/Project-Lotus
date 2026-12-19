import { describe, expect, it } from 'vitest';
import { toastSpot } from './toastSpot';

const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });

describe('toastSpot (a duel toast covers no spirit, and his bar only as a last resort)', () => {
  const toast = box(40, 64, 320, 108);
  const hand = box(0, 520, 360, 640);

  it('keeps the usual spot when it covers nothing', () => {
    expect(toastSpot(toast, hand, [box(60, 120, 140, 220)])).toEqual({ at: 'top' });
  });

  it('moves over the hand area, centred, when the usual spot covers a spirit', () => {
    expect(toastSpot(toast, hand, [box(60, 80, 140, 200)])).toEqual({ at: 'hand', top: 558 });
  });

  it('falls back to the enemy bar when there is no hand, or no room in it', () => {
    const spirit = box(60, 80, 140, 200);
    expect(toastSpot(toast, null, [spirit])).toEqual({ at: 'bar' });
    expect(toastSpot(toast, box(0, 600, 360, 640), [spirit])).toEqual({ at: 'bar' });
    // A preview over the hand keeps the hand spot from being used.
    expect(toastSpot(toast, hand, [spirit, box(20, 480, 340, 620)])).toEqual({ at: 'bar' });
  });

  it('half a pixel of touch is not a cover', () => {
    expect(toastSpot(toast, hand, [box(60, 107.6, 140, 200)])).toEqual({ at: 'top' });
  });
});
