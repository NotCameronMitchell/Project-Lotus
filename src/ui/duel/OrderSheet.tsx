/**
 * "Which unfurls first?" (plan 5.4b, R-G8): the order sheet for two or more of your abilities
 * budding at once. It opens only when the engine opens an `order` choice of yours.
 *
 * - Rows come pre-filled in the R-G7 order (`choiceView`), so one tap on `Let them bud` accepts
 *   it. Identical copies are one "×N" row with a `Split` chip that peels one copy off below it.
 * - ↑ (44×44, under the thumb) moves a row up one place, with a `light` haptic inside the tap.
 *   No drag grip ships: the optional ≡ drag needs a Playwright WebKit touch-drag test to pass,
 *   and WebKit isn't available to the build (hand-off), so the instruction has no drag clause.
 * - The enemy's same-moment abilities are one greyed, locked row: at the top on your turn
 *   ("unfurl before yours"), at the bottom on theirs ("unfurl after yours"), behind a divider.
 * - No dismiss and no timeout: swipe-down and the backdrop do nothing. A handle collapses the
 *   sheet to a 25% peek of the board and back. `Let them bud` ignores taps for 350 ms after the
 *   sheet appears (the phase bar's debounce), so a tap meant for `Unfurl` can't confirm it.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import { getCardDef } from '../../engine';
import { CardArt } from '../art/CardArt';
import { showCardDetail } from '../components/CardDetailSheet';
import { buzz, buzzFor } from '../feel';
import { BUTTON, CHOICE, ROUND2, TITLE } from './copy';
import { moveUp, orderIds, splitRow } from './choices';
import type { OrderModel, OrderRow } from './choices';
import { ActionButton } from './PhaseBar';
import { RELABEL_DEBOUNCE_MS } from './pacing';

export interface OrderSheetProps {
  model: OrderModel;
  /** The order as arranged so far (the screen keeps it, so the bar's primary sends it too). */
  rows: readonly OrderRow[];
  onRows: (rows: OrderRow[]) => void;
  /** Sends `orderTriggers{ids}` (first = unfurls first). */
  onConfirm: (ids: string[]) => void;
}

function layer(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return document.getElementById('lotus-overlays') ?? document.body;
}

export function OrderSheet({ model, rows, onRows, onConfirm }: OrderSheetProps) {
  const [peek, setPeek] = useState(false);
  const opened = useRef(Date.now());
  const key = model.rows.map((r) => r.ids.join('+')).join(',');
  useEffect(() => {
    opened.current = Date.now();
    setPeek(false);
  }, [key]);
  const up = (i: number) => {
    buzz('light');
    onRows(moveUp(rows, i));
  };
  const split = (i: number) => {
    buzz('light');
    onRows(splitRow(rows, i));
  };
  const confirm = () => {
    if (Date.now() - opened.current < RELABEL_DEBOUNCE_MS) return;
    // 6.11: the round-2 choice buttons tick inside the tap.
    buzzFor('choice.letBud');
    onConfirm(orderIds(rows));
  };
  const locked = model.locked ? (
    <li class={`order-row is-locked is-${model.locked.position}`} data-testid="order-locked" aria-disabled="true">
      <span class="order-locked-text">{model.locked.text}</span>
    </li>
  ) : null;
  const sheet = (
    <div class="order-layer" data-testid="order-layer">
      {/* The backdrop does nothing (no dismiss, 5.4b). */}
      <div class="order-backdrop" aria-hidden="true" />
      <section class={`order-sheet ${peek ? 'is-peek' : ''}`} role="dialog" aria-modal="true" aria-label={TITLE.whichFirst} data-testid="order-sheet">
        <button
          type="button"
          class="order-handle"
          data-testid="order-handle"
          aria-label={peek ? CHOICE.restore : CHOICE.peek}
          aria-expanded={!peek}
          onClick={() => setPeek((p) => !p)}
        >
          <span class="order-handle-bar" aria-hidden="true" />
        </button>
        <h2 class="order-title">{TITLE.whichFirst}</h2>
        <p class="order-instruction small" data-testid="order-instruction">
          {ROUND2.orderInstruction}
        </p>
        <ol class="order-rows" data-testid="order-rows">
          {model.locked?.position === 'top' && locked}
          {rows.map((r, i) => {
            const def = getCardDef(r.defId);
            return (
              <li key={`${r.ids[0]}-${r.ids.length}`} class="order-row" data-testid="order-row" data-ids={r.ids.join(',')}>
                <button type="button" class="order-mini" aria-label={def.name} onClick={() => showCardDetail(def)}>
                  <CardArt def={def} variant="portrait" />
                </button>
                <span class="order-text">
                  <span class="order-name">
                    {r.name}
                    {r.ids.length > 1 && <span class="order-copies"> {CHOICE.copies(r.ids.length)}</span>}
                  </span>
                  <span class="order-line">{r.line}</span>
                </span>
                {r.ids.length > 1 && (
                  <button type="button" class="order-split" data-testid="order-split" onClick={() => split(i)}>
                    {BUTTON.split}
                  </button>
                )}
                {i > 0 ? (
                  <button type="button" class="order-up" data-testid="order-up" aria-label={ROUND2.moveUp(r.name)} onClick={() => up(i)}>
                    ↑
                  </button>
                ) : (
                  <span class="order-up-spacer" aria-hidden="true" />
                )}
              </li>
            );
          })}
          {model.locked?.position === 'bottom' && locked}
        </ol>
        <div class="order-foot">
          <ActionButton b={{ label: BUTTON.letThemBud, onClick: confirm, testId: 'order-confirm' }} main />
        </div>
      </section>
    </div>
  );
  const host = layer();
  return host ? createPortal(sheet, host) : sheet;
}
