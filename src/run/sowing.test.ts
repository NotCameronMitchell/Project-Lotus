/**
 * WP-21 "Bigger decks": a 23-pick Sowing, 17 attuned shrines, the shrine floor
 * after pruning, offers that never run dry, and saves made before the change.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { GAME_DB, initGameDb } from '../data';
import { ELEMENTS, UNLOCK_IDS } from '../engine';
import type { Element, MetaState, RunState } from '../engine';
import {
  basicShrineCount,
  canReattune,
  deckElements,
  DRAFT_PICKS,
  draftLean,
  draftPick,
  dualShrineCount,
  energyTalismanCount,
  fullDeck,
  isDualShrine,
  isEnergyTalisman,
  leaveReward,
  loadRun,
  MAX_COPIES,
  MIN_SHRINES,
  MYTHIC_MAX_COPIES,
  newMeta,
  OPEN_DRAFT_PICKS,
  offerSize,
  pickRewardCard,
  pruneCard,
  rerollOffer,
  resolveDuel,
  saveRun,
  setAttunementMode,
  shrineTarget,
  spellCount,
  startDuel,
  startRun,
  updateDuel,
} from './index';
import { normalizeRun } from './storage';

beforeAll(() => initGameDb());

const def = (id: string) => GAME_DB.cards[id];
const withUpgrades = (upgrades: Record<string, number>, patch: Partial<MetaState> = {}): MetaState => ({
  ...newMeta(),
  upgrades,
  ...patch,
});
const ALL_UNLOCKS: Partial<MetaState> = { unlocks: [...UNLOCK_IDS] };

/** A spell the shrine target counts: not a shrine, not an energy talisman. */
const isSpell = (id: string): boolean => def(id).type !== 'shrine' && !isEnergyTalisman(def(id));

/** Every element pair (10) and every mono plan (5). */
const PLANS: Element[][] = [
  ...ELEMENTS.flatMap((a, i) => ELEMENTS.slice(i + 1).map((b) => [a, b])),
  ...ELEMENTS.map((e) => [e]),
];

/** On-plan: all of the card's elements are in the plan (colorless fits any plan). */
const onPlan = (id: string, plan: readonly Element[]): boolean => def(id).elements.every((e) => plan.includes(e));
const touches = (id: string, els: readonly Element[]): boolean => def(id).elements.some((e) => els.includes(e));

function force(run: RunState, winner: 'player' | 'enemy'): RunState {
  return updateDuel(run, { ...run.duel!, winner, phase: 'ended' });
}

// ---------------------------------------------------------------------------
// 1. Sowing length
// ---------------------------------------------------------------------------

