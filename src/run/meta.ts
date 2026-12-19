/**
 * Meta progression: upgrades (the Lotus Tree), unlock milestones, Thorn
 * difficulty levels and the MetaState defaults/normaliser.
 */
import { CARDS, RELICS } from '../data';
import { ELEMENTS, ELEMENT_INFO, UNLOCK_IDS } from '../engine/types';
import type { Element, MetaState, UnlockId } from '../engine/types';
import type { UnlockDef, UpgradeDef } from './types';

/** Highest Thorn difficulty level. */
export const MAX_THORN = 5;

// ---------------------------------------------------------------------------
// Upgrades
// ---------------------------------------------------------------------------

export const UPGRADES: UpgradeDef[] = [
  {
    id: 'deep_roots',
    name: 'Deep Roots',
    glyph: '🌳',
    text: '+2 starting life in every duel.',
    maxLevel: 3,
    costs: [40, 80, 140],
  },
  {
    id: 'second_bloom',
    name: 'Second Bloom',
    glyph: '🌺',
    text: '+1 Rebirth each run.',
    maxLevel: 2,
    costs: [60, 150],
  },
  {
    id: 'clear_water',
    name: 'Clear Water',
    glyph: '💧',
    text: '+1 free replant in every duel.',
    maxLevel: 1,
    costs: [50],
  },
  {
    id: 'wandering_eye',
    name: 'Seed Swap',
    glyph: '🔄',
    text: '+1 reseed each run, usable on any card offer.',
    maxLevel: 3,
    costs: [30, 60, 100],
  },
  {
    id: 'wider_petals',
    name: 'Wider Petals',
    glyph: '🌼',
    text: 'Card offers show 4 choices instead of 3.',
    maxLevel: 1,
    costs: [120],
  },
  {
    id: 'keepsake',
    name: 'Keepsake',
    glyph: '🎀',
    text: 'When your opening Sowing ends, gain a random common relic that suits your deck.',
    maxLevel: 1,
    costs: [90],
  },
];

const upgradeDef = (id: string): UpgradeDef | undefined => UPGRADES.find((u) => u.id === id);

// ---------------------------------------------------------------------------
// Thorn levels & unlocks
// ---------------------------------------------------------------------------

/** What each Thorn level adds (index = level; index 0 is the base game). Levels stack. */
export const THORN_RULES: string[] = [
  'The garden as it is.',
  'Enemies get +2 life per Thorn level.',
  'Elites and the boss get +5 more life.',
  'You get one fewer Rebirth.',
  'Enemy spirits get +1/+0.',
  'Elites and the boss start each duel with an extra shrine in play.',
];

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
const cardsWithUnlock = (u: UnlockId): number => CARDS.filter((c) => c.unlock === u).length;
const relicsWithUnlock = (u: UnlockId): number => RELICS.filter((r) => r.unlock === u).length;

function seedsUnlock(e: Element): UnlockDef {
  const info = ELEMENT_INFO[e];
  return {
    id: `${e}_seeds` as UnlockId,
    name: `${info.name} Seeds`,
    glyph: info.glyph,
    condition: `Win a second duel in one run while ${info.name} is one of your deck's two main elements.`,
    reward: `Adds ${plural(cardsWithUnlock(`${e}_seeds` as UnlockId), `${info.name} card`)} to your Sowing and Harvest offers.`,
  };
}

function thornUnlock(n: number): UnlockDef {
  return {
    id: `thorn_${n}` as UnlockId,
    name: `Thorn ${n}`,
    glyph: '🥀',
    condition: `Win a run at Thorn ${n - 1}.`,
    reward: `Unlocks Thorn ${n}: ${THORN_RULES[n]} Each Thorn level also adds +20% petals.`,
  };
}

export const UNLOCKS: UnlockDef[] = [
  ...ELEMENTS.map(seedsUnlock),
  {
    id: 'elder_spirits',
    name: 'Elder Spirits',
    glyph: '🐉',
    condition: 'Beat an elite opponent.',
    reward: `Adds ${plural(cardsWithUnlock('elder_spirits'), 'elder spirit')} to your Sowing and Harvest offers.`,
  },
  {
    id: 'ancient_relics',
    name: 'Ancient Relics',
    glyph: '🏺',
    condition: 'Beat a Moonpath boss.',
    reward: `Adds ${plural(relicsWithUnlock('ancient_relics'), 'ancient relic')} to the relic pool.`,
  },
  ...[1, 2, 3, 4, 5].map(thornUnlock),
];

// ---------------------------------------------------------------------------
// MetaState
// ---------------------------------------------------------------------------

/** Default sound-effect volume (also what the v0.2 `sound: true` migrates to). */
const DEFAULT_SFX_VOLUME = 0.7;

const zeroByElement = (): Record<Element, number> =>
  Object.fromEntries(ELEMENTS.map((e) => [e, 0])) as Record<Element, number>;

