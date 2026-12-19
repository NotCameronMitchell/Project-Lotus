/**
 * Haptics (plan 6.11, SH-04 and SH-06).
 *
 * `buzz(name)` plays a named pattern. Two paths, picked by feature detection:
 *
 * - **iOS (primary; the user plays on an iPhone with iOS 18+).** Safari has no
 *   Vibration API, but iOS 18 plays the system haptic tick when an
 *   `<input type="checkbox" switch>` is toggled through its `<label>`. `buzz()`
 *   clicks a hidden label: one tick per pattern, two ticks 60 ms apart for
 *   `success`. It only ticks inside a user gesture, so call `buzz()` from the
 *   `pointerup`/`click` handler of your own tap. Elsewhere it is a no-op.
 * - **Android and other Chromium (secondary).** `navigator.vibrate(pattern)`,
 *   only after the first user activation.
 *
 * It is silent when the Haptics setting is off. Calm motion leaves haptics as
 * set (6.8).
 */

import { noteBuzz } from './state';

/** Vibration patterns in ms (6.11). */
export const HAPTIC_PATTERNS = {
  light: 10,
  medium: 20,
  heavy: 35,
  success: [12, 40, 18],
  warning: [8, 30, 8],
  alert: [15, 60, 15],
} as const satisfies Record<string, number | readonly number[]>;

export type HapticPattern = keyof typeof HAPTIC_PATTERNS;
export const HAPTIC_PATTERN_NAMES = Object.keys(HAPTIC_PATTERNS) as HapticPattern[];

/**
 * Which pattern each moment plays (6.11's map, round 2's rows included). Callers
 * may use `buzzFor(moment)` or the pattern names directly.
 */
export const HAPTIC_MAP = {
  /** Card lift (drag start or the long press that opens details). */
  'card.lift': 'light',
  /** A card lands (drag drop or tap play). */
  'card.land': 'medium',
  /** A drop that isn't legal. */
  'card.invalid': 'warning',
  /** Budding wake: you were woken to answer (no gesture on iOS: sound and pulse only). */
  'budding.wake': 'alert',
  /** You tap Unfurl. */
  'bud.unfurl': 'light',
  /** A Nip lands. */
  'bud.nip': 'medium',
  /** You use a Spur (a gesture of yours; 6.11 lists Spur among the moments that tick). */
  'spur.use': 'light',
  /** One of your spirits falls. */
  'spirit.fall': 'medium',
  /** You take 5 or more damage. */
  'damage.big': 'heavy',
  /** Attack confirm. */
  'combat.attack': 'medium',
  /** Block confirm. */
  'combat.block': 'light',
  'duel.win': 'success',
  'duel.lose': 'heavy',
  'draft.take': 'medium',
  unlock: 'success',
  /** A Lotus Tree upgrade grows (AF-16: a chord and a haptic). */
  'tree.grow': 'success',
  /** Low life (AF-14): a heartbeat's double pulse when your life first drops to 5 or less. */
  'life.low': 'warning',
  /** Round 2: order-sheet row pick-up and drop. */
  'order.pick': 'light',
  'order.drop': 'light',
  /** Round 2: `Let them bud`. */
  'choice.letBud': 'light',
  /** Round 2: `Stake 2`. */
  'choice.stake': 'medium',
  /** Round 2: `Don't stake`. */
  'choice.dontStake': 'light',
  /** Round 2: tapping a re-aim target. */
  'choice.aim': 'medium',
} as const satisfies Record<string, HapticPattern>;

export type HapticMoment = keyof typeof HAPTIC_MAP;

/** Gap between the two iOS ticks of `success`. */
export const IOS_DOUBLE_TICK_MS = 60;

/** Shown in Settings when an iPhone can't play the switch tick. */
export const HAPTICS_IOS_NOTE = 'Haptics need iOS 18 or later';

// ---------------------------------------------------------------------------
// Environment detection (pure, so it can be unit-tested)
// ---------------------------------------------------------------------------

export interface HapticEnv {
  /** An iPhone, iPod or iPad (including iPadOS's desktop user agent). */
  ios: boolean;
  /** iOS major version from the user agent, when it can be read. */
  iosMajor: number | null;
  /** `<input type="checkbox" switch>` is supported. */
  switchControl: boolean;
  /** `navigator.vibrate` exists. */
  vibrate: boolean;
}

export type HapticPath = 'ios' | 'vibrate' | 'none';

interface NavLike {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  vibrate?: unknown;
}