describe('the Sowing is 23 picks (WP-21)', () => {
  it('a full Sowing is 23 picks and ends with 23 spells and 17 basic shrines: a 40-card deck', () => {
    expect(DRAFT_PICKS).toBe(23);
    const meta = newMeta();
    for (let seed = 1; seed <= 24; seed++) {
      let run = startRun(meta, seed, 0).run;
      expect(run.draft).toMatchObject({ picksLeft: 23, totalPicks: 23 });
      let picks = 0;
      while (run.stage === 'draft') {
        const offer = run.draft!.offer;
        // Take spells only (no dual shrine, no energy talisman), as a drafter on a plan would.
        const pick = offer.find(isSpell);
        expect(pick, `seed ${seed} pick ${picks + 1}: an offer with no spell`).toBeDefined();
        run = draftPick(run, meta, pick!);
        picks++;
        expect(run.deck).toHaveLength(picks);
      }
      expect(picks, `seed ${seed}`).toBe(23);
      expect(run.stage).toBe('ladder');
      expect(run.draft).toBeNull();
      expect(spellCount(run)).toBe(23);
      expect(dualShrineCount(run)).toBe(0);
      expect(energyTalismanCount(run)).toBe(0);
      expect(shrineTarget(run)).toBe(17);
      expect(basicShrineCount(run), `seed ${seed}`).toBe(17);
      expect(fullDeck(run), `seed ${seed}`).toHaveLength(40);
      // Shrines go only to the deck's elements, each element with pips gets at least one.
      const pips = new Set(run.deck.flatMap((id) => def(id).cost.pips));
      for (const e of ELEMENTS) {
        if (pips.has(e)) expect(run.shrines[e], `${seed} ${e}`).toBeGreaterThan(0);
        else expect(run.shrines[e], `${seed} ${e}`).toBe(0);
      }
    }
  });

  it('dual shrines replace basic shrines and energy talismans are extra, as before', () => {
    const meta = newMeta();
    const base = startRun(meta, 3, 0).run;
    const spells = Array.from({ length: 23 }, (_, i) => ['fernback_elk', 'barkclad_ox', 'dewmoss_sprite', 'mistveil_swan', 'sap_surge', 'skyfin_koi', 'lilypad_sage', 'slack_tide'][i % 8]);
    const twoDuals = { ...base, deck: [...spells.slice(0, 21), 'shrine_bloom_tide', 'shrine_bloom_tide'], attunement: 'auto' as const };
    // The last seed makes 22 spells → 17 shrines (16.5), of which the 2 drafted duals → 15 basics: 39 cards.
    const r1 = draftPick({ ...twoDuals, draft: { picksLeft: 1, totalPicks: 23, offer: ['fernback_elk'] } }, meta, 'fernback_elk');
    expect(spellCount(r1)).toBe(22);
    expect(shrineTarget(r1)).toBe(17); // 16.5 → 17
    expect(basicShrineCount(r1)).toBe(15);
    expect(fullDeck(r1)).toHaveLength(24 + 15);
    // An energy talisman is an extra source: same basics as without it.
    const withTalisman = draftPick(
      { ...base, deck: spells.slice(0, 22), draft: { picksLeft: 1, totalPicks: 23, offer: ['ti_pearl_compass'] } },
      meta,
      'ti_pearl_compass',
    );
    expect(isEnergyTalisman(def('ti_pearl_compass'))).toBe(true);
    expect(spellCount(withTalisman)).toBe(22);
    expect(basicShrineCount(withTalisman)).toBe(17);
    expect(fullDeck(withTalisman)).toHaveLength(23 + 17);
    expect(isDualShrine(def('shrine_bloom_tide'))).toBe(true);
  });

  it('the opening is three uniform picks; Wider Petals still offers 4 and Reseeds keep their count', () => {
    expect(OPEN_DRAFT_PICKS).toBe(3);
    expect(offerSize(newMeta())).toBe(3);
    const wider = withUpgrades({ wider_petals: 1 });
    expect(offerSize(wider)).toBe(4);
    for (const level of [0, 1, 2, 3]) {
      const m = withUpgrades({ wandering_eye: level, wider_petals: 1 });
      const { run } = startRun(m, 9, 0);
      expect(run.rerolls).toBe(level);
      expect(run.draft!.offer).toHaveLength(4);
    }
    // A Reseed on the last seed still deals a full offer and keeps the pick count.
    let run = startRun(wider, 4, 0).run;
    while (run.draft!.picksLeft > 1) run = draftPick(run, wider, run.draft!.offer[0]);
    run = { ...run, rerolls: 1 };
    const reseeded = rerollOffer(run, wider)!;
    expect(reseeded.draft!.offer).toHaveLength(4);
    expect(reseeded.draft!.picksLeft).toBe(1);
    expect(reseeded.draft!.totalPicks).toBe(23);
    expect(MAX_COPIES).toBe(3);
    expect(MYTHIC_MAX_COPIES).toBe(1);
  });

  it('the lean the Sowing screen shows is the offer\'s own: none through seed 3, the deck\'s two main elements from seed 4 (P6b review)', () => {
    // Seed N is pick index N - 1. The screen used to show "leaning" from seed 3 (`pickNo > 2`,
    // the 14-seed Sowing's two open picks) while seed 3's offer was uniform.
    const meta = newMeta();
    for (const seed of [3, 11, 4242]) {
      let run = startRun(meta, seed, 0).run;
      for (let pickIndex = 0; pickIndex <= OPEN_DRAFT_PICKS + 1; pickIndex++) {
        expect(run.draft!.totalPicks - run.draft!.picksLeft, `seed ${seed}`).toBe(pickIndex);
        if (pickIndex < OPEN_DRAFT_PICKS) expect(draftLean(run, pickIndex), `seed ${seed}, pick ${pickIndex + 1}`).toEqual([]);
        else {
          expect(draftLean(run, pickIndex), `seed ${seed}, pick ${pickIndex + 1}`).toEqual(deckElements(run).slice(0, 2));
          expect(draftLean(run, pickIndex).length, `seed ${seed}, pick ${pickIndex + 1}`).toBeGreaterThan(0);
        }
        run = draftPick(run, meta, run.draft!.offer[0]);
      }
    }
    // The offers follow it: over many runs, seed 3's offer is uniform and seed 4's leans.
    const share = (pickIndex: number): number => {
      let hit = 0;
      let all = 0;
      for (let seed = 1; seed <= 300; seed++) {
        let run = startRun(meta, seed * 7919, 0).run;
        while (run.draft!.totalPicks - run.draft!.picksLeft < pickIndex) run = draftPick(run, meta, run.draft!.offer[0]);
        const top = deckElements(run).slice(0, 2);
        for (const id of run.draft!.offer) {
          all++;
          if (touches(id, top)) hit++;
        }
      }
      return hit / all;
    };
    expect(share(OPEN_DRAFT_PICKS)).toBeGreaterThan(share(OPEN_DRAFT_PICKS - 1) + 0.1);
  });

  it('offers never run dry over 23 picks for any plan, with and without Wider Petals', () => {
    // Every element pair and mono plan, a drafter that stays on its plan (taking the
    // most-held on-plan card, so copy limits bite as early as possible), the smallest
    // pool (no unlocks) and the full one, and many seeds.
    let offers = 0;
    let fewestLeft = Infinity;
    for (const wider of [false, true]) {
      for (const unlocks of [false, true]) {
        const meta = withUpgrades(wider ? { wider_petals: 1 } : {}, unlocks ? ALL_UNLOCKS : {});
        const size = offerSize(meta);
        for (const plan of PLANS) {
          for (let seed = 0; seed < 6; seed++) {
            let run = startRun(meta, 1000 * seed + PLANS.indexOf(plan) * 7 + (wider ? 1 : 0) + (unlocks ? 2 : 0), 0).run;
            let pick = 0;
            while (run.stage === 'draft') {
              const offer = run.draft!.offer;
              offers++;
              const where = `${plan.join('+')} seed ${seed} pick ${pick + 1}${wider ? ' wider' : ''}${unlocks ? ' unlocks' : ''}`;
              // A full offer of distinct cards the deck may still take.
              expect(offer, where).toHaveLength(size);
              expect(new Set(offer).size, where).toBe(size);
              for (const id of offer) {
                const held = run.deck.filter((x) => x === id).length;
                expect(held, `${where}: ${id}`).toBeLessThan(def(id).rarity === 'mythic' ? MYTHIC_MAX_COPIES : MAX_COPIES);
              }
              // After the opening, every offer has a card of the deck's top elements.
              const top = deckElements(run).slice(0, 2);
              if (pick >= OPEN_DRAFT_PICKS && top.length > 0) expect(offer.some((id) => touches(id, top)), where).toBe(true);
              const counts = (id: string) => run.deck.filter((x) => x === id).length;
              const choice =
                offer.filter((id) => onPlan(id, plan) && def(id).elements.length > 0).sort((a, b) => counts(b) - counts(a))[0] ??
                offer.find((id) => onPlan(id, plan)) ??
                offer[0];
              run = draftPick(run, meta, choice);
              pick++;
            }
            expect(pick).toBe(23);
            // Margin: plenty of on-plan cards are still offerable at the end.
            const held = new Map<string, number>();
            for (const id of run.deck) held.set(id, (held.get(id) ?? 0) + 1);
            const left = Object.values(GAME_DB.cards).filter(
              (c) =>
                !c.token &&
                !c.basic &&
                (!c.unlock || (meta.unlocks as readonly string[]).includes(c.unlock)) &&
                c.elements.length > 0 &&
                c.elements.every((e) => plan.includes(e)) &&
                (held.get(c.id) ?? 0) < (c.rarity === 'mythic' ? 1 : 3),
            ).length;
            fewestLeft = Math.min(fewestLeft, left);
          }
        }
      }
    }
    expect(offers).toBe(2 * 2 * PLANS.length * 6 * 23);
    expect(fewestLeft).toBeGreaterThan(40);
  });
});

