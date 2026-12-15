/**
 * The enemy driver (plan 5.3, PF-01), as a plain class the hook (`useEnemyDriver`, hooks.ts)
 * wires to the store and the AI worker, so its timing can be tested without a page.
 *
 * When the enemy must act it waits for the effects playing now, then:
 * - at a say or a choice (a decision point: the engine stopped for the AI), plays the fixed
 *   300 ms decision beat; at its block step, the 450 ms block beat; the AI is asked when the
 *   beat starts (in the worker) and its action is applied when the beat ends, never earlier;
 * - in a free step, asks, then applies after the step pause of that action's weight.
 * An AI `pass` therefore costs exactly the decision beat, whether the worker answers in 5 ms
 * or 250 (`driverTiming`). Only one timer is ever pending.
 *
 * A reply for a state that is no longer current is dropped: the duel moved on (a reload, a
 * fixture), the screen paused for a sheet, or the driver was re-synced. Asking again later
 * gives the same answer, since the AI is deterministic for a state.
 */
import { getLegalActions, validateAction } from '../../engine';
import type { Action, AiStyle, DuelState } from '../../engine';
import { driverTiming, enemyMoment } from './pacing';
import type { EnemyMoment } from './pacing';

/** A bud or Stake beat that hosts a decision at this state (`useDuelFx`'s `host`). */
export interface HostRef {
  current: { state: DuelState; start: number; end: number } | null;
}

/** What the driver needs from the page: the live duel, applying an action, and the AI. */
export interface DriverDeps {
  /** The store's live duel. */
  getDuel: () => DuelState | null;
  /** Apply an action through the store (`actions.duelAction`); null when it was refused. */
  apply: (action: Action) => DuelState | null;
  /**
   * Ask the AI. Resolves with its action, or null (then the "nothing new" fallback plays).
   * `isCurrent` tells whether the asked state is still current: an answer for another one is
   * dropped (the AI client checks it when the reply comes, and so does the driver).
   */
  decide: (state: DuelState, style: AiStyle, isCurrent: (s: DuelState) => boolean) => Promise<Action | null> | Action | null;
  /** Clock (ms); default Date.now. */
  now?: () => number;
}

export interface DriverSync {
  duel: DuelState | null;
  style: AiStyle;
  /** Fast animations (step pauses ×0.5; beats are never shortened). */
  fast: boolean;
  /** Hold-to-fast-forward (FC-04): step pauses ÷3; beats are never shortened. */
  fastForward: { current: boolean };
  /** Date.now() until which effects are playing. */
  busyUntil: { current: number };
  host?: HostRef;
  paused: boolean;
  /** After the AI's action was applied (the wake cue hook). */
  onApplied?: (prev: DuelState, next: DuelState) => void;
}

/** Dev counters read by smoke (the `pacing` dev hook). */
export interface PacingStats {
  /** Decisions at decision beats (says, choices, blocks). */
  decisions: number;
  /** Decisions that overran their beat (a perf bug, logged and counted). */
  overruns: number;
  maxComputeMs: number;
  /** Compute times (ms, request to answer) of decisions at decision beats, latest last (≤ 500 kept). */
  beatMs: number[];
  /** Compute times (ms) of free-step decisions (casts, attacks, end turn), latest last (≤ 500 kept). */
  stepMs: number[];
  /** Answers dropped because their state was no longer current. */
  dropped: number;
}

export const pacingStats: PacingStats = { decisions: 0, overruns: 0, maxComputeMs: 0, beatMs: [], stepMs: [], dropped: 0 };

/** Reset the counters (smoke scenes). */
export function resetPacingStats(): void {
  pacingStats.decisions = 0;
  pacingStats.overruns = 0;
  pacingStats.maxComputeMs = 0;
  pacingStats.beatMs = [];
  pacingStats.stepMs = [];
  pacingStats.dropped = 0;
}

function keep(list: number[], ms: number): void {
  list.push(ms);
  if (list.length > 500) list.splice(0, list.length - 500);
}

/** A scripted enemy decision: an action, or a function of the state at the decision (null: let the AI decide). */
export type ScriptedEnemyAction = Action | ((state: DuelState) => Action | null);

/**
 * Smoke scenes only (plan 5.12): the dev hooks of smoke builds (devHooks.ts: `enemyAction`,
 * `holdEnemy`) script the enemy through the real driver, so its decisions keep their beats.
 * Production code never writes these, so the driver always asks the AI there.
 * - `hold`: the driver waits (polling) before deciding;
 * - `script`: decisions taken first-in first-out at the enemy's next decision points.
 */
export const driverScript: { hold: boolean; script: ScriptedEnemyAction[] } = { hold: false, script: [] };

function scriptedDecision(state: DuelState): Action | null {
  const next = driverScript.script[0];
  if (!next) return null;
  const action = typeof next === 'function' ? next(state) : next;
  if (!action || action.player !== 'enemy' || validateAction(state, action)) return null;
  driverScript.script.shift();
  return action;
}