/** iOS major version from a user agent ("iPhone OS 18_1 like Mac OS X", or "Version/18.1" on iPadOS). */
export function iosMajorFromUA(ua: string): number | null {
  const m = /\bOS (\d+)[_.]\d/.exec(ua) ?? /\bVersion\/(\d+)\./.exec(ua);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

export function detectHapticEnv(nav: NavLike | undefined, switchControl: boolean): HapticEnv {
  const ua = nav?.userAgent ?? '';
  const ipadDesktop = nav?.platform === 'MacIntel' && (nav?.maxTouchPoints ?? 0) > 1;
  const ios = /\b(iPhone|iPad|iPod)\b/.test(ua) || ipadDesktop;
  return {
    ios,
    iosMajor: ios ? iosMajorFromUA(ua) : null,
    switchControl,
    vibrate: typeof nav?.vibrate === 'function',
  };
}

/**
 * The path a device uses. iOS needs the switch control and iOS 18 or later
 * (17.4–17.x has the control but no tick); an unreadable version trusts the
 * feature test. Everything else uses vibration where it exists.
 */
export function hapticPath(env: HapticEnv): HapticPath {
  if (env.ios) {
    if (env.switchControl && (env.iosMajor === null || env.iosMajor >= 18)) return 'ios';
    return env.vibrate ? 'vibrate' : 'none';
  }
  return env.vibrate ? 'vibrate' : 'none';
}

/** The Settings line for this device, or null when nothing needs saying. */
export function hapticsNote(env: HapticEnv): string | null {
  return env.ios && hapticPath(env) !== 'ios' ? HAPTICS_IOS_NOTE : null;
}

/** Number of iOS ticks for a pattern: one, or two for `success`. */
export function iosTicks(name: HapticPattern): number {
  return name === 'success' ? 2 : 1;
}

// ---------------------------------------------------------------------------
// The helper
// ---------------------------------------------------------------------------

/** What the helper needs from the platform (injectable for tests). */
export interface HapticHost {
  env(): HapticEnv;
  /** Toggle the hidden switch once (iOS path). */
  tick(): void;
  vibrate(pattern: number | readonly number[]): void;
  /** True once the page has had a user activation (vibration is refused before). */
  activated(): boolean;
  later(fn: () => void, ms: number): void;
}

export interface BuzzResult {
  path: HapticPath;
  /** False when nothing was played (setting off, no path, or no activation yet). */
  played: boolean;
}

export class Haptics {
  private enabled = true;
  private cachedEnv: HapticEnv | null = null;

  constructor(private readonly host: HapticHost) {}

  setEnabled(on: boolean): void {
    this.enabled = on;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  env(): HapticEnv {
    if (!this.cachedEnv) this.cachedEnv = this.host.env();
    return this.cachedEnv;
  }

  path(): HapticPath {
    return hapticPath(this.env());
  }

  note(): string | null {
    return hapticsNote(this.env());
  }

  buzz(name: HapticPattern, { force = false }: { force?: boolean } = {}): BuzzResult {
    const path = this.path();
    if ((!this.enabled && !force) || !(name in HAPTIC_PATTERNS)) return { path, played: false };
    try {
      if (path === 'ios') {
        // Inside the caller's gesture: the first tick must be synchronous.
        this.host.tick();
        for (let i = 1; i < iosTicks(name); i++) this.host.later(() => this.host.tick(), IOS_DOUBLE_TICK_MS * i);
        return { path, played: true };
      }
      if (path === 'vibrate') {
        if (!this.host.activated()) return { path, played: false };
        this.host.vibrate(HAPTIC_PATTERNS[name]);
        return { path, played: true };
      }
    } catch {
      /* a refused vibration or a missing element must never break a tap */
    }
    return { path, played: false };
  }
}

// ---------------------------------------------------------------------------
// The browser host
// ---------------------------------------------------------------------------

const SWITCH_ID = 'lotus-haptic-switch';
let activatedFlag = false;
let switchLabel: HTMLLabelElement | null = null;

/** Called by the app-wide activation listener (see `installFeelListeners`). */
export function markUserActivation(): void {
  activatedFlag = true;
}

function supportsSwitchControl(): boolean {
  try {
    return typeof HTMLInputElement !== 'undefined' && 'switch' in HTMLInputElement.prototype;
  } catch {
    return false;
  }
}

/** The hidden `<label><input type=checkbox switch></label>` whose toggle plays the iOS tick. */
export function hapticSwitch(): HTMLInputElement | null {
  if (typeof document === 'undefined') return null;
  if (!switchLabel || !switchLabel.isConnected) {
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.dataset.testid = 'haptic-switch';
    // Hidden like the known-working iOS 18 pattern: the toggle still plays the tick.
    label.style.display = 'none';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.id = SWITCH_ID;
    input.tabIndex = -1;
    input.setAttribute('switch', '');
    label.htmlFor = SWITCH_ID;
    label.appendChild(input);
    // Keep the synthetic clicks from bubbling into app handlers (e.g. a sheet backdrop). Capture-phase
    // listeners still see them: those that swallow clicks check `isHapticSwitchEvent`.
    label.addEventListener('click', (e) => e.stopPropagation());
    input.addEventListener('click', (e) => e.stopPropagation());
    (document.body ?? document.documentElement).appendChild(label);
    switchLabel = label;
  }
  return switchLabel.querySelector('input');
}

/**
 * True for the synthetic clicks of the hidden switch. Capture-phase click
 * swallowers (long press, drag) must let these through, or the tick is lost.
 */
export function isHapticSwitchEvent(ev: Event): boolean {
  const t = ev.target as Node | null;
  return !!switchLabel && !!t && (t === switchLabel || switchLabel.contains(t));
}

export const browserHapticHost: HapticHost = {
  env: () => detectHapticEnv(typeof navigator === 'undefined' ? undefined : (navigator as NavLike), supportsSwitchControl()),
  tick: () => {
    hapticSwitch();
    switchLabel?.click();
  },
  vibrate: (pattern) => {
    navigator.vibrate(pattern as number | number[]);
  },
  activated: () => {
    const ua = (typeof navigator !== 'undefined' ? (navigator as { userActivation?: { hasBeenActive?: boolean } }) : undefined)
      ?.userActivation;
    return activatedFlag || ua?.hasBeenActive === true;
  },
  later: (fn, ms) => {
    setTimeout(fn, ms);
  },
};

/** The app's haptics helper. */
export const haptics = new Haptics(browserHapticHost);

/** Play a named pattern (silent when the Haptics setting is off). */
export function buzz(name: HapticPattern): boolean {
  noteBuzz();
  return haptics.buzz(name).played;
}

/** Play the pattern 6.11 maps to a moment. */
export function buzzFor(moment: HapticMoment): boolean {
  return buzz(HAPTIC_MAP[moment]);
}
