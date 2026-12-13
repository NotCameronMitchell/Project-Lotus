/** Hooks for the duel screen: layout measuring, effect scheduling and the enemy AI driver. */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { RefObject } from 'preact';
import { chooseAiAction } from '../../ai';
import { getLegalActions, whoMustAct } from '../../engine';
import type { Action, AiStyle, DuelState } from '../../engine';
import { actions, getState } from '../store';
import { buildFx, EMPTY_FX } from './fx';
import type { FxEntry, FxKind, FxState } from './fx';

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

/** Content-box size of an element (ResizeObserver). */
export function useElementSize<T extends HTMLElement>(ref: RefObject<T>): Size {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => {
      const r = el.getBoundingClientRect();
      const s = { width: Math.round(r.width), height: Math.round(r.height) };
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

/** Animation speed factor for JS timers: 1 normal, 0.5 fast, 0.2 with reduced motion. */
export function useAnimSpeed(fast: boolean): number {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    on();
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  if (reduced) return 0.2;
  return fast ? 0.5 : 1;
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
 * `quiet`: set to true just before the player plays a card by dragging it onto
 * the board (read and cleared with the next state): its spotlight is skipped.
 */
export function useDuelFx(duel: DuelState | null, speed: number, enemyName: string, quiet?: { current: boolean }): DuelFx {
  const [fx, setFx] = useState<FxState>(EMPTY_FX);
  const [gameOverAt, setGameOverAt] = useState<number | null>(null);
  const prev = useRef<DuelState | null>(duel);
  const busyUntil = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const ids = useRef(1);

  useLayoutEffect(() => {
    const p = prev.current;
    prev.current = duel;
    if (!duel || !p || p === duel) return;
    const quietOwnCast = !!quiet?.current;
    if (quiet) quiet.current = false;
    if (!duel.events?.length) return;
    let batch;
    try {
      batch = buildFx(p, duel, { speed, enemyName, nextId: () => ids.current++, quietOwnCast });
    } catch (err) {
      console.error('[lotus] duel fx failed', err);
      return;
    }
    const now = Date.now();
    busyUntil.current = Math.max(busyUntil.current, now + batch.total);
    if (batch.gameOverAt !== null) setGameOverAt(now + batch.gameOverAt);
    if (batch.entries.length === 0) return;
    setFx((cur) => addEntries(cur, batch.entries));
    // Group removals by end time.
    const byEnd = new Map<number, Set<number>>();
    for (const e of batch.entries) {
      const end = Math.ceil(e.end / 50) * 50 + 60;
      if (!byEnd.has(end)) byEnd.set(end, new Set());
      byEnd.get(end)!.add(e.item.id);
    }
    for (const [end, set] of byEnd) {
      const tm = setTimeout(() => {
        timers.current.delete(tm);
        setFx((cur) => removeIds(cur, set));
      }, end);
      timers.current.add(tm);
    }
  }, [duel]);

  useEffect(
    () => () => {
      for (const tm of timers.current) clearTimeout(tm);
      timers.current.clear();
    },
    [],
  );

  return { fx, busyUntil, gameOverAt };
}

// ---------------------------------------------------------------------------
// Enemy AI driver
// ---------------------------------------------------------------------------

function safeFallback(state: DuelState): Action | null {
  try {
    const legal = getLegalActions(state, 'enemy');
    // Last legal action in a main phase is endTurn; combat phases return the empty declaration.
    return legal.length ? legal[legal.length - 1] : null;
  } catch {
    return null;
  }
}

/**
 * When the enemy must act, ask the AI for one action and apply it, one step at
 * a time with a pause between steps (and after effects finish playing). Only
 * one timer is ever pending; it is cleared on unmount or when paused.
 */
export function useEnemyDriver(opts: {
  duel: DuelState | null;
  style: AiStyle;
  /** Base pause between enemy steps (ms). */
  stepMs: number;
  /** Date.now() until which effects are playing. */
  busyUntil: { current: number };
  paused: boolean;
}): void {
  const { duel, style, stepMs, busyUntil, paused } = opts;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = useRef(false);
  const styleRef = useRef(style);
  styleRef.current = style;

  useEffect(() => {
    const clear = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
    if (paused || !duel || duel.winner || whoMustAct(duel) !== 'enemy') {
      clear();
      return undefined;
    }
    clear();
    const wait = Math.max(stepMs, busyUntil.current - Date.now() + Math.round(stepMs * 0.35));
    timer.current = setTimeout(() => {
      timer.current = null;
      if (running.current) return;
      const cur = getState().run?.duel;
      if (!cur || cur !== duel || cur.winner || whoMustAct(cur) !== 'enemy') return;
      running.current = true;
      try {
        let action: Action | null = null;
        try {
          action = chooseAiAction(cur, 'enemy', styleRef.current);
        } catch (err) {
          console.error('[lotus] AI failed', err);
        }
        let res = action ? actions.duelAction(action) : null;
        if (!res) {
          const fb = safeFallback(cur);
          if (fb) res = actions.duelAction(fb);
        }
      } finally {
        running.current = false;
      }
    }, wait);
    return clear;
  }, [duel, paused, stepMs, busyUntil]);
}
