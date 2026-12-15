/**
 * P4-PROD-04: a block line ends on its own tile. Fields wrap to two rows (LR-03) and the pair
 * badges sit inside the tiles (LR-10), so an end past the tile's edge (the old 17 px offset)
 * landed on a tile of the neighbouring row: a line to a blocker in your second row seemed to end
 * on a tile of your first.
 */
import { describe, expect, it } from 'vitest';
import { LINE_END_INSET, lineEnd } from './BlockLines';

const board = { left: 0, top: 100 };
/** Two rows of 60×78 tiles, 18 px apart (Field.tsx's ROW_GAP). */
const row1 = { left: 150, right: 210, top: 300, bottom: 378 };
const row2 = { left: 150, right: 210, top: 396, bottom: 474 };

const inside = (p: { x: number; y: number }, r: typeof row1) =>
  p.x + board.left >= r.left && p.x + board.left <= r.right && p.y + board.top >= r.top && p.y + board.top <= r.bottom;

describe('lineEnd (P4-PROD-04)', () => {
  it("a blocker's end is on its own tile, just inside its top edge, never on the row above", () => {
    const end = lineEnd(board, row2, 'top');
    expect(inside(end, row2)).toBe(true);
    expect(inside(end, row1)).toBe(false);
    expect(end).toEqual({ x: 180, y: row2.top + LINE_END_INSET - board.top });
  });

  it("an attacker's end is on its own tile, just inside its bottom edge, never on the row below", () => {
    const end = lineEnd(board, row1, 'bottom');
    expect(inside(end, row1)).toBe(true);
    expect(inside(end, row2)).toBe(false);
  });

  it('a very short tile keeps the end inside it', () => {
    const flat = { left: 0, right: 40, top: 200, bottom: 208 };
    expect(inside(lineEnd(board, flat, 'top'), flat)).toBe(true);
    expect(inside(lineEnd(board, flat, 'bottom'), flat)).toBe(true);
  });
});
