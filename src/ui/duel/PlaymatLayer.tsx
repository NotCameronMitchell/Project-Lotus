/**
 * The playmat layer (plan AU-09): each side's mat meets the other at the middle of the phase
 * bar, with the pond strip behind the bar. It is the board's first child and never takes a
 * tap; the split follows the bar as the fields grow (ResizeObserver on the board's rows).
 */
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { JSX, RefObject } from 'preact';
import type { Element } from '../../engine';
import { matSplit, playmatUrl, pondStripUrl } from './playmat';

export function Playmat({ boardRef, enemy, player }: { boardRef: RefObject<HTMLElement>; enemy: readonly Element[]; player: readonly Element[] }) {
  const ref = useRef<HTMLDivElement>(null);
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
    update();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(update);
    const watch = () => {
      ro.disconnect();
      ro.observe(board);
      for (const child of Array.from(board.children)) if (child !== mat) ro.observe(child);
    };
    watch();
    // Rows mount and unmount (the bars come in after the opening): watch the new ones too.
    const mo = typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => {
      watch();
      update();
    });
    mo?.observe(board, { childList: true });
    return () => {
      ro.disconnect();
      mo?.disconnect();
    };
  }, []);
  const style = {
    '--mat-enemy': playmatUrl('enemy', enemy),
    '--mat-player': playmatUrl('player', player),
    '--pond': pondStripUrl(),
  } as JSX.CSSProperties;
  return (
    <div class="playmat" ref={ref} style={style} aria-hidden="true" data-testid="playmat" data-enemy={enemy.join(' ')} data-player={player.join(' ')}>
      <div class="playmat-side is-enemy" />
      <div class="playmat-side is-player" />
      <div class="playmat-pond" data-testid="pond-strip">
        <div class="playmat-pond-water" />
      </div>
    </div>
  );
}
