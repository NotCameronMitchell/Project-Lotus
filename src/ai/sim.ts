/** Simulation helpers: apply actions without throwing, with a per-decision budget. */
import { applyAction } from '../engine';
import type { Action, DuelState } from '../engine';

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

/** applyAction that returns null instead of throwing. */
export function sim(state: DuelState, action: Action, budget?: Budget): DuelState | null {
  if (budget) budget.used++;
  try {
    return applyAction(state, action);
  } catch {
    return null;
  }
}
