/**
 * App store: a tiny observable store + `useStore()` hook.
 *
 * The UI never edits RunState/MetaState directly: every change goes through an
 * action below, which calls the engine / run module, persists the result
 * (saveMeta / saveRun after every change) and notifies subscribers.
 * Errors thrown by engine/run calls are caught and shown as a toast.
 */
import { useLayoutEffect, useReducer, useRef } from 'preact/hooks';
import { initGameDb } from '../data';
import { applyAction, hasSay, validateAction } from '../engine';
import type { Action, DuelState, Element, MetaState, RunState, StopPolicy } from '../engine';
import * as R from '../run';
import { markNotesSeen } from '../run/meta';
import type { RunSummary } from '../run';
import { noteSays, recordSays } from './duel/pacing';
import { emptyTally, freshTally, readSavedTally, savedTallyText, TALLY_KEY, tallyAction } from './duel/tally';
import type { DuelTally } from './duel/tally';

export type Screen = 'home' | 'run' | 'tree' | 'codex' | 'settings' | 'deck';

export interface AppState {
  meta: MetaState;
  /** The in-progress run (null when none). */
  run: RunState | null;
  screen: Screen;
  /** Summary of the run that just ended (set by finishRun, shown on Home). */
  summary: RunSummary | null;
  toast: string | null;
  /**
   * Bumped when the run was reloaded from a save written by another tab or
   * window, so the run screens remount from the new state.
   */
  syncRev: number;
  /**
   * The duel's one-shot stop controls (plan 5.8, R-A6): Slip in and Till dawn. Session
   * state, never saved: with `meta.settings.wake` they make the `stops` passed with every
   * `applyAction`.
   */
  stops: DuelStops;
  /** The deck view's tab when it opens (`openDeck`): the ladder's shrine chip opens Shrines. */
  deckTab: DeckTab;
}

/** The deck view's two tabs. */
export type DeckTab = 'cards' | 'shrines';

/** Slip in and Till dawn (plan 5.8). */
export interface DuelStops {
  slipIn: boolean;
  tillDawn: boolean;
}

export const NO_STOPS: DuelStops = { slipIn: false, tillDawn: false };

/** The human's stop settings for `applyAction` (plan R-A6): the wake setting plus Slip in and Till dawn. */
export function stopPolicy(s: Pick<AppState, 'meta' | 'stops'> = getState()): StopPolicy {
  const wake = s.meta.settings.wake === 'wide' ? 'wide' : 'light';
  return { wake, slipIn: s.stops.slipIn, tillDawn: s.stops.tillDawn };
}

/**
 * The stop controls after an action (plan 5.8): Slip in lasts until the human is woken (holds
 * the say on the enemy's turn) or their turn begins; Till dawn until their turn begins.
 */
export function stopsAfter(stops: DuelStops, prev: DuelState, next: DuelState): DuelStops {
  if (!stops.slipIn && !stops.tillDawn) return stops;
  const myTurnBegan =
    next.phase === 'ended' ||
    (next.active === 'player' && (prev.active !== 'player' || next.events.some((e) => e.type === 'turnStart' && e.player === 'player')));
  const woken = next.active === 'enemy' && hasSay(next, 'player') && next.priority === 'player';
  const slipIn = stops.slipIn && !myTurnBegan && !woken;
  const tillDawn = stops.tillDawn && !myTurnBegan;
  return slipIn === stops.slipIn && tillDawn === stops.tillDawn ? stops : { slipIn, tillDawn };
}

export type Settings = MetaState['settings'];

/** The volume Sound turns back on at (5.10): the default until the player sets one. */
export const DEFAULT_VOLUME = 0.7;

/** The last non-zero sound volume this session (kept by `setSettings`, used by `setSound`). */
let lastVolume = DEFAULT_VOLUME;

/** The volume after turning Sound on or off: on keeps a non-zero volume, or restores `last`. */
export function soundVolume(on: boolean, current: number, last: number): number {
  if (!on) return 0;
  if (current > 0) return current;
  return last > 0 ? last : DEFAULT_VOLUME;
}

