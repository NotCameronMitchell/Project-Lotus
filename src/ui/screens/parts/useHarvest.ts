/**
 * Hooks for the Harvest (FC-15, AF-12): the delayed commit bound to a screen's life
 * (it commits at once when the screen unmounts or the page is hidden), the reveal's
 * timeline with tap-to-skip, and hiding the unlock toast where a screen lists unlocks (FC-16).
 */
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'preact/hooks';
import { actions, useStore } from '../../store';
import { DelayedCommit, UNDO_MS } from './harvest';
import type { Pending, RevealBeat } from './harvest';

/**
 * A UI-delayed commit (FC-15): `start(v)` holds v for UNDO_MS, then calls `commit(v)`;
 * `undo()` drops it. It also commits at once when the screen unmounts, the page is
 * hidden, or the page is left. Only `commit` touches the store.
 */
export function useDelayedCommit<T>(commit: (value: T) => void, ms = UNDO_MS): [DelayedCommit<T>, Pending<T> | null] {
  const commitRef = useRef(commit);
  commitRef.current = commit;
  const [ctl] = useState(() => new DelayedCommit<T>((v) => commitRef.current(v), ms));
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const off = ctl.onChange(() => bump(0));
    const onHidden = () => {
      if (document.visibilityState === 'hidden') ctl.flush();
    };
    const onLeave = () => ctl.flush();
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('pagehide', onLeave);
    return () => {
      off();
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('pagehide', onLeave);
      ctl.flush();
    };
  }, [ctl]);
  return [ctl, ctl.pending];
}

/**
 * Walk a reveal's beats on their timers (from the first render), calling `onBeat` as
 * each begins. `skip` jumps to the last beat. When `play` is false it starts there.
 */
export function useReveal(beats: RevealBeat[], play: boolean, onBeat: (beat: RevealBeat) => void): { beat: RevealBeat; skip: () => void } {
  const last = beats.length - 1;
  const [index, setIndex] = useState(play ? 0 : last);
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const onBeatRef = useRef(onBeat);
  onBeatRef.current = onBeat;
  const clear = () => {
    for (const t of timers.current) clearTimeout(t);
    timers.current = [];
  };
  useEffect(() => {
    if (!play) return undefined;
    onBeatRef.current(beats[0]);
    beats.forEach((b, i) => {
      if (i === 0) return;
      timers.current.push(
        setTimeout(() => {
          setIndex(i);
          onBeatRef.current(b);
        }, b.at),
      );
    });
    return clear;
  }, []);
  const skip = () => {
    clear();
    setIndex(last);
  };
  return { beat: beats[Math.min(index, last)], skip };
}

/** An unlock toast ("Unlocked: …", the store's after a won duel). */
export function isUnlockToast(text: string | null | undefined): boolean {
  return !!text && text.startsWith('Unlocked:');
}

/** On a screen that lists its unlocks, the unlock toast is hidden (FC-16). */
export function useHideUnlockToast(): void {
  const toast = useStore((s) => s.toast);
  useLayoutEffect(() => {
    if (isUnlockToast(toast)) actions.clearToast();
  }, [toast]);
}

/** A number counting up from 0 to `to` over `ms` (rAF), or `to` at once when not `run`. */
export function useCountUp(to: number, ms: number, run: boolean): number {
  const [v, setV] = useState(run ? 0 : to);
  useEffect(() => {
    if (!run) {
      setV(to);
      return undefined;
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / ms);
      setV(Math.round(to * (1 - (1 - p) * (1 - p))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, ms, run]);
  return v;
}