/** The "nothing new" action: pass with the say, endTurn in a main phase, the empty declaration. */
export function safeFallback(state: DuelState): Action | null {
  try {
    const legal = getLegalActions(state, 'enemy');
    return legal.length ? legal[legal.length - 1] : null;
  } catch {
    return null;
  }
}

/**
 * Who applied the duel's latest action, and whether the driver played the decision beat
 * before it (set by the driver right before it applies the AI's action; read and cleared
 * by useDuelFx with the next state).
 */
export const lastApplied: { driverBeat: boolean } = { driverBeat: false };

export class EnemyDriver {
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Bumped on every sync and stop: an answer asked under an older generation is dropped. */
  private gen = 0;
  private running = false;
  private latest: DriverSync | null = null;

  constructor(private readonly deps: DriverDeps) {}

  private now(): number {
    return this.deps.now ? this.deps.now() : Date.now();
  }

  /** Stop: clear the pending timer and drop any answer still on its way. */
  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.gen++;
  }

  /** (Re)plan for this duel state; call it whenever the state, the pause or the settings change. */
  sync(o: DriverSync): void {
    this.latest = o;
    this.stop();
    const { duel, paused } = o;
    const moment = duel ? enemyMoment(duel) : null;
    if (paused || !duel || !moment) return;
    // A decision at the end of a bud or Stake beat runs inside it, from its start (5.3).
    const hosted = (moment === 'say' || moment === 'choice') && o.host?.current?.state === duel ? o.host.current : null;
    const startIn = Math.max(0, (hosted ? hosted.start : o.busyUntil.current) - this.now());
    const gen = this.gen;
    const decideNow = () => {
      this.timer = null;
      if (gen !== this.gen || this.running) return;
      const cur = this.deps.getDuel();
      if (!cur || cur !== duel || enemyMoment(cur) !== moment) return;
      if (driverScript.hold) {
        this.timer = setTimeout(decideNow, 50);
        return;
      }
      const t0 = this.now();
      const isCurrent = (s: DuelState) => gen === this.gen && this.deps.getDuel() === s;
      const scripted = scriptedDecision(cur);
      if (scripted) {
        this.answered(o, gen, cur, moment, hosted, scripted, t0);
        return;
      }
      let asked: Promise<Action | null> | Action | null;
      try {
        asked = this.deps.decide(cur, o.style, isCurrent);
      } catch (err) {
        console.error('[lotus] AI failed', err);
        asked = null;
      }
      const onAnswer = (action: Action | null) => {
        // A reply for a state that is no longer current is dropped (PF-01).
        if (!isCurrent(cur)) {
          pacingStats.dropped++;
          return;
        }
        this.answered(o, gen, cur, moment, hosted, action, t0);
      };
      if (asked && typeof (asked as Promise<Action | null>).then === 'function') {
        (asked as Promise<Action | null>).then(onAnswer, (err) => {
          console.error('[lotus] AI failed', err);
          onAnswer(null);
        });
      } else onAnswer(asked as Action | null);
    };
    this.timer = setTimeout(decideNow, startIn);
  }

  /** The AI answered `answer` (null: fall back) for `cur`: apply it when its beat or pause ends. */
  private answered(
    o: DriverSync,
    gen: number,
    cur: DuelState,
    moment: EnemyMoment,
    hosted: HostRef['current'],
    answer: Action | null,
    t0: number,
  ): void {
    const action = answer ?? safeFallback(cur);
    if (!action) return;
    const computeMs = Math.max(0, this.now() - t0);
    const t = driverTiming(moment, action, {
      busyMs: hosted ? o.busyUntil.current - t0 : 0,
      computeMs,
      fast: o.fast,
      fastForward: o.fastForward.current,
      host: hosted ? { start: hosted.start - t0, end: hosted.end - t0 } : null,
    });
    if (moment !== 'step') {
      pacingStats.decisions++;
      pacingStats.maxComputeMs = Math.max(pacingStats.maxComputeMs, computeMs);
      keep(pacingStats.beatMs, computeMs);
      if (t.overrun) {
        pacingStats.overruns++;
        if (import.meta.env.DEV) console.warn(`[lotus] AI decision overran the ${moment} beat: ${computeMs} ms`);
      }
    } else keep(pacingStats.stepMs, computeMs);
    this.timer = setTimeout(() => {
      this.timer = null;
      if (gen !== this.gen) return;
      const now = this.deps.getDuel();
      if (!now || now !== cur || this.running) return;
      this.running = true;
      try {
        lastApplied.driverBeat = moment === 'say' || moment === 'choice';
        let res = this.deps.apply(action);
        if (!res) {
          const fb = safeFallback(cur);
          if (fb) res = this.deps.apply(fb);
        }
        if (res) (this.latest ?? o).onApplied?.(cur, res);
        else lastApplied.driverBeat = false;
      } finally {
        this.running = false;
      }
    }, Math.max(0, t.applyAt - computeMs));
  }
}
