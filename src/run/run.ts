/**
 * Run lifecycle: start, opening draft, gauntlet duels, rewards and ending
 * (DESIGN.md section 6). Pure functions; run randomness lives in run.rng.
 */
import { GAME_DB, OPPONENTS } from '../data';
import { createDuel, getGameDb, setGameDb } from '../engine';
import { Rng } from '../engine/rng';
import type {
  DuelConfig,
  DuelState,
  GauntletSlot,
  MetaState,
  OpponentDef,
  OpponentTier,
  RunState,
  UnlockId,
} from '../engine/types';
import { attune, deckElements, fullDeck, zeroShrines } from './deck';
import { MAX_THORN, petalMultiplier, upgradeLevel } from './meta';
import { DRAFT_PICKS, draftOffer, keepsakePool, relicOffer, rewardCardOffer } from './offers';
import type { RunSummary } from './types';

/** Tier of each gauntlet slot. */
export const GAUNTLET_TIERS: readonly OpponentTier[] = [
  'normal',
  'normal',
  'normal',
  'elite',
  'normal',
  'normal',
  'elite',
  'boss',
];
/** Positions after which a prune is offered (the 2nd, 4th and 6th duel). */
export const PRUNE_POSITIONS: readonly number[] = [1, 3, 5];
const BASE_PETALS: Record<OpponentTier, number> = { normal: 10, elite: 20, boss: 40 };
const SKIP_PETALS = 5;
const BASE_PLAYER_LIFE = 20;

function ensureDb(): void {
  try {
    getGameDb();
  } catch {
    setGameDb(GAME_DB);
  }
}

const clampDifficulty = (d: number): number =>
  Number.isFinite(d) ? Math.max(0, Math.min(MAX_THORN, Math.floor(d))) : 0;

/** Petals for a won duel (difficulty multiplier included). */
export function duelPetals(tier: OpponentTier, difficulty: number): number {
  return Math.round(BASE_PETALS[tier] * petalMultiplier(difficulty));
}

/** Petals for skipping a reward card (difficulty multiplier included). */
export function skipPetals(difficulty: number): number {
  return Math.round(SKIP_PETALS * petalMultiplier(difficulty));
}

function buildGauntlet(rng: Rng): GauntletSlot[] {
  const used = new Set<string>();
  return GAUNTLET_TIERS.map((tier, i) => {
    const fresh = OPPONENTS.filter((o) => o.tier === tier && !used.has(o.id));
    let cands = fresh.filter((o) => o.slots.includes(i));
    if (cands.length === 0) cands = fresh;
    if (cands.length === 0) cands = OPPONENTS.filter((o) => o.tier === tier);
    if (cands.length === 0) cands = OPPONENTS;
    const o = rng.pick(cands);
    used.add(o.id);
    return { opponentId: o.id, tier, defeated: false };
  });
}

/** The opponent of the current gauntlet slot. */
export function currentOpponent(run: RunState): OpponentDef {
  const slot = run.gauntlet[run.position];
  const def = slot ? GAME_DB.opponents[slot.opponentId] : undefined;
  if (!def) throw new Error(`No opponent at gauntlet position ${run.position}`);
  return def;
}

/** Enemy starting life at a Thorn level (before relic effects). */
export function enemyLife(opponent: OpponentDef, difficulty: number): number {
  return opponent.life + 2 * difficulty + (difficulty >= 2 && opponent.tier !== 'normal' ? 5 : 0);
}

/**
 * Enemy relics (passives) at a Thorn level: Thorn of Fury from Thorn 4, and
 * Thorn of Vigor (an extra shrine: a full turn of tempo) from Thorn 5, for elites
 * and the boss only, so it is the ladder's last and steepest step.
 */
export function enemyRelics(opponent: OpponentDef, difficulty: number): string[] {
  return [
    ...(opponent.relics ?? []),
    ...(difficulty >= 4 ? ['thorn_fury'] : []),
    ...(difficulty >= 5 && opponent.tier !== 'normal' ? ['thorn_vigor'] : []),
  ];
}