// ---------------------------------------------------------------------------
// 2. Shrines after pruning
// ---------------------------------------------------------------------------

describe('the shrine floor (MIN_SHRINES 16) after pruning (WP-21)', () => {
  it('a pruned deck keeps a draft-like shrine count', () => {
    expect(MIN_SHRINES).toBe(16);
    const meta = newMeta();
    let run = startRun(meta, 77, 0).run;
    while (run.stage === 'draft') run = draftPick(run, meta, run.draft!.offer.find(isSpell) ?? run.draft!.offer[0]);
    expect(spellCount(run)).toBe(23);
    expect(basicShrineCount(run)).toBe(17);
    // Win the first duel (no prune there), skip its card.
    let m = meta;
    ({ run, meta: m } = resolveDuel(force(startDuel(run, m), 'player'), m));
    expect(run.reward!.canPrune).toBe(false);
    run = leaveReward(pickRewardCard(run, null));
    // The second duel's Harvest offers a prune: 22 spells → 17 (16.5 rounds up).
    ({ run, meta: m } = resolveDuel(force(startDuel(run, m), 'player'), m));
    expect(run.reward!.canPrune).toBe(true);
    run = pickRewardCard(run, null);
    run = pruneCard(run, run.deck.find(isSpell)!);
    expect(spellCount(run)).toBe(22);
    expect(basicShrineCount(run)).toBe(17);
    expect(fullDeck(run)).toHaveLength(39);
    // Pruned further (as three prunes and skipped cards would): the floor holds at 16.
    for (const spells of [21, 20, 18, 14, 1]) {
      const deck = run.deck.filter(isSpell).slice(0, spells);
      const pruned = { ...run, reward: { ...run.reward!, canPrune: true }, deck: [...deck, run.deck.filter(isSpell)[spells]] };
      const after = pruneCard(pruned, pruned.deck[pruned.deck.length - 1]);
      expect(spellCount(after)).toBe(spells);
      expect(basicShrineCount(after), `${spells} spells`).toBe(16);
      expect(shrineTarget(after)).toBe(16);
    }
  });
});

