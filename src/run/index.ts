/**
 * Run & meta-progression public API. Pure functions over RunState/MetaState
 * (never mutate inputs) plus localStorage persistence helpers.
 * The UI calls these; it never edits RunState/MetaState directly.
 *
 * Implementation is split across src/run/: meta.ts (upgrades, unlocks, MetaState),
 * deck.ts (attunement), offers.ts (draft/reward offers), run.ts (lifecycle),
 * storage.ts (persistence). Invalid calls (wrong stage, id not on offer, ...)
 * return the input unchanged rather than throwing.
 */
export type { UpgradeDef, UnlockDef, RunSummary } from './types';

// --- meta -----------------------------------------------------------------
export {
  UPGRADES,
  UNLOCKS,
  THORN_RULES,
  MAX_THORN,
  newMeta,
  upgradeLevel,
  upgradeCost,
  buyUpgrade,
  availableDifficulties,
  petalMultiplier,
} from './meta';
export { loadMeta, saveMeta, loadRun, saveRun, savedText, META_KEY, RUN_KEY } from './storage';

// --- run lifecycle -------------------------------------------------------------
export {
  startRun,
  draftPick,
  rerollOffer,
  startDuel,
  updateDuel,
  resolveDuel,
  pickRewardCard,
  pickRelic,
  pruneCard,
  leaveReward,
  endRun,
  // extras (not in the original stub): previews & numbers for the UI
  duelConfig,
  currentOpponent,
  enemyLife,
  enemyRelics,
  startingLives,
  duelPetals,
  skipPetals,
  GAUNTLET_TIERS,
  PRUNE_POSITIONS,
} from './run';
export { offerSize, draftPool, MAX_COPIES, MYTHIC_MAX_COPIES, copyLimit, DRAFT_PICKS, OPEN_DRAFT_PICKS, draftLean } from './offers';

// --- deck & attunement -----------------------------------------------------------
export {
  shrineTarget,
  MIN_SHRINES,
  SHRINES_PER_SPELL,
  fullDeck,
  attune,
  setAttunementMode,
  canReattune,
  adjustShrine,
  deckElements,
  // extras
  basicShrineTarget,
  basicShrineCount,
  spellCount,
  dualShrineCount,
  // v0.2: energy talismans count as energy sources; dual shrines detected from the card data
  energyTalismanCount,
  isEnergyTalisman,
  isDualShrine,
  dualShrineIds,
} from './deck';
