/**
 * Opponent AI public API. Uses only the engine API (src/engine/index.ts).
 */
import type { Action, AiStyle, DuelState, PlayerId } from '../engine';

/**
 * Choose the next single action for `player`, who must be whoMustAct(state).
 * Always returns a legal action (validateAction === null). Deterministic for a
 * given state (any randomness must come from a seed derived from the state).
 * Handles every phase: mulligan (keepHand), main phases, attacks, blocks.
 */
export function chooseAiAction(_state: DuelState, _player: PlayerId, _style: AiStyle): Action {
  throw new Error('not implemented');
}
