/**
 * Motion tokens and the small pieces of motion math (plan 6.8).
 *
 * Everything here is pure so the duel and the meta screens share one timing
 * language. The CSS side gets the same tokens as custom properties
 * (`--t-press` … `--t-slow`, plus `--t-beat` and `--t-hold`), set on `:root` by
 * `App.tsx` through `motionVars()`.
 */

/** Base timing tokens in ms (6.8). */
export const MOTION_MS = {
  press: 80,
  quick: 150,
  base: 250,
  move: 350,
  slow: 500,
  beat: 300,
  hold: 800,
} as const;

export type MotionToken = keyof typeof MOTION_MS;
export const MOTION_TOKENS = Object.keys(MOTION_MS) as MotionToken[];

/** The AI step pause range (ms), shown for reference; the duel driver picks inside it. */
export const AI_STEP_MS = { min: 450, max: 700 } as const;

/** "Fast animations" factor; `hold` is special-cased and `beat` never changes. */
export const FAST_FACTOR = 0.5;
/** `hold` under fast animations. */
export const FAST_HOLD_MS = 500;
/** Exits run at 0.8× their enter time. */
export const EXIT_FACTOR = 0.8;
/** The JS duration factor under calm motion (what `useAnimSpeed` returns). */
export const CALM_SPEED = 0.2;
/** Crossfade that replaces travel and lunges under calm motion. */
export const CALM_CROSSFADE_MS = 150;
/** Sound volume factor under calm motion. */
export const CALM_VOLUME = 0.7;
/** At most this many flashes per second under calm motion. */
export const CALM_MAX_FLASHES_PER_S = 3;

export interface MotionPrefs {
  /** The "Fast animations" setting. */
  fast: boolean;
}

/**
 * A token's duration in ms. Fast animations halve every token except `hold`
 * (800 → 500) and `beat` (the decision and Stake beats are pacing, not motion:
 * always 300 ms, 5.3).
 */
export function tokenMs(token: MotionToken, { fast }: MotionPrefs): number {
  if (token === 'beat') return MOTION_MS.beat;
  if (token === 'hold') return fast ? FAST_HOLD_MS : MOTION_MS.hold;
  return fast ? Math.round(MOTION_MS[token] * FAST_FACTOR) : MOTION_MS[token];
}

/** Exit duration for an enter duration (0.8×). */
export function exitMs(enterMs: number): number {
  return Math.round(enterMs * EXIT_FACTOR);
}

/** All tokens for the given prefs. */
export function motionTimings(prefs: MotionPrefs): Record<MotionToken, number> {
  const out = {} as Record<MotionToken, number>;
  for (const t of MOTION_TOKENS) out[t] = tokenMs(t, prefs);
  return out;
}

/** CSS custom properties for `:root` (`--t-press: 80ms`, …). */
export function motionVars(prefs: MotionPrefs): Record<string, string> {
  const out: Record<string, string> = {};
  for (const t of MOTION_TOKENS) out[`--t-${t}`] = `${tokenMs(t, prefs)}ms`;
  return out;
}

/**
 * JS timer factor: 1 normal, 0.5 fast, 0.2 under calm motion (the existing
 * `useAnimSpeed` contract; calm motion keeps returning 0.2 for durations).
 */
export function animSpeed({ fast, calm }: { fast: boolean; calm: boolean }): number {
  if (calm) return CALM_SPEED;
  return fast ? FAST_FACTOR : 1;
}

/**
 * The legacy `--anim` CSS factor that v0.2 styles multiply their durations by:
 * 1 normal, 0.5 fast, 0.01 (effectively instant) under calm motion.
 */
export function cssAnimFactor({ fast, calm }: { fast: boolean; calm: boolean }): number {
  if (calm) return 0.01;
  return fast ? FAST_FACTOR : 1;
}

export type CalmSetting = 'system' | 'on' | 'off';

/** Calm motion is on when set to 'on', or 'system' while the OS asks for reduced motion. */
export function isCalm(setting: CalmSetting, prefersReducedMotion: boolean): boolean {
  return setting === 'on' || (setting === 'system' && prefersReducedMotion);
}

