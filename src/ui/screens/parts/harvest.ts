/**
 * The Harvest's logic (plan FC-15, FC-16, AF-12), pure so it is tested without a DOM:
 * the steps (card → relic → prune), the UI-delayed commit behind the 1 s Undo, the
 * once-per-Harvest reveal record (which also keeps the Harvest's steps and takes, so a
 * return to it shows the same), and the gift from the garden (this Harvest's unlocks).
 * Nothing here changes the store or the run: a committed step calls the store's
 * existing action, nothing else.
 */
import type { RewardState, RunState } from '../../../engine';

// ---------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------

export type HarvestStep = 'card' | 'relic' | 'prune' | 'done';

/** The steps this Harvest has, in order, as first seen (the step dots); 'done' is not listed. */
export function harvestSteps(reward: Pick<RewardState, 'cardOffer' | 'relicOffer' | 'canPrune'>): Exclude<HarvestStep, 'done'>[] {
  const out: Exclude<HarvestStep, 'done'>[] = ['card'];
  if (reward.relicOffer) out.push('relic');
  if (reward.canPrune) out.push('prune');
  return out;
}

/** What a Harvest gave so far, for its summary (kept in the reveal record, P5-PROD-07). */
export interface HarvestResults {
  card?: { id: string | null; petals: number };
  relic?: string;
  pruned?: string;
}

/**
 * Whether committing a take leaves nothing open, so the Harvest ends with it (P5-PROD-08):
 * `after` is the store's reward once the take is in.
 */
export function harvestOver(after: Pick<RewardState, 'cardOffer' | 'relicOffer' | 'canPrune'> | null | undefined): boolean {
  return !after || harvestStep(after, false) === 'done';
}

/**
 * The step on screen: the first one the store still has open, unless the player kept
 * all their cards (Prune's default). A take waiting out its Undo stays on its own step.
 */
export function harvestStep(
  reward: Pick<RewardState, 'cardOffer' | 'relicOffer' | 'canPrune'>,
  keptAll: boolean,
  pending: HarvestStep | null = null,
): HarvestStep {
  if (pending) return pending;
  if (reward.cardOffer) return 'card';
  if (reward.relicOffer) return 'relic';
  if (reward.canPrune && !keptAll) return 'prune';
  return 'done';
}

// ---------------------------------------------------------------------------
// The delayed commit (FC-15)
// ---------------------------------------------------------------------------

/** How long the Undo stays open before a take commits (ms). */
export const UNDO_MS = 1000;

export interface Timers {
  set: (fn: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
  now: () => number;
}

const realTimers: Timers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  now: () => Date.now(),
};

export interface Pending<T> {
  /** Grows with every start, so a view can key its flourish on it. */
  seq: number;
  value: T;
  /** When the commit fires (timers.now() based). */
  dueAt: number;
}

/**
 * A UI-delayed commit: `start` holds a choice for `ms`, then calls `commit` with it.
 * `undo` drops it; `flush` commits it at once (the screen unmounts, the page hides,
 * or a second choice starts). One choice is held at a time.
 */
export class DelayedCommit<T> {
  private held: Pending<T> | null = null;
  private handle: unknown = null;
  private seq = 0;
  private listeners = new Set<() => void>();

  constructor(
    private readonly commit: (value: T) => void,
    private readonly ms = UNDO_MS,
    private readonly timers: Timers = realTimers,
  ) {}

  get pending(): Pending<T> | null {
    return this.held;
  }

  /** Hold a choice; a choice already held commits first. */
  start(value: T): void {
    this.flush();
    this.seq += 1;
    this.held = { seq: this.seq, value, dueAt: this.timers.now() + this.ms };
    const seq = this.seq;
    this.handle = this.timers.set(() => {
      if (this.held?.seq === seq) this.flush();
    }, this.ms);
    this.emit();
  }

  /** Drop the held choice. True if there was one. */
  undo(): boolean {
    if (!this.held) return false;
    this.stopTimer();
    this.held = null;
    this.emit();
    return true;
  }

