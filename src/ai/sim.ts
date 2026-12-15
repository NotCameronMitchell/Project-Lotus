/** Simulation helpers: apply actions without throwing, with a per-decision budget. */
import { applyAction, assumedAnswer } from '../engine';
import type { Action, ApplyOptions, DuelState } from '../engine';

const SIM_OPTS: ApplyOptions = { assumePass: 'both' };

/** Caps the number of simulated applyAction calls per decision. */
export class Budget {
  used = 0;
  constructor(public readonly limit: number) {}
  get left(): number {
    return this.limit - this.used;
  }
  get exhausted(): boolean {
    return this.used >= this.limit;
  }
}

/**
 * Every simulated `applyAction` the AI makes, counted (plan 4.5: the decision trace's sim
 * count). A plain counter: it reads no clock and changes no decision.
 */
export const simMeter = { calls: 0 };

/**
 * applyAction that returns null instead of throwing. Both players are assumed to pass
 * (plan R-A5): the simulated action, its answers and its unfurls play out in one clone until
 * the state is quiet, every choice takes its assumed answer, and neither player's options
 * (so never the human's hand) are evaluated.
 */
export function sim(state: DuelState, action: Action, budget?: Budget): DuelState | null {
  if (budget) budget.used++;
  simMeter.calls++;
  try {
    return applyAction(state, action, SIM_OPTS);
  } catch {
    return null;
  }
}

/** Nothing is budding, no choice is open and no trigger-only say is running (plan 4.1); or the duel is over. */
export function isQuiet(state: DuelState): boolean {
  return state.phase === 'ended' || (state.bud.length === 0 && state.choices.length === 0 && state.resume === null);
}

/**
 * The quiet state a real state settles into if nobody adds anything (plan 4.1):
 * `applyAction(s, pass, {assumePass: 'both'})` for whoever holds the say, or, while a choice
 * is open, that choice's "nothing new" answer (its assumed answer). Used only to score the
 * AI's own pass and real states handed to `evaluate` while something is budding. A state
 * with nobody holding the say is returned as it is. Null if the simulation fails.
 */
export function settleQuiet(state: DuelState, budget?: Budget): DuelState | null {
  if (state.phase === 'ended') return state;
  const choice = state.choices[0];
  if (choice) return sim(state, assumedAnswer(state, choice), budget);
  if (state.priority === null) return state;
  return sim(state, { type: 'pass', player: state.priority }, budget);
}
