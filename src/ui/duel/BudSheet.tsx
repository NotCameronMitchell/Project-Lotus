/**
 * The Bud sheet (plan 5.4): opened from the Bud chip. Its header always shows the Bud
 * reminder (a static line, not a one-time tip, so `tips: false` doesn't hide it). Rows are
 * newest first, each with a mini card, the controller, the target and the cost paid;
 * tapping a row opens the card's details, or, while a Nip is aimed, casts it at the row's
 * item (enemy rows glow as targets).
 *
 * WP-08 plugs in here: ability rows (the trigger-label ribbon, `TRIGGER_LABEL`, and the
 * ability reminder `STATIC.abilityReminder` / the APNAP tip `STATIC.apnapTip` under the
 * header) go in `rowExtra` / `headerExtra`.
 */
import type { ComponentChildren } from 'preact';
import { getCardDef } from '../../engine';
import type { BudRow } from '../../engine';
import { CardArt } from '../art/CardArt';
import { showCardDetail } from '../components/CardDetailSheet';
import { CostPips } from '../components/CostPips';
import { Sheet } from '../components/Sheet';
import { BUD, STATIC } from './copy';

export interface BudSheetProps {
  open: boolean;
  rows: readonly BudRow[];
  /** refKeys ('b:<id>') the aimed card may target: those rows glow and tapping one casts. */
  targets: ReadonlySet<string>;
  onTarget: (id: string) => void;
  onClose: () => void;
  /** WP-08: lines under the header (the ability reminder, the APNAP tip). */
  headerExtra?: ComponentChildren;
  /** WP-08: extra content per row (the ability ribbon). */
  rowExtra?: (row: BudRow) => ComponentChildren;
}

export function BudSheet({ open, rows, targets, onTarget, onClose, headerExtra, rowExtra }: BudSheetProps) {
  return (
    <Sheet open={open} onClose={onClose} title={BUD.title} class="bud-sheet">
      <p class="bud-reminder small" data-testid="bud-reminder">
        {STATIC.budReminder}
      </p>
      {headerExtra}
      {rows.length === 0 ? (
        <p class="muted small">{STATIC.budEmpty}</p>
      ) : (
        <ol class="bud-rows" data-testid="bud-rows">
          {rows.map((r, i) => {
            const key = `b:${r.id}`;
            const isTarget = targets.has(key);
            const def = getCardDef(r.defId);
            return (
              <li key={r.id}>
                <button
                  type="button"
                  class={`bud-row is-${r.controller === 'player' ? 'yours' : 'theirs'} ${isTarget ? 'is-target' : ''}`}
                  data-testid="bud-row"
                  data-bud-id={r.id}
                  onClick={() => (isTarget ? onTarget(r.id) : showCardDetail(def))}
                >
                  <span class="bud-row-art">
                    <CardArt def={def} variant="portrait" />
                  </span>
                  <span class="bud-row-main">
                    <span class="bud-row-name">{r.name}</span>
                    <span class="bud-row-sub small muted">
                      {r.controller === 'player' ? BUD.yours : BUD.theirs}
                      {r.targetLabel ? ` → ${r.targetLabel}` : ''}
                      {i === 0 ? ` · ${BUD.unfurlsNext}` : ''}
                    </span>
                    {rowExtra?.(r)}
                  </span>
                  <span class="bud-row-cost">
                    {r.cost && <CostPips cost={r.cost} size="sm" />}
                    {r.life ? <span class="bud-row-life small">{BUD.spurLife(r.life)}</span> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </Sheet>
  );
}
