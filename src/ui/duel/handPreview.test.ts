import { describe, expect, it } from 'vitest';
import { playLabel, previewCardWidth } from './HandPreview';
import type { PlayCheck } from './logic';

const check = (over: Partial<PlayCheck>): PlayCheck => ({ kind: 'cast', ok: true, targets: [], needsChoice: false, ...over }) as PlayCheck;

describe('FC-19 hand preview', () => {
  it('lifts the card to 60% of the screen width when the screen is tall enough', () => {
    expect(previewCardWidth({ width: 390, height: 844 }, 84)).toBe(234);
    expect(previewCardWidth({ width: 360, height: 640 }, 64)).toBe(216);
  });

  it('shrinks it to fit a short screen, never under 120 px', () => {
    const w = previewCardWidth({ width: 320, height: 520 }, 60);
    expect(w).toBeLessThan(192);
    expect(w * 1.4 + 104 + 64 + 60 * 1.4 + 38).toBeLessThanOrEqual(520);
    expect(previewCardWidth({ width: 320, height: 300 }, 60)).toBe(120);
  });

  it('is never wider than 60% of a phone-wide column on a large screen', () => {
    expect(previewCardWidth({ width: 1200, height: 1400 }, 86)).toBe(288);
  });

  it('labels Play by what happens next', () => {
    expect(playLabel(check({ kind: 'shrine' }))).toEqual({ label: 'Play shrine' });
    // WP14-PHONE-08: the target prompt is a sub-line, so the label keeps 0b.5's 12 characters.
    expect(playLabel(check({ needsChoice: true }))).toEqual({ label: 'Play', sub: 'choose target' });
    expect(playLabel(check({ needsChoice: true, autoTarget: { kind: 'player', player: 'enemy' } as PlayCheck['autoTarget'] }))).toEqual({ label: 'Play' });
    expect(playLabel(check({}))).toEqual({ label: 'Play' });
  });
});
