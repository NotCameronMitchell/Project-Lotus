import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { CARDS, GAME_DB, OPPONENTS, RELICS, initGameDb } from '../data';
import { applyAction, ELEMENTS, UNLOCK_IDS, whoMustAct } from '../engine';
import type { AiStyle, DuelState, Element, MetaState, PlayerId, RunState, UnlockId } from '../engine';
import { chooseAiAction } from '../ai';
import { Rng } from '../engine/rng';
import { DRAFT_RARITY, LATE_RELIC_RARITY, RELIC_RARITY, REWARD_RARITY, generateOffer, offerableCards, relicOffer, relicPool, rewardCardOffer } from './offers';
import {
  adjustShrine,
  attune,
  availableDifficulties,
  basicShrineCount,
  basicShrineTarget,
  buyUpgrade,
  copyLimit,
  currentOpponent,
  deckElements,
  dualShrineIds,
  energyTalismanCount,
  isDualShrine,
  isEnergyTalisman,
  MYTHIC_MAX_COPIES,
  MAX_COPIES,
  DRAFT_PICKS,
  OPEN_DRAFT_PICKS,
  draftPick,
  draftPool,
  duelConfig,
  endRun,
  fullDeck,
  leaveReward,
  loadMeta,
  loadRun,
  META_KEY,
  newMeta,
  offerSize,
  pickRelic,
  pickRewardCard,
  pruneCard,
  rerollOffer,
  resolveDuel,
  RUN_KEY,
  saveMeta,
  saveRun,
  setAttunementMode,
  shrineTarget,
  MIN_SHRINES,
  SHRINES_PER_SPELL,
  spellCount,
  startDuel,
  startingLives,
  startRun,
  THORN_RULES,
  UNLOCKS,
  updateDuel,
  upgradeCost,
  upgradeLevel,
  UPGRADES,
} from './index';

beforeAll(() => initGameDb());

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const def = (id: string) => GAME_DB.cards[id];
const meta0 = (patch: Partial<MetaState> = {}): MetaState => ({ ...newMeta(), ...patch });
const withUpgrades = (upgrades: Record<string, number>, patch: Partial<MetaState> = {}): MetaState =>
  meta0({ upgrades, ...patch });
const rep = (id: string, n: number) => Array.from({ length: n }, () => id);

/** Base-set single-element spirits/rites of an element. */
const baseCards = (e: Element) =>
  CARDS.filter((c) => !c.token && c.type !== 'shrine' && !c.unlock && c.elements.length === 1 && c.elements[0] === e).map(
    (c) => c.id,
  );

/** A run in the draft (or another stage) with a hand-set deck, attuned. */
function runWithDeck(deck: string[], patch: Partial<RunState> = {}, meta = meta0(), seed = 7): RunState {
  const { run } = startRun(meta, seed, 0);
  return attune({ ...run, deck, ...patch });
}

function draftAll(run: RunState, meta: MetaState, choose: (offer: string[], run: RunState) => string = (o) => o[0]) {
  let r = run;
  for (let i = 0; i < 50 && r.stage === 'draft'; i++) r = draftPick(r, meta, choose(r.draft!.offer, r));
  return r;
}

/** Prefer cards touching the deck's top elements (a light "sensible drafter"). */
const focusedChoice = (offer: string[], run: RunState): string => {
  const top = deckElements(run).slice(0, 2);
  return offer.find((id) => def(id).type !== 'shrine' && def(id).elements.some((e) => top.includes(e))) ?? offer[0];
};

function force(run: RunState, winner: PlayerId): RunState {
  return updateDuel(run, { ...run.duel!, winner, phase: 'ended' });
}

function fight(run: RunState, meta: MetaState, winner: PlayerId) {
  return resolveDuel(force(startDuel(run, meta), winner), meta);
}

/** Win duels (leaving each reward without picking) until `position` is reached. */
function advanceTo(run: RunState, meta: MetaState, position: number) {
  let r = run;
  let m = meta;
  while (r.position < position) {
    ({ run: r, meta: m } = fight(r, m, 'player'));
    r = leaveReward(r);
  }
  return { run: r, meta: m };
}

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o as object)) deepFreeze(v);
  }
  return o;
}

const touches = (id: string, els: Element[]) => def(id).elements.some((e) => els.includes(e));

// ---------------------------------------------------------------------------
// Meta, upgrades & unlock definitions
// ---------------------------------------------------------------------------

describe('meta & upgrades', () => {
  it('newMeta has the documented defaults', () => {
    const m = newMeta();
    expect(m).toEqual({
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
        winsByElement: { bloom: 0, tide: 0, shade: 0, ember: 0, stone: 0 },
      },
      settings: {
        fastAnimations: false,
        sfxVolume: 0.7,
        music: false,
        haptics: true,
        calmMotion: 'system',
        wake: 'light',
        tips: true,
        autoEnd: true,
      },
      seenNotes: [],
    });
    expect(newMeta()).not.toBe(m);
  });

  it('defines the six upgrades with the specified levels and costs', () => {
    const spec: Record<string, number[]> = {
      deep_roots: [40, 80, 140],
      second_bloom: [60, 150],
      clear_water: [50],
      wandering_eye: [30, 60, 100],
      wider_petals: [120],
      keepsake: [90],
    };
    expect(UPGRADES.map((u) => u.id).sort()).toEqual(Object.keys(spec).sort());
    for (const u of UPGRADES) {
      expect(u.costs).toEqual(spec[u.id]);
      expect(u.maxLevel).toBe(spec[u.id].length);
      expect(u.name.length).toBeGreaterThan(0);
      expect(u.glyph.length).toBeGreaterThan(0);
      expect(u.text.length).toBeGreaterThan(0);
    }
  });

  it('defines every unlock id exactly once with player-facing text', () => {
    expect(UNLOCKS.map((u) => u.id).sort()).toEqual([...UNLOCK_IDS].sort());
    for (const u of UNLOCKS) {
      for (const s of [u.name, u.glyph, u.condition, u.reward]) expect(s.length).toBeGreaterThan(0);
    }
    const elders = CARDS.filter((c) => c.unlock === 'elder_spirits').length;
    expect(elders).toBeGreaterThan(0);
    expect(UNLOCKS.find((u) => u.id === 'elder_spirits')!.reward).toContain(`Adds ${elders} elder spirit`);
    // Every seeds unlock names its own card count.
    for (const e of ELEMENTS) {
      const n = CARDS.filter((c) => c.unlock === `${e}_seeds`).length;
      expect(UNLOCKS.find((u) => u.id === `${e}_seeds`)!.reward).toContain(`Adds ${n} `);
    }
  });

  it('Lotus Tree text uses the 0b set B meta labels, never the retired ones (FC-28)', () => {
    // Draft -> Sowing, Reroll -> Reseed, Mulligan -> Replant, Codex -> Herbarium, The Gauntlet -> The Moonpath.
    const retired = /\b(draft\w*|reroll\w*|mulligan\w*|gauntlet|codex)\b/i;
    const texts = [
      ...UPGRADES.flatMap((u) => [u.name, u.text]),
      ...UNLOCKS.flatMap((u) => [u.name, u.condition, u.reward]),
      ...THORN_RULES,
    ];
    for (const t of texts) expect(retired.test(t), t).toBe(false);
    expect(UNLOCKS.find((u) => u.id === 'bloom_seeds')!.reward).toMatch(/^Adds \d+ Bloom cards? to your Sowing and Harvest offers\.$/);
  });

  it('buys upgrades level by level, charging the listed costs, up to the cap', () => {
    let m = meta0({ petals: 1000 });
    expect(upgradeCost(m, 'deep_roots')).toBe(40);
    m = buyUpgrade(m, 'deep_roots')!;
    expect(upgradeLevel(m, 'deep_roots')).toBe(1);
    expect(m.petals).toBe(960);
    m = buyUpgrade(m, 'deep_roots')!;
    m = buyUpgrade(m, 'deep_roots')!;
    expect(upgradeLevel(m, 'deep_roots')).toBe(3);
    expect(m.petals).toBe(1000 - 40 - 80 - 140);
    expect(upgradeCost(m, 'deep_roots')).toBeNull();
    expect(buyUpgrade(m, 'deep_roots')).toBeNull();
    expect(buyUpgrade(m, 'no_such_upgrade')).toBeNull();
    expect(upgradeLevel(m, 'keepsake')).toBe(0);
  });

  it('refuses purchases without enough petals and never mutates the input', () => {
    const m = deepFreeze(meta0({ petals: 59 }));
    expect(buyUpgrade(m, 'second_bloom')).toBeNull();
    const ok = buyUpgrade(m, 'clear_water')!;
    expect(ok.petals).toBe(9);
    expect(m.upgrades).toEqual({});
    expect(buyUpgrade(ok, 'clear_water')).toBeNull(); // max level 1
  });

  it('lists available difficulties from thorn unlocks', () => {
    expect(availableDifficulties(newMeta())).toEqual([0]);
    expect(availableDifficulties(meta0({ unlocks: ['thorn_2', 'thorn_1', 'elder_spirits'] }))).toEqual([0, 1, 2]);
  });
});

describe('draft pool', () => {
  it('excludes tokens and basic shrines, includes dual shrines', () => {
    const pool = draftPool(newMeta());
    expect(pool.some((id) => def(id).token)).toBe(false);
    expect(pool.some((id) => def(id).basic)).toBe(false);
    expect(pool).toContain('shrine_bloom_tide');
    expect(new Set(pool).size).toBe(pool.length);
  });

  it('gates cards behind unlocks', () => {
    const base = draftPool(newMeta());
    expect(base.some((id) => def(id).unlock)).toBe(false);
    const seeds = CARDS.filter((c) => c.unlock === 'bloom_seeds').map((c) => c.id);
    expect(seeds.length).toBeGreaterThan(0);
    const withSeeds = draftPool(meta0({ unlocks: ['bloom_seeds'] }));
    for (const id of seeds) expect(withSeeds).toContain(id);
    expect(withSeeds.some((id) => def(id).unlock === 'elder_spirits')).toBe(false);
    const all = draftPool(meta0({ unlocks: [...UNLOCK_IDS] }));
    expect(all.length).toBe(CARDS.filter((c) => !c.token && !c.basic).length);
  });
});

