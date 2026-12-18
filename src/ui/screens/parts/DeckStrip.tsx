import type { JSX, Ref } from 'preact';
import { ELEMENT_INFO } from '../../../engine';
import type { RunState } from '../../../engine';
import { deckStripStats, pickSegmentsFit } from './deckStrip';
import { useElementWidth } from './useSize';
import { ElementIcon, Icon } from '../../components/icons';
import { plural } from './deckInfo';

export interface DeckStripProps {
  run: Pick<RunState, 'deck' | 'shrines'>;
  /** Sowing progress: picks done of the total; the newest segment fills as it lands. */
  progress?: { done: number; total: number };
  /** Tap: open the deck. */
  onOpen: () => void;
  /** The count, where a taken card lands. */
  countRef?: Ref<HTMLSpanElement>;
}

/**
 * Sowing progress: one segment per pick; the newest done one fills (AF-12). When the
 * segments would be thinner than 8 px (23 seeds on a narrow screen, WP-21) it is one
 * continuous bar instead.
 */
export function PickProgress({ done, total }: { done: number; total: number }) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const segmented = pickSegmentsFit(width, total);
  return (
    <div
      ref={ref}
      class={`pick-progress${segmented ? '' : ' is-continuous'}`}
      role="progressbar"
      aria-label="Sowing progress"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
      data-testid="pick-progress"
    >
      {segmented ? (
        Array.from({ length: total }, (_, i) => (
          <span
            key={i === done - 1 ? `fresh-${done}` : i}
            class={`pick-seg ${i < done ? 'is-done' : i === done ? 'is-now' : ''} ${i === done - 1 ? 'is-fresh' : ''}`}
          />
        ))
      ) : (
        <span class="pick-bar" style={{ '--p': total > 0 ? done / total : 0 } as JSX.CSSProperties} />
      )}
    </div>
  );
}

/** A tiny curve: one bar per total cost 0..6+. */
function MiniCurve({ curve }: { curve: number[] }) {
  const max = Math.max(1, ...curve);
  return (
    <span class="strip-curve" aria-label={`Curve: ${curve.map((n, i) => `${n} at ${i === curve.length - 1 ? `${i}+` : i}`).join(', ')}`} role="img">
      {curve.map((n, i) => (
        <span key={i} class="strip-bar" style={{ '--h': n / max } as JSX.CSSProperties} />
      ))}
    </span>
  );
}

/**
 * The sticky deck strip of the Sowing (plan FC-14): the count, the element pips, the
 * curve and the shrine split, under the pick progress. Taken cards fly into the count.
 * Tapping it opens the deck.
 */
export function DeckStrip({ run, progress, onOpen, countRef }: DeckStripProps) {
  const s = deckStripStats(run);
  return (
    <div class="deck-strip" data-testid="deck-strip">
      {progress && <PickProgress done={progress.done} total={progress.total} />}
      <button
        type="button"
        class="deck-strip-row"
        onClick={onOpen}
        data-testid="draft-view-deck"
        aria-label={`Your deck: ${plural(s.count, 'card')}. Open it`}
      >
        <span class="strip-count" ref={countRef} key={`n${s.count}`} data-testid="strip-count">
          <b>{s.count}</b> {s.count === 1 ? 'card' : 'cards'}
        </span>
        <span class="strip-pips" data-testid="strip-pips">
          {s.elements.length === 0 && s.colorless === 0 ? (
            <span class="tiny faint strip-empty">none yet</span>
          ) : (
            <>
              {s.elements.map(({ e, n }) => (
                <span key={e} class={`strip-pip el-grad el-${e}`} title={ELEMENT_INFO[e].name}>
                  {n}
                </span>
              ))}
              {s.colorless > 0 && (
                <span class="strip-pip el-grad el-none" title="Colorless">
                  {s.colorless}
                </span>
              )}
            </>
          )}
        </span>
        <MiniCurve curve={s.curve} />
        <span class="strip-shrines" data-testid="strip-shrines" title="Shrines">
          <span class="strip-shrine-mark" aria-hidden="true">
            <Icon name="shrine" />
          </span>
          {s.shrines.map(({ e, n }) => (
            <span key={e} class={`strip-shrine el-text-${e}`}>
              <ElementIcon e={e} />
              {n}
              <span class="sr-only"> {ELEMENT_INFO[e].name}</span>
            </span>
          ))}
          {s.duals > 0 && <span class="strip-shrine">+{s.duals}</span>}
        </span>
      </button>
    </div>
  );
}
