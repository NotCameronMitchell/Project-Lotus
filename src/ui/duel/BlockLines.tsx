/**
 * SVG connectors between paired attackers and blockers, drawn over the board (above the tiles).
 * Each end is a dot on its own tile, just inside the edge facing the other side (P4-PROD-04).
 */
import { useLayoutEffect, useState } from 'preact/hooks';
import type { RefObject } from 'preact';

export interface Pair {
  attacker: string;
  blocker: string;
  color: string;
}

interface Line {
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
}

/** How far inside a tile's edge a line ends (its dot sits on the tile). */
export const LINE_END_INSET = 6;

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Where a line ends on a tile (P4-PROD-04): on the tile itself, just inside the edge that faces
 * the other side, in board coordinates. The pair badges sit inside the tiles (LR-10), and two-row
 * fields wrap, so a point past the edge would land on a neighbouring row's tile instead.
 */
export function lineEnd(board: Pick<Box, 'left' | 'top'>, r: Box, edge: 'top' | 'bottom'): { x: number; y: number } {
  const inset = Math.min(LINE_END_INSET, (r.bottom - r.top) / 2);
  return { x: (r.left + r.right) / 2 - board.left, y: (edge === 'top' ? r.top + inset : r.bottom - inset) - board.top };
}

function center(board: DOMRect, el: Element, edge: 'top' | 'bottom'): { x: number; y: number } {
  return lineEnd(board, el.getBoundingClientRect(), edge);
}

export function BlockLines({ boardRef, pairs, attackerSide }: {
  boardRef: RefObject<HTMLDivElement>;
  pairs: Pair[];
  /** Which row the attackers are in ('enemy' = top row). */
  attackerSide: 'enemy' | 'player';
}) {
  const [lines, setLines] = useState<Line[]>([]);
  const sig = pairs.map((p) => `${p.attacker}>${p.blocker}`).join(',');

  useLayoutEffect(() => {
    const board = boardRef.current;
    if (!board || pairs.length === 0) {
      setLines((cur) => (cur.length ? [] : cur));
      return undefined;
    }
    let raf = 0;
    const measure = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const br = board.getBoundingClientRect();
        const out: Line[] = [];
        for (const p of pairs) {
          const a = board.querySelector(`[data-testid="spirit"][data-uid="${p.attacker}"]`);
          const b = board.querySelector(`[data-testid="spirit"][data-uid="${p.blocker}"]`);
          if (!a || !b) continue;
          const top = attackerSide === 'enemy' ? a : b;
          const bottom = attackerSide === 'enemy' ? b : a;
          const s = center(br, top, 'bottom');
          const e = center(br, bottom, 'top');
          out.push({ key: `${p.attacker}-${p.blocker}`, x1: s.x, y1: s.y, x2: e.x, y2: e.y, color: p.color });
        }
        setLines((cur) => (JSON.stringify(cur) === JSON.stringify(out) ? cur : out));
      });
    };
    measure();
    board.addEventListener('scroll', measure, true);
    board.addEventListener('transitionend', measure, true);
    window.addEventListener('resize', measure);
    const late = setTimeout(measure, 260);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(late);
      board.removeEventListener('scroll', measure, true);
      board.removeEventListener('transitionend', measure, true);
      window.removeEventListener('resize', measure);
    };
  }, [sig, attackerSide, boardRef]);

  if (lines.length === 0) return null;
  return (
    <svg class="block-lines" aria-hidden="true">
      {lines.map((l) => (
        <g key={l.key} style={{ color: l.color }}>
          <line x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} class="block-line-glow" />
          <line x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} class="block-line" />
          <circle cx={l.x1} cy={l.y1} r={3.5} class="block-line-end" />
          <circle cx={l.x2} cy={l.y2} r={3.5} class="block-line-end" />
        </g>
      ))}
    </svg>
  );
}