/** The OS reduced-motion preference (false where it can't be read). */
export function prefersReducedMotion(): boolean {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** Watch the OS reduced-motion preference. Returns an unsubscribe function. */
export function watchReducedMotion(cb: (reduced: boolean) => void): () => void {
  if (typeof matchMedia !== 'function') return () => {};
  let mq: MediaQueryList;
  try {
    mq = matchMedia('(prefers-reduced-motion: reduce)');
  } catch {
    return () => {};
  }
  const on = () => cb(mq.matches);
  mq.addEventListener?.('change', on);
  return () => mq.removeEventListener?.('change', on);
}

// ---------------------------------------------------------------------------
// Easing
// ---------------------------------------------------------------------------

export const EASE = {
  enter: 'cubic-bezier(0.16, 1, 0.3, 1)',
  exit: 'cubic-bezier(0.7, 0, 0.84, 0)',
  move: 'cubic-bezier(0.65, 0, 0.35, 1)',
  /**
   * Spring for card landings and chip pops: one overshoot of 5% (≤ 6%), as a
   * CSS `linear()` curve.
   */
  spring:
    'linear(0, 0.13 6%, 0.45 15%, 0.78 25%, 0.97 34%, 1.04 42%, 1.05 48%, 1.035 56%, 1.01 66%, 0.998 78%, 1)',
} as const;

/** The largest value reached by a `linear()` curve (to check the overshoot bound). */
export function linearPeak(curve: string): number {
  const inner = curve.replace(/^linear\(/, '').replace(/\)$/, '');
  let peak = 0;
  for (const part of inner.split(',')) {
    const v = Number.parseFloat(part.trim().split(/\s+/)[0] ?? '');
    if (Number.isFinite(v)) peak = Math.max(peak, v);
  }
  return peak;
}

// ---------------------------------------------------------------------------
// Hit-stop, shake and the damage pop
// ---------------------------------------------------------------------------

/** Hit-stop: 40 + 12 × damage ms, capped at 100. None for no damage or under calm motion. */
export function hitStopMs(damage: number, calm = false): number {
  if (calm || !(damage > 0)) return 0;
  return Math.min(100, 40 + 12 * damage);
}

/**
 * Shake trauma for a hit (0–1): none under 5 damage, 0.3 at 5–7, 0.5 at 8–11,
 * 0.8 at ≥ 12 or lethal. Never under calm motion.
 */
export function traumaFor(damage: number, { lethal = false, calm = false }: { lethal?: boolean; calm?: boolean } = {}): number {
  if (calm) return 0;
  if (lethal || damage >= 12) return 0.8;
  if (damage >= 8) return 0.5;
  if (damage >= 5) return 0.3;
  return 0;
}

/** Trauma decays at 1.5 per second. */
export const TRAUMA_DECAY_PER_S = 1.5;

export function decayTrauma(trauma: number, dtMs: number): number {
  return Math.max(0, trauma - (TRAUMA_DECAY_PER_S * dtMs) / 1000);
}

/** Add trauma from a new hit (clamped to 1). */
export function addTrauma(current: number, add: number): number {
  return Math.min(1, Math.max(0, current + add));
}

/**
 * Shake amplitude for a trauma level: offset trauma² × 6 px and rotation
 * trauma² × 1.5°. Apply to the board layer only, never the bars or text.
 */
export function shakeAmplitude(trauma: number): { px: number; deg: number } {
  const t = Math.max(0, Math.min(1, trauma));
  return { px: t * t * 6, deg: t * t * 1.5 };
}

/** Damage pop: scale 0.6 → 1.15 → 1.0 over 180 ms, then a 32 px float over 700 ms, faded in the last 200. */
export const DAMAGE_POP = {
  scale: [0.6, 1.15, 1] as const,
  popMs: 180,
  floatPx: 32,
  floatMs: 700,
  fadeMs: 200,
} as const;
