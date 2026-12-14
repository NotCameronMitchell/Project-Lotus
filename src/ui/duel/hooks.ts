/** Hooks for the duel screen: layout measuring, effect scheduling and the enemy AI driver. */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { RefObject } from 'preact';
import { chooseAiAction } from '../../ai';
import { getLegalActions, validateAction } from '../../engine';
import type { Action, AiStyle, DuelState } from '../../engine';
import { animSpeed, useFeel } from '../feel';
import { actions, getState } from '../store';
import { buildFx, EMPTY_FX } from './fx';
import type { FxEntry, FxKind, FxState } from './fx';
import { duelBuzz, duelCue } from './cues';
import { driverTiming, enemyMoment, saysOf } from './pacing';

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

export interface Size {
  width: number;
  height: number;
}

/** Window size (updates on resize / rotation). */
export function useViewport(): Size {
  const read = (): Size =>
    typeof window === 'undefined' ? { width: 390, height: 844 } : { width: window.innerWidth, height: window.innerHeight };
  const [size, setSize] = useState<Size>(read);
  useEffect(() => {
    const on = () => {
      const s = read();
      setSize((cur) => (cur.width === s.width && cur.height === s.height ? cur : s));
    };
    window.addEventListener('resize', on);
    window.addEventListener('orientationchange', on);
    return () => {
      window.removeEventListener('resize', on);
      window.removeEventListener('orientationchange', on);
    };
  }, []);
  return size;
}

/**
 * Layout size of an element (ResizeObserver). The layout box, not the drawn one: the board's
 * shake (AF-01) rotates the fields a little, and a rotated box's bounding rect is a few px
 * wider. Measured mid-shake, that width would size the tiles for a field wider than the screen,
 * and no resize would come to correct it.
 */
