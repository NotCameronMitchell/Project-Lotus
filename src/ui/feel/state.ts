/** The motion state last applied by `applyFeelSettings`, observable by components. */
export interface FeelState {
  calm: boolean;
  fast: boolean;
}

let current: FeelState = { calm: false, fast: false };
const listeners = new Set<(s: FeelState) => void>();

/** Calm motion and fast animations as last applied. */
export function feelState(): FeelState {
  return current;
}

/** Be told when calm motion or fast animations change. Returns an unsubscribe function. */
export function onFeelChange(cb: (s: FeelState) => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** Set by `applyFeelSettings`; notifies only on a change. */
export function setFeelState(next: FeelState): void {
  if (next.calm === current.calm && next.fast === current.fast) return;
  current = { ...next };
  for (const cb of listeners) cb(current);
}

/**
 * How many sound cues and haptics were asked for so far (played or not). The
 * press language (AF-13) compares them around a tap's own handler: a tap whose
 * action already made a sound or a buzz adds no generic tick of its own.
 */
export interface FeelActivity {
  cues: number;
  buzzes: number;
}

const activity: FeelActivity = { cues: 0, buzzes: 0 };

export function feelActivity(): FeelActivity {
  return { ...activity };
}

/**
 * The last cue ids asked for (oldest first): the smoke run counts meta cues from it
 * (SH-05). Long enough to span a whole duel, so a mark taken before a duel still
 * reaches the Harvest that follows it.
 */
export const CUE_TRAIL_MAX = 2000;
const trail: string[] = [];

export function noteCue(id: string): void {
  activity.cues += 1;
  trail.push(id);
  if (trail.length > CUE_TRAIL_MAX) trail.shift();
}

/**
 * The cue ids asked for since `mark` (a `feelActivity().cues` count), oldest
 * first; at most the last `CUE_TRAIL_MAX`.
 */
export function cuesSince(mark: number): string[] {
  const n = Math.max(0, Math.min(trail.length, activity.cues - mark));
  return n === 0 ? [] : trail.slice(trail.length - n);
}

export function noteBuzz(): void {
  activity.buzzes += 1;
}