// ---------------------------------------------------------------------------
// Core store
// ---------------------------------------------------------------------------

type Listener = () => void;
const listeners = new Set<Listener>();
let state: AppState | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;

function initialState(): AppState {
  try {
    initGameDb();
  } catch {
    /* already registered */
  }
  let meta: MetaState;
  let run: RunState | null = null;
  try {
    meta = R.loadMeta();
  } catch {
    meta = R.newMeta();
  }
  try {
    run = R.loadRun();
  } catch {
    run = null;
  }
  seen = readSaved();
  installCrossWindowSync();
  return { meta, run, screen: restoreScreen(run), summary: null, toast: null, syncRev: 0, stops: NO_STOPS, deckTab: 'cards' };
}

// ---------------------------------------------------------------------------
// Several open copies (tabs, the installed app and a browser tab)
// ---------------------------------------------------------------------------

/**
 * The saved texts this copy of the app last read or wrote. Anything else in
 * storage was written by another copy: it is adopted, never overwritten.
 */
let seen: { meta: string | null; run: string | null } | null = null;
let syncInstalled = false;

function readSaved(): { meta: string | null; run: string | null } {
  try {
    return { meta: R.savedText(R.META_KEY), run: R.savedText(R.RUN_KEY) };
  } catch {
    return { meta: null, run: null };
  }
}

function notify(): void {
  for (const l of [...listeners]) {
    try {
      l();
    } catch (err) {
      console.error('[lotus] listener failed', err);
    }
  }
}

/**
 * If another copy of the app saved since we last read/wrote, load its meta/run
 * into this store (without writing anything) and return true.
 */
export function syncFromStorage(): boolean {
  if (!state || !seen) return false;
  const now = readSaved();
  if (now.meta === seen.meta && now.run === seen.run) return false;
  const prev = state;
  let meta = prev.meta;
  let run = prev.run;
  if (now.meta !== seen.meta) {
    try {
      meta = R.loadMeta();
    } catch {
      /* keep ours */
    }
  }
  const runChanged = now.run !== seen.run;
  if (runChanged) {
    try {
      run = R.loadRun();
    } catch {
      run = null;
    }
  }
  seen = now;
  let screen = prev.screen;
  if (!run && (screen === 'run' || screen === 'deck')) screen = 'home';
  state = { ...prev, meta, run, screen, syncRev: prev.syncRev + (runChanged ? 1 : 0) };
  if (screen !== prev.screen) rememberScreen(screen);
  notify();
  showToast('Progress updated from another open window.');
  return true;
}

function installCrossWindowSync(): void {
  if (syncInstalled || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  syncInstalled = true;
  window.addEventListener('storage', (e: StorageEvent) => {
    if (e.key === null || e.key === R.META_KEY || e.key === R.RUN_KEY) syncFromStorage();
  });
  const recheck = () => {
    if (typeof document === 'undefined' || document.visibilityState !== 'hidden') syncFromStorage();
  };
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', recheck);
  window.addEventListener('pageshow', recheck);
  window.addEventListener('focus', recheck);
}

/**
 * The screen survives a reload of the same tab (sessionStorage), so reloading
 * mid-duel — or a phone browser restoring a discarded tab — lands back on the
 * run instead of Home. A fresh tab/app launch starts on Home.
 */
const SCREEN_KEY = 'lotus.screen';

function restoreScreen(run: RunState | null): Screen {
  let saved: string | null = null;
  try {
    saved = typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem(SCREEN_KEY);
  } catch {
    saved = null;
  }
  switch (saved) {
    case 'run':
    case 'deck':
      return run ? 'run' : 'home';
    case 'tree':
    case 'codex':
    case 'settings':
      return saved;
    default:
      return 'home';
  }
}

function rememberScreen(screen: Screen): void {
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(SCREEN_KEY, screen);
  } catch {
    /* storage unavailable (private mode): reloads simply start on Home */
  }
}

/** Current state (lazily loaded from storage on first access). */
export function getState(): AppState {
  if (!state) state = initialState();
  return state;
}

