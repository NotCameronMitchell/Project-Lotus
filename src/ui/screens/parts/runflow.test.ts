/**
 * WP-12's run-flow logic: the offer layout (LR-17), the deck strip and the garden
 * planted interstitial (FC-14, FC-22), the Harvest steps, the UI-delayed commit with
 * Undo (FC-15), the once-per-Harvest reveal and its gift (AF-12, FC-16), the "can grow"
 * count (FC-17), the unlock toast filter and the meta moments (SH-05's hand-off).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { CARDS, initGameDb } from '../../../data';
import { HAPTIC_MAP, cueSpec, cuesSince, feelActivity } from '../../feel';
import { DRAFT_PICKS, MIN_SHRINES, SHRINES_PER_SPELL, draftPick, newMeta, pickRelic, pickRewardCard, pruneCard, startRun, upgradeCost, UPGRADES } from '../../../run';
import type { MetaState, RewardState, RunState } from '../../../engine';
import { COMPACT_MAX_W } from '../../components/CardFace';
import {
  CARD_RATIO,
  OFFER_GAP,
  OFFER_MIN_W,
  OFFER_PAD,
  OFFER_ROW_MIN_W,
  OWNED_LABEL_H,
  PREVIEW_MAX_W,
  PREVIEW_MIN_W,
  PREVIEW_PAD,
  offerColumns,
  offerLayout,
} from './offerLayout';
import {
  FAN_CARD_W,
  FAN_EDGE,
  FAN_MAX_TURN,
  FAN_STEP,
  PICK_SEG_GAP,
  PICK_SEG_MIN_W,
  deckStripStats,
  fanByElement,
  fanRows,
  fanTurn,
  fanWidth,
  justPlanted,
  loadPlantedSeed,
  pickSegmentsFit,
  savePlantedSeed,
  showPlanted,
} from './deckStrip';
import {
  DelayedCommit,
  FLIP_MS,
  GIFT_MS,
  PETALS_MS,
  UNDO_MS,
  harvestKey,
  harvestOver,
  harvestStep,
  harvestSteps,
  loadRevealRecord,
  petalsAt,
  planReveal,
  revealBeats,
  saveRevealRecord,
  withHarvestResult,
  withHarvestSteps,
} from './harvest';
import type { Timers } from './harvest';
import { canGrowAfterBanking, canGrowCount } from './growth';
import { shrineRuleText } from './deckInfo';
import { META_MOMENTS, metaMoment, metaMomentOnce, resetMetaMomentsOnce } from './moments';
import { isUnlockToast } from './useHarvest';

beforeAll(() => initGameDb());

/** A fake clock for the delayed commit. */
function fakeTimers(): Timers & { advance: (ms: number) => void } {
  let now = 0;
  let next = 1;
  const queue = new Map<number, { at: number; fn: () => void }>();
  return {
    set: (fn, ms) => {
      const id = next++;
      queue.set(id, { at: now + ms, fn });
      return id;
    },
    clear: (h) => queue.delete(h as number),
    now: () => now,
    advance(ms: number) {
      const end = now + ms;
      for (;;) {
        const due = [...queue.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        queue.delete(due[0]);
        now = due[1].at;
        due[1].fn();
      }
      now = end;
    },
  };
}

class MemStorage {
  private m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
}

function freshRun(seed = 7): { run: RunState; meta: MetaState } {
  return startRun(newMeta(), seed, 0);
}

describe('the offer layout (LR-17, LR-12)', () => {
  it('puts three offers 3-across and four in a 2x2 grid', () => {
    expect(offerColumns(3)).toBe(3);
    expect(offerColumns(2)).toBe(2);
    expect(offerColumns(4)).toBe(2);
    expect(offerColumns(1)).toBe(1);
  });

  it('fits three compact offers and a large preview on a 360x640 phone', () => {
    // 360 wide less the 16 px margins; the stage between the strip and the footer.
    const l = offerLayout(3, 328, 380);
    expect(l.cols).toBe(3);
    expect(l.cardW).toBeLessThan(COMPACT_MAX_W);
    expect(l.cardW * 3 + 16).toBeLessThanOrEqual(328);
    expect(l.previewW).toBeGreaterThanOrEqual(PREVIEW_MIN_W);
    expect(l.previewW).toBeGreaterThanOrEqual(150);
    expect(l.fits).toBe(true);
  });

  it('grows the preview with the room, up to the lg face', () => {
    const l = offerLayout(3, 358, 560);
    expect(l.previewW).toBe(PREVIEW_MAX_W);
    expect(l.fits).toBe(true);
    // Offered faces stay compact on the widest phone layout (the app is 480 px at most).
    expect(offerLayout(3, 448, 600).cardW).toBeLessThan(COMPACT_MAX_W);
  });

  it('never shrinks the preview below 150 px, even when it must scroll', () => {
    const l = offerLayout(3, 328, 200);
    expect(l.previewW).toBe(PREVIEW_MIN_W);
    expect(l.fits).toBe(false);
  });

  it('shrinks Wider Petals’ 2x2 cards to leave the preview its minimum, down to a floor', () => {
    const l = offerLayout(4, 358, 610);
    expect(l.cols).toBe(2);
    expect(2 * l.cardW * CARD_RATIO + 2 * 8 + PREVIEW_MIN_W * CARD_RATIO).toBeLessThanOrEqual(610 + 1);
    expect(offerLayout(4, 328, 300).cardW).toBe(OFFER_MIN_W);
  });

  /** The height the layout takes: the offer rows (with their labels), the paddings and the preview. */
  const used = (n: number, l: ReturnType<typeof offerLayout>, below = 0) => {
    const rows = Math.ceil(n / l.cols);
    return OFFER_PAD + PREVIEW_PAD + OFFER_GAP * (rows - 1) + rows * (l.cardW * CARD_RATIO + below) + l.previewW * CARD_RATIO;
  };

  it('shrinks one row by the height too, down to the floor, so the preview stays above Take (P5-PROD-02)', () => {
    // An elite Harvest at 360x640 (step dots, the gift chip): a stage of 357 px.
    const l = offerLayout(3, 328, 357);
    expect(l.cardW).toBeLessThan(104);
    expect(l.cardW).toBeGreaterThanOrEqual(OFFER_MIN_W);
    expect(l.fits).toBe(true);
    expect(used(3, l)).toBeLessThanOrEqual(357 + 0.5);
    // The width alone (a tall stage) still decides on a roomy phone.
    expect(offerLayout(3, 328, 600).cardW).toBe(104);
    // Too short even at the floor: the floor holds and the body scrolls.
    const short = offerLayout(3, 328, 330);
    expect(short.cardW).toBe(OFFER_MIN_W);
    expect(short.fits).toBe(false);
  });

  it('counts the "N in deck" labels under the offers', () => {
    const bare = offerLayout(3, 328, 380);
    const labelled = offerLayout(3, 328, 380, OWNED_LABEL_H);
    expect(labelled.cardW).toBeLessThan(bare.cardW);
    expect(labelled.fits).toBe(true);
    expect(used(3, labelled, OWNED_LABEL_H)).toBeLessThanOrEqual(380 + 0.5);
  });

  it('puts Wider Petals’ four in one row when the 2x2 grid leaves the preview no room (P5-PROD-02)', () => {
    // The Sowing at 360x640: about 381 px between the hint row and the footer.
    const l = offerLayout(4, 328, 381);
    expect(l.cols).toBe(4);
    expect(l.cardW).toBeGreaterThanOrEqual(OFFER_ROW_MIN_W);
    expect(l.cardW * 4 + 3 * OFFER_GAP).toBeLessThanOrEqual(328);
    expect(l.previewW).toBeGreaterThanOrEqual(PREVIEW_MIN_W);
    expect(l.fits).toBe(true);
    expect(used(4, l)).toBeLessThanOrEqual(381 + 0.5);
    // Room for the grid: it stays 2x2 (390x844).
    expect(offerLayout(4, 358, 610).cols).toBe(2);
    // No room for either: the 2x2 grid at its floor, and the body scrolls.
    const none = offerLayout(4, 328, 300);
    expect(none.cols).toBe(2);
    expect(none.fits).toBe(false);
  });

  it('whenever it says it fits, everything is inside the stage', () => {
    for (const n of [3, 4]) {
      for (let w = 300; w <= 448; w += 37) {
        for (let h = 200; h <= 700; h += 23) {
          for (const below of [0, OWNED_LABEL_H]) {
            const l = offerLayout(n, w, h, below);
            expect(l.previewW).toBeGreaterThanOrEqual(PREVIEW_MIN_W);
            expect(l.cardW * l.cols + OFFER_GAP * (l.cols - 1)).toBeLessThanOrEqual(Math.max(w, OFFER_MIN_W * l.cols + OFFER_GAP * (l.cols - 1)));
            if (l.fits) expect(used(n, l, below)).toBeLessThanOrEqual(h + 0.5);
          }
        }
      }
    }
  });
});

describe('the deck strip and the garden planted (FC-14, FC-22)', () => {
  it('counts the deck, its elements, curve and shrine split', () => {
    let { run, meta } = freshRun(11);
    for (let i = 0; i < 5; i++) run = draftPick(run, meta, run.draft!.offer[0]);
    const s = deckStripStats(run);
    expect(s.count).toBe(5);
    expect(s.curve).toHaveLength(7);
    expect(s.curve.reduce((a, b) => a + b, 0)).toBe(run.deck.filter((id) => CARDS.find((c) => c.id === id)?.type !== 'shrine').length);
    const shrineTotal = s.shrines.reduce((a, b) => a + b.n, 0);
    expect(shrineTotal).toBe(Object.values(run.shrines).reduce((a, b) => a + Math.floor(b), 0));
    for (const { n } of s.elements) expect(n).toBeGreaterThan(0);
  });

  it('fans every card of the deck by its first element, colorless and dual shrines last', () => {
    let { run, meta } = freshRun(12);
    while (run.stage === 'draft') run = draftPick(run, meta, run.draft!.offer[0]);
    const fans = fanByElement(run.deck);
    expect(fans.flatMap((f) => f.ids).sort()).toEqual([...run.deck].sort());
    const keys = fans.map((f) => f.key);
    if (keys.includes('dual')) expect(keys[keys.length - 1]).toBe('dual');
  });

  it('keeps 23 progress segments at 8 px or wider on a 360 px phone, else one bar (WP-21)', () => {
    expect(DRAFT_PICKS).toBe(23);
    // The strip is the screen less 16 px of padding on each side.
    for (const screen of [360, 390]) expect(pickSegmentsFit(screen - 32, DRAFT_PICKS)).toBe(true);
    const tightest = (PICK_SEG_MIN_W * DRAFT_PICKS) + PICK_SEG_GAP * (DRAFT_PICKS - 1);
    expect(pickSegmentsFit(tightest, DRAFT_PICKS)).toBe(true);
    expect(pickSegmentsFit(tightest - 1, DRAFT_PICKS)).toBe(false);
    expect(pickSegmentsFit(0, DRAFT_PICKS)).toBe(true); // not measured yet
    expect(pickSegmentsFit(100, 14)).toBe(false);
  });

  it('fans an element in even rows that fit the screen, each card keeping its strip (WP-21)', () => {
    expect(fanWidth(1)).toBe(FAN_CARD_W);
    expect(fanWidth(7)).toBe(FAN_CARD_W + 6 * FAN_STEP + 2 * FAN_EDGE);
    for (const width of [328, 358]) {
      for (let n = 1; n <= 23; n++) {
        const rows = fanRows(n, width);
        expect(rows.reduce((a, b) => a + b, 0)).toBe(n);
        for (const len of rows) expect(fanWidth(len)).toBeLessThanOrEqual(width);
        expect(Math.max(...rows) - Math.min(...rows)).toBeLessThanOrEqual(1);
        expect([...rows].sort((a, b) => b - a)).toEqual(rows);
        // As few rows as fit: one fewer would be too wide.
        if (rows.length > 1) expect(fanWidth(Math.ceil(n / (rows.length - 1)))).toBeGreaterThan(width);
      }
    }
    // At 360 px (328 px inside the padding): 10 cards make one fan, 13 make two, 23 make three.
    expect(fanRows(10, 328)).toEqual([10]);
    expect(fanRows(13, 328)).toEqual([7, 6]);
    expect(fanRows(23, 328)).toEqual([8, 8, 7]);
    expect(fanRows(13, 0)).toEqual([13]); // not measured yet
    expect(fanRows(0, 328)).toEqual([]);
  });

  it('turns a fan no more than 15 degrees at either end, 5 per card when short', () => {
    expect(fanTurn(1)).toBe(0);
    expect(fanTurn(4)).toBe(5);
    expect(fanTurn(7)).toBe(5);
    for (let len = 2; len <= 23; len++) expect((fanTurn(len) * (len - 1)) / 2).toBeLessThanOrEqual(FAN_MAX_TURN + 1e-9);
  });

  it('fans every card of a 23-seed Sowing within a 360 px screen', () => {
    for (const seed of [21, 22, 23, 24]) {
      let { run, meta } = freshRun(seed);
      while (run.stage === 'draft') run = draftPick(run, meta, run.draft!.offer[0]);
      const fans = fanByElement(run.deck);
      expect(fans.reduce((a, f) => a + f.ids.length, 0)).toBe(DRAFT_PICKS);
      for (const f of fans) for (const len of fanRows(f.ids.length, 328)) expect(fanWidth(len)).toBeLessThanOrEqual(328);
    }
  });

  it("states the shrine rule with today's floor (LR-19, WP-21: at least 16)", () => {
    expect(SHRINES_PER_SPELL).toBe(3 / 4);
    expect(MIN_SHRINES).toBe(16);
    expect(shrineRuleText()).toBe(
      'About 3 shrines for every 4 other cards (at least 16). Dual shrines count toward it; energy talismans are extra energy on top.',
    );
  });

  it('shows the interstitial once per run, straight after the Sowing', () => {
    let { run, meta } = freshRun(13);
    expect(justPlanted(run)).toBe(false);
    while (run.stage === 'draft') run = draftPick(run, meta, run.draft!.offer[0]);
    expect(run.stage).toBe('ladder');
    expect(showPlanted(run, null)).toBe(true);
    expect(showPlanted(run, run.seed)).toBe(false);
    expect(showPlanted({ ...run, duelsWon: 1, position: 1 }, null)).toBe(false);
    const store = new MemStorage();
    expect(loadPlantedSeed(store)).toBe(null);
    savePlantedSeed(run.seed, store);
    expect(loadPlantedSeed(store)).toBe(run.seed);
  });
});

describe('the Harvest steps (FC-15)', () => {
  const reward = (r: Partial<RewardState>): RewardState => ({ cardOffer: ['a', 'b', 'c'], relicOffer: null, canPrune: false, petals: 10, ...r });

  it('lists card, then relic, then prune as the Harvest has them', () => {
    expect(harvestSteps(reward({}))).toEqual(['card']);
    expect(harvestSteps(reward({ relicOffer: ['x', 'y'], canPrune: true }))).toEqual(['card', 'relic', 'prune']);
    expect(harvestSteps(reward({ canPrune: true }))).toEqual(['card', 'prune']);
  });

  it('shows the first open step, keeps a held take on its step, and ends on done', () => {
    const r = reward({ relicOffer: ['x'], canPrune: true });
    expect(harvestStep(r, false)).toBe('card');
    expect(harvestStep(r, false, 'card')).toBe('card');
    expect(harvestStep({ ...r, cardOffer: null }, false)).toBe('relic');
    expect(harvestStep({ ...r, cardOffer: null, relicOffer: null }, false)).toBe('prune');
    // Prune defaults to Keep all.
    expect(harvestStep({ ...r, cardOffer: null, relicOffer: null }, true)).toBe('done');
    expect(harvestStep({ ...r, cardOffer: null, relicOffer: null, canPrune: false }, false)).toBe('done');
  });

  it('ends the Harvest with the last step’s take (P5-PROD-08)', () => {
    const r = reward({ relicOffer: ['x'], canPrune: true });
    expect(harvestOver(r)).toBe(false);
    expect(harvestOver({ ...r, cardOffer: null })).toBe(false);
    expect(harvestOver({ ...r, cardOffer: null, relicOffer: null })).toBe(false);
    expect(harvestOver({ ...r, cardOffer: null, relicOffer: null, canPrune: false })).toBe(true);
    // A card-only Harvest ends with its card.
    expect(harvestOver(reward({ cardOffer: null }))).toBe(true);
    expect(harvestOver(null)).toBe(true);
  });
});

describe('the delayed commit (FC-15)', () => {
  it('commits only when the 1 s Undo ends', () => {
    const t = fakeTimers();
    const done: string[] = [];
    const c = new DelayedCommit<string>((v) => done.push(v), UNDO_MS, t);
    c.start('a');
    expect(c.pending?.value).toBe('a');
    t.advance(999);
    expect(done).toEqual([]);
    t.advance(1);
    expect(done).toEqual(['a']);
    expect(c.pending).toBe(null);
  });

  it('Undo cancels the commit', () => {
    const t = fakeTimers();
    const done: string[] = [];
    const c = new DelayedCommit<string>((v) => done.push(v), UNDO_MS, t);
    c.start('a');
    t.advance(500);
    expect(c.undo()).toBe(true);
    t.advance(2000);
    expect(done).toEqual([]);
    expect(c.undo()).toBe(false);
  });

  it('flushes at once (unmount, page hidden) and commits a held choice before the next', () => {
    const t = fakeTimers();
    const done: string[] = [];
    const c = new DelayedCommit<string>((v) => done.push(v), UNDO_MS, t);
    c.start('a');
    c.flush();
    expect(done).toEqual(['a']);
    t.advance(2000);
    expect(done).toEqual(['a']);
    c.start('b');
    c.start('c');
    expect(done).toEqual(['a', 'b']);
    t.advance(1000);
    expect(done).toEqual(['a', 'b', 'c']);
    c.flush();
    expect(done).toEqual(['a', 'b', 'c']);
  });

  it('tells its view about every change, with a fresh sequence per take', () => {
    const t = fakeTimers();
    const c = new DelayedCommit<string>(() => {}, UNDO_MS, t);
    let changes = 0;
    const off = c.onChange(() => changes++);
    c.start('a');
    const first = c.pending!.seq;
    c.undo();
    c.start('b');
    expect(c.pending!.seq).toBeGreaterThan(first);
    t.advance(1000);
    expect(changes).toBe(4);
    off();
    c.start('c');
    expect(changes).toBe(4);
  });

  it('drives the existing store actions only: card, relic, prune through run.ts', () => {
    // The Harvest's commits are the run's own transitions, applied once.
    let { run, meta } = freshRun(21);
    while (run.stage === 'draft') run = draftPick(run, meta, run.draft!.offer[0]);
    const r: RunState = { ...run, stage: 'reward', reward: { cardOffer: run.deck.slice(0, 3), relicOffer: null, canPrune: true, petals: 10 } };
    const seen: RunState[] = [r];
    const c = new DelayedCommit<{ step: string; id: string | null }>((v) => {
      const cur = seen[seen.length - 1];
      seen.push(v.step === 'card' ? pickRewardCard(cur, v.id) : v.step === 'relic' ? pickRelic(cur, v.id!) : pruneCard(cur, v.id!));
    });
    c.start({ step: 'card', id: r.reward!.cardOffer![0] });
    c.flush();
    expect(seen[1].reward!.cardOffer).toBe(null);
    c.start({ step: 'prune', id: seen[1].deck[0] });
    c.undo();
    expect(seen).toHaveLength(2);
  });
});

describe('the reveal, once per Harvest, and the gift (AF-12, FC-16)', () => {
  const run = (over: Partial<RunState>) => ({ seed: 5, position: 1, duelsWon: 1, newUnlocks: [] as RunState['newUnlocks'], ...over });

  it('plays once per Harvest: not again for the same one', () => {
    const first = planReveal(run({}), null);
    expect(first.play).toBe(true);
    const again = planReveal(run({}), first.record);
    expect(again.play).toBe(false);
    const next = planReveal(run({ position: 2, duelsWon: 2 }), first.record);
    expect(next.play).toBe(true);
    expect(harvestKey(run({}))).not.toBe(harvestKey(run({ position: 2, duelsWon: 2 })));
  });

  it('gifts only the unlocks this Harvest brought, and keeps them on a revisit', () => {
    const a = planReveal(run({ newUnlocks: ['bloom_seeds'] }), null);
    expect(a.gift).toEqual(['bloom_seeds']);
    const revisit = planReveal(run({ newUnlocks: ['bloom_seeds'] }), a.record);
    expect(revisit.gift).toEqual(['bloom_seeds']);
    const b = planReveal(run({ position: 3, duelsWon: 3, newUnlocks: ['bloom_seeds', 'elder_spirits'] }), a.record);
    expect(b.gift).toEqual(['elder_spirits']);
    // A new run starts over.
    const fresh = planReveal({ seed: 6, position: 1, duelsWon: 1, newUnlocks: ['bloom_seeds'] }, b.record);
    expect(fresh.play).toBe(true);
    expect(fresh.gift).toEqual(['bloom_seeds']);
  });

  it('keeps the Harvest as first seen and its takes, for a return to it (P5-PROD-07)', () => {
    const full: RewardState = { cardOffer: ['a', 'b', 'c'], relicOffer: ['x', 'y'], canPrune: true, petals: 20 };
    const first = planReveal(run({}), null);
    const seen = withHarvestSteps(first.record, full);
    expect(seen.steps).toEqual(['card', 'relic', 'prune']);
    // Set once: the store's reward after the card and the relic no longer has them.
    expect(withHarvestSteps(seen, { ...full, cardOffer: null, relicOffer: null }).steps).toEqual(['card', 'relic', 'prune']);
    const took = withHarvestResult(withHarvestResult(seen, { card: { id: 'a', petals: 0 } }), { relic: 'x' });
    expect(took.results).toEqual({ card: { id: 'a', petals: 0 }, relic: 'x' });
    // Home and back (or a reload): the same Harvest reads them back from the stored record.
    const store = new MemStorage();
    saveRevealRecord(took, store);
    const back = planReveal(run({}), loadRevealRecord(store));
    expect(back.play).toBe(false);
    expect(back.record.steps).toEqual(['card', 'relic', 'prune']);
    expect(back.record.results).toEqual({ card: { id: 'a', petals: 0 }, relic: 'x' });
    // The next Harvest starts clean.
    const next = planReveal(run({ position: 2, duelsWon: 2 }), back.record);
    expect(next.record.steps).toBeUndefined();
    expect(next.record.results).toBeUndefined();
  });

  it('drops a stored record’s malformed steps or takes, and keeps the rest', () => {
    const store = new MemStorage();
    const base = planReveal(run({}), null).record;
    store.setItem('lotus.harvestReveal', JSON.stringify({ ...base, steps: ['card', 'dance'], results: { card: { id: 7 }, relic: 'x', pruned: 3 } }));
    const got = loadRevealRecord(store);
    expect(got?.key).toBe(base.key);
    expect(got?.steps).toBeUndefined();
    expect(got?.results).toEqual({ relic: 'x' });
  });

  it('stores the record (and falls back to memory)', () => {
    const store = new MemStorage();
    const p = planReveal(run({ newUnlocks: ['tide_seeds'] }), null);
    saveRevealRecord(p.record, store);
    expect(loadRevealRecord(store)).toEqual(p.record);
    saveRevealRecord(p.record, null);
    expect(loadRevealRecord(null)).toEqual(p.record);
  });

  it('beats: gift, petals counting up, then one flip per card, then done', () => {
    const beats = revealBeats(3, true);
    expect(beats.map((b) => b.phase)).toEqual(['gift', 'petals', 'deal', 'deal', 'deal', 'deal', 'done']);
    expect(beats.map((b) => b.shown)).toEqual([0, 0, 0, 1, 2, 3, 3]);
    expect(beats[1].at).toBe(GIFT_MS);
    expect(beats[3].at - beats[2].at).toBe(FLIP_MS);
    const plain = revealBeats(3, false, 0.5);
    expect(plain[0].phase).toBe('petals');
    expect(plain[plain.length - 1].at).toBe((PETALS_MS + 4 * FLIP_MS) * 0.5);
  });

  it('counts the petals up, eased, to the total', () => {
    expect(petalsAt(20, 0)).toBe(0);
    expect(petalsAt(20, PETALS_MS)).toBe(20);
    const mid = petalsAt(20, PETALS_MS / 2);
    expect(mid).toBeGreaterThan(10);
    expect(mid).toBeLessThan(20);
  });
});

describe('the Lotus Tree can grow (FC-17)', () => {
  it('counts the upgrades the banked petals can buy', () => {
    const meta = newMeta();
    expect(canGrowCount({ ...meta, petals: 0 })).toBe(0);
    const cheapest = Math.min(...UPGRADES.map((u) => upgradeCost(meta, u.id) ?? Infinity));
    expect(canGrowCount({ ...meta, petals: cheapest })).toBeGreaterThanOrEqual(1);
    const all = UPGRADES.filter((u) => upgradeCost(meta, u.id) !== null).length;
    expect(canGrowCount({ ...meta, petals: 1e9 })).toBe(all);
    expect(canGrowAfterBanking({ ...meta, petals: 0 }, cheapest)).toBe(canGrowCount({ ...meta, petals: cheapest }));
  });
});

describe('toasts and moments', () => {
  it('knows the unlock toast (hidden where a screen lists the unlocks, FC-16)', () => {
    expect(isUnlockToast('Unlocked: Bloom Seeds')).toBe(true);
    expect(isUnlockToast('No reseeds left')).toBe(false);
    expect(isUnlockToast(null)).toBe(false);
  });

  it('names a real cue for every meta moment, and 6.11’s haptics for take and unlock', () => {
    const cues = new Set<string>();
    for (const [name, spec] of Object.entries(META_MOMENTS)) {
      expect(cueSpec(spec.cue), name).toBeDefined();
      cues.add(spec.cue);
      expect(spec.where.length, name).toBeGreaterThan(5);
    }
    // Every meta cue of 6.10 has a moment.
    for (const id of ['draft.deal', 'draft.take', 'reseed', 'reveal.rare', 'reveal.mythic', 'petals.count', 'relic.take', 'prune', 'unlock', 'tree.grow', 'thorn.pick']) {
      expect(cues.has(id), id).toBe(true);
    }
    expect(META_MOMENTS['sowing.take'].haptic).toBe('draft.take');
    expect(HAPTIC_MAP[META_MOMENTS['sowing.take'].haptic]).toBe('medium');
    expect(HAPTIC_MAP[META_MOMENTS.unlock.haptic]).toBe('success');
  });

  it('plays a moment’s cue once per call, and an arrival moment once per key (SH-05)', () => {
    resetMetaMomentsOnce();
    const mark = feelActivity().cues;
    metaMoment('harvest.take');
    expect(cuesSince(mark)).toEqual(['draft.take']);
    const m2 = feelActivity().cues;
    expect(metaMomentOnce('petals.count', 'run 7:victory')).toBe(true);
    expect(metaMomentOnce('unlock', 'run 7:victory')).toBe(true);
    // A re-mount of the same run end: quiet.
    expect(metaMomentOnce('petals.count', 'run 7:victory')).toBe(false);
    expect(metaMomentOnce('unlock', 'run 7:victory')).toBe(false);
    // Another run end sounds again.
    expect(metaMomentOnce('petals.count', 'run 8:defeat')).toBe(true);
    expect(cuesSince(m2)).toEqual(['petals.count', 'unlock', 'petals.count']);
    resetMetaMomentsOnce();
    expect(metaMomentOnce('petals.count', 'run 7:victory')).toBe(true);
  });
});
