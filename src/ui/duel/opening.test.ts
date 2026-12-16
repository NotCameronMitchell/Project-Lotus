import { beforeAll, describe, expect, it } from 'vitest';
import { useTestDb } from '../../engine/testkit';
import { cardCost, CURVE_LABELS, openingSummary } from './opening';

beforeAll(useTestDb);

describe('the opening hand summary (LR-16)', () => {
  it('counts the shrines and puts every other card in its cost column', () => {
    // Zap costs 1 (a pip), Pebble 1, Moss Bear 3, Big Oak 5.
    expect(cardCost('zap')).toBe(1);
    expect(cardCost('moss_bear')).toBe(3);
    expect(cardCost('big_oak')).toBe(5);
    const s = openingSummary(['shrine_ember', 'zap', 'pebble', 'moss_bear', 'big_oak', 'shrine_ember', 'pebble']);
    expect(s.shrines).toBe(2);
    expect(s.others).toBe(5);
    expect(CURVE_LABELS).toEqual(['1', '2', '3', '4', '5+']);
    expect(s.curve).toEqual([3, 0, 1, 0, 1]);
  });

  it('an empty hand or a hand of shrines has an empty curve', () => {
    expect(openingSummary([])).toEqual({ shrines: 0, curve: [0, 0, 0, 0, 0], others: 0 });
    expect(openingSummary(['shrine_ember']).curve.every((n) => n === 0)).toBe(true);
  });
});

describe('the opening-hand card width (LR-16)', () => {
  it('is as large as the screen allows, with the next card peeking in', async () => {
    const { openingCardWidth } = await import('./Overlays');
    // 390×844: by width (358 / 1.6).
    expect(openingCardWidth({ width: 390, height: 844 })).toBe(223);
    // 360×640: by height ((640 − 380) / 1.4).
    expect(openingCardWidth({ width: 360, height: 640 })).toBe(185);
    // Never under 120, never over 240.
    expect(openingCardWidth({ width: 320, height: 480 })).toBe(120);
    expect(openingCardWidth({ width: 1200, height: 1400 })).toBe(240);
  });
});