export function useElementSize<T extends HTMLElement>(ref: RefObject<T>): Size {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => {
      const s = { width: el.offsetWidth, height: el.offsetHeight };
      setSize((cur) => (cur.width === s.width && cur.height === s.height ? cur : s));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

/**
 * Animation speed factor for JS timers: 1 normal, 0.5 fast, 0.2 under calm
 * motion (6.8). Calm motion is the setting ("On", or "System" while the OS asks
 * for reduced motion): the same state that sets the root's `calm-motion` class
 * and the CSS `--anim` factor, so the timers that remove effects always match
 * the CSS durations of the effects they remove.
 */
export function useAnimSpeed(fast: boolean): number {
  const { calm } = useFeel();
  return animSpeed({ fast, calm });
}

// ---------------------------------------------------------------------------
// Effects
// ---------------------------------------------------------------------------

export interface DuelFx {
  fx: FxState;
  /** Date.now() until which the current effects are still playing (a ref: read it when scheduling). */
  busyUntil: { current: number };
  /** Date.now() after which the game-over overlay may show (null: not ended in this session). */
  gameOverAt: number | null;
  /**
   * The board to show instead of the live state while the first decision beat of the last
   * action plays (5.3, K4; see `stageAt`); null to show the live state.
   */
  stage: DuelState | null;
  /**
   * The bud or Stake beat the latest batch ends with (Date.now() times), for the state that
   * made it: an enemy decision there runs inside it (5.3; the driver's `host`).
   */
  host: { current: { state: DuelState; start: number; end: number } | null };
  /**
   * Every batch has played (`busyUntil` has passed). A choice of yours shows its surface only
   * then (P4-PROD-01): the order sheet, the stake prompt and a re-aim wait until the board
   * has shown what caused them (the cast, its unfurl, the fall, the bud beat).
   */
  settled: boolean;
}

function removeIds(fx: FxState, ids: Set<number>): FxState {
  let changed = false;
  const next = { ...fx };
  for (const k of Object.keys(fx) as FxKind[]) {
    const list = fx[k] as Array<{ id: number }>;
    if (list.some((i) => ids.has(i.id))) {
      (next[k] as Array<{ id: number }>) = list.filter((i) => !ids.has(i.id));
      changed = true;
    }
  }
  return changed ? next : fx;
}

function addEntries(fx: FxState, entries: FxEntry[]): FxState {
  const next = { ...fx };
  for (const e of entries) (next[e.kind] as unknown[]) = [...(next[e.kind] as unknown[]), e.item];
  return next;
}

/**
 * Who applied the duel's latest action, and whether the driver played the decision beat
 * before it (set by the driver right before it applies the AI's action; read and cleared
 * by useDuelFx with the next state).
 */
export const lastApplied: { driverBeat: boolean } = { driverBeat: false };

/**
 * Watches the duel state; whenever it changes (one engine action), turns its
 * events into effects and removes each one when it has played. The state the
 * screen mounts with is never animated (resume after reload).
 * Under calm motion the timeline swaps travel for short crossfades and drops shake and
 * hit-stop (6.8). Its sound cues and Android buzzes play on the timeline (6.10, 6.11; iOS
 * ticks only inside the player's own taps, so the timeline buzzes only on the vibrate path).
 */
export function useDuelFx(duel: DuelState | null, speed: number, enemyName: string): DuelFx {
  const { calm } = useFeel();
  const [fx, setFx] = useState<FxState>(EMPTY_FX);
  const [gameOverAt, setGameOverAt] = useState<number | null>(null);
  const [stage, setStage] = useState<DuelState | null>(null);
  const [settled, setSettled] = useState(true);
  const prev = useRef<DuelState | null>(duel);
  const busyUntil = useRef(0);
  const host = useRef<{ state: DuelState; start: number; end: number } | null>(null);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const ids = useRef(1);

  const later = (fn: () => void, ms: number) => {
    const tm = setTimeout(() => {
      timers.current.delete(tm);
      fn();
    }, ms);
    timers.current.add(tm);
  };

  useLayoutEffect(() => {
    const p = prev.current;
    prev.current = duel;
    const driverBeat = lastApplied.driverBeat;
    lastApplied.driverBeat = false;
    if (!duel || !p || p === duel) return;
    if (!duel.events?.length) return;
    let batch;
    try {
      batch = buildFx(p, duel, { speed, calm, enemyName, nextId: () => ids.current++, driverBeat, says: saysOf(duel) });
    } catch (err) {
      console.error('[lotus] duel fx failed', err);
      return;
    }
    const now = Date.now();
    busyUntil.current = Math.max(busyUntil.current, now + batch.total);
    host.current = batch.host ? { state: duel, start: now + batch.host.start, end: now + batch.host.end } : null;
    if (batch.gameOverAt !== null) setGameOverAt(now + batch.gameOverAt);
    const st = batch.stage;
    setStage(st ? st.state : null);
    if (st) later(() => setStage((cur) => (cur === st.state ? null : cur)), st.until);
    // Settled once every batch has played; a later batch's timer settles it when it extends the wait.
    const wait = busyUntil.current - now;
    if (wait > 0) {
      setSettled(false);
      later(() => {
        if (Date.now() >= busyUntil.current - 1) setSettled(true);
      }, wait);
    }
    // A choice's `choice.open` plays as its surface appears: after an earlier batch still playing, too.
    for (const c of batch.cues) later(() => duelCue(c.id, c.opts), c.id === 'choice.open' ? Math.max(c.at, wait) : c.at);
    for (const b of batch.buzzes) later(() => duelBuzz(b.name), b.at);
    if (batch.entries.length === 0) return;
    setFx((cur) => addEntries(cur, batch.entries));
    // Group removals by end time.
    const byEnd = new Map<number, Set<number>>();
    for (const e of batch.entries) {
      const end = Math.ceil(e.end / 50) * 50 + 60;
      if (!byEnd.has(end)) byEnd.set(end, new Set());
      byEnd.get(end)!.add(e.item.id);
    }
    for (const [end, set] of byEnd) later(() => setFx((cur) => removeIds(cur, set)), end);
  }, [duel]);

  useEffect(
    () => () => {
      for (const tm of timers.current) clearTimeout(tm);
      timers.current.clear();
    },
    [],
  );

  return { fx, busyUntil, gameOverAt, stage, host, settled };
}

// ---------------------------------------------------------------------------
// Enemy AI driver
// ---------------------------------------------------------------------------

function safeFallback(state: DuelState): Action | null {
  try {
    const legal = getLegalActions(state, 'enemy');
    // The "nothing new" action is last: pass with the say, endTurn in a main phase, the empty declaration.
    return legal.length ? legal[legal.length - 1] : null;
  } catch {
    return null;
  }
}

/** Dev counters read by smoke (the `pacing` dev hook): decisions that overran their beat. */
export const pacingStats = { decisions: 0, overruns: 0, maxComputeMs: 0 };

/** Dev counters read by smoke (the `wakes` dev hook): wake alerts played (cue) and Android buzzes (5.1, 5.8). */
export const wakeStats = { alerts: 0, buzzes: 0 };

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

export interface EnemyDriverOptions {
  duel: DuelState | null;
  style: AiStyle;
  /** Fast animations (step pauses ×0.5; beats are never shortened). */
  fast: boolean;
  /** Hold-to-fast-forward (FC-04): step pauses ÷3; beats are never shortened. */
  fastForward: { current: boolean };
  /** Date.now() until which effects are playing. */
  busyUntil: { current: number };
  /** The bud or Stake beat hosting a decision at this state (useDuelFx's `host`). */
  host?: DuelFx['host'];
  paused: boolean;
  /** The AI (a parameter for tests); default `chooseAiAction`. */
  decide?: (state: DuelState) => Action | null;
  /** After the AI's action was applied (the wake cue hook). */
  onApplied?: (prev: DuelState, next: DuelState) => void;
}

/**
 * The enemy driver (plan 5.3). When the enemy must act it waits for the effects playing
 * now, then:
 * - at a say or a choice (a decision point: the engine stopped for the AI), plays the
 *   fixed 300 ms decision beat; at its block step, the 450 ms block beat; the AI computes
 *   when the beat starts and its action is applied when the beat ends, never earlier;
 * - in a free step, computes, then applies after the step pause of that action's weight.
 * An AI `pass` therefore costs exactly the decision beat. Only one timer is ever pending;
 * it is cleared on unmount or when paused.
 */
export function useEnemyDriver(opts: EnemyDriverOptions): void {
  const { duel, fast, busyUntil, paused } = opts;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = useRef(false);
  const latest = useRef(opts);
  latest.current = opts;

  useEffect(() => {
    const clear = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
    const moment = duel ? enemyMoment(duel) : null;
    if (paused || !duel || !moment) {
      clear();
      return undefined;
    }
    clear();
    // A decision at the end of a bud or Stake beat runs inside it, from its start (5.3).
    const hosted = (moment === 'say' || moment === 'choice') && opts.host?.current?.state === duel ? opts.host.current : null;
    const startIn = Math.max(0, (hosted ? hosted.start : busyUntil.current) - Date.now());
    const decideNow = () => {
      timer.current = null;
      if (running.current) return;
      const cur = getState().run?.duel;
      if (!cur || cur !== duel || enemyMoment(cur) !== moment) return;
      if (driverScript.hold) {
        timer.current = setTimeout(decideNow, 50);
        return;
      }
      const o = latest.current;
      const t0 = Date.now();
      let action: Action | null = null;
      try {
        action = scriptedDecision(cur) ?? (o.decide ? o.decide(cur) : chooseAiAction(cur, 'enemy', o.style));
      } catch (err) {
        console.error('[lotus] AI failed', err);
      }
      if (!action) action = safeFallback(cur);
      if (!action) return;
      const computeMs = Date.now() - t0;
      const t = driverTiming(moment, action, {
        busyMs: hosted ? busyUntil.current - t0 : 0,
        computeMs,
        fast: o.fast,
        fastForward: o.fastForward.current,
        host: hosted ? { start: hosted.start - t0, end: hosted.end - t0 } : null,
      });
      if (moment !== 'step') {
        pacingStats.decisions++;
        pacingStats.maxComputeMs = Math.max(pacingStats.maxComputeMs, computeMs);
        if (t.overrun) {
          pacingStats.overruns++;
          if (import.meta.env.DEV) console.warn(`[lotus] AI decision overran the ${moment} beat: ${computeMs} ms`);
        }
      }
      const chosen = action;
      timer.current = setTimeout(() => {
        timer.current = null;
        const now = getState().run?.duel;
        if (!now || now !== cur || running.current) return;
        running.current = true;
        try {
          lastApplied.driverBeat = moment === 'say' || moment === 'choice';
          let res = actions.duelAction(chosen);
          if (!res) {
            const fb = safeFallback(cur);
            if (fb) res = actions.duelAction(fb);
          }
          if (res) latest.current.onApplied?.(cur, res);
          else lastApplied.driverBeat = false;
        } finally {
          running.current = false;
        }
      }, Math.max(0, t.applyAt - computeMs));
    };
    timer.current = setTimeout(decideNow, startIn);
    return clear;
  }, [duel, paused, fast, busyUntil]);
}
