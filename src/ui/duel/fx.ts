/**
 * Turn the engine's `duel.events` (what the last action did) into short-lived
 * visual effects: floating numbers, pulses, fading "ghost" spirits, a cast
 * spotlight, turn banners (and "Extra turn!"), the wheel's vortex and small
 * notices. Pure: `buildFx` only reads the previous and next states; the hook in
 * hooks.ts (useDuelFx) schedules/removes items.
 *
 * WP-10 (6.8, 6.10, 6.11) adds the duel's motion and sound to the same timeline:
 * - combat (AF-01): each damage step is one beat (`choreo.ts`): wind-up, lunge, hit-stop,
 *   flash and shake, recoil; its abilities bud after it, and a second step waits until
 *   everything before it (a say between blows: the Bud emptied) has played;
 * - one combined number per player per moment, anchored by the portrait, and the life
 *   counter rolls (AF-02); damage on spirits pops (6.8's damage pop);
 * - falls dissolve in their element, then a mote flies to the owner's Fallen counter,
 *   which pulses (AF-04); draws fly in from the deck counter (AF-05);
 * - the finisher on the lethal hit (AF-09) and every duel cue of 6.10 (SH-02), with the
 *   haptics of 6.11 that have no gesture of their own (Android only, `duelBuzz`).
 */
import { copyKey, ELEMENT_INFO, getCardDef, getSpiritViews, isWindsown } from '../../engine';
import type { BudItem, DuelState, GameEvent, Phase, PlayerId, SpiritView, TargetRef } from '../../engine';
import { CALM_CROSSFADE_MS, DAMAGE_POP, hitRate } from '../feel';
import type { HapticPattern } from '../feel';
import { combatDamage, combatSteps, LETHAL_SLOW, planStep } from './choreo';
import type { CombatShape, CombatStep } from './choreo';
import { BANNER, slipsIn } from './copy';
import { elOf } from './cues';
import type { TimedCue } from './cues';
import { refKey, targetName, triggerLabel } from './logic';
import { BANNER_MS, BLOCK_BEAT_MS, budBeatMs, BUD_ROW_MS, DECISION_BEAT_MS, isDecisionPoint, STAKE_BEAT_MS, stageAt } from './pacing';
import type { Beat, HostBeat, SayMark } from './pacing';

const TYPE_NAME: Record<string, string> = { spirit: 'spirit', rite: 'rite', shrine: 'shrine', talisman: 'talisman' };

export interface FloatFx {
  id: number;
  /** refKey of the target: 's:<uid>' or 'p:<player>'; 'h:<player>' = hand counter, 'e:<player>' = energy. */
  at: string;
  text: string;
  cls: 'dmg' | 'heal' | 'buff' | 'info';
  delay: number;
  /** Several pops on one spirit in one beat (a Thicket's blockers on their attacker): stacked one line apart, centred on 0. */
  slot?: number;
  /** A combat damage pop (6.8): scale 0.6 → 1.15 → 1, then the 32 px float. */
  pop?: boolean;
}

/** A spirit that just left the battlefield, still drawn while it fades out. */
export interface GhostFx {
  id: number;
  view: SpiritView;
  /** Index in its row before it left. */
  index: number;
  /** fall; bounce (back to hand); perennial (falls, then returns to its owner's hand). */
  kind: 'fall' | 'bounce' | 'perennial';
  delay: number;
  /**
   * AF-04: a fall dissolves in its element (`dissolve` ms), then a mote flies to its owner's
   * Fallen counter (`mote` ms; 0 under calm motion, which keeps a short fade).
   */
  dissolve?: number;
  mote?: number;
}

/**
 * A swing in a combat damage step (AF-01, 6.8): wind-up, lunge to `to` (the refKeys of its
 * blocker fan or the portrait), hit-stop at the impact, recoil. Under calm motion a 150 ms
 * highlight instead (no travel).
 */
export interface LungeFx {
  id: number;
  uid: string;
  to: string[];
  /** A blocker's short jab. */
  jab: boolean;
  calm: boolean;
  delay: number;
  windup: number;
  lunge: number;
  stop: number;
  recoil: number;
}

/** Shake trauma added at a moment (6.8's trauma model; never under calm motion). */
export interface ShakeFx {
  id: number;
  trauma: number;
  delay: number;
}

/**
 * AF-02: one combined number per player per moment (a combat step, or one effect), 28 px,
 * anchored below the enemy portrait (above yours) and clamped to the viewport.
 */
export interface LifeNumFx {
  id: number;
  player: PlayerId;
  /** Signed change. */
  amount: number;
  cls: 'dmg' | 'heal';
  delay: number;
  /** AF-09: the lethal hit's number pops and holds this many times slower (`LETHAL_SLOW`). */
  slow?: number;
}

/** AF-02: the life counter rolls from `from` to `to`, starting at `delay`. */
export interface RollFx {
  id: number;
  player: PlayerId;
  from: number;
  to: number;
  delay: number;
  duration: number;
}

/** A counter pulses (AF-04's Fallen counter when a mote lands, AF-05's enemy hand chip). */
export interface CounterFx {
  id: number;
  /** `fallen:<player>`, `hand:enemy`. */
  at: string;
  delay: number;
}

/**
 * AF-05: a draw. Yours: a face-down card flies from the deck counter, flips mid-way and slots
 * into `uid`'s hand slot (350 ms; multi-draws 120 ms apart). Theirs: a card back slides from
 * the deck counter into the hand chip.
 */
export interface DrawFx {
  id: number;
  player: PlayerId;
  uid?: string;
  delay: number;
  duration: number;
}

/** AF-09: the finisher: the enemy portrait bursts into petals (win) or your lotus wilts (loss). */
export interface FinishFx {
  id: number;
  kind: 'win' | 'loss';
  delay: number;
  duration: number;
}

/** A temporary class on a spirit or talisman (pulse when attacking, pop when arriving, Nettle prick...). */
export interface MarkFx {
  id: number;
  uid: string;
  /**
   * `fizzle`: an ability found no target (5.4a): a short puff on its source tile.
   * `badge`: LR-07: the ticker's line came from this tile: a badge pops on it.
   */
  cls: 'attack' | 'block' | 'arrive' | 'hit' | 'buff' | 'thorns' | 'fizzle' | 'badge';
  /** The badge's glyph (`badge` only). */
  icon?: string;
  delay: number;
}

export interface FlashFx {
  id: number;
  player: PlayerId;
  cls: 'hurt' | 'heal';
  delay: number;
}

export interface SpotFx {
  id: number;
  defId: string;
  owner: PlayerId;
  caption: string;
  detail?: string;
  delay: number;
  duration: number;
  /**
   * An enemy cast (AF-03, 5.3): it rises from the enemy hand, holds large in the centre
   * (never shortened; extended while pressed) and docks in the Bud chip, with a dashed
   * line to its target (`target`, a refKey) throughout. Phase lengths in ms.
   */
  rise?: number;
  hold?: number;
  dock?: number;
  target?: string;
}