/** Duel config for the current gauntlet slot (used by startDuel). */
export function duelConfig(run: RunState, meta: MetaState, seed: number): DuelConfig {
  const opponent = currentOpponent(run);
  return {
    seed: seed >>> 0,
    playerDeck: fullDeck(run),
    enemyDeck: [...opponent.deck],
    playerLife: BASE_PLAYER_LIFE + 2 * upgradeLevel(meta, 'deep_roots'),
    enemyLife: enemyLife(opponent, run.difficulty),
    playerRelics: [...run.relics],
    enemyRelics: enemyRelics(opponent, run.difficulty),
    first: opponent.goesFirst ? 'enemy' : 'player',
    freeMulligans: 1 + upgradeLevel(meta, 'clear_water'),
  };
}

/**
 * Both sides' starting life for the duel at `position` (default: the current
 * one), after relics: startingLife on each side, then each side's
 * opponentStartDamage (never below 1). Mirrors createDuel, for the ladder preview.
 */
export function startingLives(run: RunState, meta: MetaState, position = run.position): { player: number; enemy: number } {
  const cfg = duelConfig({ ...run, position }, meta, 0);
  const effectsOf = (ids: readonly string[]) => ids.flatMap((id) => GAME_DB.relics[id]?.effects ?? []);
  const mine = effectsOf(cfg.playerRelics);
  const theirs = effectsOf(cfg.enemyRelics);
  let player = cfg.playerLife;
  let enemy = cfg.enemyLife;
  for (const e of mine) if (e.kind === 'startingLife') player += e.amount;
  for (const e of theirs) if (e.kind === 'startingLife') enemy += e.amount;
  for (const e of mine) if (e.kind === 'opponentStartDamage') enemy = Math.max(1, enemy - e.amount);
  for (const e of theirs) if (e.kind === 'opponentStartDamage') player = Math.max(1, player - e.amount);
  return { player, enemy };
}

// ---------------------------------------------------------------------------
// Run start & draft
// ---------------------------------------------------------------------------

/** New run in stage 'draft' with the first offer ready. Also counts runsStarted. */
export function startRun(meta: MetaState, seed: number, difficulty: number): { run: RunState; meta: MetaState } {
  const d = clampDifficulty(difficulty);
  const rng = new Rng(seed >>> 0);
  const gauntlet = buildGauntlet(rng);
  // Keepsake's relic is granted when the opening draft ends (see draftPick), so it suits the deck.
  const relics: string[] = [];
  const rebirths = Math.max(0, 1 + upgradeLevel(meta, 'second_bloom') - (d >= 3 ? 1 : 0));
  let run: RunState = {
    version: 1,
    seed: seed >>> 0,
    rng: rng.state,
    stage: 'draft',
    difficulty: d,
    deck: [],
    shrines: zeroShrines(),
    attunement: 'auto',
    relics,
    rebirths,
    rerolls: upgradeLevel(meta, 'wandering_eye'),
    gauntlet,
    position: 0,
    draft: null,
    reward: null,
    duel: null,
    petalsEarned: 0,
    duelsWon: 0,
    newUnlocks: [],
  };
  run = attune(run);
  const offer = draftOffer(run, meta, rng, 0);
  run = { ...run, rng: rng.state, draft: { picksLeft: DRAFT_PICKS, totalPicks: DRAFT_PICKS, offer } };
  return {
    run,
    meta: { ...meta, stats: { ...meta.stats, runsStarted: meta.stats.runsStarted + 1 } },
  };
}

/** Opening-draft pick. When the last pick is made the stage becomes 'ladder'. Invalid picks return `run` unchanged. */
export function draftPick(run: RunState, meta: MetaState, cardId: string): RunState {
  const draft = run.draft;
  if (run.stage !== 'draft' || !draft || !draft.offer.includes(cardId)) return run;
  const next = attune({ ...run, deck: [...run.deck, cardId] });
  const picksLeft = draft.picksLeft - 1;
  if (picksLeft <= 0) return grantKeepsake({ ...next, stage: 'ladder', draft: null }, meta);
  const rng = new Rng(next.rng);
  const offer = draftOffer(next, meta, rng, draft.totalPicks - picksLeft);
  return { ...next, rng: rng.state, draft: { ...draft, picksLeft, offer } };
}

/**
 * Keepsake: once the opening draft is done, gain a random common relic that
 * helps the drafted deck (element-free, or of the deck's two main elements).
 * Runs that already hold a relic at this point (saves from before this rule)
 * don't get a second one.
 */
