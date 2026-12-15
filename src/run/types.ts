/** Public interfaces of the run module (re-exported from ./index). */
import type { UnlockId } from '../engine/types';

export interface UpgradeDef {
  id: string;
  name: string;
  glyph: string;
  /** Description of one level, e.g. "+2 starting life". */
  text: string;
  maxLevel: number;
  /** Petal cost of each level (index 0 = first level). */
  costs: number[];
}

export interface UnlockDef {
  id: UnlockId;
  name: string;
  glyph: string;
  /** How to earn it, e.g. "Win your first duel". */
  condition: string;
  /** What it gives, e.g. "Adds 3 Bloom cards to your Sowing and Harvest offers". */
  reward: string;
}

export interface RunSummary {
  won: boolean;
  duelsWon: number;
  petalsEarned: number;
  newUnlocks: UnlockId[];
}
