/**
 * The last Thorn a run was started at (plan FC-24). A UI preference, kept in its own
 * localStorage key (memory when storage is unavailable), not in the meta save, so the save
 * format does not change (8.1).
 */
export const LAST_THORN_KEY = 'lotus.lastThorn';

let memory: number | null = null;

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The saved last Thorn (null: none yet). */
export function loadLastThorn(store: Pick<Storage, 'getItem'> | null = storage()): number | null {
  try {
    const raw = store?.getItem(LAST_THORN_KEY);
    if (raw !== null && raw !== undefined && raw !== '') {
      const n = Number(raw);
      if (Number.isInteger(n) && n >= 0) return n;
    }
  } catch {
    /* memory */
  }
  return memory;
}

export function saveLastThorn(level: number, store: Pick<Storage, 'setItem'> | null = storage()): void {
  memory = level;
  try {
    store?.setItem(LAST_THORN_KEY, String(level));
  } catch {
    /* memory only */
  }
}

/**
 * The Thorn the picker starts on: the last one, while it is still open; else the highest open
 * level below it; else the gentlest (0). `available` is ascending (availableDifficulties).
 */
export function defaultThorn(last: number | null, available: readonly number[]): number {
  if (last === null || available.length === 0) return available[0] ?? 0;
  if (available.includes(last)) return last;
  const below = available.filter((d) => d <= last);
  return below.length ? below[below.length - 1]! : available[0]!;
}

/** "Gentle garden" for Thorn 0, else "Thorn n". */
export const thornName = (level: number): string => (level === 0 ? 'Gentle garden' : `Thorn ${level}`);
