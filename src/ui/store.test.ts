/** Store persistence across several open copies of the app (tabs / installed app). */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as R from '../run';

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

const ls = new FakeStorage();
let store: typeof import('./store');

beforeAll(async () => {
  vi.stubGlobal('localStorage', ls);
  store = await import('./store');
});
afterAll(() => {
  vi.unstubAllGlobals();
});

describe('several open copies of the app', () => {
  it("a stale copy adopts another copy's newer save instead of overwriting it", () => {
    // This copy loads an empty profile.
    expect(store.getState().meta.petals).toBe(0);
    // Another copy (tab / installed app) finishes runs and saves.
    const other = { ...R.newMeta(), petals: 175, unlocks: ['thorn_1' as const] };
    other.stats = { ...other.stats, runsStarted: 6 };
    ls.setItem(R.META_KEY, JSON.stringify(other));
    // The stale copy changes a setting: the newer save must survive.
    store.actions.setSettings({ fastAnimations: true });
    const saved = JSON.parse(ls.getItem(R.META_KEY)!);
    expect(saved.petals).toBe(175);
    expect(saved.unlocks).toEqual(['thorn_1']);
    expect(saved.stats.runsStarted).toBe(6);
    expect(store.getState().meta.petals).toBe(175);
    expect(store.getState().toast).toMatch(/another/i);
    // Now in sync: the next change is saved normally, on top of the adopted save.
    store.actions.setSettings({ fastAnimations: true });
    const after = JSON.parse(ls.getItem(R.META_KEY)!);
    expect(after.settings.fastAnimations).toBe(true);
    expect(after.petals).toBe(175);
  });

  it('a run started or ended in another copy is picked up (and the run screen remounts)', () => {
    store.actions.newRun(0);
    const mine = store.getState().run!;
    expect(mine.stage).toBe('draft');
    const rev = store.getState().syncRev;
    // Another copy abandons the run.
    ls.removeItem(R.RUN_KEY);
    expect(store.syncFromStorage()).toBe(true);
    expect(store.getState().run).toBeNull();
    expect(store.getState().screen).toBe('home');
    expect(store.getState().syncRev).toBe(rev + 1);
    // Nothing changed since: no sync.
    expect(store.syncFromStorage()).toBe(false);
  });
});

describe('a run saved before WP-21 in Auto attunement (P6b review)', () => {
  it("the ladder's shrine chip opens the Shrines tab, and one tap attunes the old count to today's rule", () => {
    const PRE = JSON.parse(readFileSync(new URL('../run/fixtures/v1-runs-pre-wp21.json', import.meta.url), 'utf8'));
    // Another copy (the save on the phone) holds the run from before the change.
    ls.setItem(R.RUN_KEY, JSON.stringify(PRE.moonpath));
    expect(store.syncFromStorage()).toBe(true);
    const loaded = store.getState().run!;
    expect(loaded.attunement).toBe('auto');
    expect(R.basicShrineCount(loaded)).toBeLessThan(R.shrineTarget(loaded));
    expect(R.canReattune(loaded)).toBe(true);
    // The chip opens the deck on Shrines; the deck button keeps Cards.
    store.actions.openDeck('shrines');
    expect(store.getState().screen).toBe('deck');
    expect(store.getState().deckTab).toBe('shrines');
    store.actions.closeDeck();
    store.actions.openDeck();
    expect(store.getState().deckTab).toBe('cards');
    store.actions.closeDeck();
    // Tapping the active Auto changes nothing (Segmented skips it); "Attune to N" does.
    store.actions.reattune();
    const after = store.getState().run!;
    expect(after.deck).toEqual(loaded.deck);
    expect(after.attunement).toBe('auto');
    expect(R.basicShrineCount(after) + R.dualShrineCount(after)).toBe(R.shrineTarget(after));
    expect(R.canReattune(after)).toBe(false);
    // Saved, so the next load keeps it.
    expect(JSON.parse(ls.getItem(R.RUN_KEY)!).shrines).toEqual(after.shrines);
    // A fresh run in Auto, and a Manual run, never offer it.
    store.actions.newRun(0);
    expect(R.canReattune(store.getState().run!)).toBe(false);
    expect(R.canReattune({ ...loaded, attunement: 'manual' })).toBe(false);
  });
});

describe('Sound on and off (5.10)', () => {
  it('turning Sound back on restores the volume the player chose, from either toggle (P3-PROD-05)', () => {
    store.actions.setSettings({ sfxVolume: 0.3 });
    store.actions.setSound(false);
    expect(store.getState().meta.settings.sfxVolume).toBe(0);
    store.actions.setSound(true);
    expect(store.getState().meta.settings.sfxVolume).toBe(0.3);
    // On while already on keeps the volume; the default only when none was ever chosen.
    store.actions.setSound(true);
    expect(store.getState().meta.settings.sfxVolume).toBe(0.3);
    expect(store.soundVolume(true, 0, 0)).toBe(store.DEFAULT_VOLUME);
    expect(store.soundVolume(false, 0.5, 0.5)).toBe(0);
  });
});

describe('Almanac notes seen (5.11)', () => {
  it('markNotesSeen saves new ids once, in order, and leaves the meta alone for repeats', () => {
    store.actions.markNotesSeen(['bud', 'nip', 'bud']);
    const saved = JSON.parse(ls.getItem(R.META_KEY)!);
    expect(saved.seenNotes).toEqual(expect.arrayContaining(['bud', 'nip']));
    expect(saved.seenNotes.filter((id: string) => id === 'bud')).toHaveLength(1);
    const meta = store.getState().meta;
    store.actions.markNotesSeen(['nip']);
    expect(store.getState().meta).toBe(meta);
  });
});

describe("the result card's tally across a reload (AF-09, P5-PROD-04)", () => {
  it('is kept with the duel state it was tallied up to, and a state that matches nothing is partial', async () => {
    const { whoMustAct } = await import('../engine');
    const { chooseAiAction } = await import('../ai');
    const { tallyFingerprint, TALLY_KEY } = await import('./duel/tally');
    store.actions.newRun(0);
    for (let i = 0; i < 40 && store.getState().run?.stage === 'draft'; i++) store.actions.draftPick(store.getState().run!.draft!.offer[0]);
    store.actions.startDuel();
    expect(store.getState().run?.stage).toBe('duel');
    // Play the duel through the store until a card of yours has been played (or a few turns pass).
    for (let i = 0; i < 400; i++) {
      const d = store.getState().run!.duel!;
      if (d.winner || store.getDuelTally(d).played >= 2) break;
      const who = whoMustAct(d);
      if (!who) break;
      if (!store.actions.duelAction(chooseAiAction(d, who, 'midrange'))) break;
    }
    const live = store.getState().run!.duel!;
    const before = store.getDuelTally(live);
    expect(before.played).toBeGreaterThan(0);
    expect(before.partial).toBeUndefined();
    // The record is saved with the state's fingerprint.
    expect(JSON.parse(ls.getItem(TALLY_KEY)!).fp).toBe(tallyFingerprint(live));
    // A reload: the same state, a new object (from the run save). The tally comes back whole.
    const reloaded = JSON.parse(JSON.stringify(live));
    expect(store.getDuelTally(reloaded)).toEqual(before);
    // A state the record doesn't match (the record lost): partial, so the card leaves the counts out.
    ls.removeItem(TALLY_KEY);
    const other = { ...JSON.parse(JSON.stringify(live)), rng: live.rng + 1 };
    expect(store.getDuelTally(other)).toMatchObject({ dealt: 0, played: 0, partial: true });
  });
});
