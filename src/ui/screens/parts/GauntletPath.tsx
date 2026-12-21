import type { GauntletSlot, OpponentDef } from '../../../engine';
import { getGameDb } from '../../../engine';
import { TIER_INFO } from './deckInfo';
import { Glyph, Icon } from '../../components/icons';

function opponent(id: string): OpponentDef | undefined {
  try {
    return getGameDb().opponents[id];
  } catch {
    return undefined;
  }
}

export interface GauntletPathProps {
  gauntlet: readonly GauntletSlot[];
  position: number;
  /** Tap a node (e.g. to preview that opponent). */
  onNode?: (index: number) => void;
}

/** The gauntlet as a vertical path: defeated ✓, current highlighted, future dimmed (names visible). */
export function GauntletPath({ gauntlet, position, onNode }: GauntletPathProps) {
  return (
    <ol class="path" aria-label="The Moonpath">
      {gauntlet.map((slot, i) => {
        const o = opponent(slot.opponentId);
        const state = slot.defeated ? 'done' : i === position ? 'current' : i < position ? 'done' : 'future';
        const tier = TIER_INFO[slot.tier];
        const content = (
          <>
            <span class="path-dot" aria-hidden="true">
              <span class="path-glyph">{o?.glyph ?? '?'}</span>
              {state === 'done' && <span class="path-check">✓</span>}
            </span>
            <span class="path-text">
              <span class="path-name">{o?.name ?? 'Unknown'}</span>
              <span class="path-sub">
                {i + 1}. {o?.title ?? ''}
              </span>
            </span>
            <span class="path-tags">
              {state === 'current' && <span class="badge badge-accent">Next</span>}
              {slot.tier !== 'normal' && (
                <span class={`badge path-tier tier-${slot.tier}`}>
                  <Glyph g={tier.icon} /> {tier.label}
                </span>
              )}
            </span>
          </>
        );
        return (
          <li
            key={i}
            class={`path-node is-${state} tier-${slot.tier}`}
            data-testid="ladder-node"
            data-state={state}
            aria-current={state === 'current' ? 'step' : undefined}
          >
            {onNode ? (
              <button type="button" class="path-node-btn" onClick={() => onNode(i)}>
                {content}
              </button>
            ) : (
              <div class="path-node-btn">{content}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Compact horizontal progress: 8 small nodes (✓ beaten, ✗ where the run fell, 👑 boss). */
export function GauntletMini({
  gauntlet,
  position,
  fell,
  lightUp,
}: {
  gauntlet: readonly GauntletSlot[];
  position: number;
  /** Mark the current slot as where the run ended. */
  fell?: boolean;
  /** The beaten nodes light one after another as the screen opens (AF-15). */
  lightUp?: boolean;
}) {
  return (
    <ol class={`path-mini${lightUp ? ' is-lighting' : ''}`} aria-label="Moonpath progress">
      {gauntlet.map((slot, i) => {
        const o = opponent(slot.opponentId);
        const lost = fell && i === position && !slot.defeated;
        const cls = slot.defeated ? 'is-done' : lost ? 'is-lost' : 'is-future';
        return (
          <li key={i} class={`path-mini-node ${cls} tier-${slot.tier}`} title={`${i + 1}. ${o?.name ?? ''}`} style={{ '--i': i }}>
            <span aria-hidden="true">
              {slot.defeated ? '✓' : lost ? '✗' : slot.tier === 'boss' ? <Icon name="crown" /> : slot.tier === 'elite' ? <Icon name="attack" /> : ''}
            </span>
            <span class="sr-only">
              {i + 1}. {o?.name}: {slot.defeated ? 'beaten' : lost ? 'fell here' : 'not reached'}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export { opponent as lookupOpponent };
