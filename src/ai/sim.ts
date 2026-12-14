/** Simulation helpers: apply actions without throwing, with a per-decision budget. */
import { applyAction } from '../engine';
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
 * applyAction that returns null instead of throwing. Both players are assumed to pass
 * (plan R-A5): the simulated action, its answers and its unfurls play out in one clone until
 * the state is quiet, every choice takes its assumed answer, and neither player's options
 * (so never the human's hand) are evaluated.
 */
export function sim(state: DuelState, action: Action, budget?: Budget): DuelState | null {
  if (budget) budget.used++;
  try {
    return applyAction(state, action, SIM_OPTS);
  } catch {
    return null;
  }
}
