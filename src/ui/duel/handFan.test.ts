import { describe, expect, it } from 'vitest';
import { FAN_ROOMY, HAND_GAP, HAND_PAD, PEEK_SHARE, STRIP_MIN, handFan, peekLeft, peekSlotAt } from './handFan';
import type { PeekSlot } from './handFan';

const width = (n: number, cw: number, step: number) => cw + step * (n - 1);

describe('LR-02 hand fan', () => {
  it('lays a small hand out side by side', () => {
    const f = handFan(3, 64, 360);
    expect(f).toMatchObject({ step: 64 + HAND_GAP, overlapped: false, compressed: false, scrolls: false });
  });

  it('overlaps to fit, keeping 40% of each card in view up to 8 cards', () => {
    for (const [cw, vw] of [
      [64, 360],
      [84, 390],
    ]) {
      for (let n = 2; n <= FAN_ROOMY; n++) {
        const f = handFan(n, cw, vw);
        expect(f.step).toBeGreaterThanOrEqual(cw * PEEK_SHARE - 0.01);
        expect(f.compressed).toBe(false);
        expect(f.scrolls).toBe(false);
        expect(width(n, cw, f.step)).toBeLessThanOrEqual(vw - HAND_PAD + 1);
      }
    }
  });

  it('compresses beyond 8 cards instead of running off the screen', () => {
    const f = handFan(12, 64, 360);
    expect(f.overlapped).toBe(true);
    expect(f.compressed).toBe(true);
    expect(f.scrolls).toBe(false);
    expect(f.step).toBeGreaterThanOrEqual(STRIP_MIN);
    expect(width(12, 64, f.step)).toBeLessThanOrEqual(360 - HAND_PAD + 1);
    // At 390×844 a 12-card hand still fits.
    expect(handFan(12, 84, 390).scrolls).toBe(false);
  });

  it('never makes a strip narrower than its pips and name tab: a huge hand scrolls', () => {
    const f = handFan(16, 64, 360);
    expect(f.step).toBe(STRIP_MIN);
    expect(f.scrolls).toBe(true);
  });

  it('has nothing to fan before the hand is measured', () => {
    expect(handFan(9, 64, 0)).toMatchObject({ overlapped: false, scrolls: false });
  });
});

describe('LR-02 thumb-peek', () => {
  const slots: PeekSlot[] = [
    { uid: 'a', defId: 'x', left: 10, right: 74, top: 700 },
    { uid: 'b', defId: 'x', left: 40, right: 104, top: 700 },
    { uid: 'c', defId: 'x', left: 70, right: 134, top: 700 },
  ];

  it('finds the card whose strip is under the thumb', () => {
    expect(peekSlotAt(slots, 12)?.uid).toBe('a');
    expect(peekSlotAt(slots, 39)?.uid).toBe('a');
    expect(peekSlotAt(slots, 40)?.uid).toBe('b');
    expect(peekSlotAt(slots, 69)?.uid).toBe('b');
    expect(peekSlotAt(slots, 120)?.uid).toBe('c');
  });

  it('keeps the nearest end card past either end, in any order', () => {
    expect(peekSlotAt(slots, -40)?.uid).toBe('a');
    expect(peekSlotAt(slots, 300)?.uid).toBe('c');
    expect(peekSlotAt([...slots].reverse(), 50)?.uid).toBe('b');
    expect(peekSlotAt([], 50)).toBeNull();
  });

  it('centres the peek over the strip, inside the hand', () => {
    expect(peekLeft({ left: 100, right: 164 }, 130, 100, 0, 360)).toBe(65);
    expect(peekLeft({ left: 0, right: 64 }, 30, 100, 8, 352)).toBe(8);
    expect(peekLeft({ left: 300, right: 364 }, 364, 100, 8, 352)).toBe(252);
    expect(peekLeft({ left: 0, right: 64 }, 64, 400, 8, 352)).toBe(8);
  });
});