// ---------------------------------------------------------------------------
// 4. Saves made before the change (no save-format change)
// ---------------------------------------------------------------------------

interface PreWp21Saves {
  about: string;
  midSowing: Record<string, unknown> & { draft: { picksLeft: number; totalPicks: number; offer: string[] }; deck: string[] };
  moonpath: Record<string, unknown> & { deck: string[]; shrines: Record<Element, number> };
  moonpathFullDeck: string[];
}

/** Run saves written by the code before WP-21 (DRAFT_PICKS 14, MIN_SHRINES 10). Frozen: never regenerate. */
const PRE = JSON.parse(
  readFileSync(new URL('./fixtures/v1-runs-pre-wp21.json', import.meta.url), 'utf8'),
) as PreWp21Saves;

describe('saves from before WP-21 (frozen fixture)', () => {
  afterEach(() => saveRun(null));

  it('the fixture is what the old code wrote', () => {
    expect(PRE.about).toMatch(/DRAFT_PICKS 14/);
    expect(PRE.midSowing.draft).toMatchObject({ picksLeft: 8, totalPicks: 14 });
    expect(PRE.midSowing.deck).toHaveLength(6);
    expect(PRE.moonpath.stage).toBe('ladder');
    expect(PRE.moonpath.draft).toBeNull();
    expect(PRE.moonpath.deck).toHaveLength(15);
    expect(PRE.moonpathFullDeck).toHaveLength(25);
  });

  it('a run saved mid-Sowing keeps its stored 14 seeds and finishes at 14', () => {
    saveRun(PRE.midSowing as unknown as RunState);
    let run = loadRun()!;
    expect(run).not.toBeNull();
    expect(run.stage).toBe('draft');
    expect(run.draft).toEqual(PRE.midSowing.draft);
    expect(run.deck).toEqual(PRE.midSowing.deck);
    const meta = newMeta();
    let picks = 0;
    while (run.stage === 'draft') {
      expect(run.draft!.totalPicks).toBe(14);
      expect(run.draft!.offer).toHaveLength(3);
      run = draftPick(run, meta, run.draft!.offer[0]);
      picks++;
      // Saved and loaded between seeds, as the app does.
      saveRun(run);
      run = loadRun()!;
    }
    expect(picks).toBe(8);
    expect(run.stage).toBe('ladder');
    expect(run.deck).toHaveLength(14);
    expect(run.deck.slice(0, 6)).toEqual(PRE.midSowing.deck);
    // Its shrines follow today's attunement: the floor of 16 for a 14-spell deck.
    expect(basicShrineCount(run) + dualShrineCount(run)).toBe(shrineTarget(run));
    expect(shrineTarget(run)).toBe(Math.max(MIN_SHRINES, Math.round(spellCount(run) * 0.75)));
    // And the Moonpath starts.
    const duel = startDuel(run, meta);
    expect(duel.stage).toBe('duel');
    expect(duel.duel!.players.player.deck.length + duel.duel!.players.player.hand.length).toBe(fullDeck(run).length);
  });

  it('a run already on the Moonpath keeps its deck: the next duel deals the same 25 cards', () => {
    const loaded = normalizeRun(JSON.parse(JSON.stringify(PRE.moonpath)))!;
    expect(loaded).not.toBeNull();
    expect(loaded.stage).toBe('ladder');
    expect(loaded.deck).toEqual(PRE.moonpath.deck);
    expect(loaded.shrines).toEqual(PRE.moonpath.shrines);
    expect(fullDeck(loaded)).toEqual(PRE.moonpathFullDeck);
    const run = startDuel(loaded, newMeta());
    expect(run.stage).toBe('duel');
    const p = run.duel!.players.player;
    const dealt = [...p.deck, ...p.hand].map((c) => c.defId).sort();
    expect(dealt).toEqual([...PRE.moonpathFullDeck].sort());
    // Loading and saving again changes nothing.
    saveRun(loaded);
    expect(loadRun()).toEqual(loaded);
  });

  it("a Moonpath run's shrines reach the new floor only when its deck changes or the player re-attunes", () => {
    const loaded = normalizeRun(JSON.parse(JSON.stringify(PRE.moonpath)))!;
    const basics = basicShrineCount(loaded);
    expect(loaded.attunement).toBe('auto');
    // The deck view and the ladder's shrine chip say the deck wants more shrines than it has.
    expect(shrineTarget(loaded)).toBe(MIN_SHRINES);
    expect(basics + dualShrineCount(loaded)).toBeLessThan(MIN_SHRINES);
    // The deck view offers "Attune to 16" for it (canReattune; P6b review: tapping the active
    // Auto does nothing). That, switching Manual then Auto again, or any deck change attunes to
    // today's target; the drafted cards stay. The floor stays 16 for a legacy 15-spell deck
    // (spec item 2): a one-run flood the player can trim in Manual, noted for R1's release notes.
    expect(canReattune(loaded)).toBe(true);
    const attuned = setAttunementMode(loaded, 'auto');
    expect(attuned.deck).toEqual(loaded.deck);
    expect(basicShrineCount(attuned) + dualShrineCount(attuned)).toBe(MIN_SHRINES);
    expect(canReattune(attuned)).toBe(false);
  });
});