function grantKeepsake(run: RunState, meta: MetaState): RunState {
  if (upgradeLevel(meta, 'keepsake') <= 0 || run.relics.length > 0) return run;
  const pool = keepsakePool(meta, deckElements(run).slice(0, 2));
  if (pool.length === 0) return run;
  const rng = new Rng(run.rng);
  const id = rng.pick(pool).id;
  return { ...run, rng: rng.state, relics: [id] };
}

/** Spend a reroll on the current draft offer or reward card offer. Null if none left / nothing to reroll. */
export function rerollOffer(run: RunState, meta: MetaState): RunState | null {
  if (run.rerolls <= 0) return null;
  const rng = new Rng(run.rng);
  if (run.stage === 'draft' && run.draft && run.draft.offer.length > 0) {
    const pickIndex = run.draft.totalPicks - run.draft.picksLeft;
    const offer = draftOffer(run, meta, rng, pickIndex, run.draft.offer);
    return { ...run, rng: rng.state, rerolls: run.rerolls - 1, draft: { ...run.draft, offer } };
  }
  if (run.stage === 'reward' && run.reward?.cardOffer) {
    const tier = run.gauntlet[run.position]?.tier ?? 'normal';
    const offer = rewardCardOffer(run, meta, rng, tier, run.reward.cardOffer);
    return { ...run, rng: rng.state, rerolls: run.rerolls - 1, reward: { ...run.reward, cardOffer: offer } };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Duels
// ---------------------------------------------------------------------------

/** From 'ladder': create run.duel for the current slot and set stage 'duel'. Other stages: unchanged. */
export function startDuel(run: RunState, meta: MetaState): RunState {
  if (run.stage !== 'ladder' || !run.gauntlet[run.position]) return run;
  ensureDb();
  const rng = new Rng(run.rng);
  const seed = rng.int(0x100000000);
  const duel = createDuel(duelConfig(run, meta, seed));
  return { ...run, rng: rng.state, stage: 'duel', duel, reward: null };
}

/** Store the latest duel state (call after every action so the run can be resumed). Only in stage 'duel'. */
export function updateDuel(run: RunState, duel: DuelState): RunState {
  if (run.stage !== 'duel') return run;
  return { ...run, duel };
}

/** Add unlocks the meta doesn't own yet to meta.unlocks and run.newUnlocks. */
function grantUnlocks(run: RunState, meta: MetaState, ids: UnlockId[]): { run: RunState; meta: MetaState } {
  const fresh = ids.filter((id, i) => !meta.unlocks.includes(id) && ids.indexOf(id) === i);
  if (fresh.length === 0) return { run, meta };
  return {
    run: { ...run, newUnlocks: [...run.newUnlocks, ...fresh.filter((id) => !run.newUnlocks.includes(id))] },
    meta: { ...meta, unlocks: [...meta.unlocks, ...fresh] },
  };
}

/**
 * Call once run.duel.winner is set. Win: petals, unlock checks, stage 'reward'
 * (or 'victory' after the boss). Loss: spend a rebirth and go back to 'ladder'
 * (same opponent), or stage 'defeat' if none left. Meta is updated with unlocks/stats.
 */
export function resolveDuel(run: RunState, meta: MetaState): { run: RunState; meta: MetaState } {
  const winner = run.duel?.winner;
  const slot = run.gauntlet[run.position];
  if (run.stage !== 'duel' || !winner || !slot) return { run, meta };

  if (winner !== 'player') {
    if (run.rebirths > 0) return { run: { ...run, rebirths: run.rebirths - 1, stage: 'ladder', duel: null }, meta };
    return { run: { ...run, stage: 'defeat', duel: null }, meta };
  }

  const tier = slot.tier;
  const petals = duelPetals(tier, run.difficulty);
  const top2 = deckElements(run).slice(0, 2);
  let next: RunState = {
    ...run,
    duel: null,
    gauntlet: run.gauntlet.map((s, i) => (i === run.position ? { ...s, defeated: true } : s)),
    duelsWon: run.duelsWon + 1,
    petalsEarned: run.petalsEarned + petals,
  };
  let m: MetaState = {
    ...meta,
    stats: {
      ...meta.stats,
      duelsWon: meta.stats.duelsWon + 1,
      elitesBeaten: meta.stats.elitesBeaten + (tier === 'elite' ? 1 : 0),
      bossesBeaten: meta.stats.bossesBeaten + (tier === 'boss' ? 1 : 0),
    },
  };

  // Unlock milestones. Seeds: approximated as "win a duel at position >= 1 (i.e. the
  // run's 2nd+ win) while the element is one of the deck's top two" (RunState has no
  // per-element win history).
  const earned: UnlockId[] = [];
  if (run.position >= 1) for (const e of top2) earned.push(`${e}_seeds` as UnlockId);
  if (tier === 'elite') earned.push('elder_spirits');
  if (tier === 'boss') {
    earned.push('ancient_relics');
    if (run.difficulty < MAX_THORN) earned.push(`thorn_${run.difficulty + 1}` as UnlockId);
    const winsByElement = { ...m.stats.winsByElement };
    for (const e of top2) winsByElement[e] = (winsByElement[e] ?? 0) + 1;
    m = {
      ...m,
      highestThornWon: Math.max(m.highestThornWon, run.difficulty),
      stats: { ...m.stats, runsWon: m.stats.runsWon + 1, winsByElement },
    };
  }
  ({ run: next, meta: m } = grantUnlocks(next, m, earned));

  if (tier === 'boss') return { run: { ...next, stage: 'victory', reward: null }, meta: m };

  // Offers use the updated meta, so cards/relics unlocked by this win can show up at once.
  const rng = new Rng(next.rng);
  const cardOffer = rewardCardOffer(next, m, rng, tier);
  const relics = tier === 'elite' ? relicOffer(next, m, rng) : [];
  next = {
    ...next,
    rng: rng.state,
    stage: 'reward',
    reward: {
      cardOffer: cardOffer.length > 0 ? cardOffer : null,
      relicOffer: relics.length > 0 ? relics : null,
      canPrune: PRUNE_POSITIONS.includes(run.position),
      petals,
    },
  };
  return { run: next, meta: m };
}

// ---------------------------------------------------------------------------
// Rewards
// ---------------------------------------------------------------------------

/**
 * Pick a reward card (or null to skip for petals). Skipping adds the skip
 * petals to run.petalsEarned and to reward.petals. Invalid calls return `run` unchanged.
 */
export function pickRewardCard(run: RunState, cardId: string | null): RunState {
  const reward = run.reward;
  if (run.stage !== 'reward' || !reward || !reward.cardOffer) return run;
  if (cardId === null) {
    const bonus = skipPetals(run.difficulty);
    return {
      ...run,
      petalsEarned: run.petalsEarned + bonus,
      reward: { ...reward, cardOffer: null, petals: reward.petals + bonus },
    };
  }
  if (!reward.cardOffer.includes(cardId)) return run;
  return attune({ ...run, deck: [...run.deck, cardId], reward: { ...reward, cardOffer: null } });
}

export function pickRelic(run: RunState, relicId: string): RunState {
  const reward = run.reward;
  if (run.stage !== 'reward' || !reward || !reward.relicOffer || !reward.relicOffer.includes(relicId)) return run;
  const relics = run.relics.includes(relicId) ? run.relics : [...run.relics, relicId];
  return { ...run, relics, reward: { ...reward, relicOffer: null } };
}

/** Remove one copy of a card from run.deck (only while reward.canPrune). Re-attunes. */
export function pruneCard(run: RunState, cardId: string): RunState {
  const reward = run.reward;
  if (run.stage !== 'reward' || !reward || !reward.canPrune) return run;
  const idx = run.deck.indexOf(cardId);
  if (idx < 0) return run;
  const deck = [...run.deck.slice(0, idx), ...run.deck.slice(idx + 1)];
  return attune({ ...run, deck, reward: { ...reward, canPrune: false } });
}

/** Leave the reward screen: stage 'ladder' for the next slot. */
export function leaveReward(run: RunState): RunState {
  if (run.stage !== 'reward') return run;
  return {
    ...run,
    stage: 'ladder',
    reward: null,
    position: Math.min(run.position + 1, run.gauntlet.length - 1),
  };
}

// ---------------------------------------------------------------------------
// Ending
// ---------------------------------------------------------------------------

/** Bank petals at the end of a run (victory, defeat or abandon). Stats were updated as duels resolved. */
export function endRun(run: RunState, meta: MetaState): { meta: MetaState; summary: RunSummary } {
  return {
    meta: { ...meta, petals: meta.petals + Math.max(0, Math.floor(run.petalsEarned) || 0) },
    summary: {
      won: run.stage === 'victory',
      duelsWon: run.duelsWon,
      petalsEarned: run.petalsEarned,
      newUnlocks: [...run.newUnlocks],
    },
  };
}
