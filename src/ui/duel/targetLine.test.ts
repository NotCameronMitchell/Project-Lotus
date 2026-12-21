import { describe, expect, it } from 'vitest';
import { lineAround, ringOnArt } from './targetLine';

const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });

describe('the enemy cast line runs under the board chrome (Close 2 V1)', () => {
  it('leaves a gap over the phase bar it crosses, and keeps the dash phase', () => {
    // 390x844: his Blackpetal Kiss at the top, your swan below the phase bar (298–374)
    const pieces = lineAround({ x: 195, y: 180 }, { x: 195, y: 472 }, [box(8, 298, 382, 374)]);
    expect(pieces).toHaveLength(2);
    expect(pieces[0].a.y).toBe(180);
    expect(pieces[0].b.y).toBeCloseTo(295);
    expect(pieces[1].a.y).toBeCloseTo(377);
    expect(pieces[1].b.y).toBe(472);
    expect(pieces[1].from).toBeCloseTo(377 - 180);
    // no piece crosses the bar
    for (const p of pieces) for (const y of [p.a.y, p.b.y]) expect(y < 298 || y > 374).toBe(true);
  });

  it('cuts several boxes on a slant, and never the one it ends in', () => {
    // to your portrait: across the phase bar, the energy row, into the player bar
    const a = { x: 160, y: 180 };
    const b = { x: 31, y: 678 };
    const pieces = lineAround(a, b, [box(8, 298, 382, 374), box(0, 609, 390, 652), box(0, 652, 390, 704)]);
    expect(pieces).toHaveLength(3);
    expect(pieces[2].b).toEqual(b);
    for (const p of pieces) {
      for (let i = 0; i <= 20; i++) {
        const y = p.a.y + ((p.b.y - p.a.y) * i) / 20;
        expect(y > 298 - 1 && y < 374 + 1).toBe(false);
        expect(y > 609 - 1 && y < 652 + 1).toBe(false);
      }
    }
  });

  it('draws the whole line when it misses every box, and drops stubs', () => {
    expect(lineAround({ x: 0, y: 0 }, { x: 100, y: 0 }, [box(0, 20, 100, 40)])).toEqual([{ a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, from: 0 }]);
    // two boxes 4 px apart: no 4 px dash between them
    const pieces = lineAround({ x: 0, y: 0 }, { x: 0, y: 100 }, [box(-5, 20, 5, 40), box(-5, 44 + 6, 5, 60)], 0);
    expect(pieces.every((p) => Math.abs(p.b.y - p.a.y) >= 6)).toBe(true);
  });
});

describe('the ring marks the target, not its numbers (Close 2 V1)', () => {
  it('sits on the art, clear of the P/T badge', () => {
    // 360x640: the swan's art 134–226 × 300–388, its P/T 184–224 × 361–384
    const art = box(134, 300, 226, 388);
    const pt = box(184, 361, 224, 384);
    const c = ringOnArt(art, pt, 9);
    expect(c.x).toBe(180);
    expect(c.y + 9 + 1.25).toBeLessThan(pt.top);
    // a short art window: raised, but never above the art
    const low = ringOnArt(box(0, 0, 72, 40), box(30, 22, 70, 40), 9);
    expect(low.y).toBeGreaterThanOrEqual(11);
  });
});
