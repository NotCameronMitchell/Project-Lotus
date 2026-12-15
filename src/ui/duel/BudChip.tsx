/**
 * The Bud chip and the Bud fan (plan 5.4).
 *
 * - The chip sits in the phase bar's left slot: `Bud` above the closed-bud icon and `×N` (the
 *   icon and `×N` only when compact, at 360×640), its ring
 *   gold when the top item is yours and violet when it is theirs; it pulses when the enemy
 *   adds, and is hidden while the Bud is empty. Tapping it opens the Bud sheet.
 * - The fan: while you drag or aim a Nip, up to three mini cards fan out above the phase
 *   bar (with "+N"), each a drop target. It is laid out (hidden) whenever something buds,
 *   so a drag measures its targets the moment the card is picked up.
 *
 * `BudIcon` is Drop 1's interim closed-bud SVG (0b); AU-03 redraws it in Drop 2. It is also
 * the "Bud full" reason glyph on hand cards.
 */
import type { BudRow } from '../../engine';
import { getCardDef } from '../../engine';
import { CardArt } from '../art/CardArt';
import { BUD, budCount } from './copy';

/** The closed bud: two sepals around a pointed bud on a short stem. */
export function BudIcon({ size = 16, class: cls }: { size?: number; class?: string }) {
  return (
    <svg class={`bud-icon ${cls ?? ''}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 2.5c3.2 3.1 4.6 6.4 4.6 9.3 0 3.3-2 5.7-4.6 5.7s-4.6-2.4-4.6-5.7c0-2.9 1.4-6.2 4.6-9.3z" fill="currentColor" />
      <path d="M12 17.5c-3.6 0-6.4-2.2-7.4-5.6 2.2.6 4.2 2 5.4 3.9M12 17.5c3.6 0 6.4-2.2 7.4-5.6-2.2.6-4.2 2-5.4 3.9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
      <path d="M12 17.5V22" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
    </svg>
  );
}

export interface BudChipProps {
  /** budView: top first. */
  rows: readonly BudRow[];
  /** The enemy just added (pulse). */
  pulse: boolean;
  /** Glyph and count only (360×640, 5.12). */
  compact?: boolean;
  /** An item is a target of the card held or aimed now (the chip glows). */
  target?: boolean;
  onOpen: () => void;
}

export function BudChip({ rows, pulse, compact, target, onOpen }: BudChipProps) {
  if (rows.length === 0) return null;
  const top = rows[0].controller === 'player' ? 'yours' : 'theirs';
  return (
    <button
      type="button"
      class={`bud-chip is-${top} ${pulse ? 'is-pulsing' : ''} ${compact ? 'is-compact' : ''} ${target ? 'is-target' : ''}`}
      data-testid="bud-chip"
      data-count={rows.length}
      data-top={top}
      aria-label={BUD.chipLabel(rows.length, top)}
      title={budCount(rows.length)}
      onClick={onOpen}
    >
      {/* "Bud ×2" (0b): the word sits above the glyph and count, so the chip is no wider than
          the compact one and a long Budding title keeps its room (5.2). Glyph and count only
          when compact, at 360×640 (5.12, P3-PROD-07). */}
      {!compact && <span class="bud-chip-word">{BUD.chipWord}</span>}
      <span class="bud-chip-row">
        <BudIcon size={18} />
        <span class="bud-chip-count">×{rows.length}</span>
      </span>
    </button>
  );
}

export interface BudFanProps {
  rows: readonly BudRow[];
  /** Shown (a Nip is held or aimed); otherwise laid out but invisible. */
  open: boolean;
  /** refKeys ('b:<id>') of the items the held card may target. */
  targets: ReadonlySet<string>;
  /** The item under the finger. */
  hot: string | null;
  onTap: (id: string) => void;
}

/** Up to three mini cards of the newest items, "+N" for more (5.4). */
export function BudFan({ rows, open, targets, hot, onTap }: BudFanProps) {
  if (rows.length === 0) return null;
  const shown = rows.slice(0, 3);
  const more = rows.length - shown.length;
  return (
    <div class={`bud-fan ${open ? 'is-open' : ''}`} data-testid="bud-fan" aria-hidden={open ? undefined : 'true'}>
      {shown.map((r) => {
        const key = `b:${r.id}`;
        const isTarget = targets.has(key);
        return (
          <button
            key={r.id}
            type="button"
            class={`bud-fan-item is-${r.controller === 'player' ? 'yours' : 'theirs'} ${isTarget ? 'is-target' : 'is-dim'} ${hot === key ? 'is-drop-hover' : ''}`}
            data-testid="bud-fan-item"
            data-bud-id={r.id}
            tabIndex={open ? 0 : -1}
            aria-label={`${r.controller === 'player' ? BUD.yours : BUD.theirs}: ${r.name}`}
            onClick={() => onTap(r.id)}
          >
            <span class="bud-fan-art">
              <CardArt def={getCardDef(r.defId)} variant="portrait" />
            </span>
            <span class="bud-fan-name">{r.name}</span>
          </button>
        );
      })}
      {more > 0 && <span class="bud-fan-more">{BUD.more(more)}</span>}
    </div>
  );
}
