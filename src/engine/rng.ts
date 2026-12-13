/**
 * Small seeded RNG (mulberry32). State is a single uint32 stored in game state,
 * so every random choice is reproducible and saves/resumes are deterministic.
 *
 * Usage (pure): const [value, nextState] = rngNext(state)
 */

export function rngNext(state: number): [number, number] {
  const next = (state + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [value, next];
}

/** Mutable convenience wrapper; read `.state` back into your game state when done. */
export class Rng {
  constructor(public state: number) {
    this.state = state >>> 0;
  }
  /** Float in [0, 1). */
  next(): number {
    const [v, s] = rngNext(this.state);
    this.state = s;
    return v;
  }
  /** Integer in [0, n). */
  int(n: number): number {
    return Math.floor(this.next() * n);
  }
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('Rng.pick on empty array');
    return items[this.int(items.length)];
  }
  /** Fisher–Yates; returns a new shuffled array. */
  shuffle<T>(items: readonly T[]): T[] {
    const a = items.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  /** Pick one item using non-negative weights. Falls back to uniform if all weights are 0. */
  weighted<T>(items: readonly T[], weight: (item: T) => number): T {
    const ws = items.map((it) => Math.max(0, weight(it)));
    const total = ws.reduce((a, b) => a + b, 0);
    if (total <= 0) return this.pick(items);
    let r = this.next() * total;
    for (let i = 0; i < items.length; i++) {
      r -= ws[i];
      if (r < 0) return items[i];
    }
    return items[items.length - 1];
  }
}

/** A fresh seed from the platform RNG (UI/run start only — never inside the engine). */
export function randomSeed(): number {
  return (Math.random() * 4294967296) >>> 0;
}