/**
 * A Bud animation (5.4): peel (unfurl), pinch (nip), sink (drop), spark (a Spur use, from its
 * source), pulse (the enemy added) and, round 2, `ability`: an ability's spark docking in the
 * Bud chip (5.3's bud beat), with its trigger ribbon and "×N" for copies.
 */
export interface BudFx {
  id: number;
  kind: 'peel' | 'pinch' | 'sink' | 'spark' | 'pulse' | 'ability';
  defId: string;
  owner: PlayerId;
  /** spark: the source permanent's uid; ability: the source uid, or `fallen` for fall and Perennial abilities. */
  from?: string;
  /** ability: the short trigger label on the ribbon. */
  label?: string;
  /** ability: identical copies docking as one ("×N"). */
  copies?: number;
  /** ability: the enemy's (rise, hold, dock) or your own (dock only). */
  hold?: number;
  delay: number;
  duration: number;
}

/** A queued banner over the board (5.3): 900 ms each, one at a time. */
export interface CalloutFx {
  id: number;
  text: string;
  sub?: string;
  tone: 'theirs' | 'mine' | 'neutral';
  delay: number;
}

/** A decision beat in the timeline (for the phase bar's data-beat and the pacing test). */
export interface BeatFx {
  id: number;
  kind: Beat['kind'];
  delay: number;
  duration: number;
}

export interface BannerFx {
  id: number;
  text: string;
  sub?: string;
  mine: boolean;
  /** An extra turn (same player again): gold "Extra turn!" banner. */
  extra?: boolean;
  /** How long it replaces the phase bar's contents (ms; set by the timeline, AF-10). */
  life?: number;
  delay: number;
}

export interface NoticeFx {
  id: number;
  text: string;
  /** Small glyph before the text. */
  icon?: string;
  /** gold: rare, big moments (extra turn, wheel). */
  tone?: 'gold';
  /** LR-07: the tile the effect came from (a badge pops on it). */
  uid?: string;
  /** How long it shows (ms; set by the timeline). */
  life?: number;
  delay: number;
}

/** The wheel: everything swirls back into the decks. */
export interface VortexFx {
  id: number;
  delay: number;
  duration: number;
}

export interface FxState {
  floats: FloatFx[];
  ghosts: GhostFx[];
  marks: MarkFx[];
  flashes: FlashFx[];
  spots: SpotFx[];
  banners: BannerFx[];
  notices: NoticeFx[];
  vortex: VortexFx[];
  buds: BudFx[];
  callouts: CalloutFx[];
  beats: BeatFx[];
  lunges: LungeFx[];
  shakes: ShakeFx[];
  lifeNums: LifeNumFx[];
  rolls: RollFx[];
  counters: CounterFx[];
  draws: DrawFx[];
  finish: FinishFx[];
}

export const EMPTY_FX: FxState = {
  floats: [],
  ghosts: [],
  marks: [],
  flashes: [],
  spots: [],
  banners: [],
  notices: [],
  vortex: [],
  buds: [],
  callouts: [],
  beats: [],
  lunges: [],
  shakes: [],
  lifeNums: [],
  rolls: [],
  counters: [],
  draws: [],
  finish: [],
};

/** AF-04: a fall's element dissolve, then its mote's flight to the Fallen counter (ms at speed 1). */
export const FALL_DISSOLVE_MS = 450;
export const FALL_MOTE_MS = 350;
/** AF-05: a draw's flight, and the stagger of a multi-draw. */
export const DRAW_MS = 350;
export const DRAW_STAGGER_MS = 120;
/** AF-02: the life counter's roll. */
export const ROLL_MS = 400;
/** AF-02: a player's combined number holds this long after its pop. */
export const LIFE_NUM_HOLD_MS = 600;
/** AF-09: the petal burst or the wilt, before the result card. */
export const FINISH_MS = 1100;

export type FxKind = keyof FxState;

/** One effect plus when it can be removed (ms after the batch starts). */
export interface FxEntry {
  kind: FxKind;
  item: FxState[FxKind][number];
  end: number;
}

export interface FxBatch {
  entries: FxEntry[];
  /** ms until the batch has finished playing (used to pace the AI). */
  total: number;
  /** ms after which a game-over overlay may appear (when the duel ended). */
  gameOverAt: number | null;
  /** The decision, considers and block beats of this action (5.3), in order. */
  beats: Beat[];
  /** When each event's effects start (ms), index for index with `next.events`. */
  times: number[];
  /**
   * The board to show until the first beat ends (5.3, K4): the state at the first decision
   * point inside the action, as if the engine had stopped there; null to show `next`.
   */
  stage: { state: DuelState; until: number } | null;
  /**
   * The bud or Stake beat the timeline ends with (nothing played after it), if any: an enemy
   * decision at the state this batch made runs inside it (5.3; `driverTiming`'s `host`).
   */
  host: HostBeat | null;
  /** Sound cues to play, ms after the batch starts (with an element, a pitch or a batch key). */
  cues: TimedCue[];
  /**
   * Haptics of moments without a gesture of yours (6.11: a fall of yours, a big hit on you,
   * the end of the duel), ms after the batch starts: Android only (`duelBuzz`).
   */
  buzzes: Array<{ name: HapticPattern; at: number }>;
}

export interface FxOptions {
  /** 1 = normal, 0.5 = fast animations, ~0.2 = reduced motion. */
  speed: number;
  /** Calm motion (6.8): no travel, shake or hit-stop; short crossfades instead. */
  calm?: boolean;
  enemyName: string;
  nextId: () => number;
  /**
   * The action is the AI's, applied by the driver at a say after it played the decision
   * beat there: the batch's leading `passed` (the AI's own pass) plays no second beat.
   */
  driverBeat?: boolean;
  /**
   * The enemy's says inside this action, judged on the board at each say (`recordSays`, the
   * engine's `onSay` hook; the store keeps them per state, `saysOf`). Each enemy `passed` event
   * the engine made plays a decision beat exactly when its say was a decision point, so the
   * beats never depend on whether the AI held an option (5.3, K4). Without them (a state the
   * store didn't make) the say is judged on `prev`, or on `next` after a turn change.
   */
  says?: readonly SayMark[];
}

function spiritIndex(state: DuelState, uid: string): { owner: PlayerId; index: number } | null {
  for (const p of ['player', 'enemy'] as const) {
    const i = state.players[p].spirits.findIndex((s) => s.uid === uid);
    if (i >= 0) return { owner: p, index: i };
  }
  return null;
}

function viewIn(state: DuelState, uid: string): SpiritView | null {
  const loc = spiritIndex(state, uid);
  if (!loc) return null;
  return getSpiritViews(state, loc.owner)[loc.index] ?? null;
}