  /** Commit the held choice now (no-op when none). */
  flush(): void {
    const held = this.held;
    if (!held) return;
    this.stopTimer();
    this.held = null;
    this.commit(held.value);
    this.emit();
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private stopTimer(): void {
    if (this.handle !== null) this.timers.clear(this.handle);
    this.handle = null;
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }
}

/** What a Harvest take holds while its Undo is open. */
export type HarvestChoice =
  | { step: 'card'; id: string | null }
  | { step: 'relic'; id: string }
  | { step: 'prune'; id: string };

// ---------------------------------------------------------------------------
// The reveal, once per Harvest (AF-12), and the gift from the garden (FC-16)
// ---------------------------------------------------------------------------

/** One Harvest of one run: the seed, the duel just won and its position. */
export function harvestKey(run: Pick<RunState, 'seed' | 'position' | 'duelsWon'>): string {
  return `${run.seed}:${run.position}:${run.duelsWon}`;
}

export interface RevealRecord {
  /** The run (seed) the record belongs to. */
  seed: number;
  /** The last Harvest whose reveal played. */
  key: string;
  /** That Harvest's gift (unlock ids). */
  gift: string[];
  /** Every unlock of this run already shown as a gift. */
  shown: string[];
  /**
   * That Harvest as first seen and what it gave so far (P5-PROD-07): a return to it
   * (Home and back, a reload) keeps its step dots and its summary.
   */
  steps?: Exclude<HarvestStep, 'done'>[];
  results?: HarvestResults;
}

export interface RevealPlan {
  /** Play the reveal (deal face-down, flips, petals count-up, the gift). */
  play: boolean;
  /** This Harvest's gift from the garden: the unlocks the duel just won brought. */
  gift: string[];
  /** The record to store. */
  record: RevealRecord;
}

/**
 * Whether this Harvest's reveal plays (once: not again after a reload or a trip Home),
 * and its gift: the run's new unlocks not shown at an earlier Harvest of the run.
 */
export function planReveal(run: Pick<RunState, 'seed' | 'position' | 'duelsWon' | 'newUnlocks'>, prev: RevealRecord | null): RevealPlan {
  const key = harvestKey(run);
  const same = prev && prev.seed === run.seed ? prev : null;
  if (same && same.key === key) return { play: false, gift: same.gift, record: same };
  const shownBefore = same ? same.shown : [];
  const gift = run.newUnlocks.filter((u) => !shownBefore.includes(u));
  return { play: true, gift, record: { seed: run.seed, key, gift, shown: [...shownBefore, ...gift] } };
}

/** The record with this Harvest's steps as first seen (set once, on the first visit). */
export function withHarvestSteps(record: RevealRecord, reward: Pick<RewardState, 'cardOffer' | 'relicOffer' | 'canPrune'>): RevealRecord {
  return record.steps ? record : { ...record, steps: harvestSteps(reward) };
}

/** The record with one more committed take. */
export function withHarvestResult(record: RevealRecord, result: HarvestResults): RevealRecord {
  return { ...record, results: { ...record.results, ...result } };
}

const REVEAL_KEY = 'lotus.harvestReveal';
let memoryRecord: RevealRecord | null = null;

const STEP_NAMES: readonly string[] = ['card', 'relic', 'prune'];

function isRecord(v: unknown): v is RevealRecord {
  const r = v as RevealRecord;
  return !!r && typeof r.seed === 'number' && typeof r.key === 'string' && Array.isArray(r.gift) && Array.isArray(r.shown);
}

/** A stored record's optional parts, dropped when they are not well formed. */
function cleanRecord(r: RevealRecord): RevealRecord {
  const { steps, results, ...base } = r;
  const out: RevealRecord = base;
  if (Array.isArray(steps) && steps.length > 0 && steps.every((x) => STEP_NAMES.includes(x))) out.steps = steps;
  if (results && typeof results === 'object') {
    const kept: HarvestResults = {};
    const c = results.card;
    if (c && (c.id === null || typeof c.id === 'string') && typeof c.petals === 'number') kept.card = { id: c.id, petals: c.petals };
    if (typeof results.relic === 'string') kept.relic = results.relic;
    if (typeof results.pruned === 'string') kept.pruned = results.pruned;
    out.results = kept;
  }
  return out;
}

/** The stored reveal record (localStorage, else memory). */
export function loadRevealRecord(storage: Pick<Storage, 'getItem'> | null = safeStorage()): RevealRecord | null {
  try {
    const raw = storage?.getItem(REVEAL_KEY);
    if (raw) {
      const v = JSON.parse(raw) as unknown;
      if (isRecord(v)) return cleanRecord(v);
    }
  } catch {
    /* fall back to memory */
  }
  return memoryRecord;
}

export function saveRevealRecord(record: RevealRecord, storage: Pick<Storage, 'setItem'> | null = safeStorage()): void {
  memoryRecord = record;
  try {
    storage?.setItem(REVEAL_KEY, JSON.stringify(record));
  } catch {
    /* memory only */
  }
}

export function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// The reveal's timeline
// ---------------------------------------------------------------------------

export type RevealPhase = 'gift' | 'petals' | 'deal' | 'done';

export interface RevealBeat {
  phase: RevealPhase;
  /** Cards face-up so far. */
  shown: number;
  /** When this beat starts (ms after the screen opens, at normal speed). */
  at: number;
}

/** Gift on screen before the petals count (ms). */
export const GIFT_MS = 1500;
/** The petals' count-up (ms). */
export const PETALS_MS = 700;
/** Between two flips (ms). */
export const FLIP_MS = 300;

/**
 * The reveal as beats (AF-12, FC-16): the gift from the garden (when there is one), the
 * petals counting up, then the cards dealt face-down flipping one by one, then done.
 * `speed` scales it (0.5 with Fast animations).
 */
export function revealBeats(cards: number, hasGift: boolean, speed = 1): RevealBeat[] {
  const out: RevealBeat[] = [];
  let t = 0;
  if (hasGift) {
    out.push({ phase: 'gift', shown: 0, at: 0 });
    t += GIFT_MS * speed;
  }
  out.push({ phase: 'petals', shown: 0, at: t });
  t += PETALS_MS * speed;
  for (let i = 0; i <= cards; i++) {
    out.push({ phase: 'deal', shown: i, at: t });
    t += FLIP_MS * speed;
  }
  out.push({ phase: 'done', shown: cards, at: t });
  return out;
}

/** The petals shown `elapsed` ms into the count-up (eased, whole petals). */
export function petalsAt(total: number, elapsed: number, ms = PETALS_MS): number {
  if (elapsed <= 0) return 0;
  if (elapsed >= ms) return total;
  const p = elapsed / ms;
  return Math.round(total * (1 - (1 - p) * (1 - p)));
}