export function newMeta(): MetaState {
  return {
    version: 1,
    petals: 0,
    upgrades: {},
    unlocks: [],
    highestThornWon: -1,
    stats: {
      runsStarted: 0,
      runsWon: 0,
      duelsWon: 0,
      elitesBeaten: 0,
      bossesBeaten: 0,
      winsByElement: zeroByElement(),
    },
    settings: {
      fastAnimations: false,
      sfxVolume: DEFAULT_SFX_VOLUME,
      music: false,
      haptics: true,
      calmMotion: 'system',
      wake: 'light',
      tips: true,
      autoEnd: true,
    },
    seenNotes: [],
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const count = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : fallback;
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
  (options as readonly unknown[]).includes(v) ? (v as T) : fallback;

/**
 * Sound-effect volume, clamped to 0..1. A save without `sfxVolume` migrates the
 * v0.2 `sound` flag: false becomes 0, true (the old default) becomes 0.7.
 */
function sfxVolume(rset: Record<string, unknown>): number {
  const v = rset.sfxVolume;
  if (typeof v === 'number' && Number.isFinite(v)) return Math.max(0, Math.min(1, v));
  if (rset.sound === false) return 0;
  return DEFAULT_SFX_VOLUME;
}

/**
 * Turn parsed save data into a valid MetaState: missing or malformed fields take
 * their defaults (forward-compatible). Returns null for non-objects and for any
 * other save `version` than 1.
 */
export function normalizeMeta(raw: unknown): MetaState | null {
  if (!isObj(raw)) return null;
  if (raw.version !== undefined && raw.version !== 1) return null;
  const base = newMeta();

  const upgrades: Record<string, number> = {};
  if (isObj(raw.upgrades)) {
    for (const u of UPGRADES) {
      const lvl = count(raw.upgrades[u.id], 0);
      if (lvl > 0) upgrades[u.id] = Math.min(u.maxLevel, lvl);
    }
  }

  const unlocks: UnlockId[] = [];
  if (Array.isArray(raw.unlocks)) {
    for (const u of raw.unlocks) {
      if ((UNLOCK_IDS as readonly unknown[]).includes(u) && !unlocks.includes(u as UnlockId)) unlocks.push(u as UnlockId);
    }
  }

  const rs = isObj(raw.stats) ? raw.stats : {};
  const rw = isObj(rs.winsByElement) ? rs.winsByElement : {};
  const winsByElement = zeroByElement();
  for (const e of ELEMENTS) winsByElement[e] = count(rw[e], 0);

  const rset = isObj(raw.settings) ? raw.settings : {};

  const seenNotes: string[] = [];
  if (Array.isArray(raw.seenNotes)) {
    for (const n of raw.seenNotes) if (typeof n === 'string' && !seenNotes.includes(n)) seenNotes.push(n);
  }
  const hi = raw.highestThornWon;

  return {
    version: 1,
    petals: count(raw.petals, base.petals),
    upgrades,
    unlocks,
    highestThornWon:
      typeof hi === 'number' && Number.isFinite(hi) ? Math.max(-1, Math.min(MAX_THORN, Math.floor(hi))) : -1,
    stats: {
      runsStarted: count(rs.runsStarted, 0),
      runsWon: count(rs.runsWon, 0),
      duelsWon: count(rs.duelsWon, 0),
      elitesBeaten: count(rs.elitesBeaten, 0),
      bossesBeaten: count(rs.bossesBeaten, 0),
      winsByElement,
    },
    settings: {
      fastAnimations: bool(rset.fastAnimations, base.settings.fastAnimations),
      sfxVolume: sfxVolume(rset),
      music: bool(rset.music, base.settings.music),
      haptics: bool(rset.haptics, base.settings.haptics),
      calmMotion: oneOf(rset.calmMotion, ['system', 'on', 'off'] as const, base.settings.calmMotion),
      wake: oneOf(rset.wake, ['light', 'wide'] as const, base.settings.wake),
      tips: bool(rset.tips, base.settings.tips),
      autoEnd: bool(rset.autoEnd, base.settings.autoEnd),
    },
    seenNotes,
  };
}

// ---------------------------------------------------------------------------
// Upgrades API
// ---------------------------------------------------------------------------

export function upgradeLevel(meta: MetaState, id: string): number {
  const raw = meta.upgrades?.[id];
  const lvl = typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
  const def = upgradeDef(id);
  return def ? Math.min(def.maxLevel, lvl) : lvl;
}

/** Petal cost of the next level of an upgrade, or null if unknown / maxed. (Extra helper for the UI.) */
export function upgradeCost(meta: MetaState, id: string): number | null {
  const def = upgradeDef(id);
  if (!def) return null;
  const lvl = upgradeLevel(meta, id);
  return lvl >= def.maxLevel ? null : (def.costs[lvl] ?? null);
}

/** Returns null if the upgrade can't be bought (unknown / maxed / not enough petals). */
export function buyUpgrade(meta: MetaState, id: string): MetaState | null {
  const cost = upgradeCost(meta, id);
  if (cost === null || meta.petals < cost) return null;
  return {
    ...meta,
    petals: meta.petals - cost,
    upgrades: { ...meta.upgrades, [id]: upgradeLevel(meta, id) + 1 },
  };
}

/** Thorn levels the player may choose (0 always; n if thorn_n unlocked). */
export function availableDifficulties(meta: MetaState): number[] {
  const out = [0];
  for (let n = 1; n <= MAX_THORN; n++) if (meta.unlocks.includes(`thorn_${n}` as UnlockId)) out.push(n);
  return out;
}

/** Petal multiplier for a Thorn level (+20% per level). */
export function petalMultiplier(difficulty: number): number {
  return 1 + 0.2 * difficulty;
}

// ---------------------------------------------------------------------------
// Almanac notes (5.11): ids of the one-time notes and welcome pages already seen
// ---------------------------------------------------------------------------

/** True once the note (or welcome page) with this id has been shown. */
export function hasSeenNote(meta: MetaState, id: string): boolean {
  return meta.seenNotes.includes(id);
}

/** Adds note ids to `seenNotes`, keeping order and skipping repeats. Returns the same meta when nothing changes. */
export function markNotesSeen(meta: MetaState, ids: readonly string[]): MetaState {
  const add: string[] = [];
  for (const id of ids) {
    if (typeof id !== 'string' || id === '') continue;
    if (!meta.seenNotes.includes(id) && !add.includes(id)) add.push(id);
  }
  return add.length === 0 ? meta : { ...meta, seenNotes: [...meta.seenNotes, ...add] };
}
