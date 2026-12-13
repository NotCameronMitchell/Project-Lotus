/**
 * Run & meta-progression public API. Pure functions over RunState/MetaState
 * (never mutate inputs) plus localStorage persistence helpers.
 * The UI calls these; it never edits RunState/MetaState directly.
 */
import type { DuelState, Element, MetaState, RunState, UnlockId } from '../engine/types';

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
  /** What it gives, e.g. "Adds 3 Bloom cards to the draft pool". */
  reward: string;
}

export interface RunSummary {
  won: boolean;
  duelsWon: number;
  petalsEarned: number;
  newUnlocks: UnlockId[];
}

const NI = (): never => {
  throw new Error('not implemented');
};

export const UPGRADES: UpgradeDef[] = [];
export const UNLOCKS: UnlockDef[] = [];

// --- meta -----------------------------------------------------------------
export function newMeta(): MetaState {
  return NI();
}
export function loadMeta(): MetaState {
  return NI();
}
export function saveMeta(_meta: MetaState): void {
  NI();
}
export function upgradeLevel(_meta: MetaState, _id: string): number {
  return NI();
}
/** Returns null if the upgrade can't be bought (maxed / not enough petals). */
export function buyUpgrade(_meta: MetaState, _id: string): MetaState | null {
  return NI();
}
/** Thorn levels the player may choose (0 always; n if thorn_n unlocked). */
export function availableDifficulties(_meta: MetaState): number[] {
  return NI();
}

// --- run persistence ---------------------------------------------------------
export function loadRun(): RunState | null {
  return NI();
}
/** Pass null to clear the saved run. */
export function saveRun(_run: RunState | null): void {
  NI();
}

// --- run lifecycle -------------------------------------------------------------
/** New run in stage 'draft' with the first offer ready. Also counts runsStarted. */
export function startRun(_meta: MetaState, _seed: number, _difficulty: number): { run: RunState; meta: MetaState } {
  return NI();
}
/** Opening-draft pick. When the last pick is made the stage becomes 'ladder'. */
export function draftPick(_run: RunState, _meta: MetaState, _cardId: string): RunState {
  return NI();
}
/** Spend a reroll on the current draft offer or reward card offer. Null if none left. */
export function rerollOffer(_run: RunState, _meta: MetaState): RunState | null {
  return NI();
}
/** Number of choices per card offer (3, or 4 with Wider Petals). */
export function offerSize(_meta: MetaState): number {
  return NI();
}

// --- deck & attunement -----------------------------------------------------------
/** Target total shrine count for the current deck. */
export function shrineTarget(_run: RunState): number {
  return NI();
}
/** Full duel deck: run.deck + basic shrine card ids per run.shrines. */
export function fullDeck(_run: RunState): string[] {
  return NI();
}
/** Recompute basic shrine counts from pips (only changes counts in 'auto' mode). */
export function attune(_run: RunState): RunState {
  return NI();
}
export function setAttunementMode(_run: RunState, _mode: 'auto' | 'manual'): RunState {
  return NI();
}
/** Manual mode: adjust one element's basic shrine count by delta (min 0). Switches to manual. */
export function adjustShrine(_run: RunState, _element: Element, _delta: number): RunState {
  return NI();
}
/** The run's top elements by pip weight, most first. */
export function deckElements(_run: RunState): Element[] {
  return NI();
}

// --- duels -------------------------------------------------------------------------
/** From 'ladder': create run.duel for the current slot and set stage 'duel'. */
export function startDuel(_run: RunState, _meta: MetaState): RunState {
  return NI();
}
/** Store the latest duel state (call after every action so the run can be resumed). */
export function updateDuel(_run: RunState, _duel: DuelState): RunState {
  return NI();
}
/**
 * Call once run.duel.winner is set. Win: petals, unlock checks, stage 'reward'
 * (or 'victory' after the boss). Loss: spend a rebirth and go back to 'ladder'
 * (same opponent), or stage 'defeat' if none left. Meta is updated with unlocks/stats.
 */
export function resolveDuel(_run: RunState, _meta: MetaState): { run: RunState; meta: MetaState } {
  return NI();
}

// --- rewards -------------------------------------------------------------------------
/** Pick a reward card (or null to skip for petals). */
export function pickRewardCard(_run: RunState, _cardId: string | null): RunState {
  return NI();
}
export function pickRelic(_run: RunState, _relicId: string): RunState {
  return NI();
}
export function pruneCard(_run: RunState, _cardId: string): RunState {
  return NI();
}
/** Leave the reward screen: stage 'ladder' for the next slot. */
export function leaveReward(_run: RunState): RunState {
  return NI();
}

// --- ending ---------------------------------------------------------------------------
/** Bank petals & stats at the end of a run (victory, defeat or abandon). Returns updated meta + summary. */
export function endRun(_run: RunState, _meta: MetaState): { meta: MetaState; summary: RunSummary } {
  return NI();
}
/** Card ids currently in the draft pool for this meta (base + unlocked; no tokens/basic shrines). */
export function draftPool(_meta: MetaState): string[] {
  return NI();
}