const fmt = (n: number): string => (n >= 0 ? `+${n}` : `${n}`);

/** Log lines the last action added (the log is capped, so find prev's last line). */
export function newLogLines(prev: DuelState, next: DuelState): string[] {
  const last = prev.log[prev.log.length - 1];
  if (!last) return next.log.map((l) => l.text);
  const i = next.log.lastIndexOf(last);
  return i < 0 ? [] : next.log.slice(i + 1).map((l) => l.text);
}

const DAMAGE_LINE = / deals \d+ damage to |\(Nettle\)\.$/;
const RECALL_LINE = / from the Fallen pile\.$|\(Perennial\)\.$/;
const OFFER_LINE = /^(You offer|Enemy offers) up (.+)\.$/;

/**
 * Indexes (in `events`) of the events of `type` whose matching log line (the
 * engine writes exactly one line per such event, in the same order) satisfies
 * `flag`. Empty when the lines can't be matched up.
 */
function flaggedEvents(events: readonly GameEvent[], type: GameEvent['type'], lines: readonly string[], line: RegExp, flag: RegExp): Set<number> {
  const out = new Set<number>();
  const idx: number[] = [];
  events.forEach((e, i) => {
    if (e.type === type) idx.push(i);
  });
  const matched = lines.filter((l) => line.test(l));
  if (idx.length === 0 || matched.length !== idx.length) return out;
  idx.forEach((ei, k) => {
    if (flag.test(matched[k])) out.add(ei);
  });
  return out;
}

/** The short trigger label of an ability item (5.4a), for its ribbon. */
export function triggerLabelOf(item: BudItem): string {
  const src = item.source;
  return src.kind === 'trigger' ? triggerLabel(src.on, src.builtin) : '';
}

/** The combat the action played in: attackers in attack order and blocks, from `prev` and the action's own events. */
function combatShapeOf(prev: DuelState, next: DuelState, events: readonly GameEvent[]): CombatShape {
  const attackers = [...(prev.combat?.attackers ?? [])];
  const blocks: Record<string, string> = { ...(prev.combat?.blocks ?? {}) };
  for (const e of events) {
    if (e.type === 'attack') for (const a of e.attackers) if (!attackers.includes(a)) attackers.push(a);
    if (e.type === 'block') Object.assign(blocks, e.blocks);
  }
  for (const a of next.combat?.attackers ?? []) if (!attackers.includes(a)) attackers.push(a);
  Object.assign(blocks, next.combat?.blocks ?? {});
  return { attackers, blocks };
}