describe('v0.2 content: mythics, talismans and dual shrines', () => {
  const mythics = () => CARDS.filter((c) => c.rarity === 'mythic' && !c.token);

  it('the draft pool includes talismans, mythics, Echoes cards and every dual shrine', () => {
    const pool = new Set(draftPool(newMeta()));
    const talismans = CARDS.filter((c) => c.type === 'talisman' && !c.unlock);
    expect(talismans.length).toBeGreaterThan(5);
    for (const c of talismans) expect(pool.has(c.id), c.id).toBe(true);
    const free = mythics().filter((c) => !c.unlock);
    expect(free.length).toBeGreaterThan(5);
    for (const c of free) expect(pool.has(c.id), c.id).toBe(true);
    const echoes = CARDS.filter((c) => c.id.startsWith('ec_') && !c.token && !c.unlock);
    expect(echoes.length).toBeGreaterThan(10);
    for (const c of echoes) expect(pool.has(c.id), c.id).toBe(true);
    // Duals are found from the card data: allied and non-allied (sets/multi.ts) alike.
    const duals = dualShrineIds();
    expect(duals).toEqual(CARDS.filter((c) => c.type === 'shrine' && !c.basic && c.elements.length === 2).map((c) => c.id));
    expect(duals).toContain('shrine_bloom_tide');
    expect(duals).toContain('shrine_bloom_shade');
    expect(duals.length).toBeGreaterThanOrEqual(10);
    for (const id of duals) expect(pool.has(id), id).toBe(true);
    expect(isDualShrine(def('shrine_bloom'))).toBe(false);
    expect(isDualShrine(def('fernback_elk'))).toBe(false);
    // Unlocked mythics/talismans/Echoes cards join with their unlock.
    const all = new Set(draftPool(meta0({ unlocks: [...UNLOCK_IDS] })));
    for (const c of CARDS) if (!c.token && !c.basic) expect(all.has(c.id), c.id).toBe(true);
  });

  it('caps mythics at one copy and other cards at three; capped cards are never offered', () => {
    expect(MYTHIC_MAX_COPIES).toBe(1);
    expect(MAX_COPIES).toBe(3);
    const m = mythics();
    expect(m.length).toBeGreaterThan(0);
    for (const c of m) expect(copyLimit(c)).toBe(1);
    expect(copyLimit(def('fernback_elk'))).toBe(3);
    const meta = meta0({ unlocks: [...UNLOCK_IDS] });
    // One copy of every mythic: none is offerable any more.
    const held = m.map((c) => c.id);
    const run = runWithDeck(held, {}, meta);
    const offerable = offerableCards(run, meta).map((c) => c.id);
    for (const id of held) expect(offerable).not.toContain(id);
    expect(offerable).toContain('fernback_elk');
    // Two copies of a common: still offerable; three: not.
    expect(offerableCards(runWithDeck(rep('fernback_elk', 2), {}, meta), meta).map((c) => c.id)).toContain('fernback_elk');
    expect(offerableCards(runWithDeck(rep('fernback_elk', 3), {}, meta), meta).map((c) => c.id)).not.toContain('fernback_elk');
    // End to end: a drafter that grabs every mythic it sees never ends up with two of one.
    let seen = 0;
    for (let seed = 0; seed < 120; seed++) {
      const done = draftAll(startRun(meta, seed, 0).run, meta, (offer) => offer.find((id) => def(id).rarity === 'mythic') ?? offer[0]);
      const ms = done.deck.filter((id) => def(id).rarity === 'mythic');
      seen += ms.length;
      expect(new Set(ms).size).toBe(ms.length);
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('reward offers use the mythic weights: normal 55/32/11/2, elite 35/40/20/5', () => {
    expect(REWARD_RARITY.normal).toEqual({ common: 55, uncommon: 32, rare: 11, mythic: 2 });
    expect(REWARD_RARITY.elite).toEqual({ common: 35, uncommon: 40, rare: 20, mythic: 5 });
    const meta = newMeta();
    const pool = offerableCards(runWithDeck([]), meta);
    const share = (tier: 'normal' | 'elite') => {
      const rng = new Rng(tier === 'normal' ? 11 : 12);
      const counts = { common: 0, uncommon: 0, rare: 0, mythic: 0 };
      const N = 6000;
      for (let i = 0; i < N; i++) {
        const [id] = generateOffer(rng, pool, { size: 1, rarity: REWARD_RARITY[tier], top: [], bias: 0 });
        counts[def(id).rarity]++;
      }
      return { common: counts.common / N, rare: counts.rare / N, mythic: counts.mythic / N };
    };
    const normal = share('normal');
    const elite = share('elite');
    expect(Math.abs(normal.mythic - 0.02)).toBeLessThan(0.012);
    expect(Math.abs(elite.mythic - 0.05)).toBeLessThan(0.02);
    expect(Math.abs(normal.common - 0.55)).toBeLessThan(0.06);
    expect(Math.abs(elite.common - 0.35)).toBeLessThan(0.06);
    expect(elite.mythic).toBeGreaterThan(normal.mythic);
    expect(elite.rare).toBeGreaterThan(normal.rare);
    // Relic offers never pick a mythic weight (there are no mythic relics).
    expect(RELIC_RARITY.mythic).toBe(0);
    expect(LATE_RELIC_RARITY.mythic).toBe(0);
  });

  it('every draftable mythic, colorless ones included, is offered in at least ~3% of runs', () => {
    // Regression: colorless cards were only drawn in off-element slots, so the colorless
    // mythics (Starpetal Offering, Lacquered Nesting Guardian) showed up in ~0.6% of runs.
    const meta = meta0({ unlocks: UNLOCK_IDS.filter((u) => !u.startsWith('thorn')) });
    const ids = draftPool(meta).filter((id) => def(id).rarity === 'mythic');
    const runs = new Map<string, number>(ids.map((id) => [id, 0]));
    const N = 600;
    for (let seed = 1; seed <= N; seed++) {
      let run = startRun(meta, seed * 7919, 0).run;
      const offered = new Set<string>();
      while (run.draft) {
        for (const id of run.draft.offer) offered.add(id);
        run = draftPick(run, meta, run.draft.offer[0]);
      }
      const rng = new Rng(seed);
      for (let i = 0; i < 7; i++) for (const id of rewardCardOffer(run, meta, rng, i === 3 || i === 6 ? 'elite' : 'normal')) offered.add(id);
      for (const id of offered) if (runs.has(id)) runs.set(id, runs.get(id)! + 1);
    }
    const rare = [...runs].filter(([, n]) => n / N < 0.03).map(([id, n]) => `${id} ${((100 * n) / N).toFixed(1)}%`);
    expect(rare).toEqual([]);
    expect(ids).toContain('pr_starpetal_offering');
    expect(ids).toContain('ec_mu_lacquered_nesting_guardian');
  });

  it('energy talismans are extra energy sources: they neither raise the target nor replace a basic shrine', () => {
    const energy = CARDS.filter((c) => c.type === 'talisman' && (c.produces?.length ?? 0) > 0 && !c.unlock);
    expect(energy.length).toBeGreaterThan(1);
    for (const c of energy) expect(isEnergyTalisman(c)).toBe(true);
    expect(isEnergyTalisman(def('ta_patient_water_clock'))).toBe(false);
    const b = baseCards('bloom');
    const spells = Array.from({ length: 23 }, (_, i) => b[i % b.length]);
    const plain = runWithDeck(spells);
    expect(shrineTarget(plain)).toBe(17);
    expect(basicShrineCount(plain)).toBe(17);
    const withTalismans = runWithDeck([...spells, 'pr_everspring_peach', 'ta_fivefold_prism', 'ta_patient_water_clock']);
    // The water clock is a spell (24 spells -> 18); the two energy talismans are extra sources.
    expect(spellCount(withTalismans)).toBe(24);
    expect(energyTalismanCount(withTalismans)).toBe(2);
    expect(shrineTarget(withTalismans)).toBe(18);
    expect(basicShrineTarget(withTalismans)).toBe(18);
    expect(basicShrineCount(withTalismans)).toBe(18);
    expect(fullDeck(withTalismans)).toHaveLength(26 + 18);
    // Regression (CB-02): a drafted energy talisman used to replace a free basic shrine,
    // so a 2-cost one was a net loss. Now it is ramp: one more energy source in the deck.
    const tide = baseCards('tide');
    const tideSpells = Array.from({ length: 23 }, (_, i) => tide[i % tide.length]);
    const before = runWithDeck(tideSpells);
    const after = runWithDeck([...tideSpells, 'ti_pearl_compass']);
    expect(basicShrineCount(after)).toBe(basicShrineCount(before));
    expect(fullDeck(after)).toHaveLength(fullDeck(before).length + 1);
    // Dual shrines (non-allied ones too) still replace basics; energy talismans don't.
    const both = runWithDeck([...spells, 'shrine_bloom_shade', 'pr_everspring_peach']);
    expect(basicShrineTarget(both)).toBe(17 - 1);
  });

  it('deckElements counts talisman pips; energy talismans only break ties, like dual shrines', () => {
    const t = baseCards('tide').filter((id) => def(id).cost.pips.length === 1);
    const st = baseCards('stone').filter((id) => def(id).cost.pips.length === 1);
    // A talisman's pip counts like a spell's.
    expect(def('ta_warbanner_of_the_pyre').cost.pips).toEqual(['ember']);
    expect(deckElements(runWithDeck([t[0], 'ta_warbanner_of_the_pyre']))).toEqual(['tide', 'ember']);
    expect(deckElements(runWithDeck([t[0], 'ta_warbanner_of_the_pyre', 'ta_warbanner_of_the_pyre']))).toEqual(['ember', 'tide']);
    // A pip-less energy talisman only breaks ties...
    expect(def('pr_first_coin_of_the_mountain').cost.pips).toEqual([]);
    expect(deckElements(runWithDeck([t[0], st[0]]))).toEqual(['tide', 'stone']);
    expect(deckElements(runWithDeck([t[0], st[0], 'pr_first_coin_of_the_mountain']))).toEqual(['stone', 'tide']);
    // ...never makes an element main...
    expect(deckElements(runWithDeck([t[0], 'pr_first_coin_of_the_mountain']))).toEqual(['tide']);
    // ...and one that makes every element breaks no tie.
    expect(deckElements(runWithDeck([t[0], st[0], 'ta_fivefold_prism']))).toEqual(['tide', 'stone']);
    // Only sources so far: their elements.
    expect(deckElements(runWithDeck(['pr_first_coin_of_the_mountain']))).toEqual(['stone']);
    expect(deckElements(runWithDeck(['shrine_bloom_shade']))).toEqual(['bloom', 'shade']);
  });
});

// ---------------------------------------------------------------------------
// Run start & gauntlet
// ---------------------------------------------------------------------------

describe('startRun', () => {
  it('creates a draft-stage run with the first offer and counts the run', () => {
    const m = newMeta();
    const { run, meta } = startRun(m, 123, 0);
    expect(run.stage).toBe('draft');
    expect(run.version).toBe(1);
    expect(run.deck).toEqual([]);
    expect(run.attunement).toBe('auto');
    expect(run.shrines).toEqual({ bloom: 4, tide: 3, shade: 3, ember: 3, stone: 3 });
    expect(run.draft).toMatchObject({ picksLeft: DRAFT_PICKS, totalPicks: DRAFT_PICKS });
    expect(run.draft!.offer).toHaveLength(3);
    expect(run.rebirths).toBe(1);
    expect(run.rerolls).toBe(0);
    expect(run.relics).toEqual([]);
    expect(run.position).toBe(0);
    expect(run.petalsEarned).toBe(0);
    expect(run.newUnlocks).toEqual([]);
    expect(meta.stats.runsStarted).toBe(1);
    expect(m.stats.runsStarted).toBe(0);
  });

  it('applies upgrades and Thorn 3 to rebirths and rerolls', () => {
    const m = withUpgrades({ second_bloom: 2, wandering_eye: 3 });
    expect(startRun(m, 1, 0).run).toMatchObject({ rebirths: 3, rerolls: 3 });
    expect(startRun(m, 1, 3).run.rebirths).toBe(2);
    expect(startRun(newMeta(), 1, 3).run.rebirths).toBe(0);
    expect(startRun(withUpgrades({ second_bloom: 1 }), 1, 5).run.rebirths).toBe(1);
  });

  it('Keepsake grants a common, unlocked, non-boss relic that suits the deck when the draft ends', () => {
    const seen = new Set<string>();
    const meta = withUpgrades({ keepsake: 1 });
    for (let seed = 0; seed < 60; seed++) {
      const { run } = startRun(meta, seed, 0);
      expect(run.relics).toHaveLength(0); // not before the deck exists
      const done = draftAll(run, meta, focusedChoice);
      expect(done.stage).toBe('ladder');
      expect(done.relics).toHaveLength(1);
      const r = GAME_DB.relics[done.relics[0]];
      expect(r.rarity).toBe('common');
      expect(r.bossOnly).toBeFalsy();
      expect(r.unlock).toBeUndefined();
      const top = deckElements(done).slice(0, 2);
      for (const e of r.effects) if (e.kind === 'elementAnthem' && e.element) expect(top).toContain(e.element);
      seen.add(r.id);
    }
    expect(seen.size).toBeGreaterThan(2);
    // Without the upgrade: no relic.
    expect(draftAll(startRun(newMeta(), 3, 0).run, newMeta()).relics).toEqual([]);
  });

  it('builds a gauntlet of the right tiers, from eligible opponents, without repeats', () => {
    const tiers = ['normal', 'normal', 'normal', 'elite', 'normal', 'normal', 'elite', 'boss'];
    const bosses = new Set<string>();
    for (let seed = 0; seed < 200; seed++) {
      const { run } = startRun(newMeta(), seed, 0);
      expect(run.gauntlet.map((s) => s.tier)).toEqual(tiers);
      expect(new Set(run.gauntlet.map((s) => s.opponentId)).size).toBe(8);
      run.gauntlet.forEach((slot, i) => {
        const o = GAME_DB.opponents[slot.opponentId];
        expect(o.tier).toBe(slot.tier);
        expect(o.slots).toContain(i);
        expect(slot.defeated).toBe(false);
      });
      bosses.add(run.gauntlet[7].opponentId);
    }
    expect(bosses.size).toBe(OPPONENTS.filter((o) => o.tier === 'boss').length);
  });

  it('is deterministic for a seed and varies across seeds', () => {
    expect(startRun(newMeta(), 99, 1)).toEqual(startRun(newMeta(), 99, 1));
    const a = startRun(newMeta(), 1, 0).run;
    const b = startRun(newMeta(), 2, 0).run;
    expect(JSON.stringify([a.gauntlet, a.draft])).not.toEqual(JSON.stringify([b.gauntlet, b.draft]));
  });
});

// ---------------------------------------------------------------------------
// Draft
// ---------------------------------------------------------------------------

describe('draft', () => {
  it('runs DRAFT_PICKS (23) picks and moves to the ladder', () => {
    expect(DRAFT_PICKS).toBe(23);
    const meta = newMeta();
    let run = startRun(meta, 5, 0).run;
    for (let i = 0; i < DRAFT_PICKS; i++) {
      expect(run.stage).toBe('draft');
      expect(run.draft!.picksLeft).toBe(DRAFT_PICKS - i);
      const pick = run.draft!.offer[0];
      run = draftPick(run, meta, pick);
      expect(run.deck).toHaveLength(i + 1);
      expect(run.deck[i]).toBe(pick);
      expect(basicShrineCount(run)).toBe(basicShrineTarget(run));
    }
    expect(run.stage).toBe('ladder');
    expect(run.draft).toBeNull();
    expect(fullDeck(run)).toHaveLength(DRAFT_PICKS + basicShrineCount(run));
    // Shrines: basic shrines + drafted duals (energy talismans are extra sources on top).
    expect(basicShrineCount(run) + run.deck.filter((id) => def(id).type === 'shrine').length).toBe(shrineTarget(run));
  });

  it('ignores picks that are not on offer', () => {
    const meta = newMeta();
    const run = startRun(meta, 5, 0).run;
    const notOffered = draftPool(meta).find((id) => !run.draft!.offer.includes(id))!;
    expect(draftPick(run, meta, notOffered)).toBe(run);
  });

  it('offers 3 distinct pool cards (4 with Wider Petals)', () => {
    for (const [meta, size] of [
      [newMeta(), 3],
      [withUpgrades({ wider_petals: 1 }), 4],
    ] as const) {
      expect(offerSize(meta)).toBe(size);
      const pool = new Set(draftPool(meta));
      for (let seed = 0; seed < 40; seed++) {
        const run = draftAll(startRun(meta, seed, 0).run, meta, (offer) => {
          expect(offer).toHaveLength(size);
          expect(new Set(offer).size).toBe(size);
          for (const id of offer) expect(pool.has(id)).toBe(true);
          return offer[0];
        });
        expect(run.stage).toBe('ladder');
      }
    }
  });

  it('never offers a card the deck already holds 3 copies of', () => {
    const meta = newMeta();
    const capped = [...baseCards('bloom'), ...baseCards('tide')];
    const deck = capped.flatMap((id) => rep(id, 3));
    let run = runWithDeck(deck, { rerolls: 300 });
    run = { ...run, draft: { ...run.draft!, picksLeft: 6 } };
    for (let i = 0; i < 300; i++) {
      run = rerollOffer(run, meta)!;
      for (const id of run.draft!.offer) expect(capped).not.toContain(id);
    }
    // A capped card can never be drafted, and draft picks respect the cap end to end.
    const drafted = draftAll(startRun(meta, 3, 0).run, meta, (offer, r) => {
      for (const id of offer) expect(r.deck.filter((x) => x === id).length).toBeLessThan(3);
      return offer[0];
    });
    const counts = new Map<string, number>();
    for (const id of drafted.deck) counts.set(id, (counts.get(id) ?? 0) + 1);
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(3);
  });

  it('spreads the first three picks (OPEN_DRAFT_PICKS) uniformly across elements', () => {
    expect(OPEN_DRAFT_PICKS).toBe(3);
    const meta = newMeta();
    const counts: Record<string, number> = Object.fromEntries(ELEMENTS.map((e) => [e, 0]));
    let total = 0;
    for (let seed = 0; seed < 400; seed++) {
      let run = startRun(meta, seed, 0).run;
      for (const id of run.draft!.offer) for (const e of def(id).elements) (counts[e]++, total++);
      // second and third picks: still uniform even though the deck now has cards
      for (let pick = 1; pick < OPEN_DRAFT_PICKS; pick++) {
        run = draftPick(run, meta, run.draft!.offer[0]);
        for (const id of run.draft!.offer) for (const e of def(id).elements) (counts[e]++, total++);
      }
    }
    for (const e of ELEMENTS) {
      expect(counts[e] / total).toBeGreaterThan(0.15);
      expect(counts[e] / total).toBeLessThan(0.25);
    }
  });

  it('biases from the fourth pick on: the opening picks ignore the deck, the next one leans to its top two', () => {
    const meta = newMeta();
    let open = 0;
    let openAll = 0;
    let biased = 0;
    let biasedAll = 0;
    for (let seed = 0; seed < 300; seed++) {
      let run = startRun(meta, seed, 0).run;
      // Take on-element cards only (the deck's first element) for the opening picks.
      for (let pick = 0; pick < OPEN_DRAFT_PICKS; pick++) {
        const top = deckElements(run).slice(0, 2);
        if (pick === OPEN_DRAFT_PICKS - 1) {
          // The last opening offer was dealt with the deck already holding cards: still uniform.
          for (const id of run.draft!.offer) (openAll++, (open += touches(id, top) ? 1 : 0));
        }
        run = draftPick(run, meta, focusedChoice(run.draft!.offer, run));
      }
      const top = deckElements(run).slice(0, 2);
      for (const id of run.draft!.offer) (biasedAll++, (biased += touches(id, top) ? 1 : 0));
    }
    expect(open / openAll).toBeLessThan(0.5);
    expect(biased / biasedAll).toBeGreaterThan(0.62);
  });

  it('biases later offers toward the top two elements, always with at least one', () => {
    const meta = newMeta();
    const bloom = baseCards('bloom');
    const tide = baseCards('tide');
    let run = runWithDeck([bloom[0], bloom[1], bloom[2], bloom[3], tide[0], tide[1]], { rerolls: 400 });
    run = { ...run, draft: { ...run.draft!, picksLeft: 6 } };
    expect(deckElements(run).slice(0, 2)).toEqual(['bloom', 'tide']);
    let on = 0;
    let all = 0;
    const offElements = new Set<Element>();
    for (let i = 0; i < 400; i++) {
      run = rerollOffer(run, meta)!;
      const offer = run.draft!.offer;
      expect(offer.some((id) => touches(id, ['bloom', 'tide']))).toBe(true);
      for (const id of offer) {
        all++;
        if (touches(id, ['bloom', 'tide'])) on++;
        else for (const e of def(id).elements) offElements.add(e);
      }
    }
    expect(on / all).toBeGreaterThan(0.62);
    expect(on / all).toBeLessThan(0.85);
    expect([...offElements].sort()).toEqual(['ember', 'shade', 'stone']); // pivots stay possible
  });

  it('gives dual shrines of the top two elements a mild boost', () => {
    const rng = new Rng(5);
    const duals = CARDS.filter((c) => c.type === 'shrine' && c.elements.length === 2 && !c.basic);
    const counts: Record<string, number> = {};
    const N = 6000;
    for (let i = 0; i < N; i++) {
      const [id] = generateOffer(rng, duals, { size: 1, rarity: DRAFT_RARITY, top: ['bloom', 'tide'], bias: 1 });
      counts[id] = (counts[id] ?? 0) + 1;
    }
    // bloom_tide (both elements) weighs 2, every other dual touching bloom or tide weighs 1.
    const touching = duals.filter((c) => c.elements.some((e) => e === 'bloom' || e === 'tide'));
    const share = 2 / (2 + touching.length - 1);
    expect(Math.abs(counts.shrine_bloom_tide / N - share)).toBeLessThan(0.05);
    // Duals touching neither top element are never drawn from the top slot.
    for (const c of duals) if (!touching.includes(c)) expect(counts[c.id], c.id).toBeUndefined();
    // Non-allied duals (sets/multi.ts) are among them and get offered too.
    expect(touching.length).toBeGreaterThan(3);
    for (const c of touching) expect(counts[c.id], c.id).toBeGreaterThan(0);
  });

  it('roughly follows the draft rarity weights (60/28/10/2)', () => {
    expect(DRAFT_RARITY).toEqual({ common: 60, uncommon: 28, rare: 10, mythic: 2 });
    const meta = newMeta();
    const r: Record<string, number> = { common: 0, uncommon: 0, rare: 0, mythic: 0 };
    let n = 0;
    for (let seed = 0; seed < 600; seed++) {
      for (const id of startRun(meta, seed, 0).run.draft!.offer) (r[def(id).rarity]++, n++);
    }
    expect(r.common / n).toBeGreaterThan(0.5);
    expect(r.common / n).toBeLessThan(0.7);
    expect(r.rare / n).toBeGreaterThan(0.05);
    expect(r.rare / n).toBeLessThan(0.16);
    // Mythics: rare but present (about 2%).
    expect(r.mythic).toBeGreaterThan(0);
    expect(r.mythic / n).toBeLessThan(0.05);
  });

  it('rerolls spend a reroll and replace the offer; none left or no offer gives null', () => {
    const meta = newMeta();
    const run = { ...startRun(meta, 11, 0).run, rerolls: 2 };
    const a = rerollOffer(run, meta)!;
    expect(a.rerolls).toBe(1);
    expect(a.draft!.offer).toHaveLength(3);
    expect(a.draft!.offer).not.toEqual(run.draft!.offer);
    expect(a.draft!.picksLeft).toBe(DRAFT_PICKS);
    const b = rerollOffer(a, meta)!;
    expect(b.rerolls).toBe(0);
    expect(rerollOffer(b, meta)).toBeNull();
    expect(rerollOffer({ ...b, rerolls: 5, stage: 'ladder', draft: null }, meta)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Attunement
// ---------------------------------------------------------------------------

describe('attunement', () => {
  const bloom = () => baseCards('bloom');

  it('computes the shrine target from spells (dual shrines do not count as spells)', () => {
    const b = bloom().filter((id) => !isEnergyTalisman(def(id)));
    const spells = (n: number) => Array.from({ length: n }, (_, i) => b[i % b.length]);
    expect(MIN_SHRINES).toBe(16);
    expect(SHRINES_PER_SPELL).toBe(0.75);
    expect(shrineTarget(runWithDeck([]))).toBe(16);
    expect(shrineTarget(runWithDeck(spells(14)))).toBe(16); // 10.5 -> min 16
    expect(shrineTarget(runWithDeck(spells(21)))).toBe(16); // 15.75 -> 16
    expect(shrineTarget(runWithDeck(spells(22)))).toBe(17); // 16.5 -> 17
    expect(shrineTarget(runWithDeck(spells(23)))).toBe(17); // 17.25 -> 17: the full Sowing
    expect(shrineTarget(runWithDeck(spells(26)))).toBe(20); // 19.5 -> 20
    expect(shrineTarget(runWithDeck(spells(30)))).toBe(23); // 22.5 -> 23
    const withDuals = runWithDeck([...spells(23), 'shrine_bloom_tide', 'shrine_stone_bloom']);
    expect(shrineTarget(withDuals)).toBe(17);
    expect(basicShrineTarget(withDuals)).toBe(15);
    expect(basicShrineCount(withDuals)).toBe(15);
    expect(fullDeck(withDuals)).toHaveLength(25 + 15);
  });

  it('splits basic shrines in proportion to pips (largest remainder)', () => {
    const b = bloom();
    const t = baseCards('tide');
    // 18 bloom pips, 5 tide pips (single-pip cards), 23 spells -> 17 shrines: 13.30 / 3.70 -> 13 / 4
    const singles = (ids: string[]) => ids.filter((id) => def(id).cost.pips.length === 1);
    const sb = singles(b);
    const st = singles(t);
    const deck = [...Array.from({ length: 18 }, (_, i) => sb[i % sb.length]), ...Array.from({ length: 5 }, (_, i) => st[i % st.length])];
    const run = runWithDeck(deck);
    expect(run.shrines).toEqual({ bloom: 13, tide: 4, shade: 0, ember: 0, stone: 0 });
    expect(fullDeck(run).filter((id) => id === 'shrine_bloom')).toHaveLength(13);
    expect(fullDeck(run).filter((id) => id === 'shrine_tide')).toHaveLength(4);
  });

  it('gives every element with a pip at least one shrine', () => {
    const doubleBloom = bloom().filter((id) => def(id).cost.pips.length === 2);
    const shadeOne = baseCards('shade').find((id) => def(id).cost.pips.length === 1)!;
    const deck = [...Array.from({ length: 22 }, (_, i) => doubleBloom[i % doubleBloom.length]), shadeOne]; // 44 vs 1 pips
    const run = runWithDeck(deck);
    expect(shrineTarget(run)).toBe(17);
    expect(run.shrines).toEqual({ bloom: 16, tide: 0, shade: 1, ember: 0, stone: 0 });
  });

  it('splits evenly over all 5 elements when empty, over 2 when the deck has no pips', () => {
    expect(runWithDeck([]).shrines).toEqual({ bloom: 4, tide: 3, shade: 3, ember: 3, stone: 3 });
    const run = runWithDeck(['shrine_tide_shade']);
    expect(run.shrines).toEqual({ bloom: 0, tide: 8, shade: 7, ember: 0, stone: 0 });
    expect(basicShrineCount(run)).toBe(15);
  });

  it('manual mode keeps the player counts; auto recomputes', () => {
    const meta = newMeta();
    let run = startRun(meta, 21, 0).run;
    run = adjustShrine(run, 'ember', 3);
    expect(run.attunement).toBe('manual');
    expect(run.shrines.ember).toBe(6);
    run = adjustShrine(run, 'tide', -10);
    expect(run.shrines.tide).toBe(0);
    const before = { ...run.shrines };
    run = draftPick(run, meta, run.draft!.offer[0]);
    expect(run.shrines).toEqual(before);
    expect(attune(run)).toBe(run);
    run = setAttunementMode(run, 'auto');
    expect(run.attunement).toBe('auto');
    expect(basicShrineCount(run)).toBe(basicShrineTarget(run));
    expect(setAttunementMode(run, 'manual').shrines).toEqual(run.shrines);
  });

  it('orders deck elements by pip weight', () => {
    const t = baseCards('tide').filter((id) => def(id).cost.pips.length === 1);
    const e = baseCards('ember').filter((id) => def(id).cost.pips.length === 1);
    const run = runWithDeck([t[0], e[0], e[1], e[2]]);
    expect(deckElements(run)).toEqual(['ember', 'tide']);
    expect(deckElements(runWithDeck([]))).toEqual([]);
    expect(deckElements(runWithDeck([t[0], e[0]]))).toEqual(['tide', 'ember']); // tie: wheel order
  });

  it('a drafted dual shrine only breaks ties: it never makes a pip-less element a main element', () => {
    const bloom = ['fernback_elk', 'barkclad_ox', 'dewmoss_sprite', 'sap_surge'];
    const deck = [...bloom, ...bloom, ...bloom, 'shrine_bloom_tide'];
    expect(deckElements(runWithDeck(deck))).toEqual(['bloom']);
    // Tie-break: equal pips, the dual's element first.
    const t = baseCards('tide').filter((id) => def(id).cost.pips.length === 1);
    const st = baseCards('stone').filter((id) => def(id).cost.pips.length === 1);
    expect(deckElements(runWithDeck([t[0], st[0]]))).toEqual(['tide', 'stone']);
    expect(deckElements(runWithDeck([t[0], st[0], 'shrine_stone_bloom']))).toEqual(['stone', 'tide']);
    // Only duals so far: their elements.
    expect(deckElements(runWithDeck(['shrine_bloom_tide']))).toEqual(['bloom', 'tide']);
  });

  it('winning duels with a Bloom deck plus one Bloom/Tide dual does not grant tide_seeds', () => {
    const bloom = ['fernback_elk', 'barkclad_ox', 'dewmoss_sprite', 'sap_surge'];
    let run: RunState = { ...runWithDeck([...bloom, ...bloom, ...bloom, 'shrine_bloom_tide']), stage: 'ladder', draft: null };
    let m = newMeta();
    ({ run, meta: m } = fight(run, m, 'player'));
    run = leaveReward(run);
    ({ run, meta: m } = fight(run, m, 'player'));
    expect(m.unlocks).toContain('bloom_seeds');
    expect(m.unlocks).not.toContain('tide_seeds');
  });
});

// ---------------------------------------------------------------------------
// Duels
// ---------------------------------------------------------------------------

describe('duels', () => {
  it('startingLives (the ladder preview) matches the duel createDuel builds, relics included', () => {
    const meta = withUpgrades({ deep_roots: 2 });
    const base = { ...runWithDeck(['fernback_elk', 'barkclad_ox']), stage: 'ladder' as const, draft: null };
    const cases: Array<{ relics: string[]; opp: string; difficulty: number }> = [
      { relics: [], opp: 'ashlet', difficulty: 0 },
      { relics: ['withering_bell'], opp: 'ashlet', difficulty: 1 },
      { relics: ['emberheart_censer', 'dewdrop_locket'], opp: 'vesperine', difficulty: 5 },
      { relics: ['heartwood_charm', 'elderbark_heart'], opp: 'vesperine', difficulty: 0 },
    ];
    for (const c of cases) {
      const gauntlet = base.gauntlet.map((g, i) => (i === 0 ? { ...g, opponentId: c.opp } : g));
      const run: RunState = { ...base, relics: c.relics, difficulty: c.difficulty, gauntlet };
      const duel = startDuel(run, meta).duel!;
      expect(startingLives(run, meta), JSON.stringify(c)).toEqual({ player: duel.players.player.life, enemy: duel.players.enemy.life });
    }
    // Vesperine's Crown of Blight takes 2 from the player.
    const gauntlet = base.gauntlet.map((g, i) => (i === 0 ? { ...g, opponentId: 'vesperine' } : g));
    expect(startingLives({ ...base, gauntlet }, newMeta()).player).toBe(18);
  });

  const drafted = (meta: MetaState, seed = 31, difficulty = 0) =>
    draftAll(startRun(meta, seed, difficulty).run, meta, focusedChoice);

  it('builds the duel config from the slot opponent, upgrades and Thorn level', () => {
    const meta = withUpgrades({ deep_roots: 2, clear_water: 1 });
    const run = drafted(meta);
    const opp = currentOpponent(run);
    const cfg = duelConfig(run, meta, 77);
    expect(cfg).toEqual({
      seed: 77,
      playerDeck: fullDeck(run),
      enemyDeck: opp.deck,
      playerLife: 24,
      enemyLife: opp.life,
      playerRelics: [],
      enemyRelics: opp.relics ?? [],
      first: opp.goesFirst ? 'enemy' : 'player',
      freeMulligans: 2,
    });
  });

  it('applies Thorn effects to enemy life and relics', () => {
    const meta = newMeta();
    const base = drafted(meta);
    const at = (d: number, position: number) => {
      const run = { ...base, difficulty: d, position };
      return { cfg: duelConfig(run, meta, 1), opp: currentOpponent(run) };
    };
    let { cfg, opp } = at(1, 0);
    expect(cfg.enemyLife).toBe(opp.life + 2);
    expect(cfg.enemyRelics).toEqual(opp.relics ?? []);
    ({ cfg, opp } = at(1, 3));
    expect(cfg.enemyLife).toBe(opp.life + 2); // elite: no +5 before Thorn 2
    ({ cfg, opp } = at(2, 0));
    expect(cfg.enemyLife).toBe(opp.life + 4); // normal: no +5
    expect(cfg.enemyRelics).toEqual(opp.relics ?? []);
    ({ cfg, opp } = at(2, 3));
    expect(cfg.enemyLife).toBe(opp.life + 9); // elite: +5
    ({ cfg, opp } = at(4, 3));
    expect(cfg.enemyRelics).toEqual([...(opp.relics ?? []), 'thorn_fury']);
    expect(cfg.enemyLife).toBe(opp.life + 13);
    ({ cfg, opp } = at(5, 0));
    expect(cfg.enemyLife).toBe(opp.life + 10); // normal: no +5
    expect(cfg.enemyRelics).toEqual([...(opp.relics ?? []), 'thorn_fury']); // normal: no extra shrine
    ({ cfg, opp } = at(5, 3));
    expect(cfg.enemyLife).toBe(opp.life + 15); // elite: +5
    expect(cfg.enemyRelics).toEqual([...(opp.relics ?? []), 'thorn_fury', 'thorn_vigor']);
    ({ cfg, opp } = at(5, 7));
    expect(cfg.enemyLife).toBe(opp.life + 15); // boss: +5
    expect(cfg.enemyRelics).toEqual([...(opp.relics ?? []), 'thorn_fury', 'thorn_vigor']);
  });

  it('goes first only against opponents that do', () => {
    const goesFirst = OPPONENTS.find((o) => o.goesFirst)!;
    const meta = newMeta();
    const run = drafted(meta);
    const gauntlet = run.gauntlet.map((s, i) => (i === 7 ? { ...s, opponentId: goesFirst.id } : s));
    expect(duelConfig({ ...run, gauntlet, position: 7 }, meta, 1).first).toBe('enemy');
  });

  it('startDuel creates the duel from the ladder only', () => {
    const meta = withUpgrades({ clear_water: 1, deep_roots: 1 });
    const run = drafted(meta);
    const r = startDuel(run, meta);
    expect(r.stage).toBe('duel');
    expect(r.duel).not.toBeNull();
    expect(r.duel!.phase).toBe('mulligan');
    expect(r.duel!.players.player.freeMulligans).toBe(2);
    expect(r.duel!.players.player.maxLife).toBeGreaterThanOrEqual(22);
    expect(r.rng).not.toBe(run.rng);
    expect(startDuel(r, meta)).toBe(r);
    const fresh = startRun(meta, 1, 0).run;
    expect(startDuel(fresh, meta)).toBe(fresh);
  });

  it('updateDuel stores the duel only during a duel', () => {
    const meta = newMeta();
    const r = startDuel(drafted(meta), meta);
    const d = { ...r.duel!, turn: 3 } as DuelState;
    expect(updateDuel(r, d).duel).toBe(d);
    const ladder = drafted(meta);
    expect(updateDuel(ladder, d)).toBe(ladder);
  });

  it('resolveDuel does nothing until there is a winner', () => {
    const meta = newMeta();
    const r = startDuel(drafted(meta), meta);
    const res = resolveDuel(r, meta);
    expect(res.run).toBe(r);
    expect(res.meta).toBe(meta);
  });

  it('a win marks the slot, earns petals and opens the reward', () => {
    const meta = newMeta();
    const run = drafted(meta);
    const { run: r, meta: m } = fight(run, meta, 'player');
    expect(r.stage).toBe('reward');
    expect(r.duel).toBeNull();
    expect(r.duelsWon).toBe(1);
    expect(r.gauntlet[0].defeated).toBe(true);
    expect(r.petalsEarned).toBe(10);
    expect(r.reward).toMatchObject({ relicOffer: null, canPrune: false, petals: 10 });
    expect(r.reward!.cardOffer).toHaveLength(3);
    expect(new Set(r.reward!.cardOffer).size).toBe(3);
    expect(m.stats.duelsWon).toBe(1);
    expect(r.position).toBe(0);
  });

  it('a loss spends a rebirth and retries the same slot; with none left the run is lost', () => {
    const meta = newMeta();
    const run = drafted(meta);
    const first = fight(run, meta, 'enemy');
    expect(first.run).toMatchObject({ stage: 'ladder', rebirths: 0, position: 0, duel: null, duelsWon: 0 });
    expect(first.run.gauntlet[0].defeated).toBe(false);
    expect(first.meta).toEqual(meta);
    const second = fight(first.run, meta, 'enemy');
    expect(second.run).toMatchObject({ stage: 'defeat', rebirths: 0, duel: null });
    expect(endRun(second.run, meta).summary.won).toBe(false);
  });

  it('a fresh shuffle is used on retry', () => {
    const meta = newMeta();
    const run = drafted(meta);
    const d1 = startDuel(run, meta);
    const retry = startDuel(resolveDuel(force(d1, 'enemy'), meta).run, meta);
    expect(retry.duel!.rng).not.toBe(d1.duel!.rng);
  });
});

// ---------------------------------------------------------------------------
// Rewards
// ---------------------------------------------------------------------------

describe('rewards', () => {
  it('follows the reward schedule: prune after duels 2/4/6, relics after elites', () => {
    let meta = newMeta();
    let run = draftAll(startRun(meta, 41, 0).run, meta, focusedChoice);
    for (let pos = 0; pos < 7; pos++) {
      expect(run.position).toBe(pos);
      ({ run, meta } = fight(run, meta, 'player'));
      expect(run.stage).toBe('reward');
      const rw = run.reward!;
      expect(rw.canPrune).toBe([1, 3, 5].includes(pos));
      if (pos === 3 || pos === 6) {
        expect(rw.relicOffer).toHaveLength(3);
        expect(new Set(rw.relicOffer).size).toBe(3);
        for (const id of rw.relicOffer!) {
          const r = GAME_DB.relics[id];
          expect(r.bossOnly).toBeFalsy();
          expect(!r.unlock || meta.unlocks.includes(r.unlock)).toBe(true);
          expect(run.relics).not.toContain(id);
        }
        run = pickRelic(run, rw.relicOffer![0]);
        expect(run.relics).toContain(rw.relicOffer![0]);
        expect(run.reward!.relicOffer).toBeNull();
      } else {
        expect(rw.relicOffer).toBeNull();
      }
      run = pickRewardCard(run, rw.cardOffer![0]);
      run = leaveReward(run);
      expect(run).toMatchObject({ stage: 'ladder', reward: null, position: pos + 1 });
    }
    expect(run.deck).toHaveLength(DRAFT_PICKS + 7);
  });

  it('relic offers are weighted by rarity, with more rares at the later elite', () => {
    const meta = meta0({ unlocks: [...UNLOCK_IDS] });
    const pool = relicPool(meta);
    // A uniform draw would make rares far more common than their weight.
    expect(pool.filter((r) => r.rarity === 'rare').length / pool.length).toBeGreaterThan(RELIC_RARITY.rare / 100 + 0.1);
    const base = runWithDeck(['cinder_pup'], {}, meta);
    const share = (position: number) => {
      const counts = { common: 0, uncommon: 0, rare: 0, mythic: 0 };
      const rng = new Rng(99 + position);
      const n = 3000;
      for (let i = 0; i < n; i++) {
        const offer = relicOffer({ ...base, position }, meta, rng);
        expect(offer).toHaveLength(3);
        expect(new Set(offer).size).toBe(3);
        counts[GAME_DB.relics[offer[0]].rarity]++;
      }
      return { common: counts.common / n, rare: counts.rare / n };
    };
    const early = share(3);
    const late = share(6);
    expect(Math.abs(early.common - RELIC_RARITY.common / 100)).toBeLessThan(0.04);
    expect(Math.abs(early.rare - RELIC_RARITY.rare / 100)).toBeLessThan(0.03);
    expect(Math.abs(late.rare - LATE_RELIC_RARITY.rare / 100)).toBeLessThan(0.03);
    expect(late.rare).toBeGreaterThan(early.rare);
    // Owned relics are never offered; a short pool still fills what it can.
    const owned = pool.slice(0, pool.length - 2).map((r) => r.id);
    const offer = relicOffer({ ...base, position: 3, relics: owned }, meta, new Rng(5));
    expect(offer.sort()).toEqual(pool.slice(-2).map((r) => r.id).sort());
  });

  it('elite reward cards lean rarer than normal ones', () => {
    const meta = newMeta();
    const base = draftAll(startRun(meta, 8, 0).run, meta, focusedChoice);
    const rares = (position: number) => {
      let n = 0;
      let rare = 0;
      let run = { ...base, position, rerolls: 300 };
      run = fight(run, meta, 'player').run;
      for (let i = 0; i < 300; i++) {
        run = rerollOffer(run, meta)!;
        for (const id of run.reward!.cardOffer!) (n++, def(id).rarity !== 'common' && rare++);
      }
      return rare / n;
    };
    expect(rares(3)).toBeGreaterThan(rares(0) + 0.1);
  });

  it('reward offers are biased toward deck elements', () => {
    const meta = newMeta();
    const bloom = baseCards('bloom');
    const stone = baseCards('stone');
    let run = runWithDeck([...bloom.slice(0, 6), ...stone.slice(0, 4)], { stage: 'ladder', draft: null });
    run = { ...fight(run, meta, 'player').run, rerolls: 300 };
    let on = 0;
    let all = 0;
    for (let i = 0; i < 300; i++) {
      run = rerollOffer(run, meta)!;
      expect(run.reward!.cardOffer).toHaveLength(3);
      for (const id of run.reward!.cardOffer!) (all++, touches(id, ['bloom', 'stone']) && on++);
    }
    expect(on / all).toBeGreaterThan(0.67);
    expect(on / all).toBeLessThan(0.9);
    expect(run.rerolls).toBe(0);
  });

  it('skipping the card earns 5 petals (with the Thorn multiplier)', () => {
    const meta = newMeta();
    const run = draftAll(startRun(meta, 3, 0).run, meta);
    const r0 = fight(run, meta, 'player').run;
    const skipped = pickRewardCard(r0, null);
    expect(skipped.petalsEarned).toBe(15);
    expect(skipped.reward).toMatchObject({ cardOffer: null, petals: 15 });
    expect(skipped.deck).toEqual(r0.deck);
    expect(pickRewardCard(skipped, null)).toBe(skipped); // only once

    const r3 = fight({ ...run, difficulty: 3 }, meta, 'player').run;
    expect(r3.petalsEarned).toBe(16);
    expect(pickRewardCard(r3, null).petalsEarned).toBe(16 + 8);
  });

  it('picking a card adds it and re-attunes; invalid ids are ignored', () => {
    const meta = newMeta();
    const run = fight(draftAll(startRun(meta, 3, 0).run, meta), meta, 'player').run;
    const offer = run.reward!.cardOffer!;
    const notOffered = draftPool(meta).find((id) => !offer.includes(id))!;
    expect(pickRewardCard(run, notOffered)).toBe(run);
    const picked = pickRewardCard(run, offer[1]);
    expect(picked.deck).toEqual([...run.deck, offer[1]]);
    expect(picked.reward!.cardOffer).toBeNull();
    expect(basicShrineCount(picked)).toBe(basicShrineTarget(picked));
    expect(pickRelic(picked, 'dewdrop_locket')).toBe(picked); // no relic offer after a normal duel
  });

  it('prunes one copy only when allowed', () => {
    let meta = newMeta();
    const b = baseCards('bloom');
    let run = runWithDeck([b[0], b[0], b[1], ...b.slice(2, 12)], { stage: 'ladder', draft: null });
    ({ run, meta } = fight(run, meta, 'player'));
    expect(pruneCard(run, b[0])).toBe(run); // position 0: no prune
    run = leaveReward(run);
    ({ run, meta } = fight(run, meta, 'player'));
    expect(run.reward!.canPrune).toBe(true);
    expect(pruneCard(run, 'not_in_deck')).toBe(run);
    const pruned = pruneCard(run, b[0]);
    expect(pruned.deck.filter((id) => id === b[0])).toHaveLength(1);
    expect(pruned.deck).toHaveLength(run.deck.length - 1);
    expect(pruned.reward!.canPrune).toBe(false);
    expect(pruneCard(pruned, b[1])).toBe(pruned);
    expect(basicShrineCount(pruned)).toBe(basicShrineTarget(pruned));
  });

  it('earns the full petal schedule over a won run (10/20/40 x Thorn bonus)', () => {
    for (const [d, expected] of [
      [0, 10 * 5 + 20 * 2 + 40],
      [3, 16 * 5 + 32 * 2 + 64],
      [5, 20 * 5 + 40 * 2 + 80],
    ] as const) {
      let meta = newMeta();
      let run = draftAll(startRun(meta, 50 + d, d).run, meta);
      ({ run, meta } = advanceTo(run, meta, 7));
      ({ run, meta } = fight(run, meta, 'player'));
      expect(run.stage).toBe('victory');
      expect(run.petalsEarned).toBe(expected);
      const ended = endRun(run, { ...meta, petals: 7 });
      expect(ended.meta.petals).toBe(7 + expected);
      expect(ended.summary).toEqual({ won: true, duelsWon: 8, petalsEarned: expected, newUnlocks: run.newUnlocks });
    }
  });
});

// ---------------------------------------------------------------------------
// Unlocks & victory
// ---------------------------------------------------------------------------

describe('unlocks & victory', () => {
  it('the seeds condition says what the code does: the run\'s second win, with the element in the top two (DOC-02)', () => {
    expect(UNLOCKS.find((u) => u.id === 'ember_seeds')!.condition).toBe("Win a second duel in one run while Ember is one of your deck's two main elements.");
  });

  it('grants element seeds on the 2nd win with the element in the top two', () => {
    let meta = newMeta();
    const b = baseCards('bloom');
    const t = baseCards('tide');
    let run = runWithDeck([...b.slice(0, 7), ...t.slice(0, 5)], { stage: 'ladder', draft: null });
    ({ run, meta } = fight(run, meta, 'player'));
    expect(meta.unlocks).toEqual([]);
    run = leaveReward(pickRewardCard(run, null));
    ({ run, meta } = fight(run, meta, 'player'));
    expect([...meta.unlocks].sort()).toEqual(['bloom_seeds', 'tide_seeds']);
    expect([...run.newUnlocks].sort()).toEqual(['bloom_seeds', 'tide_seeds']);
    // Newly unlocked cards may show up in offers right away.
    expect(draftPool(meta).some((id) => def(id).unlock === 'bloom_seeds')).toBe(true);
  });

  it('beating an elite unlocks elder spirits, without duplicates', () => {
    let meta = newMeta();
    let run = draftAll(startRun(meta, 61, 0).run, meta);
    ({ run, meta } = advanceTo(run, meta, 3));
    ({ run, meta } = fight(run, meta, 'player'));
    expect(meta.unlocks).toContain('elder_spirits');
    expect(run.newUnlocks).toContain('elder_spirits');
    expect(meta.stats.elitesBeaten).toBe(1);
    run = leaveReward(run);
    ({ run, meta } = advanceTo(run, meta, 6));
    ({ run, meta } = fight(run, meta, 'player'));
    expect(meta.stats.elitesBeaten).toBe(2);
    expect(meta.unlocks.filter((u) => u === 'elder_spirits')).toHaveLength(1);
    expect(run.newUnlocks.filter((u) => u === 'elder_spirits')).toHaveLength(1);
  });

  it('already-owned unlocks are not reported as new', () => {
    let meta = meta0({ unlocks: [...UNLOCK_IDS] });
    let run = draftAll(startRun(meta, 62, 0).run, meta);
    ({ run, meta } = advanceTo(run, meta, 7));
    ({ run, meta } = fight(run, meta, 'player'));
    expect(run.newUnlocks).toEqual([]);
    expect(meta.unlocks).toHaveLength(UNLOCK_IDS.length);
  });

  it('beating the boss wins the run and records stats & unlocks', () => {
    for (const d of [0, 2]) {
      let meta = meta0({ highestThornWon: d === 0 ? -1 : 4 });
      let run = draftAll(startRun(meta, 70 + d, d).run, meta, focusedChoice);
      ({ run, meta } = advanceTo(run, meta, 7));
      const top2 = deckElements(run).slice(0, 2);
      ({ run, meta } = fight(run, meta, 'player'));
      expect(run.stage).toBe('victory');
      expect(run.reward).toBeNull();
      expect(run.duel).toBeNull();
      expect(run.gauntlet.every((s) => s.defeated)).toBe(true);
      expect(run.duelsWon).toBe(8);
      expect(meta.stats).toMatchObject({ runsWon: 1, bossesBeaten: 1, elitesBeaten: 2, duelsWon: 8 });
      expect(meta.highestThornWon).toBe(d === 0 ? 0 : 4);
      for (const e of ELEMENTS) expect(meta.stats.winsByElement[e]).toBe(top2.includes(e) ? 1 : 0);
      expect(meta.unlocks).toContain('ancient_relics');
      expect(meta.unlocks).toContain(`thorn_${d + 1}` as UnlockId);
      expect(meta.unlocks).not.toContain(`thorn_${d + 2}` as UnlockId);
      expect(run.newUnlocks).toContain(`thorn_${d + 1}` as UnlockId);
      expect(availableDifficulties(meta)).toContain(d + 1);
    }
  });

  it('winning at Thorn 5 unlocks no further level', () => {
    let meta = newMeta();
    let run = draftAll(startRun(meta, 5, 5).run, meta);
    ({ run, meta } = advanceTo(run, meta, 7));
    ({ run, meta } = fight(run, meta, 'player'));
    expect(meta.highestThornWon).toBe(5);
    expect(meta.unlocks.filter((u) => u.startsWith('thorn_'))).toEqual([]);
  });

  it('endRun banks petals for a lost or abandoned run too', () => {
    let meta = newMeta();
    let run = draftAll(startRun(meta, 9, 0).run, meta);
    ({ run, meta } = fight(run, meta, 'player'));
    const { meta: banked, summary } = endRun(run, meta);
    expect(banked.petals).toBe(10);
    expect(summary).toEqual({ won: false, duelsWon: 1, petalsEarned: 10, newUnlocks: [] });
  });
});

// ---------------------------------------------------------------------------
// Persistence
// ---------------------------------------------------------------------------

class FakeStorage {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.has(k) ? this.data.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, String(v));
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
  clear() {
    this.data.clear();
  }
  key(i: number) {
    return [...this.data.keys()][i] ?? null;
  }
  get length() {
    return this.data.size;
  }
}

describe('persistence', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    saveRun(null);
    saveMeta(newMeta());
  });

  const sampleRun = () => {
    const meta = withUpgrades({ keepsake: 1, wandering_eye: 1 });
    return draftAll(startRun(meta, 17, 1).run, meta);
  };

  it('round-trips meta and run in memory when localStorage is unavailable', () => {
    expect((globalThis as { localStorage?: unknown }).localStorage).toBeUndefined();
    const meta = meta0({ petals: 42, unlocks: ['thorn_1'], upgrades: { deep_roots: 2 } });
    saveMeta(meta);
    expect(loadMeta()).toEqual(meta);
    const run = sampleRun();
    saveRun(run);
    expect(loadRun()).toEqual(run);
    saveRun(null);
    expect(loadRun()).toBeNull();
  });

  it('uses localStorage keys lotus.meta.v1 / lotus.run.v1', () => {
    const ls = new FakeStorage();
    vi.stubGlobal('localStorage', ls);
    const meta = meta0({ petals: 3 });
    saveMeta(meta);
    const run = sampleRun();
    saveRun(run);
    expect(META_KEY).toBe('lotus.meta.v1');
    expect(RUN_KEY).toBe('lotus.run.v1');
    expect(JSON.parse(ls.getItem('lotus.meta.v1')!)).toEqual(meta);
    expect(JSON.parse(ls.getItem('lotus.run.v1')!)).toEqual(run);
    expect(loadMeta()).toEqual(meta);
    expect(loadRun()).toEqual(run);
    saveRun(null);
    expect(ls.getItem('lotus.run.v1')).toBeNull();
  });

  it('round-trips a run saved mid-duel', () => {
    const meta = newMeta();
    const run = startDuel(sampleRun(), meta);
    saveRun(run);
    const loaded = loadRun()!;
    expect(loaded).toEqual(run);
    expect(loaded.stage).toBe('duel');
  });

  it('survives missing, corrupt and old-version data', () => {
    const ls = new FakeStorage();
    vi.stubGlobal('localStorage', ls);
    expect(loadMeta()).toEqual(newMeta());
    expect(loadRun()).toBeNull();
    ls.setItem(META_KEY, '{not json');
    ls.setItem(RUN_KEY, '[1,2');
    expect(loadMeta()).toEqual(newMeta());
    expect(loadRun()).toBeNull();
    ls.setItem(META_KEY, JSON.stringify({ ...meta0({ petals: 99 }), version: 0 }));
    ls.setItem(RUN_KEY, JSON.stringify({ ...sampleRun(), version: 2 }));
    expect(loadMeta()).toEqual(newMeta());
    expect(loadRun()).toBeNull();
    ls.setItem(META_KEY, 'null');
    ls.setItem(RUN_KEY, '"hello"');
    expect(loadMeta()).toEqual(newMeta());
    expect(loadRun()).toBeNull();
    // A run referring to content that no longer exists is dropped.
    const run = sampleRun();
    ls.setItem(RUN_KEY, JSON.stringify({ ...run, deck: [...run.deck, 'removed_card'] }));
    expect(loadRun()).toBeNull();
    ls.setItem(RUN_KEY, JSON.stringify({ ...run, gauntlet: run.gauntlet.slice(0, 3) }));
    expect(loadRun()).toBeNull();
    ls.setItem(RUN_KEY, JSON.stringify({ ...run, stage: 'party' }));
    expect(loadRun()).toBeNull();
  });

  it('fills missing meta fields from defaults (forward-compatible)', () => {
    const ls = new FakeStorage();
    vi.stubGlobal('localStorage', ls);
    ls.setItem(
      META_KEY,
      JSON.stringify({
        version: 1,
        petals: 120,
        unlocks: ['thorn_1', 'bogus', 'thorn_1'],
        upgrades: { deep_roots: 9, mystery: 2 },
        stats: { runsWon: 2, winsByElement: { ember: 3 } },
      }),
    );
    const m = loadMeta();
    expect(m.petals).toBe(120);
    expect(m.unlocks).toEqual(['thorn_1']);
    expect(m.upgrades).toEqual({ deep_roots: 3 });
    expect(m.highestThornWon).toBe(-1);
    expect(m.stats).toEqual({
      runsStarted: 0,
      runsWon: 2,
      duelsWon: 0,
      elitesBeaten: 0,
      bossesBeaten: 0,
      winsByElement: { bloom: 0, tide: 0, shade: 0, ember: 3, stone: 0 },
    });
    expect(m.settings).toEqual(newMeta().settings);
    expect(m.seenNotes).toEqual([]);
  });

  it('migrates the v0.2 sound flag to sfxVolume and normalises the other settings', () => {
    const ls = new FakeStorage();
    vi.stubGlobal('localStorage', ls);
    const save = (settings: unknown, extra: Record<string, unknown> = {}) =>
      ls.setItem(META_KEY, JSON.stringify({ version: 1, settings, ...extra }));
    save({ fastAnimations: true, sound: false });
    expect(loadMeta().settings).toEqual({ ...newMeta().settings, fastAnimations: true, sfxVolume: 0 });
    save({ sound: true });
    expect(loadMeta().settings.sfxVolume).toBe(0.7);
    save({ sound: false, sfxVolume: 0.4 });
    expect(loadMeta().settings.sfxVolume).toBe(0.4);
    save({ sfxVolume: 3, music: 'yes', haptics: false, calmMotion: 'on', wake: 'loud', tips: false, autoEnd: 0 });
    expect(loadMeta().settings).toEqual({ ...newMeta().settings, sfxVolume: 1, haptics: false, calmMotion: 'on', tips: false });
    save({ wake: 'wide', calmMotion: 'sometimes' }, { seenNotes: ['bud', 7, 'bud', 'nip'] });
    const m = loadMeta();
    expect(m.settings.wake).toBe('wide');
    expect(m.settings.calmMotion).toBe('system');
    expect(m.seenNotes).toEqual(['bud', 'nip']);
    expect('sound' in m.settings).toBe(false);
  });

  it('a duel that cannot be resumed falls back to the ladder', () => {
    const ls = new FakeStorage();
    vi.stubGlobal('localStorage', ls);
    const run = startDuel(sampleRun(), newMeta());
    ls.setItem(RUN_KEY, JSON.stringify({ ...run, duel: { broken: true } }));
    const loaded = loadRun()!;
    expect(loaded.stage).toBe('ladder');
    expect(loaded.duel).toBeNull();
  });

  it('deep-checks a saved duel: unknown card ids or broken zones restart from the ladder', () => {
    const ls = new FakeStorage();
    vi.stubGlobal('localStorage', ls);
    const run = startDuel(sampleRun(), newMeta());
    const duel = run.duel!;
    const spirit = {
      uid: 'x1',
      defId: 'fernback_elk',
      owner: 'player',
      exhausted: false,
      arrivedThisTurn: false,
      damage: 0,
      venomed: false,
      permPower: 0,
      permToughness: 0,
      tempPower: 0,
      tempToughness: 0,
      permKeywords: [],
      tempKeywords: [],
      isToken: false,
    };
    const withPlayer = (patch: Record<string, unknown>) => ({
      ...run,
      duel: { ...duel, players: { ...duel.players, player: { ...duel.players.player, ...patch } } },
    });
    // Control: a valid spirit on the battlefield resumes.
    ls.setItem(RUN_KEY, JSON.stringify(withPlayer({ spirits: [spirit] })));
    expect(loadRun()!.stage).toBe('duel');
    const broken: unknown[] = [
      withPlayer({ spirits: [{ ...spirit, defId: 'removed_card' }] }),
      withPlayer({ hand: [...duel.players.player.hand, { uid: 'x2', defId: 'removed_card', owner: 'player' }] }),
      withPlayer({ deck: 'oops' }),
      withPlayer({ shrines: [{ uid: 'x3', defId: 'fernback_elk', owner: 'player', exhausted: false }] }),
      { ...run, duel: { ...duel, players: { ...duel.players, player: { foo: 1 } } } },
      { ...run, duel: { ...duel, players: { ...duel.players, enemy: {} } } },
      { ...run, duel: { ...duel, phase: 'party' } },
      { ...run, duel: { ...duel, active: 'nobody' } },
      { ...run, duel: { ...duel, phase: 'declareBlockers', combat: null } },
      { ...run, duel: { ...duel, phase: 'ended', winner: null } },
    ];
    for (const b of broken) {
      ls.setItem(RUN_KEY, JSON.stringify(b));
      const loaded = loadRun()!;
      expect(loaded.stage).toBe('ladder');
      expect(loaded.duel).toBeNull();
    }
  });

  it('never loads negative or fractional petal counts', () => {
    const ls = new FakeStorage();
    vi.stubGlobal('localStorage', ls);
    const run = sampleRun();
    ls.setItem(RUN_KEY, JSON.stringify({ ...run, petalsEarned: -1000 }));
    expect(loadRun()!.petalsEarned).toBe(0);
    ls.setItem(RUN_KEY, JSON.stringify({ ...run, petalsEarned: 12.7 }));
    expect(loadRun()!.petalsEarned).toBe(12);
    const reward = { cardOffer: null, relicOffer: null, canPrune: false, petals: -50 };
    ls.setItem(RUN_KEY, JSON.stringify({ ...run, stage: 'reward', reward }));
    expect(loadRun()!.reward!.petals).toBe(0);
    // endRun never takes banked petals away.
    const meta = meta0({ petals: 50 });
    expect(endRun({ ...run, petalsEarned: -1000 }, meta).meta.petals).toBe(50);
  });

  it('keeps working when localStorage throws', () => {
    const throwing = {
      getItem() {
        throw new Error('SecurityError');
      },
      setItem() {
        throw new Error('QuotaExceededError');
      },
      removeItem() {
        throw new Error('SecurityError');
      },
    };
    vi.stubGlobal('localStorage', throwing);
    const meta = meta0({ petals: 5 });
    expect(() => saveMeta(meta)).not.toThrow();
    expect(loadMeta()).toEqual(meta);
    const run = sampleRun();
    saveRun(run);
    expect(loadRun()).toEqual(run);
    saveRun(null);
    expect(loadRun()).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Determinism & purity
// ---------------------------------------------------------------------------

describe('determinism & purity', () => {
  /** A scripted run touching every run function; inputs are deep-frozen at each step. */
  function script(seed: number) {
    let meta = deepFreeze(withUpgrades({ wandering_eye: 3, keepsake: 1, wider_petals: 1 }));
    let run: RunState;
    ({ run, meta } = startRun(meta, seed, 2));
    const trace: unknown[] = [];
    const step = (r: RunState) => {
      run = deepFreeze(r);
      trace.push(JSON.parse(JSON.stringify(run)));
    };
    step(run);
    step(rerollOffer(run, meta)!);
    while (run.stage === 'draft') step(draftPick(run, meta, run.draft!.offer[run.draft!.picksLeft % run.draft!.offer.length]));
    step(adjustShrine(run, 'stone', 1));
    step(setAttunementMode(run, 'auto'));
    for (let i = 0; i < 8 && run.stage !== 'victory'; i++) {
      step(startDuel(run, meta));
      step(force(run, i === 2 ? 'enemy' : 'player'));
      const res = resolveDuel(run, meta);
      meta = deepFreeze(res.meta);
      step(res.run);
      if (run.stage === 'ladder') continue; // lost & reborn
      if (run.stage !== 'reward') break;
      if (run.rerolls > 0) step(rerollOffer(run, meta)!);
      if (run.reward!.relicOffer) step(pickRelic(run, run.reward!.relicOffer[0]));
      if (run.reward!.canPrune) step(pruneCard(run, run.deck[0]));
      step(pickRewardCard(run, i % 2 ? null : run.reward!.cardOffer![0]));
      step(leaveReward(run));
    }
    const ended = endRun(run, meta);
    return { trace, ended };
  }

  it('the same seed and choices give identical runs, without mutating inputs', () => {
    const a = script(1234);
    const b = script(1234);
    expect(a).toEqual(b);
    expect(a.trace.length).toBeGreaterThan(30);
    expect(script(4321).trace).not.toEqual(a.trace);
  });
});

// ---------------------------------------------------------------------------
// End to end with the AI driving both seats
// ---------------------------------------------------------------------------

function aiReady(duel: DuelState): boolean {
  try {
    chooseAiAction(duel, whoMustAct(duel)!, 'midrange');
    return true;
  } catch (e) {
    if (e instanceof Error && /not implemented/i.test(e.message)) return false;
    throw e;
  }
}

function playOut(duel: DuelState, enemyStyle: AiStyle): DuelState {
  let s = duel;
  for (let i = 0; i < 20000 && s.winner === null; i++) {
    const who = whoMustAct(s);
    if (!who) break;
    s = applyAction(s, chooseAiAction(s, who, who === 'player' ? 'midrange' : enemyStyle));
  }
  return s;
}

describe('end to end', () => {
  it('plays whole runs with the AI on both seats', { timeout: 300_000 }, (ctx) => {
    let meta = withUpgrades({ second_bloom: 2, deep_roots: 3, keepsake: 1, wandering_eye: 1 });
    const probe = startDuel(draftAll(startRun(meta, 1, 0).run, meta, focusedChoice), meta);
    if (!aiReady(probe.duel!)) ctx.skip('chooseAiAction is not implemented yet');

    for (const seed of [2024, 77]) {
      let run: RunState;
      ({ run, meta } = startRun(meta, seed, seed === 77 ? 2 : 0));
      run = draftAll(run, meta, focusedChoice);
      let duels = 0;
      while (run.stage !== 'victory' && run.stage !== 'defeat') {
        expect(duels++).toBeLessThan(20);
        expect(run.stage).toBe('ladder');
        saveRun(run);
        expect(loadRun()).toEqual(run);
        run = startDuel(run, meta);
        const opp = currentOpponent(run);
        const done = playOut(run.duel!, opp.aiStyle);
        expect(done.winner).not.toBeNull();
        run = updateDuel(run, done);
        saveRun(run);
        expect(loadRun()).toEqual(run);
        ({ run, meta } = resolveDuel(run, meta));
        if (run.stage === 'reward') {
          if (run.reward!.relicOffer) run = pickRelic(run, run.reward!.relicOffer[0]);
          if (run.reward!.canPrune) run = pruneCard(run, run.deck[0]);
          run = pickRewardCard(run, focusedChoice(run.reward!.cardOffer!, run));
          run = leaveReward(run);
        }
      }
      expect(run.duelsWon).toBe(run.gauntlet.filter((s) => s.defeated).length);
      const before = meta.petals;
      const { meta: banked, summary } = endRun(run, meta);
      expect(summary.won).toBe(run.stage === 'victory');
      expect(banked.petals).toBe(before + run.petalsEarned);
      meta = banked;
    }
    expect(meta.stats.runsStarted).toBe(2); // the probe run's meta was discarded
  });
});

// Sanity: content used above exists.
it('test fixtures reference real content', () => {
  expect(RELICS.some((r) => r.id === 'dewdrop_locket')).toBe(true);
  expect(baseCards('bloom').length).toBeGreaterThanOrEqual(12);
});
