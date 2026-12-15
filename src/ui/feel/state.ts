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