/** Build the effects for one engine action (prev → next). */
export function buildFx(prev: DuelState, next: DuelState, opts: FxOptions): FxBatch {
  const { speed, nextId } = opts;
  const calm = !!opts.calm;
  const ms = (n: number) => Math.round(n * speed);
  const entries: FxEntry[] = [];
  const add = <K extends FxKind>(kind: K, item: FxState[K][number], life: number) => {
    if (kind === 'notices') (item as NoticeFx).life = life;
    if (kind === 'banners') (item as BannerFx).life = life;
    const entry: FxEntry = { kind, item, end: item.delay + life };
    entries.push(entry);
    return entry;
  };
  const events: GameEvent[] = next.events ?? [];
  let t = 0;
  let total = 0;
  let gameOverAt: number | null = null;
  const bump = (end: number) => {
    total = Math.max(total, end);
  };
  const hitPlayer = (target: TargetRef, cls: FlashFx['cls'], delay: number) => {
    if (target.kind === 'player') add('flashes', { id: nextId(), player: target.player, cls, delay }, ms(700));
  };
  const ghosted = new Set<string>();
  const name = (p: PlayerId) => (p === 'player' ? 'You' : opts.enemyName);
  // LR-07: the permanent whose Spur or ability is unfurling: its effects' notices badge its tile.
  let sourceUid: string | null = null;
  const onBoard = (uid: string) => [...next.players.player.spirits, ...next.players.enemy.spirits, ...next.players.player.talismans, ...next.players.enemy.talismans].some((x) => x.uid === uid);
  const badge = (uid: string | null | undefined, icon: string | undefined) => {
    if (uid && onBoard(uid)) add('marks', { id: nextId(), uid, cls: 'badge', icon: icon ?? '✦', delay: t }, ms(1100));
  };
  const notice = (text: string, icon?: string, tone?: 'gold', life = 1800, uid: string | null = sourceUid) => {
    const src = uid && onBoard(uid) ? uid : null;
    add('notices', { id: nextId(), text, ...(icon ? { icon } : {}), ...(tone ? { tone } : {}), ...(src ? { uid: src } : {}), delay: t }, ms(life));
    badge(src, icon);
    bump(t + ms(700));
  };
  const cues: TimedCue[] = [];
  const buzzes: FxBatch['buzzes'] = [];
  const elOfDef = (defId: string) => elOf(getCardDef(defId).elements);

  // Nettle pricks and Perennial returns, told apart by the engine's log lines.
  const lines = newLogLines(prev, next);
  const pricks = flaggedEvents(events, 'damage', lines, DAMAGE_LINE, /\(Nettle\)\.$/);
  const perennials = flaggedEvents(events, 'recall', lines, RECALL_LINE, /\(Perennial\)\.$/);
  // Which fallen spirits come back (Perennial): the latest matching fall before each return.
  const returning = new Set<string>();
  for (const i of perennials) {
    const r = events[i];
    if (r.type !== 'recall') continue;
    for (let j = i - 1; j >= 0; j--) {
      const f = events[j];
      if (f.type === 'spiritFell' && f.defId === r.defId && f.owner === r.player && !returning.has(f.uid)) {
        returning.add(f.uid);
        break;
      }
    }
  }
  const pricked: Array<{ thorny: string; victim: string }> = [];

  // AF-01: the action's combat damage steps (each one beat).
  const shape = combatShapeOf(prev, next, events);
  const steps = combatSteps(events, combatDamage(events, lines, shape), shape);
  const stepAt = new Map<number, CombatStep>(steps.map((st) => [st.first, st]));
  const inStep = new Set<number>(steps.flatMap((st) => st.hits.map((h) => h.ei)));
  const gameOverIdx = events.findIndex((e) => e.type === 'gameOver');
  // AF-09: the lethal hit is the last blow to the loser's life before the game ends: a combat
  // step's (it plays slow, `planStep`) or a rite's, an ability's, a life loss or a wilt (its
  // number and roll play slow, and the finisher waits for them).
  const over = gameOverIdx >= 0 ? events[gameOverIdx] : null;
  const loser: PlayerId | null = over?.type === 'gameOver' ? (over.winner === 'player' ? 'enemy' : 'player') : null;
  let lethalEi = -1;
  for (let i = gameOverIdx - 1; loser && i >= 0; i--) {
    const e = events[i];
    const hurts =
      (e.type === 'damage' && e.target.kind === 'player' && e.target.player === loser) || ((e.type === 'lifeLoss' || e.type === 'wilt') && e.player === loser);
    if (hurts && e.amount > 0) {
      lethalEi = i;
      break;
    }
  }
  /** The slow-motion factor of a blow that isn't a combat step's (1, or `LETHAL_SLOW` for the lethal one). */
  const slowOf = (ei: number): number => (ei === lethalEi && !calm ? LETHAL_SLOW : 1);
  /** Spirits hit in a combat step of this action (their falls follow the hit-stop). */
  const struck = new Set<string>();
  /** The end of the last combat step's beat: the field reflows only after it (AF-07). */
  let combatEnd = 0;
  const combatGhosts: FxEntry[] = [];

  // AF-02: life as it runs through the action (for the rolls), and the moment's combined number.
  const life: Record<PlayerId, number> = { player: prev.players.player.life, enemy: prev.players.enemy.life };
  const lifeNumAt = new Map<string, LifeNumFx>();
  const changeLife = (p: PlayerId, delta: number, at: number, slow = 1) => {
    if (delta === 0) return;
    const cls: LifeNumFx['cls'] = delta < 0 ? 'dmg' : 'heal';
    const key = `${p}:${cls}:${at}`;
    const num = lifeNumAt.get(key);
    const numLife = (n: number) => (DAMAGE_POP.popMs + LIFE_NUM_HOLD_MS) * n + DAMAGE_POP.floatMs;
    if (num) {
      num.amount += delta;
      if (slow > (num.slow ?? 1)) {
        num.slow = slow;
        const entry = entries.find((x) => x.item === num);
        if (entry) entry.end = at + numLife(slow);
      }
    } else {
      const item: LifeNumFx = { id: nextId(), player: p, amount: delta, cls, delay: at, ...(slow > 1 ? { slow } : {}) };
      lifeNumAt.set(key, item);
      add('lifeNums', item, numLife(slow));
    }
    const from = life[p];
    life[p] += delta;
    const roll = ms(ROLL_MS) * slow;
    add('rolls', { id: nextId(), player: p, from, to: life[p], delay: at, duration: calm ? 0 : roll }, roll + 50);
  };
  /** A damage pop on a spirit (6.8: scale 0.6 → 1.15 → 1, then a 32 px float). */
  const popOn = (uid: string, text: string, at: number, slot?: number) => {
    add(
      'floats',
      { id: nextId(), at: `s:${uid}`, text, cls: 'dmg', delay: at, pop: true, ...(slot !== undefined ? { slot } : {}) },
      DAMAGE_POP.popMs + DAMAGE_POP.floatMs + 50,
    );
  };

  /** One combat damage step as one beat (AF-01). */
  const playStep = (step: CombatStep) => {
    // A second step (after a say between blows) waits for everything before it: the Bud emptied.
    t = Math.max(t, total);
    const lethal =
      lethalEi >= 0
        ? lethalEi >= step.first && lethalEi <= step.last
        : gameOverIdx > step.last && !steps.some((o) => o.first > step.last && o.first < gameOverIdx);
    const plan = planStep(step, shape, { speed, calm, lethal });
    const t0 = t;
    for (const l of plan.lunges) {
      add(
        'lunges',
        { id: nextId(), uid: l.uid, to: l.to, jab: l.jab, calm, delay: t0, windup: plan.windup, lunge: plan.lunge, stop: plan.stop, recoil: plan.recoil },
        plan.end + 60,
      );
    }
    const at = t0 + plan.impact;
    for (const uid of plan.spiritDamage.keys()) {
      struck.add(uid);
      // Each hit pops on its own: a Thicket's blockers each pop on their attacker (AF-01).
      const hits = step.hits.filter((h) => h.target.kind === 'spirit' && h.target.uid === uid);
      hits.forEach((h, k) => popOn(uid, pricks.has(h.ei) ? `-${h.amount} 🌵` : `-${h.amount}`, at, hits.length > 1 ? k - (hits.length - 1) / 2 : undefined));
      add('marks', { id: nextId(), uid, cls: 'hit', delay: at }, ms(450));
    }
    for (const [p, n] of plan.playerDamage) {
      changeLife(p, -n, at, plan.slow && p === loser ? LETHAL_SLOW : 1);
      hitPlayer({ kind: 'player', player: p }, 'hurt', at);
    }
    if (plan.trauma > 0) add('shakes', { id: nextId(), trauma: plan.trauma, delay: at }, 900);
    if (plan.spiritDamage.size > 0) cues.push({ id: 'combat.hit.spirit', at, opts: { rate: hitRate(plan.maxSpiritHit) } });
    if (plan.playerDamage.size > 0) cues.push({ id: 'combat.hit.player', at, opts: { rate: hitRate(plan.maxPlayerHit) } });
    if ((plan.playerDamage.get('player') ?? 0) >= 5) buzzes.push({ name: 'heavy', at });
    // Falls and heals follow the hit-stop; the recoil plays under them.
    t = at + plan.stop;
    bump(t0 + plan.end);
    combatEnd = Math.max(combatEnd, t0 + plan.end);
  };

  // Pacing (5.3): the Bud as it stands at each event, whether the turn changed (for the
  // public `couldAct` test), a pending considers beat and a pending block beat.
  const bud: BudItem[] = prev.bud.slice();
  let turnSeen = false;
  let phaseNow: Phase = prev.phase;
  let considersPending = false;
  let blockBeatPending = false;
  const beats: Beat[] = [];
  const times: number[] = [];
  let stage: FxBatch['stage'] = null;
  let calloutEnd = 0;
  const playBeat = (kind: Beat['kind'], len: number, before: number, at?: DuelState) => {
    t = Math.max(t, total);
    beats.push({ kind, start: t, end: t + len, before });
    add('beats', { id: nextId(), kind, delay: t, duration: len }, len);
    if (!stage && kind !== 'bud' && kind !== 'stake') {
      const st = at ?? stageAt(prev, events, before);
      if (st) stage = { state: st, until: t + len };
    }
    t += len;
    bump(t);
  };
  /** The bud or Stake beat the timeline ends with, while nothing has played after it. */
  const openHost = (): Beat | null => {
    const last = beats[beats.length - 1];
    return last && (last.kind === 'bud' || last.kind === 'stake') && t === last.end ? last : null;
  };
  /**
   * A decision point right at the end of a bud or Stake beat: that beat is held to at least
   * the decision beat instead of adding a second one (5.3). The driver does the same when the
   * engine stopped there (`host`), so both cases end at the same moment.
   */
  const holdHost = (host: Beat, at?: DuelState) => {
    const end = Math.max(total, host.start + DECISION_BEAT_MS);
    if (end > host.end) {
      const entry = entries.find((x) => x.kind === 'beats' && (x.item as BeatFx).delay === host.start);
      if (entry) {
        (entry.item as BeatFx).duration = end - host.start;
        entry.end = end;
      }
      host.end = Math.max(host.end, host.start + DECISION_BEAT_MS);
    }
    host.hosts = (host.hosts ?? 0) + 1;
    if (!stage && at) stage = { state: at, until: end };
    t = end;
    bump(t);
  };
  let stakeChoiceSeen = false;
  /** A choice of yours opened: its `choice.open` plays when the batch has played (below). */
  let playerChoice = false;
  /** Ability items already played in their run's bud beat. */
  const inRun = new Set<string>();
  const callout = (text: string, tone: CalloutFx['tone'], sub?: string) => {
    const at = Math.max(t, calloutEnd);
    calloutEnd = at + BANNER_MS;
    add('callouts', { id: nextId(), text, tone, ...(sub ? { sub } : {}), delay: at }, BANNER_MS);
    bump(at + BANNER_MS);
  };
  const budItemDefId = (item: BudItem) => (item.source.kind === 'card' ? item.source.card.defId : item.source.defId);
  const budName = (defId: string, kind: BudItem['source']['kind']) => {
    const n = getCardDef(defId).name;
    return kind === 'spur' ? `${n}'s Spur` : kind === 'trigger' ? `${n}'s ability` : n;
  };
  const removeFromBud = (id: string): BudItem | undefined => {
    const at = bud.findIndex((b) => b.id === id);
    return at >= 0 ? bud.splice(at, 1)[0] : undefined;
  };

  // AF-05: the cards that came into your hand, in order, for the draw flights (a draw takes
  // the next `count`; a return, recall or search takes one). A wheel re-deals the whole hand.
  const prevHand = new Set(prev.players.player.hand.map((c) => c.uid));
  const arrivals = next.players.player.hand.filter((c) => !prevHand.has(c.uid)).map((c) => c.uid);
  const wheeled = events.some((e) => e.type === 'wheel');
  const takeArrivals = (n: number): string[] => arrivals.splice(0, n);

  events.forEach((e, ei) => {
    // The beats that play before this event.
    if (e.type === 'passed' && e.player === 'enemy') {
      const driverPlayed = ei === 0 && !!opts.driverBeat;
      const mark = opts.says?.find((m) => m.at === ei);
      const decision = mark ? mark.decision : isDecisionPoint(turnSeen ? next : prev, bud[bud.length - 1]);
      const host = openHost();
      if (!driverPlayed && (considersPending || decision)) {
        if (host && !considersPending) holdHost(host, mark?.state);
        else playBeat(considersPending ? 'considers' : 'decision', DECISION_BEAT_MS, ei, mark?.state);
      }
      considersPending = false;
    }
    // The Stake beat (5.3, R-N3): a Stake Nip unfurled against an enemy item, and the engine
    // settled it at once (the enemy couldn't pay). When the enemy could pay, the beat played at
    // the choice and hosted its decision; the driver's answer plays no second one.
    if ((e.type === 'staked' || e.type === 'stakeDeclined') && e.player === 'enemy') {
      const driverPlayed = ei === 0 && !!opts.driverBeat;
      if (!driverPlayed && !stakeChoiceSeen) playBeat('stake', STAKE_BEAT_MS, ei);
    }
    if (blockBeatPending && (e.type === 'windowOpened' || e.type === 'turnStart')) {
      blockBeatPending = false;
      playBeat('blocks', BLOCK_BEAT_MS, ei);
    }
    // AF-01: a combat damage step plays as one beat from its first hit.
    const step = stepAt.get(ei);
    if (step) playStep(step);
    times.push(t);
    switch (e.type) {
      case 'budAdded': {
        const item = e.item;
        const kind = item.source.kind;
        const defId = kind === 'card' ? item.source.card.defId : item.source.defId;
        const top = bud[bud.length - 1];
        bud.push(item);
        if (kind === 'trigger') {
          // The bud beat (5.3): once for the run of abilities budding together (the same batch),
          // copies once as "×N", one row per 150 ms; no banner (the beat and the log say it).
          // (An automatic re-aim's `aimed` event sits between the items of a run.)
          if (inRun.has(item.id)) break;
          const run: BudItem[] = [];
          for (let j = ei; j < events.length; j++) {
            const x = events[j];
            if (x.type === 'aimed') continue;
            if (x.type !== 'budAdded' || x.item.source.kind !== 'trigger' || x.item.batch !== item.batch) break;
            run.push(x.item);
            inRun.add(x.item.id);
          }
          const rows: Array<{ item: BudItem; copies: number }> = [];
          const byKey = new Map<string, { item: BudItem; copies: number }>();
          for (const it of run) {
            const key = copyKey(it) ?? it.id;
            const row = byKey.get(key);
            if (row) row.copies++;
            else {
              const r = { item: it, copies: 1 };
              byKey.set(key, r);
              rows.push(r);
            }
          }
          const enemy = run.some((it) => it.controller === 'enemy');
          const len = budBeatMs(rows.length, enemy, speed);
          playBeat('bud', len, ei);
          const start = t - len;
          rows.forEach((r, k) => {
            const src = r.item.source;
            if (src.kind !== 'trigger') return;
            const fromFallen = src.on === 'fall' || src.builtin === 'perennial';
            add(
              'buds',
              {
                id: nextId(),
                kind: 'ability',
                defId: src.defId,
                owner: r.item.controller,
                from: fromFallen ? 'fallen' : src.uid,
                label: triggerLabelOf(r.item),
                ...(r.copies > 1 ? { copies: r.copies } : {}),
                ...(r.item.controller === 'enemy' ? { hold: len - ms(BUD_ROW_MS) * (rows.length - 1) } : {}),
                delay: start + ms(BUD_ROW_MS) * k,
                duration: len - ms(BUD_ROW_MS) * k,
              },
              len - ms(BUD_ROW_MS) * k,
            );
          });
          // A soft seed-pod tick in the source card's timbre, once per batch of copies (6.10).
          cues.push({ id: 'bud.ability', at: start, opts: { el: elOfDef(defId), batch: item.batch } });
          break;
        }
        if (item.controller === 'player') considersPending = true;
        if (kind === 'spur') {
          add('buds', { id: nextId(), kind: 'spark', defId, owner: item.controller, from: item.source.uid, delay: t, duration: ms(450) }, ms(450));
          cues.push({ id: 'spur.use', at: t });
          bump(t + ms(450));
          t += ms(250);
        }
        // An item docks in the Bud (6.10 `bud.close`; an enemy cast after its rise, hold and dock).
        cues.push({ id: 'bud.close', at: t });
        if (item.controller === 'enemy') {
          add('buds', { id: nextId(), kind: 'pulse', defId, owner: 'enemy', delay: t, duration: ms(600) }, ms(600));
          // The enemy answers your item: "Old Ruo slips in!" (5.3).
          if (top && top.controller === 'player') {
            callout(slipsIn(opts.enemyName), 'theirs');
            cues.push({ id: 'bud.slipin', at: t });
          }
        }
        break;
      }
      case 'unfurled': {
        const done = removeFromBud(e.id);
        sourceUid = done && done.source.kind !== 'card' ? done.source.uid : null;
        add('buds', { id: nextId(), kind: 'peel', defId: e.defId, owner: e.player, delay: t, duration: ms(250) }, ms(250));
        cues.push({ id: 'bud.unfurl', at: t });
        bump(t + ms(250));
        t += ms(250);
        break;
      }
      case 'nipped': {
        removeFromBud(e.id);
        const owner: PlayerId = e.by === 'player' ? 'enemy' : 'player';
        add('buds', { id: nextId(), kind: 'pinch', defId: e.defId, owner, delay: t, duration: ms(300) }, ms(300));
        cues.push({ id: 'bud.nip', at: t });
        bump(t + ms(300));
        t += ms(300);
        break;
      }
      case 'choice':
        // An enemy Stake choice opened: the Stake beat plays after the Nip's peel and hosts the
        // AI's answer (5.3). Your own choices play `choice.open` (5.4b, 5.4d).
        if (e.choice.player === 'enemy' && e.choice.kind === 'stake') {
          stakeChoiceSeen = true;
          playBeat('stake', STAKE_BEAT_MS, ei);
        } else if (e.choice.player === 'player') {
          playerChoice = true;
        }
        break;
      case 'staked':
        // "Old Ruo stakes 2!" with "Cinder Arrow keeps budding." (5.3). Yours: no banner.
        if (e.player === 'enemy') {
          const item = bud.find((b) => b.id === e.id);
          callout(BANNER.stakes(opts.enemyName, e.amount), 'theirs', item ? BANNER.keepsBudding(budName(budItemDefId(item), item.source.kind)) : undefined);
          cues.push({ id: 'bud.stake', at: t });
        }
        break;
      case 'noTarget': {
        // "…finds no target": a fizzle puff on the source tile (5.3, 5.4a), and the log line.
        const src = [...next.players.player.spirits, ...next.players.enemy.spirits, ...prev.players.player.spirits, ...prev.players.enemy.spirits].find(
          (x) => x.defId === e.defId && x.owner === e.player,
        );
        if (src) add('marks', { id: nextId(), uid: src.uid, cls: 'fizzle', delay: t }, ms(600));
        break;
      }
      case 'dropped': {
        const item = removeFromBud(e.id);
        add('buds', { id: nextId(), kind: 'sink', defId: e.defId, owner: e.player, delay: t, duration: ms(250) }, ms(250));
        cues.push({ id: 'bud.drop', at: t });
        callout(BANNER.drops(budName(e.defId, item?.source.kind ?? 'card')), 'neutral');
        bump(t + ms(250));
        t += ms(250);
        break;
      }
      case 'windowOpened':
        phaseNow = e.phase;
        break;
      case 'turnStart': {
        turnSeen = true;
        sourceUid = null;
        phaseNow = 'main1';
        const mine = e.player === 'player';
        // Same player again (not the first turn after the opening hands): an extra turn.
        const extra = prev.phase !== 'mulligan' && prev.active === e.player && prev.turn >= 1;
        const text = extra ? 'Extra turn!' : mine ? 'Your turn' : `${opts.enemyName}'s turn`;
        const sub = extra ? `Turn ${e.turn} · ${mine ? 'you go again' : `${opts.enemyName} goes again`}` : `Turn ${e.turn}`;
        // AF-10: the banner replaces the phase bar's contents for as long as the turn's opening
        // holds the board: 700 ms for yours (with the turn sound and a buzz), 900 for theirs.
        const life = mine ? (extra ? 1000 : 700) : 900;
        add('banners', { id: nextId(), text, sub, mine, ...(extra ? { extra } : {}), delay: t }, ms(life));
        cues.push({ id: mine ? 'turn.mine' : 'turn.theirs', at: t });
        if (mine) buzzes.push({ name: 'light', at: t });
        bump(t + ms(life));
        t += ms(mine ? (extra ? 450 : 250) : 450);
        break;
      }
      case 'cast': {
        const mine = e.player === 'player';
        const type = getCardDef(e.defId).type;
        cues.push({ id: `card.cast.${elOfDef(e.defId)}`, at: t });
        // AF-06: your own spirits and talismans get no spotlight (the card flies from your hand).
        if (mine && (type === 'spirit' || type === 'talisman')) break;
        const detail = e.target ? `→ ${targetName(prev, e.target, opts.enemyName)}` : undefined;
        if (mine) {
          const dur = ms(650);
          add('spots', { id: nextId(), defId: e.defId, owner: e.player, caption: `You cast`, detail, delay: t, duration: dur }, dur);
          bump(t + dur);
          t += ms(220);
          break;
        }
        // AF-03: rise 350, hold 800 (never shortened), dock 250; a dashed line to the target.
        const rise = ms(350);
        const hold = 800;
        const dock = ms(250);
        const dur = rise + hold + dock;
        add(
          'spots',
          {
            id: nextId(),
            defId: e.defId,
            owner: e.player,
            caption: `${opts.enemyName} casts`,
            detail,
            delay: t,
            duration: dur,
            rise,
            hold,
            dock,
            ...(e.target ? { target: refKey(e.target) } : {}),
          },
          dur,
        );
        bump(t + dur);
        t += dur;
        break;
      }
      case 'talismanArrived':
        add('marks', { id: nextId(), uid: e.uid, cls: 'arrive', delay: t }, ms(900));
        cues.push({ id: `card.land.${elOfDef(e.defId)}`, at: t });
        bump(t + ms(500));
        break;
      case 'energyAdded': {
        const what = e.element ? ELEMENT_INFO[e.element].glyph : '✨';
        add('floats', { id: nextId(), at: `e:${e.player}`, text: `+${e.amount} ${what}`, cls: 'buff', delay: t }, ms(1100));
        cues.push({ id: 'energy.gain', at: t });
        notice(`${name(e.player)} ${e.player === 'player' ? 'gain' : 'gains'} ${e.amount} energy this turn`, '✨');
        break;
      }
      case 'extraTurn':
        cues.push({ id: 'extraTurn', at: t });
        notice(`${name(e.player)} will take an extra turn`, '⏳', 'gold', 2200);
        break;
      case 'wheel': {
        const dur = ms(1400);
        add('vortex', { id: nextId(), delay: t, duration: dur }, dur);
        cues.push({ id: 'wheel', at: t });
        notice(`Hands and Fallen piles reshuffled · each player draws ${e.draw}`, '🌀', 'gold', 2400);
        bump(t + ms(900));
        t += ms(500);
        break;
      }
      case 'search': {
        const def = getCardDef(e.defId);
        // Never reveal which card the enemy found: only its type.
        if (e.player === 'player') {
          notice(`You find ${def.name} in your deck`, '🔍');
          takeArrivals(1);
        } else notice(`${opts.enemyName} searches its deck for a ${TYPE_NAME[def.type] ?? 'card'}`, '🔍');
        break;
      }
      case 'spiritArrived': {
        add('marks', { id: nextId(), uid: e.uid, cls: 'arrive', delay: t }, ms(600));
        cues.push({ id: `card.land.${elOfDef(e.defId)}`, at: t });
        bump(t + ms(400));
        // "Blown in!": a Windsown spirit arrives outside its owner's main phase (5.3).
        const ownMain = (phaseNow === 'main1' || phaseNow === 'main2') && (turnSeen ? next.active : prev.active) === e.player;
        if (!ownMain && isWindsown(getCardDef(e.defId))) callout(BANNER.blownIn, e.player === 'player' ? 'mine' : 'theirs');
        break;
      }
      case 'shrinePlayed': {
        add('marks', { id: nextId(), uid: e.uid, cls: 'arrive', delay: t }, ms(900));
        cues.push({ id: 'shrine.play', at: t });
        if (e.player === 'enemy') {
          add('notices', { id: nextId(), text: `${opts.enemyName} plays ${getCardDef(e.defId).name}`, delay: t }, ms(1500));
          bump(t + ms(700));
        }
        break;
      }
      case 'attack':
        for (const uid of e.attackers) add('marks', { id: nextId(), uid, cls: 'attack', delay: t }, ms(900));
        if (e.attackers.length > 0) cues.push({ id: 'combat.attack', at: t });
        bump(t + ms(700));
        t += ms(380);
        // "Old Ruo considers blocks…" plays whether its block step happens or not (5.3).
        if (e.player === 'player' && e.attackers.length > 0) blockBeatPending = true;
        break;
      case 'block': {
        for (const uid of Object.keys(e.blocks)) add('marks', { id: nextId(), uid, cls: 'block', delay: t }, ms(800));
        // A Thicket (two or more blockers on one attacker) has its own bramble cue (6.10).
        const per = new Map<string, number>();
        for (const a of Object.values(e.blocks)) per.set(a, (per.get(a) ?? 0) + 1);
        cues.push({ id: [...per.values()].some((n) => n > 1) ? 'combat.thicket' : 'combat.block', at: t });
        bump(t + ms(500));
        t += ms(320);
        break;
      }
      case 'damage': {
        if (e.amount <= 0 || inStep.has(ei)) break;
        const prick = pricks.has(ei);
        // A Nettle prick lands just after the blow that caused it.
        const at = prick ? t + ms(180) : t;
        if (e.target.kind === 'spirit') {
          popOn(e.target.uid, prick ? `-${e.amount} 🌵` : `-${e.amount}`, at);
          add('marks', { id: nextId(), uid: e.target.uid, cls: 'hit', delay: at }, ms(450) + (at - t));
          cues.push({ id: 'combat.hit.spirit', at, opts: { rate: hitRate(e.amount) } });
        } else if (e.target.kind === 'player') {
          changeLife(e.target.player, -e.amount, at, slowOf(ei));
          cues.push({ id: 'combat.hit.player', at, opts: { rate: hitRate(e.amount) } });
          if (e.target.player === 'player' && e.amount >= 5) buzzes.push({ name: 'heavy', at });
        }
        if (prick && e.source && e.target.kind === 'spirit') {
          add('marks', { id: nextId(), uid: e.source, cls: 'thorns', delay: at }, ms(700) + (at - t));
          pricked.push({ thorny: e.source, victim: e.target.uid });
        }
        hitPlayer(e.target, 'hurt', at);
        bump(at + ms(900) * slowOf(ei));
        break;
      }
      case 'heal': {
        if (e.amount <= 0) break;
        if (e.target.kind === 'player') changeLife(e.target.player, e.amount, t);
        else add('floats', { id: nextId(), at: refKey(e.target), text: `+${e.amount}`, cls: 'heal', delay: t }, ms(1000));
        cues.push({ id: 'heal', at: t });
        hitPlayer(e.target, 'heal', t);
        bump(t + ms(800));
        break;
      }
      case 'lifeLoss':
        changeLife(e.player, -e.amount, t, slowOf(ei));
        hitPlayer({ kind: 'player', player: e.player }, 'hurt', t);
        bump(t + ms(800) * slowOf(ei));
        break;
      case 'wilt':
        changeLife(e.player, -e.amount, t, slowOf(ei));
        cues.push({ id: 'wilt', at: t });
        hitPlayer({ kind: 'player', player: e.player }, 'hurt', t);
        add('notices', { id: nextId(), text: `${e.player === 'player' ? 'You wilt' : `${opts.enemyName} wilts`}: empty deck`, delay: t }, ms(1600));
        bump(t + ms(900) * slowOf(ei));
        break;
      case 'buff':
        if (e.power === 0 && e.toughness === 0) break;
        add('floats', { id: nextId(), at: `s:${e.uid}`, text: `${fmt(e.power)}/${fmt(e.toughness)}`, cls: e.power < 0 || e.toughness < 0 ? 'dmg' : 'buff', delay: t }, ms(1000));
        add('marks', { id: nextId(), uid: e.uid, cls: 'buff', delay: t }, ms(600));
        cues.push({ id: e.power < 0 || e.toughness < 0 ? 'debuff' : 'buff', at: t });
        bump(t + ms(700));
        break;
      case 'spiritFell':
      case 'bounced': {
        if (e.type === 'bounced' && e.owner === 'player') takeArrivals(1);
        if (ghosted.has(e.uid)) break;
        const view = viewIn(prev, e.uid);
        const loc = spiritIndex(prev, e.uid);
        // Only draw a ghost if it really left (and it was on the board before this action).
        if (view && loc && !spiritIndex(next, e.uid)) {
          ghosted.add(e.uid);
          // A spirit felled in combat falls right after the hit-stop; else a beat after its hit.
          const delay = struck.has(e.uid) ? t : t + ms(250);
          const kind: GhostFx['kind'] = e.type === 'bounced' ? 'bounce' : returning.has(e.uid) ? 'perennial' : 'fall';
          if (kind === 'fall') {
            // AF-04: the element dissolve, then a mote to the owner's Fallen counter, which pulses.
            // A token never enters the Fallen pile: it only dissolves (no mote, no pulse).
            const dissolve = calm ? CALM_CROSSFADE_MS : ms(FALL_DISSOLVE_MS);
            const mote = calm || view.isToken ? 0 : ms(FALL_MOTE_MS);
            const entry = add('ghosts', { id: nextId(), view, index: loc.index, kind, delay, dissolve, mote }, dissolve + mote + 50);
            if (!view.isToken) add('counters', { id: nextId(), at: `fallen:${view.owner}`, delay: delay + dissolve + mote }, ms(600));
            if (struck.has(e.uid)) combatGhosts.push(entry);
            bump(delay + dissolve + mote - ms(50));
          } else {
            const life = kind === 'perennial' ? ms(900) : ms(650);
            const entry = add('ghosts', { id: nextId(), view, index: loc.index, kind, delay }, life);
            if (struck.has(e.uid)) combatGhosts.push(entry);
            bump(delay + life - ms(50));
          }
          if (e.type === 'spiritFell') {
            cues.push({ id: `spirit.fall.${elOf(view.def.elements)}`, at: delay });
            if (view.owner === 'player') buzzes.push({ name: 'medium', at: delay });
          }
        }
        if (e.type === 'bounced' && e.owner === 'player' && !view?.isToken) {
          add('notices', { id: nextId(), text: `${getCardDef(e.defId).name} returns to your hand`, delay: t }, ms(1500));
        }
        break;
      }
      case 'discard':
        add('notices', { id: nextId(), text: `${e.player === 'player' ? 'You discard' : `${opts.enemyName} discards`} ${getCardDef(e.defId).name}`, delay: t }, ms(1800));
        bump(t + ms(700));
        break;
      case 'recall':
        if (e.player === 'player') takeArrivals(1);
        if (perennials.has(ei)) {
          const whose = e.player === 'player' ? 'your' : `${opts.enemyName}'s`;
          notice(`${getCardDef(e.defId).name} returns to ${whose} hand (Perennial)`, '🔁');
        } else {
          notice(`${e.player === 'player' ? 'You recall' : `${opts.enemyName} recalls`} ${getCardDef(e.defId).name}`);
        }
        break;
      case 'returned':
        if (e.player === 'player') takeArrivals(1);
        break;
      case 'draw': {
        if (next.phase === 'mulligan' || prev.phase === 'mulligan' || wheeled) break;
        // AF-05: face-down cards fly from the deck counter and flip into their slots, 120 ms apart.
        const n = e.player === 'player' ? e.count : Math.min(e.count, 5);
        const uids = e.player === 'player' ? takeArrivals(e.count) : [];
        const fly = calm ? CALM_CROSSFADE_MS : ms(DRAW_MS);
        for (let k = 0; k < n; k++) {
          const delay = t + (calm ? 0 : ms(DRAW_STAGGER_MS) * k);
          if (e.player === 'player' && !uids[k]) continue;
          add('draws', { id: nextId(), player: e.player, ...(uids[k] ? { uid: uids[k] } : {}), delay, duration: fly }, fly + 60);
        }
        if (e.player === 'enemy') add('counters', { id: nextId(), at: 'hand:enemy', delay: t + fly }, ms(600));
        break;
      }
      case 'gameOver': {
        // AF-09: the finisher, then the result card.
        const at = Math.max(t, total);
        const dur = calm ? CALM_CROSSFADE_MS * 2 : Math.max(400, ms(FINISH_MS));
        const won = e.winner === 'player';
        add('finish', { id: nextId(), kind: won ? 'win' : 'loss', delay: at, duration: dur }, dur + 4000);
        cues.push({ id: won ? 'duel.win' : 'duel.lose', at });
        buzzes.push({ name: won ? 'success' : 'heavy', at });
        gameOverAt = at + dur;
        break;
      }
    }
  });

  // AF-07: a field doesn't reflow under a fight. The ghosts of spirits felled in combat keep
  // their slots until the action's last damage step has played.
  for (const g of combatGhosts) g.end = Math.max(g.end, combatEnd + 60);

  // Nettle: one notice for the whole step.
  if (pricked.length > 0) {
    const first = pricked[0];
    const thorny = viewIn(prev, first.thorny) ?? viewIn(next, first.thorny);
    const victim = viewIn(prev, first.victim) ?? viewIn(next, first.victim);
    const text =
      pricked.length === 1 && thorny && victim
        ? `${thorny.def.name} pricks ${victim.def.name} (Nettle)`
        : `Nettle pricks ${pricked.length === 1 ? 'an attacker' : `${pricked.length} spirits`} for 1 damage`;
    const thornyUid = onBoard(first.thorny) ? first.thorny : null;
    add('notices', { id: nextId(), text, icon: '🌵', ...(thornyUid ? { uid: thornyUid } : {}), delay: t }, ms(1800));
    badge(thornyUid, '🌵');
  }
  // Sacrifices: "You offer up X" (no event of its own: the engine logs it).
  for (const l of lines) {
    const m = OFFER_LINE.exec(l);
    if (!m) continue;
    const who = m[1].startsWith('You') ? 'You offer up' : `${opts.enemyName} offers up`;
    add('notices', { id: nextId(), text: `${who} ${m[2]}`, icon: '🩸', delay: t }, ms(1800));
    bump(t + ms(700));
  }
  // Your choice's surface (the order sheet, the stake prompt, a re-aim) shows once the board has
  // shown what caused it: the cast, its unfurl, the fall and the bud beat (P4-PROD-01). Its cue
  // plays then, with it (the screen waits for `useDuelFx().settled`).
  if (playerChoice) {
    total = Math.max(total, t);
    cues.push({ id: 'choice.open', at: total });
  }
  const last = beats[beats.length - 1];
  const host = last && (last.kind === 'bud' || last.kind === 'stake') && t === last.end ? { start: last.start, end: last.end } : null;
  return { entries, total, gameOverAt, beats, times, stage, cues: oncePerMoment(cues), buzzes, host };
}

/**
 * The same cue at the same moment plays once (four spirits hit by one rite are one hit sound;
 * the first one's pitch is kept). Different moments, ids or elements each keep their own.
 */
function oncePerMoment(cues: readonly TimedCue[]): TimedCue[] {
  const seen = new Set<string>();
  return cues.filter((c) => {
    const key = `${c.id}@${c.at}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Insert fading ghosts back into a row of current spirit views (by their old index). */
export function withGhosts(views: SpiritView[], ghosts: readonly GhostFx[], owner: PlayerId): Array<{ view: SpiritView; ghost?: GhostFx }> {
  const out: Array<{ view: SpiritView; ghost?: GhostFx }> = views.map((view) => ({ view }));
  const present = new Set(views.map((v) => v.uid));
  const mine = ghosts.filter((g) => g.view.owner === owner && !present.has(g.view.uid)).sort((a, b) => a.index - b.index);
  for (const g of mine) {
    const at = Math.min(g.index, out.length);
    out.splice(at, 0, { view: g.view, ghost: g });
  }
  return out;
}