/** Subscribe to every state change. Returns an unsubscribe function. */
export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Merge a patch into the state, persist meta/run if they changed, notify subscribers. */
function setState(patch: Partial<AppState>): void {
  let prev = getState();
  const writesMeta = 'meta' in patch && patch.meta !== prev.meta;
  const writesRun = 'run' in patch && patch.run !== prev.run;
  // Another copy of the app saved in the meantime: adopt its save and drop this
  // change rather than overwrite newer progress with this copy's stale state.
  if ((writesMeta || writesRun) && syncFromStorage()) return;
  prev = getState();
  const next: AppState = { ...prev, ...patch };
  if (next.meta !== prev.meta) R.saveMeta(next.meta);
  if (next.run !== prev.run) R.saveRun(next.run);
  if (writesMeta || writesRun) seen = readSaved();
  if (next.screen !== prev.screen) rememberScreen(next.screen);
  state = next;
  notify();
}

/**
 * Smoke builds only (the dev hooks of plan 5.12, `loadFixture` in duel/devHooks.ts): put a hand-built
 * duel into the current run (which must be at its duel stage), optionally against another
 * opponent, clear the stop controls and remount the duel screen. Never called by the game.
 */
export function devLoadDuel(duel: DuelState, opponentId?: string): void {
  const s = getState();
  const run = s.run;
  if (!run || run.stage !== 'duel') throw new Error('devLoadDuel: no run at its duel stage');
  const gauntlet = opponentId
    ? run.gauntlet.map((g, i) => (i === run.position ? { ...g, opponentId } : g))
    : run.gauntlet;
  devStartTally(duel);
  setState({ run: { ...run, gauntlet, duel }, screen: 'run', stops: NO_STOPS, toast: null, syncRev: s.syncRev + 1 });
}

/**
 * Read the store from a component and re-render when the selected value changes
 * (compared with Object.is). Without a selector, re-renders on every change.
 *
 *   const run = useStore((s) => s.run);
 *   const { meta, screen } = useStore();
 */
export function useStore(): AppState;
export function useStore<T>(selector: (s: AppState) => T): T;
export function useStore<T>(selector?: (s: AppState) => T): T | AppState {
  const select = (selector ?? ((s: AppState) => s)) as (s: AppState) => T | AppState;
  const [, force] = useReducer((n: number) => n + 1, 0);
  const selectRef = useRef(select);
  selectRef.current = select;
  const value = select(getState());
  const valueRef = useRef(value);
  valueRef.current = value;

  useLayoutEffect(() => {
    const check = () => {
      let next: T | AppState;
      try {
        next = selectRef.current(getState());
      } catch {
        force(0);
        return;
      }
      if (!Object.is(next, valueRef.current)) force(0);
    };
    const unsubscribe = subscribe(check);
    check(); // the store may have changed between render and subscription
    return unsubscribe;
  }, []);

  return value;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function errorText(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string') return err;
  return 'Something went wrong';
}

/** Run `fn`, turning any thrown error into a toast. */
function guard<T>(label: string, fn: () => T): T | undefined {
  try {
    return fn();
  } catch (err) {
    console.error(`[lotus] ${label} failed`, err);
    showToast(`${label}: ${errorText(err)}`);
    return undefined;
  }
}

function newSeed(): number {
  const rnd = Math.floor(Math.random() * 0x100000000);
  return (Date.now() ^ rnd) >>> 0;
}

/** Apply a run transition; does nothing when there is no run. */
function withRun(label: string, fn: (run: RunState, meta: MetaState) => RunState | null | undefined): void {
  const { run, meta } = getState();
  if (!run) return;
  guard(label, () => {
    const next = fn(run, meta);
    if (next && next !== run) setState({ run: next });
  });
}

function unlockNames(ids: readonly string[]): string {
  return ids.map((id) => R.UNLOCKS.find((u) => u.id === id)?.name ?? id).join(', ');
}

function showToast(text: string, ms = 2800): void {
  if (toastTimer) clearTimeout(toastTimer);
  setState({ toast: text });
  toastTimer = setTimeout(() => {
    toastTimer = null;
    if (getState().toast === text) setState({ toast: null });
  }, ms);
}

/** Bank the current run's petals (abandon / replace). Returns the new meta. */
function bankRun(run: RunState, meta: MetaState): MetaState {
  return R.endRun(run, meta).meta;
}

// ---------------------------------------------------------------------------
// Actions (screens rely on these exact names)
// ---------------------------------------------------------------------------

/**
 * AF-09: the current duel's result card numbers (turns come from the duel itself), tallied
 * from every applied action. A tally belongs to the chain of states it was built from. It is
 * kept across a reload in a UI record (`TALLY_KEY`, with the fingerprint of the state it was
 * tallied up to; P5-PROD-04); a duel state that matches neither starts afresh, and is marked
 * partial unless the duel is at its start (the result card then leaves the counts out).
 */
let duelTally: DuelTally = emptyTally();
let tallyHead: DuelState | null = null;

function tallyStorage(): Storage | null {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null;
  } catch {
    return null;
  }
}

