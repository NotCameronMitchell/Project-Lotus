/**
 * The playmat layer (plan AU-09): each side's mat meets the other at the middle of the phase
 * bar, with the pond strip behind the bar. It is the board's first child and never takes a
 * tap; the split follows the bar as the fields grow (ResizeObserver on the board's rows).
 *
 * PF-01 (2.5): nothing here lays the page out inside the task that mounts the duel. The split
 * is read in the ResizeObserver's callbacks (after the frame's layout, before its paint). The
 * mats' pictures are three SVG documents (about 150 shapes a side) to parse and draw: each is
 * set on its own once the board has painted and the page is idle, so none lands in a frame
 * that already holds the duel's opening (at 4x throttle that frame alone is ~75 ms). Each part
 * fades in over the plain board colour as it comes.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { JSX, RefObject } from 'preact';
import type { Element } from '../../engine';
import { beforePaint } from '../components/beforePaint';
import { matSplit, playmatUrl, pondStripUrl } from './playmat';

/** The mat's parts, in the order they are drawn. */
const PARTS = ['enemy', 'player', 'pond'] as const;

/** Longest wait for an idle moment before a part is drawn anyway (ms). */
const IDLE_TIMEOUT_MS = 1200;
/** Where there are no idle callbacks (Safari): the wait before each part (ms). */
const NO_IDLE_WAIT_MS = 180;

/**
 * Runs `fn` when the page is next idle (at the latest after IDLE_TIMEOUT_MS), or after a short
 * wait where idle callbacks don't exist. Returns a function that cancels it.
 */
export function whenIdle(fn: () => void): () => void {
  const w = globalThis as typeof globalThis & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  if (typeof w.requestIdleCallback === 'function') {
    const id = w.requestIdleCallback(fn, { timeout: IDLE_TIMEOUT_MS });
    return () => w.cancelIdleCallback?.(id);
  }
  const t = setTimeout(fn, NO_IDLE_WAIT_MS);
  return () => clearTimeout(t);
}

export function Playmat({ boardRef, enemy, player }: { boardRef: RefObject<HTMLElement>; enemy: readonly Element[]; player: readonly Element[] }) {
  const ref = useRef<HTMLDivElement>(null);
  // How many of PARTS are drawn: one more each idle moment after the board has painted.
  const [drawn, setDrawn] = useState(0);
  useEffect(() => {
    if (drawn >= PARTS.length) return undefined;
    return whenIdle(() => setDrawn((n) => n + 1));
  }, [drawn]);
  // Watching reads nothing: the observer's first reports come after the frame's layout.
  useLayoutEffect(() => {
    const board = boardRef.current;
    const mat = ref.current;
    if (!board || !mat) return undefined;
    let last = '';
    const update = () => {
      const bar = board.querySelector<HTMLElement>(':scope > .phase-bar');
      const split = matSplit(board.getBoundingClientRect(), bar ? bar.getBoundingClientRect() : null);
      const v = split === null ? '50%' : `${split}px`;
      if (v !== last) {
        last = v;
        mat.style.setProperty('--mat-split', v);
      }
    };
    // Without a ResizeObserver: once, before the next paint.
    if (typeof ResizeObserver === 'undefined') return beforePaint(update);
    // Each observed box reports once when watched (after layout), then on every resize.
    const ro = new ResizeObserver(update);
    const watch = () => {
      ro.disconnect();
      ro.observe(board);
      for (const child of Array.from(board.children)) if (child !== mat) ro.observe(child);
    };
    watch();
    // Rows mount and unmount (the bars come in after the opening): watch the new ones too.
    const mo = typeof MutationObserver === 'undefined' ? null : new MutationObserver(watch);
    mo?.observe(board, { childList: true });
    return () => {
      ro.disconnect();
      mo?.disconnect();
    };
  }, []);
  const style = {
    ...(drawn > 0 ? { '--mat-enemy': playmatUrl('enemy', enemy) } : {}),
    ...(drawn > 1 ? { '--mat-player': playmatUrl('player', player) } : {}),
    ...(drawn > 2 ? { '--pond': pondStripUrl() } : {}),
  } as JSX.CSSProperties;
  const parts = PARTS.slice(0, drawn).map((p) => ` has-${p}`).join('');
  return (
    <div
      class={`playmat${parts}${drawn >= PARTS.length ? ' is-drawn' : ''}`}
      ref={ref}
      style={style}
      aria-hidden="true"
      data-testid="playmat"
      data-enemy={enemy.join(' ')}
      data-player={player.join(' ')}
    >
      <div class="playmat-side is-enemy" />
      <div class="playmat-side is-player" />
      <div class="playmat-pond" data-testid="pond-strip">
        <div class="playmat-pond-water" />
      </div>
    </div>
  );
}
