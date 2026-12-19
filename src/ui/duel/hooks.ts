/** Hooks for the duel screen: layout measuring, effect scheduling and the enemy AI driver. */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { RefObject } from 'preact';
import type { AiStyle, DuelState } from '../../engine';
import { animSpeed, useFeel } from '../feel';
import { actions, getState } from '../store';
import { buildFx, EMPTY_FX } from './fx';
import type { FxEntry, FxKind, FxState } from './fx';
import { duelBuzz, duelCue } from './cues';
import { saysOf } from './pacing';
import { aiClient } from './aiClient';
import { renderInThisFrame } from '../components/renderTasks';
import { EnemyDriver, lastApplied } from './driver';
import type { DriverDeps } from './driver';

export { driverScript, lastApplied, pacingStats } from './driver';
export type { ScriptedEnemyAction } from './driver';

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
 *
 * `readNow` (default true): read the size as the element mounts, which lays the page out in
 * that task. P9-PROD-01: a box that draws nothing that depends on its size yet (an empty field
 * in a duel's staged arrival) passes false, and its first size comes from the observer, after
 * the frame's own layout and before its paint, with no forced layout.
 */
export function useElementSize<T extends HTMLElement>(ref: RefObject<T>, readNow = true): Size {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => {
      const s = { width: el.offsetWidth, height: el.offsetHeight };
      setSize((cur) => (cur.width === s.width && cur.height === s.height ? cur : s));
    };
    if (readNow || typeof ResizeObserver === 'undefined') measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    // A resize is seen in the frame that laid it out: its re-render lands before that paint.
    // PF-01: the size comes from the entry (a layout size too, untransformed), not from a read:
    // after another observer's re-render in the same frame, a read would lay the page out again.
    const ro = new ResizeObserver((entries) => {
      const box = entries[entries.length - 1]?.borderBoxSize?.[0];
      if (!box) {
        renderInThisFrame(measure);
        return;
      }
      const s = { width: Math.round(box.inlineSize), height: Math.round(box.blockSize) };
      renderInThisFrame(() => setSize((cur) => (cur.width === s.width && cur.height === s.height ? cur : s)));
    });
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

/** Dev counters read by smoke (the `wakes` dev hook): wake alerts played (cue) and Android buzzes (5.1, 5.8). */
export const wakeStats = { alerts: 0, buzzes: 0 };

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
  /** After the AI's action was applied (the wake cue hook). */
  onApplied?: (prev: DuelState, next: DuelState) => void;
}

/** The store's side of the driver: the live duel, applying an action, and the AI worker (PF-01). */
const storeDeps: DriverDeps = {
  getDuel: () => getState().run?.duel ?? null,
  apply: (action) => actions.duelAction(action),
  decide: (state, style, isCurrent) => aiClient.decide(state, 'enemy', style, { isCurrent }).then((d) => d?.action ?? null),
};

/**
 * The enemy driver (plan 5.3, `EnemyDriver` in driver.ts) on the store and the AI worker: the
 * AI is asked when a beat or step pause starts and its action applied when that ends. The
 * worker starts with the screen and stops when it leaves.
 */
export function useEnemyDriver(opts: EnemyDriverOptions): void {
  const driver = useRef<EnemyDriver | null>(null);
  if (!driver.current) driver.current = new EnemyDriver(storeDeps);
  useEffect(() => {
    aiClient.warm();
    return () => {
      driver.current?.stop();
      aiClient.dispose();
    };
  }, []);
  useEffect(() => {
    driver.current!.sync(opts);
  }, [opts.duel, opts.paused, opts.fast, opts.busyUntil]);
}