/** The tally of the duel whose latest state is `duel` (a fresh one for any other duel). */
export function getDuelTally(duel: DuelState | null | undefined): DuelTally {
  if (!duel) return emptyTally();
  if (duel === tallyHead) return duelTally;
  let raw: string | null = null;
  try {
    raw = tallyStorage()?.getItem(TALLY_KEY) ?? null;
  } catch {
    raw = null;
  }
  const saved = readSavedTally(raw, duel);
  if (saved) {
    duelTally = saved;
    tallyHead = duel;
    return saved;
  }
  return freshTally(duel);
}

/** Smoke builds (a fixture loaded by the dev hooks): its duel's tally starts here, whole. */
export function devStartTally(duel: DuelState): void {
  duelTally = emptyTally();
  tallyHead = duel;
}

function noteTally(prev: DuelState, next: DuelState): void {
  try {
    duelTally = tallyAction(getDuelTally(prev), prev, next);
    tallyHead = next;
  } catch (err) {
    console.error('[lotus] duel tally failed', err);
    return;
  }
  try {
    tallyStorage()?.setItem(TALLY_KEY, savedTallyText(next, duelTally));
  } catch {
    // A full or blocked storage only loses the counts after a reload.
  }
}

export const actions = {
  /** Start a new run at a Thorn level. An existing run is abandoned (its petals are banked). */
  newRun(difficulty = 0): void {
    guard('New run', () => {
      const s = getState();
      let meta = s.meta;
      if (s.run) meta = bankRun(s.run, meta);
      const allowed = R.availableDifficulties(meta);
      const d = allowed.includes(difficulty) ? difficulty : 0;
      const res = R.startRun(meta, newSeed(), d);
      setState({ meta: res.meta, run: res.run, screen: 'run', summary: null });
    });
  },

  /** Go to the saved run (no-op without one). */
  continueRun(): void {
    if (getState().run) setState({ screen: 'run' });
  },

  /** End the current run early: petals earned are banked, no summary. */
  abandonRun(): void {
    const { run, meta } = getState();
    if (!run) return;
    guard('Abandon run', () => {
      const banked = bankRun(run, meta);
      setState({ meta: banked, run: null, screen: 'home', summary: null });
      if (run.petalsEarned > 0) showToast(`Run abandoned · ${run.petalsEarned} 🪷 kept`);
      else showToast('Run abandoned');
    });
  },

  navigate(screen: Screen): void {
    const s = getState();
    if ((screen === 'run' || screen === 'deck') && !s.run) {
      setState({ screen: 'home' });
      return;
    }
    if (s.screen !== screen) setState({ screen });
  },

  /** Show the deck overlay (needs a run), on its Cards tab or (the shrine chip) its Shrines tab. */
  openDeck(tab: DeckTab = 'cards'): void {
    if (getState().run) setState({ screen: 'deck', deckTab: tab });
  },

  /** Close the deck overlay and return to the run. */
  closeDeck(): void {
    setState({ screen: getState().run ? 'run' : 'home' });
  },

  draftPick(cardId: string): void {
    withRun('Sowing', (run, meta) => R.draftPick(run, meta, cardId));
  },

  /** Spend a reroll (a Reseed) on the current Sowing or Harvest card offer. */
  reroll(): void {
    const { run, meta } = getState();
    if (!run) return;
    guard('Reseed', () => {
      const next = R.rerollOffer(run, meta);
      if (!next) showToast(run.rerolls > 0 ? 'Nothing to reseed' : 'No reseeds left');
      else setState({ run: next });
    });
  },

  /** From the ladder: create the duel for the current gauntlet slot. */
  startDuel(): void {
    if (getState().stops !== NO_STOPS) setState({ stops: NO_STOPS });
    withRun('Start duel', (run, meta) => R.startDuel(run, meta));
  },

  /**
   * Apply one engine action to the current duel (player or AI) and save it.
   * Never resolves the duel: call finishDuel() once duel.winner is set.
   * Returns the new DuelState (its `events` describe what happened), or null
   * if the action was illegal / there is no duel (a toast explains why).
   */
  duelAction(action: Action): DuelState | null {
    const { run } = getState();
    if (!run || run.stage !== 'duel' || !run.duel) return null;
    const duel = run.duel;
    const result = guard('Action', () => {
      const reason = validateAction(duel, action);
      if (reason) {
        showToast(reason);
        return null;
      }
      const s = getState();
      // The enemy's says inside the action, judged at each say, pace its decision beats (5.3, K4).
      const says = recordSays();
      const nextDuel = applyAction(duel, action, { stops: stopPolicy(s), onSay: says.onSay });
      noteSays(nextDuel, says.marks);
      noteTally(duel, nextDuel);
      const stops = stopsAfter(s.stops, duel, nextDuel);
      setState(stops === s.stops ? { run: R.updateDuel(run, nextDuel) } : { run: R.updateDuel(run, nextDuel), stops });
      return nextDuel;
    });
    return result ?? null;
  },

  /**
   * Slip in (plan 5.8): on the enemy's turn, stop at the next say where the human holds an
   * option. Only on the enemy's turn (the engine ignores it on the human's, R-A3).
   */
  slipIn(on = true): void {
    const s = getState();
    const duel = s.run?.duel;
    if (on && (!duel || duel.active !== 'enemy' || duel.winner)) return;
    // Till dawn means no pauses until your Dawn (R-P8): Slip in can't promise one (WP14-PHONE-01).
    if (on && s.stops.tillDawn) return;
    if (s.stops.slipIn === on) return;
    setState({ stops: { ...s.stops, slipIn: on } });
  },

  /**
   * Till dawn (plan 5.8, R-P8): no pauses until the human's next Dawn. Enemy turn only;
   * tapping it again cancels it. With the say (never during a choice) it also passes.
   */
  tillDawn(): void {
    const s = getState();
    const duel = s.run?.duel;
    if (s.stops.tillDawn) {
      setState({ stops: { ...s.stops, tillDawn: false } });
      return;
    }
    if (!duel || duel.active !== 'enemy' || duel.winner) return;
    setState({ stops: { slipIn: false, tillDawn: true } });
    if (hasSay(duel, 'player') && duel.priority === 'player') actions.duelAction({ type: 'pass', player: 'player' });
  },

  /** Clear Slip in and Till dawn (a new duel, or leaving one). */
  resetStops(): void {
    const s = getState();
    if (s.stops.slipIn || s.stops.tillDawn) setState({ stops: NO_STOPS });
  },

  /**
   * Resolve a finished duel (run.duel.winner set): reward, retry with a Rebirth,
   * or victory/defeat (the run screen then shows RunEnd; call finishRun from there).
   */
  finishDuel(): void {
    const { run, meta } = getState();
    if (!run || run.stage !== 'duel' || !run.duel?.winner) return;
    guard('Finish duel', () => {
      const res = R.resolveDuel(run, meta);
      const fresh = res.run.newUnlocks.filter((u) => !run.newUnlocks.includes(u));
      setState({ run: res.run, meta: res.meta, screen: 'run' });
      if (fresh.length > 0) showToast(`Unlocked: ${unlockNames(fresh)}`, 3600);
    });
  },

  /** Take a reward card, or pass null to skip it for petals. */
  pickRewardCard(cardId: string | null): void {
    withRun('Harvest', (run) => R.pickRewardCard(run, cardId));
  },

  pickRelic(relicId: string): void {
    withRun('Relic', (run) => R.pickRelic(run, relicId));
  },

  pruneCard(cardId: string): void {
    withRun('Prune', (run) => R.pruneCard(run, cardId));
  },

  /** Leave the reward screen for the ladder (next opponent). */
  leaveReward(): void {
    withRun('Continue', (run) => R.leaveReward(run));
  },

  /** Manual attunement: change a basic shrine count by +1/-1 (switches to manual mode). */
  adjustShrine(element: Element, delta: number): void {
    withRun('Attune', (run) => R.adjustShrine(run, element, delta));
  },

  setAttunementMode(mode: 'auto' | 'manual'): void {
    withRun('Attune', (run) => R.setAttunementMode(run, mode));
  },

  /** Auto mode: attune again to today's rule (a run saved before the rule changed; `canReattune`). */
  reattune(): void {
    withRun('Attune', (run) => R.attune(run));
  },

  /** End the run (victory/defeat screen): bank petals, clear the save, show the summary on Home. */
  finishRun(): void {
    const { run, meta } = getState();
    if (!run) {
      setState({ screen: 'home' });
      return;
    }
    guard('Finish run', () => {
      const res = R.endRun(run, meta);
      setState({ meta: res.meta, run: null, summary: res.summary, screen: 'home' });
    });
  },

  /** Lotus Tree purchase. */
  buyUpgrade(id: string): void {
    const { meta } = getState();
    guard('Upgrade', () => {
      const next = R.buyUpgrade(meta, id);
      if (!next) {
        const cost = R.upgradeCost(meta, id);
        showToast(cost === null ? 'Already fully grown' : `Needs ${cost} 🪷`);
        return;
      }
      setState({ meta: next });
    });
  },

  setSettings(partial: Partial<Settings>): void {
    const { meta } = getState();
    if (meta.settings.sfxVolume > 0) lastVolume = meta.settings.sfxVolume;
    if (partial.sfxVolume !== undefined && partial.sfxVolume > 0) lastVolume = partial.sfxVolume;
    setState({ meta: { ...meta, settings: { ...meta.settings, ...partial } } });
  },

  /** Remembers Almanac notes and the welcome as seen (5.11, FC-01). Ids already seen are skipped. */
  markNotesSeen(ids: readonly string[]): void {
    const { meta } = getState();
    const next = markNotesSeen(meta, ids);
    if (next !== meta) setState({ meta: next });
  },

  /**
   * Sound on or off (5.10), from the Settings screen or the duel menu: off sets the volume to
   * 0, on restores the last volume the player chose (P3-PROD-05), else the default.
   */
  setSound(on: boolean): void {
    const cur = getState().meta.settings.sfxVolume;
    actions.setSettings({ sfxVolume: soundVolume(on, cur, lastVolume) });
  },

  showToast(text: string): void {
    showToast(text);
  },

  // --- extras (not in the original list) ------------------------------------

  /** Hide the toast now. */
  clearToast(): void {
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = null;
    if (getState().toast !== null) setState({ toast: null });
  },

  /** Dismiss the last-run summary shown on Home. */
  clearSummary(): void {
    if (getState().summary) setState({ summary: null });
  },

  /** Wipe all progress (meta + saved run), keeping only the current settings. */
  resetProgress(): void {
    guard('Reset', () => {
      const fresh = R.newMeta();
      const settings = getState().meta.settings;
      setState({ meta: { ...fresh, settings }, run: null, summary: null, screen: 'home' });
      showToast('Progress reset');
    });
  },
};

export type Actions = typeof actions;
