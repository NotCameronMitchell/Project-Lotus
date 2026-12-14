/**
 * The Bud sheet (plan 5.4, 5.4a): opened from the Bud chip. Its header always shows the Bud
 * reminder (a static line, not a one-time tip, so `tips: false` doesn't hide it). Rows are
 * newest first, each with a mini card, the controller, the target and the cost paid; tapping a
 * row opens the card's details, or, while a Nip is aimed, casts it at the row's item (enemy
 * rows glow as targets).
 *
 * Round 2 (5.4a): an ability row shows its source's mini at 80% with a dashed outline and a
 * ribbon with the short trigger label; it reads "Card · Label → target" (two lines when it
 * doesn't fit; names are never cut) and its cost column says "ability". Identical copies are
 * one "×N" row that expands on tap. Rows of the same batch get a thin bracket, labelled by
 * owner when both sides budded at once. Under the header: the "ability" reminder when any
 * ability row is present, and the APNAP tip with a two-owner bracket.
 */
import { useState } from 'preact/hooks';
import { budView, getCardDef } from '../../engine';
import type { BudRow, DuelState } from '../../engine';
import { CardArt } from '../art/CardArt';
import { showCardDetail } from '../components/CardDetailSheet';
import { CostPips } from '../components/CostPips';
import { Sheet } from '../components/Sheet';
import { BUD, CHOICE, STATIC } from './copy';
import { budSheetModel } from './choices';
import type { BudSheetRow } from './choices';

export interface BudSheetProps {
  open: boolean;
  state: DuelState;
  enemyName: string;
  /** refKeys ('b:<id>') the aimed card may target: those rows glow and tapping one casts. */
  targets: ReadonlySet<string>;
  onTarget: (id: string) => void;
  onClose: () => void;
}

function RowButton({ r, row, first, copies, isTarget, onTarget, onExpand }: {
  r: BudSheetRow;
  row: BudRow;
  first: boolean;
  /** Collapsed copies on this row (tap expands them). */
  copies: number;
  isTarget: boolean;
  onTarget: (id: string) => void;
  onExpand: () => void;
}) {
  const def = getCardDef(row.defId);
  const whose = row.controller === 'player' ? BUD.yours : BUD.theirs;
  return (
    <button
      type="button"
      class={`bud-row is-${row.controller === 'player' ? 'yours' : 'theirs'} ${isTarget ? 'is-target' : ''} ${r.ability ? 'is-ability' : ''}`}
      data-testid="bud-row"
      data-bud-id={row.id}
      data-copies={copies > 1 ? copies : undefined}
      onClick={() => (isTarget ? onTarget(row.id) : copies > 1 ? onExpand() : showCardDetail(def))}
    >
      <span class={`bud-row-art ${r.ability ? 'is-echo' : ''}`}>
        <CardArt def={def} variant="portrait" />
      </span>
      <span class="bud-row-main">
        {r.ability ? (
          <>
            {/* "Card · Label → target" on one line when it fits, else the name, then "Label →
                target" with no "·" left over (5.4a, P4-PROD-06): each part starts with its
                separator, which slips into the clipped margin when the part starts a line. */}
            <span class="bud-row-head" data-testid="bud-row-head">
              <span class="bud-row-flow">
                <span class="bud-row-name">
                  <span class="bud-row-sep" aria-hidden="true">
                    ·
                  </span>
                  {def.name}
                  {copies > 1 && <span class="bud-row-copies"> {CHOICE.copies(copies)}</span>}
                </span>
                <span class="bud-row-line">
                  <span class="bud-row-sep" data-testid="bud-row-sep" aria-hidden="true">
                    ·
                  </span>
                  {/* The ribbon carries the short trigger label (5.4a; LR-01: at least 12 px). */}
                  <span class="bud-ribbon" data-testid="bud-ribbon">
                    {r.label}
                  </span>
                  {r.target ? ` → ${r.target}` : ''}
                </span>
              </span>
            </span>
            <span class="bud-row-sub small muted">
              {whose}
              {first ? ` · ${BUD.unfurlsNext}` : ''}
            </span>
          </>
        ) : (
          <>
            <span class="bud-row-name">{row.name}</span>
            <span class="bud-row-sub small muted">
              {whose}
              {r.target ? ` → ${r.target}` : ''}
              {first ? ` · ${BUD.unfurlsNext}` : ''}
            </span>
          </>
        )}
      </span>
      <span class="bud-row-cost">
        {r.ability ? <span class="bud-row-ability small">{BUD.ability}</span> : row.cost && <CostPips cost={row.cost} size="sm" />}
        {row.life ? <span class="bud-row-life small">{BUD.spurLife(row.life)}</span> : null}
      </span>
    </button>
  );
}

export function BudSheet({ open, state, enemyName, targets, onTarget, onClose }: BudSheetProps) {
  const model = budSheetModel(state, enemyName);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const rowsById = new Map(budView(state).map((r) => [r.id, r]));
  return (
    <Sheet open={open} onClose={onClose} title={BUD.title} class="bud-sheet">
      <p class="bud-reminder small" data-testid="bud-reminder">
        {STATIC.budReminder}
      </p>
      {model.abilityReminder && (
        <p class="bud-reminder small" data-testid="ability-reminder">
          {STATIC.abilityReminder}
        </p>
      )}
      {model.apnapTip && (
        <p class="bud-reminder small" data-testid="apnap-tip">
          {STATIC.apnapTip}
        </p>
      )}
      {model.rows.length === 0 ? (
        <p class="muted small">{STATIC.budEmpty}</p>
      ) : (
        <ol class="bud-rows" data-testid="bud-rows">
          {model.rows.map((r, i) => {
            const isOpen = expanded.has(r.row.id) && r.ids.length > 1;
            const items = isOpen ? r.ids.map((id) => rowsById.get(id) ?? r.row) : [r.row];
            const b = r.bracket;
            return (
              <li key={r.row.id} class={`bud-li ${b ? 'in-bracket' : ''} ${b?.first ? 'bracket-first' : ''} ${b?.last ? 'bracket-last' : ''}`}>
                {b?.owner && (
                  <span class="bud-bracket-owner small" data-testid="bud-bracket-owner">
                    {b.owner}
                  </span>
                )}
                {items.map((row, k) => (
                  <RowButton
                    key={row.id}
                    r={r}
                    row={row}
                    first={i === 0 && k === 0}
                    copies={isOpen ? 1 : r.ids.length}
                    isTarget={targets.has(`b:${row.id}`)}
                    onTarget={onTarget}
                    onExpand={() => setExpanded((cur) => new Set(cur).add(r.row.id))}
                  />
                ))}
              </li>
            );
          })}
        </ol>
      )}
    </Sheet>
  );
}
